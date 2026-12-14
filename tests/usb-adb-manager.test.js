'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { UsbAdbManager, APK_PACKAGE, APK_ACTIVITY } = require('../src/main/usb-adb-manager');

test('UsbAdbManager exports expected APK identifiers and handles missing APK cleanly', async () => {
  assert.equal(APK_PACKAGE, 'com.deniz.odakkalkani.cam');
  assert.equal(APK_ACTIVITY, 'com.deniz.odakkalkani.cam/.MainActivity');

  const mgr = new UsbAdbManager(path.resolve(__dirname, '..'));
  const missingRes = await mgr.installApk('abc123', path.join(os.tmpdir(), 'nonexistent-odak.apk'));
  assert.equal(missingRes.ok, false);
  assert.match(missingRes.error, /bulunamadı/i);
});

test('UsbAdbManager checks APK installation, installs, and launches APK with ws_url extras', async () => {
  const mgr = new UsbAdbManager(path.resolve(__dirname, '..'));
  const calls = [];
  mgr._execAdb = async (args) => {
    calls.push(args);
    if (args.includes('pm')) {
      return { stdout: `package:/data/app/${APK_PACKAGE}/base.apk\n`, stderr: '' };
    }
    return { stdout: 'Success\n', stderr: '' };
  };

  const installed = await mgr.isApkInstalled('dev-1');
  assert.equal(installed, true);

  const tmpApk = fs.mkdtempSync(path.join(os.tmpdir(), 'odak-apk-test-'));
  const apkFile = path.join(tmpApk, 'OdakKalkani-Kamera.apk');
  fs.writeFileSync(apkFile, 'dummy');
  try {
    const instRes = await mgr.installApk('dev-1', apkFile);
    assert.equal(instRes.ok, true);
    const launchRes = await mgr.launchApk('dev-1', 'ws://127.0.0.1:18443/ws-phone?pin=123456');
    assert.equal(launchRes.ok, true);

    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0], ['-s', 'dev-1', 'shell', 'pm', 'path', APK_PACKAGE]);
    assert.deepEqual(calls[1], ['-s', 'dev-1', 'install', '-r', '-g', apkFile]);
    assert.deepEqual(calls[2], [
      '-s',
      'dev-1',
      'shell',
      'am',
      'start',
      '-n',
      APK_ACTIVITY,
      '--es',
      'ws_url',
      'ws://127.0.0.1:18443/ws-phone?pin=123456',
      '--ez',
      'autostart',
      'true'
    ]);
  } finally {
    fs.rmSync(tmpApk, { recursive: true, force: true });
  }
});
