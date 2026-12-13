'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const { WebSocket } = require('ws');
const { LanServer } = require('../src/main/lan-server');

const PROJECT_ROOT = path.resolve(__dirname, '..');

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () =>
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks)
        })
      );
    }).on('error', reject);
  });
}

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { rejectUnauthorized: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () =>
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks)
        })
      );
    }).on('error', reject);
  });
}

test('downloaded MediaPipe models exist and are valid (>1 MB)', () => {
  const models = [
    'efficientdet_lite2.tflite',
    'face_landmarker.task',
    'hand_landmarker.task'
  ];
  for (const name of models) {
    const full = path.join(PROJECT_ROOT, 'models', name);
    assert.equal(fs.existsSync(full), true, `Missing model: ${name}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 1024 * 1024, `${name} too small: ${stat.size} bytes`);
  }
});

test('LanServer serves desktop assets, WASM MIME types, phone HTTPS page, WSS PIN & frame relay, and MJPEG proxy', async () => {
  const tempCerts = fs.mkdtempSync(path.join(os.tmpdir(), 'odak-certs-'));
  const server = new LanServer({
    projectRoot: PROJECT_ROOT,
    certsDir: tempCerts,
    preferredHttpPort: 0,
    preferredHttpsPort: 0
  });

  // Start mock MJPEG upstream server
  const mockMjpeg = http.createServer((_req, res) => {
    res.writeHead(200, {
      'Content-Type': 'multipart/x-mixed-replace; boundary=frame'
    });
    res.write('--frame\r\nContent-Type: image/jpeg\r\n\r\nMOCKJPEGDATA\r\n');
    res.end();
  });
  await new Promise((r) => mockMjpeg.listen(0, '127.0.0.1', r));
  const mockMjpegPort = mockMjpeg.address().port;

  try {
    const info = await server.start();
    assert.ok(info.httpPort > 0);
    assert.ok(info.httpsPort > 0);
    assert.match(info.pin, /^\d{6}$/);
    assert.ok(info.qrDataUrl.startsWith('data:image/png;base64,'));

    // 1. Desktop index.html
    const indexRes = await httpGet(`http://127.0.0.1:${info.httpPort}/`);
    assert.equal(indexRes.statusCode, 200);
    assert.match(indexRes.headers['content-type'], /text\/html/);
    assert.match(indexRes.body.toString('utf8'), /OdakKalkanı/);

    // 2. MediaPipe bundle & WASM MIME type
    const mjsRes = await httpGet(
      `http://127.0.0.1:${info.httpPort}/vendor/mediapipe/vision_bundle.mjs`
    );
    assert.equal(mjsRes.statusCode, 200);
    assert.match(mjsRes.headers['content-type'], /javascript/);

    const wasmRes = await httpGet(
      `http://127.0.0.1:${info.httpPort}/vendor/mediapipe/wasm/vision_wasm_internal.wasm`
    );
    assert.equal(wasmRes.statusCode, 200);
    assert.equal(wasmRes.headers['content-type'], 'application/wasm');

    // 3. Phone HTTPS page
    const phoneRes = await httpsGet(`https://127.0.0.1:${info.httpsPort}/phone?pin=${info.pin}`);
    assert.equal(phoneRes.statusCode, 200);
    assert.match(phoneRes.body.toString('utf8'), /OdakKalkanı Kamera/);

    // 4. WSS rejects wrong PIN with close code 4001
    const badCloseCode = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`wss://127.0.0.1:${info.httpsPort}/ws-phone?pin=000000`, {
        rejectUnauthorized: false
      });
      ws.on('close', (code) => resolve(code));
      ws.on('error', reject);
    });
    assert.equal(badCloseCode, 4001);

    // 5. WSS accepts valid PIN and relays binary JPEG frame intact to /ws-desktop
    const desktopWs = new WebSocket(info.desktopWsUrl);
    await new Promise((resolve, reject) => {
      desktopWs.once('open', resolve);
      desktopWs.once('error', reject);
    });

    const phoneWs = new WebSocket(
      `wss://127.0.0.1:${info.httpsPort}/ws-phone?pin=${info.pin}`,
      { rejectUnauthorized: false }
    );
    await new Promise((resolve, reject) => {
      phoneWs.once('open', resolve);
      phoneWs.once('error', reject);
    });

    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22, 0x33, 0xff, 0xd9]);
    const relayedPromise = new Promise((resolve) => {
      desktopWs.on('message', (data, isBinary) => {
        if (isBinary) {
          resolve(Buffer.from(data));
        }
      });
    });

    phoneWs.send(fakeJpeg);
    const relayed = await relayedPromise;
    assert.deepEqual(relayed, fakeJpeg);

    phoneWs.close();
    desktopWs.close();

    // 5b. USB HTTP tunnel path serves phone.html with 1080p/60fps/100% and relays 500 KB frame via ws://
    assert.ok(info.usbPhoneUrl.startsWith(`http://127.0.0.1:${info.httpPort}/phone?`));
    const usbPhonePage = await httpGet(`http://127.0.0.1:${info.httpPort}/phone?pin=${info.pin}&mode=usb`);
    assert.equal(usbPhonePage.statusCode, 200);
    const usbHtml = usbPhonePage.body.toString('utf8');
    assert.match(usbHtml, /1920x1080/);
    assert.match(usbHtml, /60 FPS/);
    assert.match(usbHtml, /%100/);

    const badUsbClose = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${info.httpPort}/ws-phone?pin=000000`);
      ws.on('close', (code) => resolve(code));
      ws.on('error', reject);
    });
    assert.equal(badUsbClose, 4001);

    const usbDesktopWs = new WebSocket(info.desktopWsUrl);
    await new Promise((resolve, reject) => {
      usbDesktopWs.once('open', resolve);
      usbDesktopWs.once('error', reject);
    });
    const usbPhoneWs = new WebSocket(`ws://127.0.0.1:${info.httpPort}/ws-phone?pin=${info.pin}`);
    await new Promise((resolve, reject) => {
      usbPhoneWs.once('open', resolve);
      usbPhoneWs.once('error', reject);
    });

    const largeFrame = Buffer.alloc(512 * 1024, 0xab);
    const largeRelayedPromise = new Promise((resolve) => {
      usbDesktopWs.on('message', (data, isBinary) => {
        if (isBinary) resolve(Buffer.from(data));
      });
    });
    usbPhoneWs.send(largeFrame);
    const largeRelayed = await largeRelayedPromise;
    assert.equal(largeRelayed.length, largeFrame.length);
    assert.deepEqual(largeRelayed, largeFrame);

    usbPhoneWs.close();
    usbDesktopWs.close();

    // 6. MJPEG proxy returns CORS header and stream content
    const mjpegUrl = encodeURIComponent(`http://127.0.0.1:${mockMjpegPort}/video`);
    const proxyRes = await httpGet(`http://127.0.0.1:${info.httpPort}/api/mjpeg?url=${mjpegUrl}`);
    assert.equal(proxyRes.statusCode, 200);
    assert.equal(proxyRes.headers['access-control-allow-origin'], '*');
    assert.match(proxyRes.body.toString('utf8'), /MOCKJPEGDATA/);
  } finally {
    await server.stop();
    await new Promise((r) => mockMjpeg.close(r));
    fs.rmSync(tempCerts, { recursive: true, force: true });
  }
});
