'use strict';

const fs = require('fs');
const path = require('path');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  dialog,
  session,
  nativeImage
} = require('electron');

const { AppStore } = require('./store');
const { LanServer } = require('./lan-server');
const { OverlayManager } = require('./overlay-manager');
const { UsbAdbManager } = require('./usb-adb-manager');
const { OllamaManager } = require('./ollama-manager');
const { ScreenAuditor } = require('./screen-auditor');

// Prevent background throttling so camera monitoring continues when minimized or unfocused
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const IS_SMOKE_TEST = process.env.ODAK_SMOKE_TEST === '1';

function getResourcePath(...parts) {
  return app.isPackaged
    ? path.join(process.resourcesPath, ...parts)
    : path.join(PROJECT_ROOT, ...parts);
}

let mainWindow = null;
let splashWindow = null;
let tray = null;
let store = null;
let lanServer = null;
let overlayManager = null;
let usbAdbManager = null;
let ollamaManager = null;
let screenAuditor = null;
let isQuitting = false;
let trayIcons = {};

function loadTrayIcons() {
  trayIcons = {
    idle: nativeImage.createFromPath(getResourcePath('assets', 'tray-idle.png')),
    focus: nativeImage.createFromPath(getResourcePath('assets', 'tray-focus.png')),
    alert: nativeImage.createFromPath(getResourcePath('assets', 'tray-alert.png'))
  };
}

function sendSplashStatus(payload) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.send('splash:status', payload);
  }
}

