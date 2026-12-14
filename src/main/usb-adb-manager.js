'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const APK_PACKAGE = 'com.deniz.odakkalkani.cam';
const APK_ACTIVITY = 'com.deniz.odakkalkani.cam/.MainActivity';

class UsbAdbManager {
  constructor(projectRoot, options = {}) {
    this.projectRoot = projectRoot || path.resolve(__dirname, '..', '..');
    this.bundledAdb =
      options.adbExePath ||
      path.join(this.projectRoot, 'tools', 'platform-tools', 'adb.exe');
  }

  resolveAdbPath() {
    if (fs.existsSync(this.bundledAdb)) {
      return this.bundledAdb;
    }
    return 'adb';
  }

  _execAdb(args, timeoutMs = 15000) {
    const adbPath = this.resolveAdbPath();
    return new Promise((resolve, reject) => {
      execFile(
        adbPath,
        args,
        { timeout: timeoutMs, windowsHide: true },
        (err, stdout, stderr) => {
          if (err) {
            err.stdout = stdout;
            err.stderr = stderr;
            return reject(err);
          }
          resolve({ stdout: String(stdout || ''), stderr: String(stderr || ''), adbPath });
        }
      );
    });
  }

  async getDevices() {
    const adbPath = this.resolveAdbPath();
    try {
      const { stdout } = await this._execAdb(['devices', '-l']);
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('List of devices') && !l.startsWith('*'));

      const devices = [];
      for (const line of lines) {
        const parts = line.split(/\s+/);
        if (parts.length < 2) continue;
        const serial = parts[0];
        const state = parts[1];
        let model = '';
        for (const p of parts.slice(2)) {
          if (p.startsWith('model:')) {
            model = p.slice('model:'.length).replace(/_/g, ' ');
          }
        }
        devices.push({ serial, state, model: model || serial });
      }

      return { adbAvailable: true, adbPath, devices };
    } catch (err) {
      return {
        adbAvailable: fs.existsSync(this.bundledAdb),
        adbPath,
        devices: [],
        error: err.message
      };
    }
  }

  async setupUsbTunnel(serial, httpPort, httpsPort) {
    const baseArgs = serial ? ['-s', serial] : [];
    try {
      await this._execAdb([...baseArgs, 'reverse', `tcp:${httpPort}`, `tcp:${httpPort}`]);
      if (httpsPort) {
        await this._execAdb([...baseArgs, 'reverse', `tcp:${httpsPort}`, `tcp:${httpsPort}`]).catch(
          () => {}
        );
      }
      return {
        ok: true,
        httpPort,
        httpsPort
      };
    } catch (err) {
      return {
        ok: false,
        error: err.stderr?.trim() || err.message
      };
    }
  }

  async openPhoneCamera(serial, url) {
    const baseArgs = serial ? ['-s', serial] : [];
    const quotedUrl = `'${String(url).replace(/'/g, '')}'`;
    try {
      await this._execAdb([
        ...baseArgs,
        'shell',
        'am',
        'start',
        '-a',
        'android.intent.action.VIEW',
        '-p',
        'com.android.chrome',
        '-d',
        quotedUrl
      ]);
      return { ok: true };
    } catch (_) {
      try {
        await this._execAdb([
          ...baseArgs,
          'shell',
          'am',
          'start',
          '-a',
          'android.intent.action.VIEW',
          '-d',
          quotedUrl
        ]);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err.stderr?.trim() || err.message
        };
      }
    }
  }

  async isApkInstalled(serial) {
    const baseArgs = serial ? ['-s', serial] : [];
    try {
      const { stdout } = await this._execAdb(
        [...baseArgs, 'shell', 'pm', 'path', APK_PACKAGE],
        8000
      );
      return stdout.includes('package:');
    } catch (_) {
      return false;
    }
  }

  async installApk(serial, apkPath) {
    if (!apkPath || !fs.existsSync(apkPath)) {
      return {
        ok: false,
        error: 'APK dosyası uygulama paketinde bulunamadı (npm run build:apk).'
      };
    }
    const baseArgs = serial ? ['-s', serial] : [];
    try {
      await this._execAdb([...baseArgs, 'install', '-r', '-g', apkPath], 60000);
      return { ok: true };
    } catch (_) {
      try {
        await this._execAdb([...baseArgs, 'install', '-r', apkPath], 60000);
        return { ok: true };
      } catch (err) {
        const raw = err.stderr?.trim() || err.stdout?.trim() || err.message;
        const msg = /INSTALL_FAILED_USER_RESTRICTED/i.test(raw)
          ? 'Telefon kurulumu engelledi. Xiaomi/Redmi cihazlarda Geliştirici Seçenekleri altından "USB üzerinden yükle" ayarını açın veya GitHub Release / Tarayıcıdan APK indirip kurun.'
          : raw;
        return {
          ok: false,
          error: msg
        };
      }
    }
  }

  async launchApk(serial, wsUrl) {
    const baseArgs = serial ? ['-s', serial] : [];
    const safeUrl = String(wsUrl || '');
    try {
      await this._execAdb([
        ...baseArgs,
        'shell',
        'am',
        'start',
        '-n',
        APK_ACTIVITY,
        '--es',
        'ws_url',
        safeUrl,
        '--ez',
        'autostart',
        'true'
      ]);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err.stderr?.trim() || err.stdout?.trim() || err.message
      };
    }
  }
}

module.exports = { UsbAdbManager, APK_PACKAGE, APK_ACTIVITY };
