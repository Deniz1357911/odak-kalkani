'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { URL } = require('url');
const { WebSocketServer, WebSocket } = require('ws');
const selfsigned = require('selfsigned');
const QRCode = require('qrcode');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.task': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg'
};

function getLanInterfaces() {
  const ifaces = os.networkInterfaces();
  const results = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        results.push({ name, address: addr.address });
      }
    }
  }
  // Prefer typical private LAN interfaces (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
  results.sort((a, b) => {
    const score = (ip) => {
      if (ip.startsWith('192.168.')) return 0;
      if (ip.startsWith('10.')) return 1;
      if (ip.startsWith('172.')) return 2;
      return 3;
    };
    return score(a.address) - score(b.address);
  });
  return results;
}

function generatePin() {
  return String(crypto.randomInt(100000, 1000000));
}

function safeJoin(baseDir, reqPath) {
  const clean = decodeURIComponent(reqPath.split('?')[0]).replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, clean);
  if (!resolved.startsWith(path.resolve(baseDir))) {
    return null;
  }
  return resolved;
}

function serveStaticFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(filePath).pipe(res);
}

class LanServer {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot || path.resolve(__dirname, '..', '..');
    this.certsDir = options.certsDir || path.join(this.projectRoot, '.certs');
    this.apkPath =
      options.apkPath || path.join(this.projectRoot, 'assets', 'apk', 'OdakKalkani-Kamera.apk');
    this.preferredHttpPort = options.preferredHttpPort ?? 18443;
    this.preferredHttpsPort = options.preferredHttpsPort ?? 8443;
    this.onPhoneStatusChange = options.onPhoneStatusChange || (() => {});

    this.rendererDir = options.rendererDir || path.join(this.projectRoot, 'src', 'renderer');
    this.phoneDir = options.phoneDir || path.join(this.projectRoot, 'src', 'phone');
    this.modelsDir = options.modelsDir || path.join(this.projectRoot, 'models');
    this.mediapipeDir =
      options.mediapipeDir ||
      path.join(this.projectRoot, 'node_modules', '@mediapipe', 'tasks-vision');

    this.httpServer = null;
    this.httpsServer = null;
    this.wssDesktop = null;
    this.wssPhone = null;

    this.httpPort = null;
    this.httpsPort = null;
    this.pin = generatePin();
    this.interfaces = getLanInterfaces();
    this.selectedIp = this.interfaces[0]?.address || '127.0.0.1';

    this.desktopClients = new Set();
    this.phoneClients = new Set();

