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

    // 5a. Bidirectional WebRTC signaling & rtc-stats relay
    const nextTextMsg = (ws, predicate) =>
      new Promise((resolve) => {
        const handler = (data, isBinary) => {
          if (isBinary) return;
          const msg = JSON.parse(data.toString('utf8'));
          if (predicate(msg)) {
            ws.removeListener('message', handler);
            resolve(msg);
          }
        };
        ws.on('message', handler);
      });

    const reqOfferPromise = nextTextMsg(phoneWs, (m) => m.type === 'rtc-request-offer');
    desktopWs.send(JSON.stringify({ type: 'rtc-request-offer' }));
    assert.equal((await reqOfferPromise).type, 'rtc-request-offer');

    const offerPromise = nextTextMsg(desktopWs, (m) => m.type === 'rtc-offer');
    phoneWs.send(JSON.stringify({ type: 'rtc-offer', sdp: { type: 'offer', sdp: 'v=0' } }));
    assert.equal((await offerPromise).sdp.type, 'offer');

    const answerPromise = nextTextMsg(phoneWs, (m) => m.type === 'rtc-answer');
    desktopWs.send(JSON.stringify({ type: 'rtc-answer', sdp: { type: 'answer', sdp: 'v=0' } }));
    assert.equal((await answerPromise).sdp.type, 'answer');

    const iceToDesktopPromise = nextTextMsg(desktopWs, (m) => m.type === 'rtc-ice');
    phoneWs.send(JSON.stringify({ type: 'rtc-ice', candidate: { candidate: 'a=candidate:1' } }));
    assert.equal((await iceToDesktopPromise).candidate.candidate, 'a=candidate:1');

    const iceToPhonePromise = nextTextMsg(phoneWs, (m) => m.type === 'rtc-ice');
    desktopWs.send(JSON.stringify({ type: 'rtc-ice', candidate: { candidate: 'a=candidate:2' } }));
    assert.equal((await iceToPhonePromise).candidate.candidate, 'a=candidate:2');

    const rtcStatsPromise = nextTextMsg(
      desktopWs,
      (m) => m.type === 'phone-status' && m.status?.transport === 'webrtc'
    );
    phoneWs.send(
      JSON.stringify({
        type: 'rtc-stats',
        transport: 'webrtc',
        fps: 59,
        width: 1920,
        height: 1080
      })
    );
    const statsMsg = await rtcStatsPromise;
    assert.equal(statsMsg.status.fps, 59);
    assert.equal(statsMsg.status.width, 1920);
    assert.equal(statsMsg.status.height, 1080);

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

    // 5c. H264 binary packet framing, keyframe request forwarding & /download/apk
    assert.ok(info.usbWsUrl.startsWith(`ws://127.0.0.1:${info.httpPort}/ws-phone?pin=`));
    const h264DesktopWs = new WebSocket(info.desktopWsUrl);
    await new Promise((resolve, reject) => {
      h264DesktopWs.once('open', resolve);
      h264DesktopWs.once('error', reject);
    });
    const h264PhoneWs = new WebSocket(`ws://127.0.0.1:${info.httpPort}/ws-phone?pin=${info.pin}`);
    await new Promise((resolve, reject) => {
      h264PhoneWs.once('open', resolve);
      h264PhoneWs.once('error', reject);
    });

    const keyReqPromise = new Promise((resolve) => {
      const handler = (data, isBinary) => {
        if (isBinary) return;
        const msg = JSON.parse(data.toString('utf8'));
        if (msg.type === 'h264-request-keyframe') {
          h264PhoneWs.removeListener('message', handler);
          resolve(msg);
        }
      };
      h264PhoneWs.on('message', handler);
    });
    h264DesktopWs.send(JSON.stringify({ type: 'h264-request-keyframe' }));
    assert.equal((await keyReqPromise).type, 'h264-request-keyframe');

    const h264Hdr = Buffer.alloc(24);
    h264Hdr.write('H264', 0, 'ascii');
    h264Hdr[4] = 1; // keyframe
    h264Hdr[5] = 1; // rotQuarter 90 deg
    h264Hdr.writeUInt16BE(1920, 6);
    h264Hdr.writeUInt16BE(1080, 8);
    h264Hdr.writeUInt16BE(60, 10);
    h264Hdr.writeUInt32BE(100, 12);

    const h264RelayedPromise = new Promise((resolve) => {
      const handler = (data, isBinary) => {
        if (isBinary) {
          h264DesktopWs.removeListener('message', handler);
          resolve(Buffer.from(data));
        }
      };
      h264DesktopWs.on('message', handler);
    });
    h264PhoneWs.send(h264Hdr);
    const h264Relayed = await h264RelayedPromise;
    assert.deepEqual(h264Relayed, h264Hdr);
    assert.equal(server.phoneStatus.transport, 'h264');
    assert.equal(server.phoneStatus.width, 1920);
    assert.equal(server.phoneStatus.height, 1080);

    h264PhoneWs.close();
    h264DesktopWs.close();

    // /download/apk serves APK when present (test via temporary apkPath mock)
    const tmpApk = path.join(tempCerts, 'test.apk');
    fs.writeFileSync(tmpApk, Buffer.from('PKTESTAPK'));
    server.apkPath = tmpApk;
    const apkRes = await httpGet(`http://127.0.0.1:${info.httpPort}/download/apk`);
    assert.equal(apkRes.statusCode, 200);
    assert.equal(apkRes.headers['content-type'], 'application/vnd.android.package-archive');
    assert.equal(apkRes.body.toString('utf8'), 'PKTESTAPK');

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