function createSplashWindow() {
  return new Promise((resolve) => {
    loadTrayIcons();
    splashWindow = new BrowserWindow({
      width: 480,
      height: 340,
      frame: false,
      resizable: false,
      center: true,
      backgroundColor: '#0b0f17',
      icon: trayIcons.idle,
      show: true,
      webPreferences: {
        preload: path.join(PROJECT_ROOT, 'src', 'preload', 'splash-preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    splashWindow.loadFile(path.join(PROJECT_ROOT, 'src', 'renderer', 'splash.html'));
    splashWindow.webContents.once('did-finish-load', () => resolve());
  });
}

function createTray() {
  if (IS_SMOKE_TEST) return;
  loadTrayIcons();
  tray = new Tray(trayIcons.idle);
  tray.setToolTip('OdakKalkanı — Hazır');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'OdakKalkanı Penceresini Göster',
      click: () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Duraklat / Devam Et',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:action', 'toggle-pause');
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Çıkış',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle('lan:getInfo', () => lanServer.getInfo());
  ipcMain.handle('lan:setIp', (_ev, ip) => lanServer.setSelectedIp(ip));
  ipcMain.handle('lan:regeneratePin', () => lanServer.regeneratePin());

  ipcMain.handle('overlay:show', (_ev, payload) => {
    overlayManager.show(payload);
    return true;
  });
  ipcMain.handle('overlay:hide', () => {
    overlayManager.hide();
    return true;
  });
  ipcMain.handle('overlay:setClickThrough', (_ev, enabled) => {
    overlayManager.setClickThrough(enabled);
    return true;
  });

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:save', (_ev, partial) => {
    const saved = store.saveSettings(partial);
    if (typeof saved.overlayClickThrough === 'boolean') {
      overlayManager.setClickThrough(saved.overlayClickThrough);
    }
    return saved;
  });

  ipcMain.handle('history:get', () => store.getHistory());
  ipcMain.handle('history:add', (_ev, entry) => store.addHistoryEntry(entry));
  ipcMain.handle('history:clear', () => store.clearHistory());

  ipcMain.handle('audio:pickFile', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Özel Alarm Sesi Seç',
      properties: ['openFile'],
      filters: [{ name: 'Ses Dosyaları', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'webm'] }]
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('audio:readFile', async (_ev, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase();
    const mimeMap = {
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.m4a': 'audio/mp4',
      '.webm': 'audio/webm'
    };
    const mime = mimeMap[ext] || 'audio/mpeg';
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${b64}`;
  });

  ipcMain.handle('usb:getStatus', async () => {
    const res = await usbAdbManager.getDevices();
    const readyDev = res.devices.find((d) => d.state === 'device');
    const apkPath = getResourcePath('assets', 'apk', 'OdakKalkani-Kamera.apk');
    const apkBundled = fs.existsSync(apkPath);
    let tunnel = null;
    let apkInstalled = false;
    if (readyDev && lanServer?.httpPort) {
      tunnel = await usbAdbManager.setupUsbTunnel(
        readyDev.serial,
        lanServer.httpPort,
        lanServer.httpsPort
      );
      apkInstalled = await usbAdbManager.isApkInstalled(readyDev.serial);
    }
    return {
      ...res,
      tunnel,
      apkBundled,
      apkInstalled,
      usbPhoneUrl: lanServer ? lanServer.getUsbPhoneUrl() : '',
      usbWsUrl: lanServer ? lanServer.getUsbWsUrl() : ''
    };
  });

  ipcMain.handle('usb:setupTunnel', async (_ev, serial) => {
    const tunnel = await usbAdbManager.setupUsbTunnel(
      serial,
      lanServer.httpPort,
      lanServer.httpsPort
    );
    return {
      ...tunnel,
      usbPhoneUrl: lanServer.getUsbPhoneUrl(),
      usbWsUrl: lanServer.getUsbWsUrl()
    };
  });

  ipcMain.handle('usb:openOnPhone', async (_ev, serial) => {
    const tunnel = await usbAdbManager.setupUsbTunnel(
      serial,
      lanServer.httpPort,
      lanServer.httpsPort
    );
    if (!tunnel.ok) return tunnel;
    return usbAdbManager.openPhoneCamera(serial, lanServer.getUsbPhoneUrl());
  });

  ipcMain.handle('usb:installAndLaunchApk', async (_ev, payload = {}) => {
    const serial = typeof payload === 'string' ? payload : payload?.serial;
    const forceInstall = Boolean(typeof payload === 'object' && payload?.forceInstall);
    const tunnel = await usbAdbManager.setupUsbTunnel(
      serial,
      lanServer.httpPort,
      lanServer.httpsPort
    );
    if (!tunnel.ok) return tunnel;

    const apkPath = getResourcePath('assets', 'apk', 'OdakKalkani-Kamera.apk');
    const already = forceInstall ? false : await usbAdbManager.isApkInstalled(serial);
    if (!already) {
      const inst = await usbAdbManager.installApk(serial, apkPath);
      if (!inst.ok) {
        return { ...inst, stage: 'install' };
      }
    }
    const launched = await usbAdbManager.launchApk(serial, lanServer.getUsbWsUrl());
    return {
      ...launched,
      installedNow: !already,
      apkInstalled: true
    };
  });

  ipcMain.handle('usb:launchApk', async (_ev, serial) => {
    const tunnel = await usbAdbManager.setupUsbTunnel(
      serial,
      lanServer.httpPort,
      lanServer.httpsPort
    );
    if (!tunnel.ok) return tunnel;
    return usbAdbManager.launchApk(serial, lanServer.getUsbWsUrl());
  });

  ipcMain.handle('ollama:status', (_ev, baseUrl) => ollamaManager.checkStatus(baseUrl));
  ipcMain.handle('ollama:start', (_ev, baseUrl) => ollamaManager.startService(baseUrl));
  ipcMain.handle('ollama:install', async (_ev, payload = {}) => {
    const baseUrl = payload?.baseUrl || 'http://127.0.0.1:11434';
    const targetModel = payload?.model || 'qwen2.5vl:3b';
    const sendProg = (prog) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ollama:installProgress', prog);
      }
    };

    const installRes = await ollamaManager.installOllama(sendProg);
    if (!installRes.ok) return installRes;

    sendProg({ phase: 'starting', percent: null, message: 'Ollama servisi başlatılıyor...' });
    const status = await ollamaManager.startService(baseUrl);
    if (!status.running) {
      return {
        ok: false,
        error: status.error || 'Ollama kuruldu ancak başlatılamadı.'
      };
    }

    const hasModel = status.models.some(
      (m) => m === targetModel || m.startsWith(`${targetModel}:`)
    );
    if (!hasModel) {
      sendProg({
        phase: 'model',
        percent: 0,
        message: `Vizyon modeli (${targetModel}) indiriliyor...`
      });
      try {
        await ollamaManager.pullModel(baseUrl, targetModel, (prog) => {
          sendProg({
            phase: 'model',
            percent: prog.percent,
            message:
              prog.percent != null
                ? `Model indiriliyor (${targetModel}): %${prog.percent}`
                : `Model indiriliyor: ${prog.status}`
          });
        });
      } catch (err) {
        return {
          ok: false,
          error: `Ollama kuruldu ama model indirilemedi: ${err.message}`
        };
      }
    }

    ollamaManager.warmUp(baseUrl, targetModel).catch(() => {});
    return {
      ok: true,
      status: await ollamaManager.checkStatus(baseUrl)
    };
  });
  ipcMain.handle('ollama:analyze', (_ev, payload) => ollamaManager.analyzeFrame(payload));

  ipcMain.handle('screen:audit', (_ev, payload) => screenAuditor.auditScreen(payload));
  ipcMain.handle('screen:getActiveWindow', () => screenAuditor.getActiveWindow());

  ipcMain.on('tray:updateStatus', (_ev, status) => {
    if (!tray || tray.isDestroyed()) return;
    const state = status?.state || 'IDLE';
    if (state === 'ALERT') {
      tray.setImage(trayIcons.alert);
      tray.setToolTip(`OdakKalkanı — ALARM! ${status.reason || ''}`.slice(0, 120));
    } else if (state === 'MONITORING' || state === 'WARNING') {
      tray.setImage(trayIcons.focus);
      tray.setToolTip('OdakKalkanı — Odaklanıyor');
    } else {
      tray.setImage(trayIcons.idle);
      tray.setToolTip('OdakKalkanı — Hazır');
    }
  });

  ipcMain.on('overlay:actionFromWindow', (_ev, action) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay:action', action);
    }
  });
}

async function createMainWindow(lanInfo) {
  const settings = store.getSettings();
  loadTrayIcons();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: '#0b0f17',
    title: 'OdakKalkanı',
    icon: trayIcons.idle,
    show: false,
    webPreferences: {
      preload: path.join(PROJECT_ROOT, 'src', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  mainWindow.setMenuBarVisibility(false);

  overlayManager = new OverlayManager({
    overlayUrl: lanInfo.overlayUrl,
    preloadPath: path.join(PROJECT_ROOT, 'src', 'preload', 'overlay-preload.js')
  });
  overlayManager.setClickThrough(settings.overlayClickThrough !== false);
  if (!IS_SMOKE_TEST) {
    overlayManager.init();
  }

  const smokeErrors = [];
  mainWindow.webContents.on('console-message', (_ev, level, message) => {
    if (level >= 3) {
      smokeErrors.push(`console.error: ${message}`);
    }
  });
  mainWindow.webContents.on('render-process-gone', (_ev, details) => {
    smokeErrors.push(`render-process-gone: ${details.reason}`);
  });

  mainWindow.on('close', () => {
    if (!isQuitting && !IS_SMOKE_TEST) {
      isQuitting = true;
    }
  });

  if (!IS_SMOKE_TEST) {
    mainWindow.once('ready-to-show', () => {
      if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.close();
        splashWindow = null;
      }
      mainWindow.show();
      mainWindow.focus();
    });
  }

  await mainWindow.loadURL(lanInfo.desktopUrl);

  if (IS_SMOKE_TEST) {
    try {
      const check = await mainWindow.webContents.executeJavaScript(`
        (async () => {
          const hasApi = Boolean(window.odakApi);
          const mediapipe = await import('/vendor/mediapipe/vision_bundle.mjs');
          const logic = await import('/distraction-logic.mjs');
          const lan = await window.odakApi.getLanInfo();
          const modelResp = await fetch('/models/face_landmarker.task', { method: 'HEAD' });
          const poseModelResp = await fetch('/models/pose_landmarker_lite.task', { method: 'HEAD' });
          const activeWin = await window.odakApi.getActiveWindow();
          const screenRes = await window.odakApi.auditScreen({ runVision: false });
          return {
            hasApi,
            hasFilesetResolver: typeof mediapipe.FilesetResolver === 'function',
            hasEvaluator: typeof logic.FocusSessionEvaluator === 'function',
            httpPort: lan.httpPort,
            modelOk: modelResp.ok,
            poseModelOk: poseModelResp.ok,
            activeWinOk: typeof activeWin === 'object' && activeWin !== null,
            screenAuditOk: typeof screenRes === 'object' && screenRes !== null,
            title: document.title
          };
        })()
      `);
      console.log('SMOKE_RESULT:', JSON.stringify(check));
      if (
        smokeErrors.length > 0 ||
        !check.hasApi ||
        !check.hasFilesetResolver ||
        !check.hasEvaluator ||
        !check.modelOk ||
        !check.poseModelOk ||
        !check.activeWinOk ||
        !check.screenAuditOk
      ) {
        console.error('SMOKE_ERRORS:', smokeErrors);
        process.exitCode = 1;
      } else {
        process.exitCode = 0;
      }
    } catch (err) {
      console.error('SMOKE_FAILED:', err);
      process.exitCode = 1;
    } finally {
      isQuitting = true;
      await cleanup();
      app.exit(process.exitCode || 0);
    }
  }
}

async function bootstrapServices(settings) {
  if (!IS_SMOKE_TEST) {
    sendSplashStatus({
      percent: 28,
      message: 'Yerel yapay zeka servisi (Ollama) başlatılıyor...',
      steps: { server: 'done', ollama: 'active', model: '', ui: '' },
      allowSkip: false
    });
  }

  let skipRequested = false;
  let resolveSkip = null;
  const skipPromise = new Promise((r) => {
    resolveSkip = r;
  });
  ipcMain.once('splash:skip', () => {
    skipRequested = true;
    if (resolveSkip) resolveSkip();
  });

  if (!IS_SMOKE_TEST && settings.ollamaEnabled !== false) {
    let ollamaStatus = await ollamaManager.checkStatus(settings.ollamaUrl);

    if (!ollamaStatus.running && !ollamaStatus.installed && !skipRequested) {
      sendSplashStatus({
        percent: 22,
        message: 'Ollama bulunamadı — otomatik indiriliyor...',
        steps: { server: 'done', ollama: 'active', model: '', ui: '' },
        allowSkip: true
      });
      const installRes = await Promise.race([
        ollamaManager.installOllama(
          (prog) => {
            if (skipRequested) return;
            if (prog.phase === 'downloading') {
              const pct = prog.percent != null ? 22 + Math.round(prog.percent * 0.16) : 26;
              sendSplashStatus({
                percent: pct,
                message: prog.message || 'Ollama indiriliyor...',
                steps: { server: 'done', ollama: 'active', model: '', ui: '' },
                allowSkip: true
              });
            } else if (prog.phase === 'installing') {
              sendSplashStatus({
                percent: 40,
                message: prog.message || 'Ollama sessizce kuruluyor...',
                steps: { server: 'done', ollama: 'active', model: '', ui: '' },
                allowSkip: true
              });
            }
          },
          () => skipRequested
        ),
        skipPromise.then(() => ({ ok: false, cancelled: true }))
      ]);

      if (installRes && !installRes.ok && !skipRequested) {
        sendSplashStatus({
          percent: 72,
          message: 'Ollama kurulamadı; dahili MediaPipe AI ile devam ediliyor...',
          steps: { server: 'done', ollama: 'warn', model: 'warn', ui: '' },
          allowSkip: false
        });
      }
    }

    if (!skipRequested && (ollamaStatus.running || ollamaManager.isInstalled())) {
      sendSplashStatus({
        percent: 40,
        message: 'Ollama servisi başlatılıyor...',
        steps: { server: 'done', ollama: 'active', model: '', ui: '' },
        allowSkip: true
      });
      ollamaStatus =
        (await Promise.race([
          ollamaManager.startService(settings.ollamaUrl),
          skipPromise.then(() => ({ running: false }))
        ])) || ollamaStatus;
    }

    if (ollamaStatus.running && !skipRequested) {
      const targetModel = settings.ollamaModel || 'qwen2.5vl:3b';
      const hasModel = ollamaStatus.models.some(
        (m) => m === targetModel || m.startsWith(`${targetModel}:`)
      );

      if (!hasModel && !skipRequested) {
        sendSplashStatus({
          percent: 45,
          message: `Vizyon modeli (${targetModel}) indiriliyor...`,
          steps: { server: 'done', ollama: 'done', model: 'active', ui: '' },
          allowSkip: true
        });
        try {
          await Promise.race([
            ollamaManager.pullModel(settings.ollamaUrl, targetModel, (prog) => {
              if (skipRequested) return;
              const pct = prog.percent != null ? 45 + Math.round(prog.percent * 0.40) : 55;
              sendSplashStatus({
                percent: pct,
                message: `Model indiriliyor (${targetModel}): ${prog.percent != null ? `%${prog.percent}` : prog.status}`,
                steps: { server: 'done', ollama: 'done', model: 'active', ui: '' },
                allowSkip: true
              });
            }),
            skipPromise
          ]);
        } catch (err) {
          sendSplashStatus({
            percent: 82,
            message: `Model indirilemedi (${err.message}); devam ediliyor...`,
            steps: { server: 'done', ollama: 'done', model: 'warn', ui: '' },
            allowSkip: false
          });
        }
      }

      if (!skipRequested) {
        sendSplashStatus({
          percent: 88,
          message: 'GPU modeli hazırlanıyor...',
          steps: { server: 'done', ollama: 'done', model: 'done', ui: '' },
          allowSkip: false
        });
        // Warm up model asynchronously in background so UI appears fast
        ollamaManager.warmUp(settings.ollamaUrl, targetModel).catch(() => {});
      }
    } else if (!ollamaStatus.running) {
      sendSplashStatus({
        percent: 78,
        message: 'Ollama hazır değil; dahili MediaPipe AI ile devam ediliyor...',
        steps: { server: 'done', ollama: 'warn', model: 'warn', ui: '' },
        allowSkip: false
      });
    }
  }

  if (!IS_SMOKE_TEST) {
    sendSplashStatus({
      percent: 95,
      message: 'Ana pencere ve kameralar hazırlanıyor...',
      steps: { server: 'done', ollama: 'done', model: 'done', ui: 'active' },
      allowSkip: false
    });
  }
}

async function cleanup() {
  if (screenAuditor) {
    screenAuditor.dispose();
    screenAuditor = null;
  }
  if (overlayManager) {
    overlayManager.dispose();
    overlayManager = null;
  }
  if (lanServer) {
    await lanServer.stop().catch(() => {});
    lanServer = null;
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
}

app
  .whenReady()
  .then(async () => {
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      if (permission === 'media' || permission === 'mediaKeySystem') {
        return callback(true);
      }
      callback(false);
    });

    const userDataDir = app.getPath('userData');
    store = new AppStore(userDataDir);
    const settings = store.getSettings();

    usbAdbManager = new UsbAdbManager(PROJECT_ROOT, {
      adbExePath: getResourcePath('tools', 'platform-tools', 'adb.exe')
    });
    ollamaManager = new OllamaManager();
    screenAuditor = new ScreenAuditor(ollamaManager);

    if (!IS_SMOKE_TEST) {
      await createSplashWindow();
      sendSplashStatus({
        percent: 15,
        message: 'Yerel sunucu ve kamera köprüsü başlatılıyor...',
        steps: { server: 'active', ollama: '', model: '', ui: '' },
        allowSkip: false
      });
    }

    lanServer = new LanServer({
      projectRoot: PROJECT_ROOT,
      modelsDir: getResourcePath('models'),
      apkPath: getResourcePath('assets', 'apk', 'OdakKalkani-Kamera.apk'),
      mediapipeDir: app.isPackaged
        ? getResourcePath('mediapipe')
        : path.join(PROJECT_ROOT, 'node_modules', '@mediapipe', 'tasks-vision'),
      certsDir: path.join(userDataDir, 'certs'),
      preferredHttpPort: IS_SMOKE_TEST ? 0 : 18443,
      preferredHttpsPort: IS_SMOKE_TEST ? 0 : 8443,
      onPhoneStatusChange: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('phone:status', status);
        }
      }
    });

    const lanInfo = await lanServer.start();
    registerIpcHandlers();
    await bootstrapServices(settings);
    createTray();
    await createMainWindow(lanInfo);
  })
  .catch(async (err) => {
    console.error('Startup failed:', err);
    await cleanup();
    app.exit(1);
  });

app.on('before-quit', async () => {
  if (!isQuitting) {
    isQuitting = true;
  }
  await cleanup();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