    this.phoneStatus = {
      connected: false,
      device: '',
      width: 0,
      height: 0,
      fps: 0,
      transport: '',
      lastFrameAt: 0
    };
    this._frameCounter = 0;
    this._fpsInterval = null;
  }

  async _ensureCert() {
    fs.mkdirSync(this.certsDir, { recursive: true });
    const certFile = path.join(this.certsDir, 'lan-cert.json');
    const ipList = this.interfaces.map((i) => i.address).sort();
    const signature = ipList.join(',');

    if (fs.existsSync(certFile)) {
      try {
        const cached = JSON.parse(fs.readFileSync(certFile, 'utf8'));
        if (cached && cached.cert && cached.private && cached.ipSignature === signature) {
          return { cert: cached.cert, key: cached.private };
        }
      } catch (_) {}
    }

    const altNames = [
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
      ...ipList.map((ip) => ({ type: 7, ip }))
    ];

    const attrs = [{ name: 'commonName', value: 'OdakKalkani LAN' }];
    const pems = await Promise.resolve(
      selfsigned.generate(attrs, {
        keySize: 2048,
        days: 365,
        algorithm: 'sha256',
        extensions: [
          {
            name: 'subjectAltName',
            altNames
          }
        ]
      })
    );

    fs.writeFileSync(
      certFile,
      JSON.stringify({ cert: pems.cert, private: pems.private, ipSignature: signature }),
      'utf8'
    );

    return { cert: pems.cert, key: pems.private };
  }

  _listenWithFallback(server, preferredPort, host) {
    return new Promise((resolve, reject) => {
      const tryListen = (port) => {
        const onError = (err) => {
          server.removeListener('listening', onListening);
          if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && port !== 0) {
            tryListen(0);
          } else {
            reject(err);
          }
        };
        const onListening = () => {
          server.removeListener('error', onError);
          resolve(server.address().port);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, host);
      };
      tryListen(preferredPort);
    });
  }

  _handleMjpegProxy(req, res, targetRaw) {
    let targetUrl;
    try {
      targetUrl = new URL(targetRaw);
      if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
        throw new Error('Desteklenmeyen protokol');
      }
    } catch (_) {
      res.writeHead(400, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
      });
      res.end('Geçersiz kamera URL adresi.');
      return;
    }

    const client = targetUrl.protocol === 'https:' ? https : http;
    const upstream = client.get(
      targetUrl,
      { rejectUnauthorized: false, timeout: 10000 },
      (upRes) => {
        const headers = {
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        };
        if (upRes.headers['content-type']) {
          headers['Content-Type'] = upRes.headers['content-type'];
        }
        res.writeHead(upRes.statusCode || 200, headers);
        upRes.pipe(res);
      }
    );

    upstream.on('timeout', () => {
      upstream.destroy(new Error('Bağlantı zaman aşımı'));
    });

    upstream.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(`IP kamera akışı alınamadı: ${err.message}`);
      } else {
        res.end();
      }
    });

    req.on('close', () => {
      upstream.destroy();
    });
  }

  _handleDesktopHttp(req, res) {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (pathname === '/api/mjpeg') {
      const target = reqUrl.searchParams.get('url') || '';
      return this._handleMjpegProxy(req, res, target);
    }

    if (pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, httpPort: this.httpPort, httpsPort: this.httpsPort }));
      return;
    }

    if (pathname === '/download/apk') {
      return this._serveApkFile(res);
    }

    if (
      pathname === '/phone' ||
      pathname === '/phone.html' ||
      pathname === '/phone.css' ||
      pathname === '/phone.js' ||
      pathname === '/manifest.json'
    ) {
      return this._handlePhoneHttps(req, res);
    }

    if (pathname.startsWith('/models/')) {
      const rel = pathname.slice('/models/'.length);
      return serveStaticFile(res, safeJoin(this.modelsDir, rel));
    }

    if (pathname.startsWith('/vendor/mediapipe/')) {
      const rel = pathname.slice('/vendor/mediapipe/'.length);
      return serveStaticFile(res, safeJoin(this.mediapipeDir, rel));
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.slice(1);
    return serveStaticFile(res, safeJoin(this.rendererDir, relPath));
  }

  _handlePhoneHttps(req, res) {
    const reqUrl = new URL(req.url || '/', 'https://localhost');
    const pathname = reqUrl.pathname;

    if (pathname === '/download/apk') {
      return this._serveApkFile(res);
    }
    if (pathname === '/' || pathname === '/phone' || pathname === '/phone.html') {
      return serveStaticFile(res, path.join(this.phoneDir, 'phone.html'));
    }
    if (pathname === '/phone.css') {
      return serveStaticFile(res, path.join(this.phoneDir, 'phone.css'));
    }
    if (pathname === '/phone.js') {
      return serveStaticFile(res, path.join(this.phoneDir, 'phone.js'));
    }
    if (pathname === '/manifest.json') {
      return serveStaticFile(res, path.join(this.phoneDir, 'manifest.json'));
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }

  _emitPhoneStatus() {
    this.onPhoneStatusChange({ ...this.phoneStatus });
    const payload = JSON.stringify({ type: 'phone-status', status: this.phoneStatus });
    for (const client of this.desktopClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  async start() {
    this.interfaces = getLanInterfaces();
    if (!this.interfaces.some((i) => i.address === this.selectedIp)) {
      this.selectedIp = this.interfaces[0]?.address || '127.0.0.1';
    }

    // 1. Desktop local HTTP + WS server (127.0.0.1)
    this.httpServer = http.createServer((req, res) => this._handleDesktopHttp(req, res));
    this.wssDesktop = new WebSocketServer({ noServer: true });

    this.wssDesktop.on('connection', (ws) => {
      this.desktopClients.add(ws);
      ws.send(JSON.stringify({ type: 'phone-status', status: this.phoneStatus }));
      ws.on('message', (data, isBinary) => {
        if (isBinary) return;
        try {
          const text = data.toString('utf8');
          const msg = JSON.parse(text);
          if (
            msg &&
            (msg.type === 'rtc-answer' ||
              msg.type === 'rtc-ice' ||
              msg.type === 'rtc-request-offer' ||
              msg.type === 'h264-request-keyframe')
          ) {
            for (const client of this.phoneClients) {
              if (client.readyState === WebSocket.OPEN) {
                client.send(text);
              }
            }
          }
        } catch (_) {}
      });
      ws.on('close', () => {
        this.desktopClients.delete(ws);
      });
    });

    this.httpServer.on('upgrade', (req, socket, head) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/ws-desktop') {
        this.wssDesktop.handleUpgrade(req, socket, head, (ws) => {
          this.wssDesktop.emit('connection', ws, req);
        });
      } else if (reqUrl.pathname === '/ws-phone') {
        this._handlePhoneUpgrade(reqUrl, req, socket, head);
      } else {
        socket.destroy();
      }
    });

    this.httpPort = await this._listenWithFallback(
      this.httpServer,
      this.preferredHttpPort,
      '127.0.0.1'
    );

    // 2. LAN Phone HTTPS + WSS server (0.0.0.0)
    const tlsCreds = await this._ensureCert();
    this.httpsServer = https.createServer(tlsCreds, (req, res) =>
      this._handlePhoneHttps(req, res)
    );
    this.wssPhone = new WebSocketServer({ noServer: true });

    this.wssPhone.on('connection', (ws) => {
      // Allow only latest active phone stream cleanly
      for (const old of this.phoneClients) {
        try { old.close(1000, 'Yeni telefon bağlandı'); } catch (_) {}
      }
      this.phoneClients.clear();
      this.phoneClients.add(ws);

      this.phoneStatus = {
        connected: true,
        device: 'Telefon Kamerası',
        width: 0,
        height: 0,
        fps: 0,
        transport: 'jpeg',
        lastFrameAt: Date.now()
      };
      this._emitPhoneStatus();

      ws.on('message', (data, isBinary) => {
        if (!isBinary) {
          try {
            const text = data.toString('utf8');
            const msg = JSON.parse(text);
            if (!msg) return;
            if (msg.type === 'hello') {
              this.phoneStatus.device = msg.device || 'Telefon Kamerası';
              this.phoneStatus.width = Number(msg.width || 0);
              this.phoneStatus.height = Number(msg.height || 0);
              if (msg.transport) this.phoneStatus.transport = msg.transport;
              this._emitPhoneStatus();
            } else if (msg.type === 'rtc-offer' || msg.type === 'rtc-ice') {
              for (const client of this.desktopClients) {
                if (client.readyState === WebSocket.OPEN) {
                  client.send(text);
                }
              }
            } else if (msg.type === 'rtc-stats') {
              this.phoneStatus.fps = Number(msg.fps || 0);
              this.phoneStatus.transport = msg.transport || 'webrtc';
              if (Number(msg.width) > 0) this.phoneStatus.width = Number(msg.width);
              if (Number(msg.height) > 0) this.phoneStatus.height = Number(msg.height);
              this.phoneStatus.lastFrameAt = Date.now();
              this._emitPhoneStatus();
            }
          } catch (_) {}
          return;
        }

        this._frameCounter += 1;
        const isH264Packet =
          Buffer.isBuffer(data) &&
          data.length > 16 &&
          data[0] === 0x48 &&
          data[1] === 0x32 &&
          data[2] === 0x36 &&
          data[3] === 0x34;

        if (isH264Packet) {
          this.phoneStatus.transport = 'h264';
          const pktW = data.readUInt16BE(6);
          const pktH = data.readUInt16BE(8);
          if (pktW > 0 && pktH > 0) {
            this.phoneStatus.width = pktW;
            this.phoneStatus.height = pktH;
          }
        } else {
          this.phoneStatus.transport = 'jpeg';
        }
        this.phoneStatus.lastFrameAt = Date.now();

        // Relay binary H.264 or JPEG frame directly to desktop renderer clients
        const maxClientBuffer = isH264Packet ? 8 * 1024 * 1024 : 6 * 1024 * 1024;
        const isH264Key = isH264Packet && (data[4] & 1) !== 0;
        let requestedKeyRecovery = false;
        for (const client of this.desktopClients) {
          if (client.readyState !== WebSocket.OPEN) continue;
          if (client.bufferedAmount >= maxClientBuffer) {
            if (isH264Packet) {
              client._waitH264Key = true;
              if (!requestedKeyRecovery) {
                const nowMs = Date.now();
                if (nowMs - (this._lastKeyReqSentAt || 0) >= 1000) {
                  this._lastKeyReqSentAt = nowMs;
                  requestedKeyRecovery = true;
                  for (const pcWs of this.phoneClients) {
                    if (pcWs.readyState === WebSocket.OPEN) {
                      pcWs.send(JSON.stringify({ type: 'h264-request-keyframe' }));
                    }
                  }
                }
              }
            }
            continue;
          }
          if (isH264Packet && client._waitH264Key) {
            if (!isH264Key) continue;
            client._waitH264Key = false;
          }
          client.send(data, { binary: true });
        }
      });

      ws.on('close', () => {
        this.phoneClients.delete(ws);
        if (this.phoneClients.size === 0) {
          this.phoneStatus = {
            connected: false,
            device: '',
            width: 0,
            height: 0,
            fps: 0,
            transport: '',
            lastFrameAt: 0
          };
          this._emitPhoneStatus();
        }
      });
    });

    this.httpsServer.on('upgrade', (req, socket, head) => {
      const reqUrl = new URL(req.url || '/', 'https://localhost');
      if (reqUrl.pathname !== '/ws-phone') {
        socket.destroy();
        return;
      }
      this._handlePhoneUpgrade(reqUrl, req, socket, head);
    });

    this.httpsPort = await this._listenWithFallback(
      this.httpsServer,
      this.preferredHttpsPort,
      '0.0.0.0'
    );

    this._fpsInterval = setInterval(() => {
      if (this.phoneStatus.connected) {
        if (this._frameCounter > 0 || this.phoneStatus.transport !== 'webrtc') {
          this.phoneStatus.fps = this._frameCounter;
          this._frameCounter = 0;
          this._emitPhoneStatus();
        }
      } else {
        this._frameCounter = 0;
      }
    }, 1000);

    return this.getInfo();
  }

  _handlePhoneUpgrade(reqUrl, req, socket, head) {
    const providedPin = reqUrl.searchParams.get('pin') || '';
    this.wssPhone.handleUpgrade(req, socket, head, (ws) => {
      if (providedPin !== this.pin) {
        ws.close(4001, 'Geçersiz PIN');
        return;
      }
      this.wssPhone.emit('connection', ws, req);
    });
  }

  _serveApkFile(res) {
    if (!this.apkPath || !fs.existsSync(this.apkPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('OdakKalkani-Kamera.apk bulunamadı.');
      return;
    }
    const stat = fs.statSync(this.apkPath);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': stat.size,
      'Content-Disposition': 'attachment; filename="OdakKalkani-Kamera.apk"',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(this.apkPath).pipe(res);
  }

  getPhoneUrl() {
    return `https://${this.selectedIp}:${this.httpsPort}/phone?pin=${this.pin}`;
  }

  getUsbPhoneUrl() {
    return `http://127.0.0.1:${this.httpPort}/phone?pin=${this.pin}&mode=usb`;
  }

  getUsbWsUrl() {
    return `ws://127.0.0.1:${this.httpPort}/ws-phone?pin=${this.pin}`;
  }

  setSelectedIp(ip) {
    this.interfaces = getLanInterfaces();
    if (this.interfaces.some((i) => i.address === ip) || ip === '127.0.0.1') {
      this.selectedIp = ip;
    }
    return this.getInfo();
  }

  regeneratePin() {
    this.pin = generatePin();
    for (const ws of this.phoneClients) {
      try { ws.close(4001, 'PIN yenilendi'); } catch (_) {}
    }
    return this.getInfo();
  }

  async getInfo() {
    this.interfaces = getLanInterfaces();
    const phoneUrl = this.getPhoneUrl();
    const qrDataUrl = await QRCode.toDataURL(phoneUrl, {
      width: 220,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    });

    return {
      httpPort: this.httpPort,
      httpsPort: this.httpsPort,
      desktopUrl: `http://127.0.0.1:${this.httpPort}/`,
      overlayUrl: `http://127.0.0.1:${this.httpPort}/overlay.html`,
      desktopWsUrl: `ws://127.0.0.1:${this.httpPort}/ws-desktop`,
      interfaces: this.interfaces,
      selectedIp: this.selectedIp,
      pin: this.pin,
      phoneUrl,
      usbPhoneUrl: this.getUsbPhoneUrl(),
      usbWsUrl: this.getUsbWsUrl(),
      qrDataUrl,
      phoneStatus: { ...this.phoneStatus }
    };
  }

  async stop() {
    if (this._fpsInterval) {
      clearInterval(this._fpsInterval);
      this._fpsInterval = null;
    }

    for (const ws of this.phoneClients) {
      try { ws.terminate(); } catch (_) {}
    }
    for (const ws of this.desktopClients) {
      try { ws.terminate(); } catch (_) {}
    }
    this.phoneClients.clear();
    this.desktopClients.clear();

    const closeServer = (srv) =>
      new Promise((resolve) => {
        if (!srv) return resolve();
        srv.close(() => resolve());
      });

    await Promise.all([closeServer(this.wssPhone), closeServer(this.wssDesktop)]);
    await Promise.all([closeServer(this.httpsServer), closeServer(this.httpServer)]);
  }
}

module.exports = {
  LanServer,
  getLanInterfaces
};
