import {
  DEFAULT_SETTINGS,
  FocusSessionEvaluator,
  SESSION_STATES
} from './distraction-logic.mjs';
import { VisionEngine } from './vision-engine.mjs';
import { AlarmAudioEngine } from './audio-alarm.mjs';

const api = window.odakApi;

// DOM refs
const statusPill = document.getElementById('statusPill');
const timerLabel = document.getElementById('timerLabel');
const timerValue = document.getElementById('timerValue');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stopBtn = document.getElementById('stopBtn');

const stageFrame = document.getElementById('stageFrame');
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas.getContext('2d', { alpha: false });
const cameraPlaceholder = document.getElementById('cameraPlaceholder');
const placeholderText = document.getElementById('placeholderText');
const stageAlertBanner = document.getElementById('stageAlertBanner');
const stageAlertText = document.getElementById('stageAlertText');
const fpsBadge = document.getElementById('fpsBadge');
const modelBadge = document.getElementById('modelBadge');
const focusScoreBadge = document.getElementById('focusScoreBadge');
const gazeHudBadge = document.getElementById('gazeHudBadge');
const screenHudBadge = document.getElementById('screenHudBadge');

const calibrateScreenBtn = document.getElementById('calibrateScreenBtn');
const calibrateBookBtn = document.getElementById('calibrateBookBtn');
const calibrateBtn = document.getElementById('calibrateBtn');
const resetCalibrateBtn = document.getElementById('resetCalibrateBtn');
const showAiOverlayToggle = document.getElementById('showAiOverlayToggle');
const warningMeterWrap = document.getElementById('warningMeterWrap');
const warningMeterLabel = document.getElementById('warningMeterLabel');
const warningMeterPct = document.getElementById('warningMeterPct');
const warningMeterFill = document.getElementById('warningMeterFill');

const webcamVideo = document.getElementById('webcamVideo');
const phoneRtcVideo = document.getElementById('phoneRtcVideo');
const mjpegImg = document.getElementById('mjpegImg');

// Tabs
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// Session & Camera controls
const modeBtns = document.querySelectorAll('.seg-btn');
const timedOptions = document.getElementById('timedOptions');
const presetChips = document.querySelectorAll('.chip-btn');
const customMinutesInput = document.getElementById('customMinutesInput');
const camSrcBtns = document.querySelectorAll('.cam-src-btn');
const srcWebcamBox = document.getElementById('srcWebcamBox');
const srcUsbPhoneBox = document.getElementById('srcUsbPhoneBox');
const srcPhoneBox = document.getElementById('srcPhoneBox');
const srcMjpegBox = document.getElementById('srcMjpegBox');
const webcamSelect = document.getElementById('webcamSelect');
const webcamQualitySelect = document.getElementById('webcamQualitySelect');
const refreshWebcamsBtn = document.getElementById('refreshWebcamsBtn');

// USB Phone controls
const usbPhoneDot = document.getElementById('usbPhoneDot');
const usbDeviceStatusText = document.getElementById('usbDeviceStatusText');
const usbPhoneFpsText = document.getElementById('usbPhoneFpsText');
const usbDeviceSelect = document.getElementById('usbDeviceSelect');
const scanUsbBtn = document.getElementById('scanUsbBtn');
const openApkOnPhoneBtn = document.getElementById('openApkOnPhoneBtn');
const openOnPhoneBtn = document.getElementById('openOnPhoneBtn');
const usbPhoneUrlInput = document.getElementById('usbPhoneUrlInput');
const copyUsbUrlBtn = document.getElementById('copyUsbUrlBtn');

// LAN Phone controls
const lanIpSelect = document.getElementById('lanIpSelect');
const phoneQrImg = document.getElementById('phoneQrImg');
const phonePinCode = document.getElementById('phonePinCode');
const regenPinBtn = document.getElementById('regenPinBtn');
const phoneUrlInput = document.getElementById('phoneUrlInput');
const copyPhoneUrlBtn = document.getElementById('copyPhoneUrlBtn');
const phoneConnDot = document.getElementById('phoneConnDot');
const phoneConnText = document.getElementById('phoneConnText');
const phoneFpsText = document.getElementById('phoneFpsText');
const mjpegUrlInput = document.getElementById('mjpegUrlInput');
const connectMjpegBtn = document.getElementById('connectMjpegBtn');

// Detection & Alarm controls
const phoneModeSelect = document.getElementById('phoneModeSelect');
const postureProfileSelect = document.getElementById('postureProfileSelect');
const catPhone = document.getElementById('catPhone');
const catElectronics = document.getElementById('catElectronics');
const catSnacks = document.getElementById('catSnacks');
const catDrinks = document.getElementById('catDrinks');
const catToys = document.getElementById('catToys');
const drowsinessToggle = document.getElementById('drowsinessToggle');
const gentleNudgeEnabledToggle = document.getElementById('gentleNudgeEnabledToggle');
const nailBitingToggle = document.getElementById('nailBitingToggle');
const postureCheckToggle = document.getElementById('postureCheckToggle');
const testGentleBeepBtn = document.getElementById('testGentleBeepBtn');

const graceSecRange = document.getElementById('graceSecRange');
const graceSecVal = document.getElementById('graceSecVal');
const absenceGraceRange = document.getElementById('absenceGraceRange');
const absenceGraceVal = document.getElementById('absenceGraceVal');
const lookAwayGraceRange = document.getElementById('lookAwayGraceRange');
const lookAwayGraceVal = document.getElementById('lookAwayGraceVal');
const sleepGraceRange = document.getElementById('sleepGraceRange');
const sleepGraceVal = document.getElementById('sleepGraceVal');
const confidenceRange = document.getElementById('confidenceRange');
const confidenceVal = document.getElementById('confidenceVal');

const alarmSoundSelect = document.getElementById('alarmSoundSelect');
const pickAlarmFileBtn = document.getElementById('pickAlarmFileBtn');
const customAlarmPathLabel = document.getElementById('customAlarmPathLabel');
const alarmVolumeRange = document.getElementById('alarmVolumeRange');
const alarmVolumeVal = document.getElementById('alarmVolumeVal');
const overlayClickThroughToggle = document.getElementById('overlayClickThroughToggle');
const testAlarmBtn = document.getElementById('testAlarmBtn');

// Ollama controls
const ollamaDot = document.getElementById('ollamaDot');
const ollamaStatusText = document.getElementById('ollamaStatusText');
const ollamaEnabledToggle = document.getElementById('ollamaEnabledToggle');
const installOllamaBtn = document.getElementById('installOllamaBtn');
const startOllamaBtn = document.getElementById('startOllamaBtn');
const refreshOllamaBtn = document.getElementById('refreshOllamaBtn');
const testOllamaBtn = document.getElementById('testOllamaBtn');
const ollamaModelSelect = document.getElementById('ollamaModelSelect');
const ollamaUrlInput = document.getElementById('ollamaUrlInput');
const ollamaIntervalRange = document.getElementById('ollamaIntervalRange');
const ollamaIntervalVal = document.getElementById('ollamaIntervalVal');
const ollamaLastResult = document.getElementById('ollamaLastResult');

// Screen Auditor controls
const screenAuditDot = document.getElementById('screenAuditDot');
const screenAuditStatusText = document.getElementById('screenAuditStatusText');
const screenMonitorEnabledToggle = document.getElementById('screenMonitorEnabledToggle');
const screenWhitelistInput = document.getElementById('screenWhitelistInput');
const screenIntervalRange = document.getElementById('screenIntervalRange');
const screenIntervalVal = document.getElementById('screenIntervalVal');
const testScreenAuditBtn = document.getElementById('testScreenAuditBtn');
const screenActiveWinText = document.getElementById('screenActiveWinText');
const screenPreviewImg = document.getElementById('screenPreviewImg');

// History & Logs
const statFocused = document.getElementById('statFocused');
const statDistracted = document.getElementById('statDistracted');
const statAlerts = document.getElementById('statAlerts');
const liveLogList = document.getElementById('liveLogList');
const historyList = document.getElementById('historyList');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');

// Engines & State
let settings = { ...DEFAULT_SETTINGS };
const evaluator = new FocusSessionEvaluator(settings);
const vision = new VisionEngine();
const alarm = new AlarmAudioEngine();

let lanInfo = null;
let desktopWs = null;
let webcamStream = null;
let phoneBitmap = null;
let phoneRtcPc = null;
let phoneRtcActive = false;
let pendingRtcIce = [];
let pendingJpegBuffer = null;
let jpegDecoding = false;

// Native APK WebCodecs H.264 decoder state
let phoneH264Decoder = null;
let phoneH264Active = false;
let phoneH264WaitingKey = true;
let phoneH264NeedsReset = false;
let phoneH264Codec = '';
let phoneH264RotQuarter = 0;
const phoneH264RotMap = new Map();
let lastH264KeyReqAt = 0;
let lastH264TsUs = -1;
let usbApkInstalled = false;
const phoneFrameCanvas = document.createElement('canvas');
const phoneFrameCtx = phoneFrameCanvas.getContext('2d', { alpha: false });
const ollamaCanvas = document.createElement('canvas');
const ollamaCtx = ollamaCanvas.getContext('2d', { alpha: false });

let mjpegActive = false;
let fpsFrames = 0;
let lastFpsTick = performance.now();
let lastOverlayActive = false;
let lastOverlayKey = '';
let lastGentleBeepAt = 0;
let lastGentleType = null;
let lastRenderedLogCount = -1;
let isTestingAlarm = false;
let testAlarmTimer = null;

let lastFrameResult = null;
let lastGazeInfo = null;
let lastOllamaCheckAt = 0;
let ollamaInFlight = false;
let lastOllamaTask = 'screen';
let activeOllamaAlert = null;
let activeOllamaAlertAt = 0;
let lastScreenRuleAt = 0;
let lastScreenVisionAt = 0;
let screenAuditInFlight = false;
let activeScreenAlert = null;
let activeScreenAlertAt = 0;
let activeScreenWindowKey = '';
let ollamaRunning = false;

function isPhoneStreamSource() {
  return settings.cameraSource === 'phone' || settings.cameraSource === 'usb-phone';
}

function formatMmSs(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function showPlaceholder(msg) {
  placeholderText.textContent = msg;
  cameraPlaceholder.classList.remove('hidden');
}

function hidePlaceholder() {
  cameraPlaceholder.classList.add('hidden');
}

async function savePartialSettings(partial) {
  settings = await api.saveSettings(partial);
  evaluator.updateSettings(settings);
  alarm.configure({
    soundType: settings.alarmSound,
    volume: settings.alarmVolume
  });
}

function applySettingsToUi() {
  modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === settings.sessionMode));
  timedOptions.classList.toggle('hidden', settings.sessionMode !== 'timed');
  customMinutesInput.value = settings.durationMinutes;
  presetChips.forEach((c) =>
    c.classList.toggle('active', Number(c.dataset.min) === Number(settings.durationMinutes))
  );
  updateIdleTimerDisplay();

  camSrcBtns.forEach((b) => b.classList.toggle('active', b.dataset.src === settings.cameraSource));
  srcWebcamBox.classList.toggle('hidden', settings.cameraSource !== 'webcam');
  srcUsbPhoneBox.classList.toggle('hidden', settings.cameraSource !== 'usb-phone');
  srcPhoneBox.classList.toggle('hidden', settings.cameraSource !== 'phone');
  srcMjpegBox.classList.toggle('hidden', settings.cameraSource !== 'mjpeg');

  webcamQualitySelect.value = settings.webcamQuality || '1080p60';
  mjpegUrlInput.value = settings.mjpegUrl || '';
  phoneModeSelect.value = settings.phoneMode;
  postureProfileSelect.value = settings.postureProfile;
  catPhone.checked = Boolean(settings.categories.phone);
  catElectronics.checked = Boolean(settings.categories.electronics);
  catSnacks.checked = Boolean(settings.categories.snacks);
  catDrinks.checked = Boolean(settings.categories.drinks);
  catToys.checked = Boolean(settings.categories.toysAndOther);
  drowsinessToggle.checked = Boolean(settings.drowsinessEnabled);
  gentleNudgeEnabledToggle.checked = settings.gentleNudgeEnabled !== false;
  nailBitingToggle.checked = settings.nailBitingEnabled !== false;
  postureCheckToggle.checked = settings.postureCheckEnabled !== false;
  nailBitingToggle.disabled = !gentleNudgeEnabledToggle.checked;
  postureCheckToggle.disabled = !gentleNudgeEnabledToggle.checked;

  graceSecRange.value = settings.graceSec;
  graceSecVal.textContent = `${Number(settings.graceSec).toFixed(1)} sn`;
  absenceGraceRange.value = settings.absenceGraceSec;
  absenceGraceVal.textContent = `${Number(settings.absenceGraceSec).toFixed(1)} sn`;
  lookAwayGraceRange.value = settings.lookAwayGraceSec;
  lookAwayGraceVal.textContent = `${Number(settings.lookAwayGraceSec).toFixed(1)} sn`;
  const sleepGrace = Number(settings.sleepGraceSec ?? 6.0);
  sleepGraceRange.value = sleepGrace;
  sleepGraceVal.textContent = `${sleepGrace.toFixed(1)} sn`;
  sleepGraceRange.disabled = !drowsinessToggle.checked;
  confidenceRange.value = settings.confidenceThreshold;
  confidenceVal.textContent = `%${Math.round(Number(settings.confidenceThreshold) * 100)}`;

  alarmSoundSelect.value = settings.alarmSound;
  alarmVolumeRange.value = settings.alarmVolume;
  alarmVolumeVal.textContent = `%${Math.round(Number(settings.alarmVolume) * 100)}`;
  customAlarmPathLabel.textContent = settings.customAlarmPath
    ? `Seçili dosya: ${settings.customAlarmPath}`
    : 'Özel dosya seçilmedi.';
  overlayClickThroughToggle.checked = settings.overlayClickThrough !== false;
  showAiOverlayToggle.checked = settings.showAiOverlay !== false;

  ollamaEnabledToggle.checked = Boolean(settings.ollamaEnabled);
  ollamaUrlInput.value = settings.ollamaUrl || 'http://127.0.0.1:11434';
  const interval = Number(settings.ollamaIntervalSec || 4);
  ollamaIntervalRange.value = interval;
  ollamaIntervalVal.textContent = `${interval} sn`;

  screenMonitorEnabledToggle.checked = settings.screenMonitorEnabled !== false;
  screenWhitelistInput.value = settings.screenWhitelist || '';
  const scrInterval = Number(settings.screenCheckIntervalSec || 7);
  screenIntervalRange.value = scrInterval;
  screenIntervalVal.textContent = `${scrInterval} sn`;
  updateScreenModeStatusText();
  updateGazeTargetButtonsUi();
}

function updateGazeTargetButtonsUi() {
  if (calibrateScreenBtn) {
    const hasScr = Boolean(settings.gazeScreenTarget);
    calibrateScreenBtn.textContent = hasScr ? 'Ekran Kayıtlı ✓' : 'Ekrana Bak (Kaydet)';
    calibrateScreenBtn.classList.toggle('calibrated', hasScr);
  }
  if (calibrateBookBtn) {
    const hasBook = Boolean(settings.gazeBookTarget);
    calibrateBookBtn.textContent = hasBook ? 'Kitap Kayıtlı ✓' : 'Kitaba Bak (Kaydet)';
    calibrateBookBtn.classList.toggle('calibrated', hasBook);
  }
}

function updateGazeHudUi(gazeInfo) {
  if (!gazeHudBadge) return;
  if (!gazeInfo || gazeInfo.target === 'unknown') {
    gazeHudBadge.textContent = 'Bakış: --';
    gazeHudBadge.className = 'hud-chip';
    return;
  }
  const suffix = gazeInfo.calibratedMatch ? ' ✓' : '';
  gazeHudBadge.textContent = `Bakış: ${gazeInfo.labelTr}${suffix}`;
  gazeHudBadge.className = gazeInfo.allowed ? 'hud-chip focus' : 'hud-chip alert';
}

function updateScreenModeStatusText() {
  if (!settings.screenMonitorEnabled) {
    screenAuditDot.className = 'badge-dot';
    screenAuditStatusText.textContent = 'Monitör denetimi kapalı';
    screenHudBadge.textContent = 'Ekran: Kapalı';
    screenHudBadge.className = 'hud-chip';
  } else if (settings.postureProfile === 'desk') {
    screenAuditDot.className = 'badge-dot';
    screenAuditStatusText.textContent = 'Defter / Kitap modunda pasif';
    screenHudBadge.textContent = 'Ekran: Defter Modu';
    screenHudBadge.className = 'hud-chip';
  } else {
    screenAuditDot.className = 'badge-dot connected';
    screenAuditStatusText.textContent = 'Monitör denetimi hazır (Hibrit / Ekran)';
    screenHudBadge.textContent = 'Ekran: Hazır';
    screenHudBadge.className = 'hud-chip focus';
  }
}

function updateIdleTimerDisplay() {
  if (evaluator.state !== SESSION_STATES.IDLE && evaluator.state !== SESSION_STATES.COMPLETED) {
    return;
  }
  if (settings.sessionMode === 'timed') {
    timerLabel.textContent = 'Kalan Süre';
    timerValue.textContent = formatMmSs(Number(settings.durationMinutes || 25) * 60 * 1000);
  } else {
    timerLabel.textContent = 'Geçen Süre';
    timerValue.textContent = '00:00';
  }
}

function renderLanInfo(info) {
  if (!info) return;
  lanInfo = info;
  phoneQrImg.src = info.qrDataUrl;
  phonePinCode.textContent = info.pin;
  phoneUrlInput.value = info.phoneUrl;
  usbPhoneUrlInput.value = info.usbPhoneUrl || '';

  lanIpSelect.innerHTML = '';
  const list = info.interfaces?.length
    ? info.interfaces
    : [{ name: 'Yerel', address: '127.0.0.1' }];
  for (const iface of list) {
    const opt = document.createElement('option');
    opt.value = iface.address;
    opt.textContent = `${iface.address} (${iface.name})`;
    if (iface.address === info.selectedIp) opt.selected = true;
    lanIpSelect.appendChild(opt);
  }
  updatePhoneStatusUi(info.phoneStatus);
}

function updatePhoneStatusUi(status) {
  if (!status) return;
  if (lanInfo) lanInfo.phoneStatus = status;
  if (status.connected) {
    const isRtc = status.transport === 'webrtc';
    const isH264 = status.transport === 'h264';
    const fpsText = isRtc
      ? `${status.fps || 0} FPS (WebRTC)`
      : isH264
        ? `${status.fps || 0} FPS (APK H.264)`
        : `${status.fps || 0} FPS`;
    phoneConnDot.className = 'badge-dot connected';
    phoneConnText.textContent = isRtc
      ? 'Telefon bağlı — WebRTC Donanım Akışı'
      : isH264
        ? 'Telefon bağlı — APK 60 FPS Donanım Akışı'
        : 'Telefon bağlı — Canlı yayın aktif';
    phoneFpsText.textContent = fpsText;

    usbPhoneDot.className = 'badge-dot connected';
    usbPhoneFpsText.textContent = fpsText;

    if (isPhoneStreamSource()) {
      hidePlaceholder();
    }
  } else {
    cleanupPhoneRtc();
    cleanupPhoneH264();
    phoneConnDot.className = 'badge-dot';
    phoneConnText.textContent = 'Telefon bağlantısı bekleniyor';
    phoneFpsText.textContent = '';

    usbPhoneDot.className = 'badge-dot';
    usbPhoneFpsText.textContent = '';

    if (settings.cameraSource === 'phone') {
      showPlaceholder('Telefon bağlantısı bekleniyor. QR kodu okutarak telefon kamerasını başlat.');
    } else if (settings.cameraSource === 'usb-phone') {
      showPlaceholder('USB telefon yayını bekleniyor. "Telefonda Kamerayı Aç" butonuna bas.');
    }
  }
}

async function refreshUsbStatus() {
  usbDeviceStatusText.textContent = 'USB cihaz taranıyor...';
  try {
    const res = await api.getUsbStatus();
    if (res.usbPhoneUrl) {
      usbPhoneUrlInput.value = res.usbPhoneUrl;
    }
    usbDeviceSelect.innerHTML = '';
    const devices = res.devices || [];

    if (!res.adbAvailable) {
      usbDeviceStatusText.textContent = 'ADB aracı bulunamadı (npm run download-adb).';
      openOnPhoneBtn.disabled = true;
      openApkOnPhoneBtn.disabled = true;
      return;
    }

    if (devices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'USB ile bağlı telefon bulunamadı';
      usbDeviceSelect.appendChild(opt);
      usbDeviceStatusText.textContent = 'Telefon bağlı değil veya USB Hata Ayıklama kapalı.';
      openOnPhoneBtn.disabled = true;
      openApkOnPhoneBtn.disabled = true;
      return;
    }

    let hasReady = false;
    for (const dev of devices) {
      const opt = document.createElement('option');
      opt.value = dev.serial;
      const stateLabel =
        dev.state === 'device'
          ? 'Hazır'
          : dev.state === 'unauthorized'
            ? 'Telefonda Onay Bekliyor'
            : dev.state;
      opt.textContent = `${dev.model} (${stateLabel})`;
      if (dev.state === 'device') hasReady = true;
      usbDeviceSelect.appendChild(opt);
    }

    usbApkInstalled = Boolean(res.apkInstalled);
    openApkOnPhoneBtn.textContent = usbApkInstalled
      ? '60 FPS Uygulamasını Aç (APK)'
      : '60 FPS APK Kur ve Aç (1 Tık)';

    if (hasReady && res.tunnel?.ok) {
      usbDeviceStatusText.textContent = usbApkInstalled
        ? 'USB tüneli ve 60 FPS APK hazır'
        : 'USB tüneli kuruldu — APK tek tıkla kurulmaya hazır';
      openOnPhoneBtn.disabled = false;
      openApkOnPhoneBtn.disabled = !res.apkBundled && !usbApkInstalled;
    } else if (hasReady) {
      usbDeviceStatusText.textContent = `Tünel hatası: ${res.tunnel?.error || 'Bilinmiyor'}`;
      openOnPhoneBtn.disabled = false;
      openApkOnPhoneBtn.disabled = false;
    } else {
      usbDeviceStatusText.textContent = 'Telefon ekranında "USB Hata Ayıklamaya İzin Ver" uyarısını onayla.';
      openOnPhoneBtn.disabled = true;
      openApkOnPhoneBtn.disabled = true;
    }
  } catch (err) {
    usbDeviceStatusText.textContent = `USB tarama hatası: ${err.message}`;
  }
}

async function refreshOllamaStatus() {
  try {
    const status = await api.getOllamaStatus(settings.ollamaUrl);
    ollamaModelSelect.innerHTML = '';
    ollamaRunning = Boolean(status.running);

    if (status.running) {
      ollamaDot.className = 'badge-dot connected';
      installOllamaBtn.classList.add('hidden');
      startOllamaBtn.classList.remove('hidden');
      const list = status.visionModels?.length ? status.visionModels : status.models || [];
      ollamaStatusText.textContent =
        list.length > 0
          ? `Ollama Hazır (${list.length} model)`
          : 'Ollama Çalışıyor (Model yüklenmedi)';

      const unique = Array.from(new Set([...list, settings.ollamaModel].filter(Boolean)));
      for (const m of unique) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        if (m === settings.ollamaModel) opt.selected = true;
        ollamaModelSelect.appendChild(opt);
      }
      if (status.visionModels?.length && !status.visionModels.includes(settings.ollamaModel)) {
        settings.ollamaModel = status.visionModels[0];
        ollamaModelSelect.value = settings.ollamaModel;
        await savePartialSettings({ ollamaModel: settings.ollamaModel });
      }
    } else {
      ollamaDot.className = 'badge-dot';
      if (status.installed === false) {
        installOllamaBtn.classList.remove('hidden');
        startOllamaBtn.classList.add('hidden');
        ollamaStatusText.textContent = 'Ollama kurulu değil (Tek tıkla kurabilirsin)';
      } else {
        installOllamaBtn.classList.add('hidden');
        startOllamaBtn.classList.remove('hidden');
        ollamaStatusText.textContent = 'Ollama Kapalı (Başlat butonuna bas)';
      }
      const opt = document.createElement('option');
      opt.value = settings.ollamaModel || 'qwen2.5vl:3b';
      opt.textContent = settings.ollamaModel || 'qwen2.5vl:3b';
      ollamaModelSelect.appendChild(opt);
    }
  } catch (err) {
    ollamaRunning = false;
    ollamaDot.className = 'badge-dot';
    ollamaStatusText.textContent = `Ollama kontrol hatası: ${err.message}`;
  }
}

function getWebcamConstraintCandidates() {
  const quality = settings.webcamQuality || '1080p60';
  const devFilter = settings.selectedWebcamId
    ? { deviceId: { exact: settings.selectedWebcamId } }
    : {};

  if (quality === '720p30') {
    return [{ audio: false, video: { ...devFilter, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } }];
  }
  if (quality === '1080p30') {
    return [
      { audio: false, video: { ...devFilter, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } } },
      { audio: false, video: { ...devFilter, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }
    ];
  }
  return [
    { audio: false, video: { ...devFilter, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { min: 50, ideal: 60, max: 60 } } },
    { audio: false, video: { ...devFilter, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60, max: 60 } } },
    { audio: false, video: { ...devFilter, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { min: 50, ideal: 60, max: 60 } } },
    { audio: false, video: settings.selectedWebcamId ? { deviceId: { exact: settings.selectedWebcamId } } : true }
  ];
}

async function listWebcams() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter((d) => d.kind === 'videoinput');
    webcamSelect.innerHTML = '';
    if (cams.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Kamera bulunamadı';
      webcamSelect.appendChild(opt);
      return;
    }
    cams.forEach((cam, idx) => {
      const opt = document.createElement('option');
      opt.value = cam.deviceId;
      opt.textContent = cam.label || `Kamera ${idx + 1}`;
      if (cam.deviceId === settings.selectedWebcamId) opt.selected = true;
      webcamSelect.appendChild(opt);
    });
  } catch (err) {
    console.warn('Kameralar listelenemedi:', err);
  }
}

function stopCurrentSource() {
  if (webcamStream) {
    for (const track of webcamStream.getTracks()) track.stop();
    webcamStream = null;
  }
  webcamVideo.srcObject = null;
  mjpegActive = false;
  mjpegImg.removeAttribute('src');
}

async function activateCameraSource() {
  stopCurrentSource();
  lastFrameResult = null;

  if (settings.cameraSource === 'webcam') {
    showPlaceholder('Bilgisayar kamerası açılıyor...');
    try {
      let lastCamErr = null;
      for (const constraints of getWebcamConstraintCandidates()) {
        try {
          webcamStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastCamErr = err;
          if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
            throw err;
          }
        }
      }
      if (!webcamStream) {
        throw lastCamErr || new Error('Kamera açılamadı.');
      }
      webcamVideo.srcObject = webcamStream;
      await webcamVideo.play();
      await listWebcams();
      hidePlaceholder();
    } catch (err) {
      showPlaceholder(`Kamera açılamadı: ${err.message}. İzinleri kontrol et veya Telefon Kamerası seç.`);
    }
  } else if (settings.cameraSource === 'usb-phone') {
    await refreshUsbStatus();
    if (lanInfo?.phoneStatus?.connected) {
      hidePlaceholder();
    } else {
      showPlaceholder('USB telefon yayını bekleniyor. Telefonu bağlayıp "Telefonda Kamerayı Aç"a bas.');
    }
  } else if (settings.cameraSource === 'phone') {
    if (lanInfo?.phoneStatus?.connected) {
      hidePlaceholder();
    } else {
      showPlaceholder('Telefon bağlantısı bekleniyor. Telefonundan QR kodu okutarak yayını başlat.');
    }
  } else if (settings.cameraSource === 'mjpeg') {
    const url = (settings.mjpegUrl || '').trim();
    if (!url) {
      showPlaceholder('Yukarıya IP kamera MJPEG adresini gir ve Bağlan butonuna bas.');
      return;
    }
    showPlaceholder('IP kamera akışına bağlanılıyor...');
    mjpegActive = true;
    mjpegImg.onload = () => {
      if (mjpegActive) hidePlaceholder();
    };
    mjpegImg.onerror = () => {
      if (mjpegActive) showPlaceholder('IP kamera akışı alınamadı. Adresi ve aynı ağda olduğunu kontrol et.');
    };
    mjpegImg.src = `/api/mjpeg?url=${encodeURIComponent(url)}`;
  }
}

function cleanupPhoneRtc() {
  phoneRtcActive = false;
  pendingRtcIce = [];
  if (phoneRtcPc) {
    try { phoneRtcPc.ontrack = null; } catch (_) {}
    try { phoneRtcPc.onicecandidate = null; } catch (_) {}
    try { phoneRtcPc.onconnectionstatechange = null; } catch (_) {}
    try { phoneRtcPc.oniceconnectionstatechange = null; } catch (_) {}
    try { phoneRtcPc.close(); } catch (_) {}
    phoneRtcPc = null;
  }
  if (phoneRtcVideo) {
    try { phoneRtcVideo.srcObject = null; } catch (_) {}
  }
}

function cleanupPhoneH264() {
  phoneH264Active = false;
  phoneH264WaitingKey = true;
  phoneH264NeedsReset = false;
  phoneH264Codec = '';
  lastH264TsUs = -1;
  phoneH264RotMap.clear();
  if (phoneH264Decoder) {
    try {
      if (phoneH264Decoder.state !== 'closed') {
        phoneH264Decoder.close();
      }
    } catch (_) {}
    phoneH264Decoder = null;
  }
}

function requestH264Keyframe() {
  const now = performance.now();
  if (now - lastH264KeyReqAt < 1200) return;
  lastH264KeyReqAt = now;
  if (desktopWs && desktopWs.readyState === WebSocket.OPEN) {
    try {
      desktopWs.send(JSON.stringify({ type: 'h264-request-keyframe' }));
    } catch (_) {}
  }
}

function parseAvcCodecFromAnnexB(bytes) {
  for (let i = 0; i <= bytes.length - 7; i++) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) {
      let startLen = 0;
      if (bytes[i + 2] === 1) startLen = 3;
      else if (bytes[i + 2] === 0 && bytes[i + 3] === 1) startLen = 4;
      if (startLen > 0) {
        const nalIdx = i + startLen;
        if (nalIdx + 3 < bytes.length && (bytes[nalIdx] & 0x1f) === 7) {
          const p = bytes[nalIdx + 1].toString(16).padStart(2, '0');
          const c = bytes[nalIdx + 2].toString(16).padStart(2, '0');
          const l = bytes[nalIdx + 3].toString(16).padStart(2, '0');
          return `avc1.${p}${c}${l}`;
        }
      }
    }
  }
  return 'avc1.42001f';
}

function ensurePhoneH264Decoder() {
  if (typeof VideoDecoder !== 'function') return null;
  if (phoneH264Decoder && phoneH264Decoder.state !== 'closed') {
    return phoneH264Decoder;
  }
  phoneH264Codec = '';
  phoneH264WaitingKey = true;
  phoneH264Decoder = new VideoDecoder({
    output: (frame) => {
      try {
        const fw = frame.displayWidth || frame.codedWidth;
        const fh = frame.displayHeight || frame.codedHeight;
        if (fw > 0 && fh > 0) {
          const rq = phoneH264RotMap.has(frame.timestamp)
            ? phoneH264RotMap.get(frame.timestamp)
            : phoneH264RotQuarter;
          phoneH264RotMap.delete(frame.timestamp);
          const outW = rq === 1 || rq === 3 ? fh : fw;
          const outH = rq === 1 || rq === 3 ? fw : fh;
          if (phoneFrameCanvas.width !== outW || phoneFrameCanvas.height !== outH) {
            phoneFrameCanvas.width = outW;
            phoneFrameCanvas.height = outH;
          }
          if (rq === 0) {
            phoneFrameCtx.drawImage(frame, 0, 0, outW, outH);
          } else {
            phoneFrameCtx.save();
            phoneFrameCtx.translate(outW / 2, outH / 2);
            phoneFrameCtx.rotate((rq * Math.PI) / 2);
            phoneFrameCtx.drawImage(frame, -fw / 2, -fh / 2, fw, fh);
            phoneFrameCtx.restore();
          }
          phoneH264Active = true;
          if (isPhoneStreamSource()) hidePlaceholder();
        }
      } finally {
        frame.close();
      }
    },
    error: () => {
      cleanupPhoneH264();
      requestH264Keyframe();
    }
  });
  return phoneH264Decoder;
}

function handleH264Packet(arrayBuf) {
  if (!arrayBuf || arrayBuf.byteLength <= 16) return;
  const view = new DataView(arrayBuf);
  const isKey = (view.getUint8(4) & 1) !== 0;
  phoneH264RotQuarter = view.getUint8(5) & 3;
  const tsMs = view.getUint32(12, false);
  const nalData = new Uint8Array(arrayBuf, 16);

  const dec = ensurePhoneH264Decoder();
  if (!dec) return;

  if (isKey) {
    const codec = parseAvcCodecFromAnnexB(nalData);
    if (phoneH264NeedsReset && dec.state === 'configured') {
      try {
        dec.reset();
      } catch (_) {}
      phoneH264Codec = '';
      phoneH264NeedsReset = false;
    }
    if (dec.state !== 'configured' || phoneH264Codec !== codec) {
      try {
        dec.configure({
          codec,
          hardwareAcceleration: 'prefer-software',
          optimizeForLatency: true
        });
      } catch (_) {
        try {
          dec.configure({ codec, optimizeForLatency: true });
        } catch (cfgErr) {
          console.warn('H.264 decoder configure hatası:', cfgErr);
          return;
        }
      }
      phoneH264Codec = codec;
    }
  } else if (phoneH264WaitingKey || dec.state !== 'configured') {
    requestH264Keyframe();
    return;
  }

  if (dec.decodeQueueSize > 24 && !isKey) {
    phoneH264WaitingKey = true;
    phoneH264NeedsReset = true;
    requestH264Keyframe();
    return;
  }

  let tsUs = tsMs * 1000;
  if (tsUs <= lastH264TsUs) {
    tsUs = lastH264TsUs + 8333;
  }
  lastH264TsUs = tsUs;
  if (phoneH264RotMap.size > 64) {
    const firstKey = phoneH264RotMap.keys().next().value;
    if (firstKey !== undefined) phoneH264RotMap.delete(firstKey);
  }
  phoneH264RotMap.set(tsUs, phoneH264RotQuarter);

  try {
    dec.decode(
      new EncodedVideoChunk({
        type: isKey ? 'key' : 'delta',
        timestamp: tsUs,
        data: nalData
      })
    );
    if (isKey) {
      phoneH264WaitingKey = false;
      phoneH264NeedsReset = false;
    }
  } catch (_) {
    phoneH264WaitingKey = true;
    phoneH264NeedsReset = true;
    requestH264Keyframe();
  }
}

async function decodeLatestJpeg() {
  if (jpegDecoding || !pendingJpegBuffer) return;
  jpegDecoding = true;
  try {
    while (pendingJpegBuffer) {
      const buf = pendingJpegBuffer;
      pendingJpegBuffer = null;
      try {
        const blob = new Blob([buf], { type: 'image/jpeg' });
        const bmp = await createImageBitmap(blob);
        if (phoneBitmap) {
          try { phoneBitmap.close(); } catch (_) {}
        }
        phoneBitmap = bmp;
        if (phoneFrameCanvas.width !== bmp.width || phoneFrameCanvas.height !== bmp.height) {
          phoneFrameCanvas.width = bmp.width;
          phoneFrameCanvas.height = bmp.height;
        }
        phoneFrameCtx.drawImage(bmp, 0, 0);
        if (isPhoneStreamSource()) hidePlaceholder();
      } catch (_) {}
    }
  } finally {
    jpegDecoding = false;
  }
}

async function handlePhoneRtcOffer(sdp) {
  if (typeof RTCPeerConnection !== 'function') return;
  cleanupPhoneRtc();
  const peer = new RTCPeerConnection({ iceServers: [] });
  phoneRtcPc = peer;

  peer.ontrack = (ev) => {
    if (phoneRtcPc !== peer) return;
    const remoteStream = ev.streams?.[0] || new MediaStream([ev.track]);
    phoneRtcVideo.srcObject = remoteStream;
    phoneRtcVideo.play().catch(() => {});
    phoneRtcActive = true;
    if (isPhoneStreamSource()) hidePlaceholder();
  };

  peer.onicecandidate = (ev) => {
    if (phoneRtcPc !== peer) return;
    if (ev.candidate && desktopWs && desktopWs.readyState === WebSocket.OPEN) {
      try {
        desktopWs.send(JSON.stringify({ type: 'rtc-ice', candidate: ev.candidate }));
      } catch (_) {}
    }
  };

  const onState = () => {
    if (phoneRtcPc !== peer) return;
    const st = peer.connectionState || peer.iceConnectionState;
    if (st === 'failed' || st === 'closed') {
      cleanupPhoneRtc();
    }
  };
  peer.onconnectionstatechange = onState;
  peer.oniceconnectionstatechange = onState;

  await peer.setRemoteDescription(new RTCSessionDescription(sdp));
  while (pendingRtcIce.length > 0 && phoneRtcPc === peer) {
    const c = pendingRtcIce.shift();
    await peer.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
  }

  const answer = await peer.createAnswer();
  if (phoneRtcPc !== peer) return;
  await peer.setLocalDescription(answer);
  if (desktopWs && desktopWs.readyState === WebSocket.OPEN) {
    desktopWs.send(JSON.stringify({ type: 'rtc-answer', sdp: peer.localDescription }));
  }
}

function connectDesktopWebSocket(wsUrl) {
  if (desktopWs) {
    try { desktopWs.close(); } catch (_) {}
  }
  desktopWs = new WebSocket(wsUrl);
  desktopWs.binaryType = 'arraybuffer';

  desktopWs.onopen = () => {
    try {
      desktopWs.send(JSON.stringify({ type: 'rtc-request-offer' }));
      desktopWs.send(JSON.stringify({ type: 'h264-request-keyframe' }));
    } catch (_) {}
  };

  desktopWs.onmessage = async (ev) => {
    if (typeof ev.data === 'string') {
      try {
        const msg = JSON.parse(ev.data);
        if (!msg) return;
        if (msg.type === 'phone-status') {
          updatePhoneStatusUi(msg.status);
          if (!msg.status?.connected) {
            cleanupPhoneRtc();
            cleanupPhoneH264();
          }
        } else if (msg.type === 'rtc-offer' && msg.sdp) {
          await handlePhoneRtcOffer(msg.sdp);
        } else if (msg.type === 'rtc-ice' && msg.candidate) {
          if (phoneRtcPc && phoneRtcPc.remoteDescription) {
            await phoneRtcPc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          } else {
            pendingRtcIce.push(msg.candidate);
          }
        }
      } catch (_) {}
      return;
    }

    if (!isPhoneStreamSource()) return;
    if (ev.data instanceof ArrayBuffer && ev.data.byteLength > 16) {
      const hdr = new Uint8Array(ev.data, 0, 4);
      if (hdr[0] === 0x48 && hdr[1] === 0x32 && hdr[2] === 0x36 && hdr[3] === 0x34) {
        handleH264Packet(ev.data);
        return;
      }
    }
    if (phoneRtcActive && phoneRtcVideo.readyState >= 2) return;
    pendingJpegBuffer = ev.data;
    decodeLatestJpeg();
  };

  desktopWs.onclose = () => {
    cleanupPhoneRtc();
    cleanupPhoneH264();
    setTimeout(() => {
      if (lanInfo?.desktopWsUrl) connectDesktopWebSocket(lanInfo.desktopWsUrl);
    }, 1500);
  };
}

function getActiveFrameSource() {
  if (settings.cameraSource === 'webcam') {
    if (webcamVideo.readyState >= 2 && webcamVideo.videoWidth > 0) {
      return { el: webcamVideo, w: webcamVideo.videoWidth, h: webcamVideo.videoHeight, transport: 'webcam' };
    }
  } else if (isPhoneStreamSource()) {
    if (phoneH264Active && phoneFrameCanvas.width > 0 && phoneFrameCanvas.height > 0) {
      return { el: phoneFrameCanvas, w: phoneFrameCanvas.width, h: phoneFrameCanvas.height, transport: 'h264' };
    }
    if (phoneRtcActive && phoneRtcVideo.readyState >= 2 && phoneRtcVideo.videoWidth > 0) {
      return { el: phoneRtcVideo, w: phoneRtcVideo.videoWidth, h: phoneRtcVideo.videoHeight, transport: 'webrtc' };
    }
    if (phoneBitmap && phoneFrameCanvas.width > 0 && phoneFrameCanvas.height > 0) {
      return { el: phoneFrameCanvas, w: phoneFrameCanvas.width, h: phoneFrameCanvas.height, transport: 'jpeg' };
    }
  } else if (settings.cameraSource === 'mjpeg') {
    if (mjpegActive && mjpegImg.complete && mjpegImg.naturalWidth > 0) {
      return { el: mjpegImg, w: mjpegImg.naturalWidth, h: mjpegImg.naturalHeight, transport: 'mjpeg' };
    }
  }
  return null;
}

function syncAlertEffects(active, reason, durationSec, gentleNudge = null) {
  if (isTestingAlarm) return;
  if (active) {
    lastGentleType = null;
    alarm.start();
    stageFrame.classList.add('alerting');
    stageAlertBanner.classList.remove('gentle', 'hidden');
    stageAlertText.textContent = reason || 'DİKKAT DAĞINIKLIĞI!';
    const key = `alert|${reason || ''}|${Math.floor(Number(durationSec || 0))}`;
    if (!lastOverlayActive || key !== lastOverlayKey) {
      api.showOverlay({ active: true, reason, severity: 'alert', durationSec });
      lastOverlayActive = true;
      lastOverlayKey = key;
    }
    return;
  }

  alarm.stop();
  stageFrame.classList.remove('alerting');

  if (gentleNudge && gentleNudge.active) {
    const now = Date.now();
    if (lastGentleType !== gentleNudge.type || now - lastGentleBeepAt >= 4500) {
      alarm.playGentleBeep();
      lastGentleBeepAt = now;
      lastGentleType = gentleNudge.type;
    }
    stageAlertBanner.classList.add('gentle');
    stageAlertBanner.classList.remove('hidden');
    stageAlertText.textContent = gentleNudge.reason || 'Küçük bir hatırlatma';
    const key = `gentle|${gentleNudge.type}|${gentleNudge.reason || ''}`;
    if (!lastOverlayActive || key !== lastOverlayKey) {
      api.showOverlay({
        active: true,
        reason: gentleNudge.reason,
        severity: 'gentle',
        durationSec: 0
      });
      lastOverlayActive = true;
      lastOverlayKey = key;
    }
    return;
  }

  lastGentleType = null;
  stageAlertBanner.classList.remove('gentle');
  stageAlertBanner.classList.add('hidden');
  if (lastOverlayActive) {
    api.hideOverlay();
    lastOverlayActive = false;
    lastOverlayKey = '';
  }
}

function renderLogs(logs) {
  if (logs.length === lastRenderedLogCount) return;
  lastRenderedLogCount = logs.length;
  if (logs.length === 0) {
    liveLogList.innerHTML = '<p class="muted-note">Henüz uyarı kaydı yok.</p>';
    return;
  }
  liveLogList.innerHTML = '';
  for (const item of logs.slice(0, 40)) {
    const div = document.createElement('div');
    div.className = `log-item ${item.type === 'alert' ? 'alert' : 'recovered'}`;
    const timeStr = new Date(item.timestamp).toLocaleTimeString('tr-TR');
    div.innerHTML = `<span>${item.reason}</span><span class="log-time">${timeStr}</span>`;
    liveLogList.appendChild(div);
  }
}

async function renderHistory() {
  const list = await api.getHistory();
  if (!list || list.length === 0) {
    historyList.innerHTML = '<p class="muted-note">Henüz tamamlanmış seans yok.</p>';
    return;
  }
  historyList.innerHTML = '';
  for (const h of list.slice(0, 30)) {
    const div = document.createElement('div');
    div.className = 'history-item';
    const dateStr = new Date(h.endedAt).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    div.innerHTML = `
      <div>
        <strong>Odak: %${h.focusScore ?? 100}</strong> · ${formatMmSs(h.focusedMs || 0)}
        <div class="muted-note">${h.alertCount || 0} uyarı · ${dateStr}</div>
      </div>
      <span class="log-time">${h.mode === 'timed' ? 'Süreli' : 'Süresiz'}</span>
    `;
    historyList.appendChild(div);
  }
}

function updateSessionUi(evalRes) {
  const s = evalRes.summary;
  statFocused.textContent = formatMmSs(s.focusedMs);
  statDistracted.textContent = formatMmSs(s.distractedMs);
  statAlerts.textContent = String(s.alertCount);
  focusScoreBadge.textContent = `Odak: %${s.focusScore}`;

  if (
    evaluator.state === SESSION_STATES.MONITORING ||
    evaluator.state === SESSION_STATES.WARNING ||
    evaluator.state === SESSION_STATES.ALERT
  ) {
    if (s.remainingMs != null) {
      timerLabel.textContent = 'Kalan Süre';
      timerValue.textContent = formatMmSs(s.remainingMs);
    } else {
      timerLabel.textContent = 'Odak Süresi';
      timerValue.textContent = formatMmSs(s.totalActiveMs);
    }
  }

  if (evalRes.state === SESSION_STATES.ALERT) {
    statusPill.textContent = 'ALARM!';
    statusPill.className = 'status-pill alert';
    warningMeterWrap.classList.add('hidden');
  } else if (evalRes.state === SESSION_STATES.WARNING) {
    statusPill.textContent = 'Uyarı';
    statusPill.className = 'status-pill warning';
    warningMeterWrap.classList.remove('hidden');
    warningMeterLabel.textContent = evalRes.reason || 'Dikkat dağınıklığı algılanıyor...';
    const pct = Math.round((evalRes.warningProgress || 0) * 100);
    warningMeterPct.textContent = `${pct}%`;
    warningMeterFill.style.width = `${pct}%`;
  } else if (evalRes.state === SESSION_STATES.MONITORING) {
    statusPill.textContent = 'Odaklanıyor';
    statusPill.className = 'status-pill focus';
    const sleepPctVal = Number(evalRes.sleepProgress || 0);
    if (sleepPctVal >= 0.12) {
      warningMeterWrap.classList.remove('hidden');
      warningMeterLabel.textContent = 'Uyuma pozisyonu algılandı — uyan!';
      const pct = Math.round(sleepPctVal * 100);
      warningMeterPct.textContent = `${pct}%`;
      warningMeterFill.style.width = `${pct}%`;
    } else {
      warningMeterWrap.classList.add('hidden');
    }
  } else if (evalRes.state === SESSION_STATES.PAUSED) {
    statusPill.textContent = 'Duraklatıldı';
    statusPill.className = 'status-pill warning';
    warningMeterWrap.classList.add('hidden');
  } else {
    statusPill.textContent = 'Hazır';
    statusPill.className = 'status-pill idle';
    warningMeterWrap.classList.add('hidden');
  }

  api.updateTrayStatus({ state: evalRes.state, reason: evalRes.reason });
  renderLogs(s.logs);
}

async function finishSession(completedNaturally = false) {
  activeOllamaAlert = null;
  activeOllamaAlertAt = 0;
  activeScreenAlert = null;
  activeScreenAlertAt = 0;
  activeScreenWindowKey = '';
  const summary = evaluator.stop(Date.now());
  syncAlertEffects(false);
  startBtn.disabled = false;
  pauseBtn.disabled = true;
  pauseBtn.textContent = 'Duraklat';
  stopBtn.disabled = true;
  statusPill.textContent = completedNaturally ? 'Tamamlandı' : 'Hazır';
  statusPill.className = 'status-pill focus';
  api.updateTrayStatus({ state: 'IDLE' });

  if (summary.totalActiveMs >= 5000) {
    await api.addHistoryEntry({
      mode: settings.sessionMode,
      focusedMs: summary.focusedMs,
      distractedMs: summary.distractedMs,
      focusScore: summary.focusScore,
      alertCount: summary.alertCount
    });
    await renderHistory();
  }

  if (completedNaturally) {
    alarm.playCompletionChime();
  }
}

function captureSnapshotBase64(src) {
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(src.w, src.h));
  const tw = Math.max(64, Math.round(src.w * scale));
  const th = Math.max(64, Math.round(src.h * scale));
  if (ollamaCanvas.width !== tw || ollamaCanvas.height !== th) {
    ollamaCanvas.width = tw;
    ollamaCanvas.height = th;
  }
  ollamaCtx.drawImage(src.el, 0, 0, tw, th);
  const dataUrl = ollamaCanvas.toDataURL('image/jpeg', 0.8);
  return dataUrl.split(',')[1];
}

async function runOllamaSnapshot(src) {
  if (ollamaInFlight || !src) return null;
  ollamaInFlight = true;
  try {
    const b64 = captureSnapshotBase64(src);
    const res = await api.analyzeWithOllama({
      baseUrl: settings.ollamaUrl,
      model: settings.ollamaModel,
      imageBase64: b64
    });
    const timeStr = new Date().toLocaleTimeString('tr-TR');
    if (res && res.distracted) {
      if (res.category === 'sleep') {
        if (!settings.drowsinessEnabled) {
          ollamaLastResult.textContent = `[${timeStr}] Odaklanıyor (uyuma sensörü kapalı)`;
          activeOllamaAlert = null;
          activeOllamaAlertAt = 0;
        } else {
          const reason = res.reason || 'Uyuma pozisyonu algılandı, uyan!';
          ollamaLastResult.textContent = `[${timeStr}] Uyuma Sensörü: ${reason}`;
          activeOllamaAlert = {
            active: true,
            category: 'sleep',
            reason: `UYUMA TESPİT EDİLDİ! ${reason}`
          };
          activeOllamaAlertAt = Date.now();
        }
      } else {
        const itemText = res.item && res.item !== 'yok' && res.item !== 'none' ? ` (${res.item})` : '';
        const reason = res.reason || `${res.item || 'Ders dışı aktivite'} algılandı`;
        ollamaLastResult.textContent = `[${timeStr}] Dikkat dağınıklığı${itemText}: ${reason}`;
        activeOllamaAlert = {
          active: true,
          reason: `YAPAY ZEKA UYARISI${itemText.toUpperCase()}: ${reason}`
        };
        activeOllamaAlertAt = Date.now();
      }
    } else {
      ollamaLastResult.textContent = `[${timeStr}] Odaklanıyor (${res?.reason || 'normal'})`;
      activeOllamaAlert = null;
      activeOllamaAlertAt = 0;
    }
    return res;
  } catch (err) {
    ollamaLastResult.textContent = `Ollama hatası: ${err.message}`;
    activeOllamaAlert = null;
    activeOllamaAlertAt = 0;
    return null;
  } finally {
    ollamaInFlight = false;
  }
}

function expireStaleAiAlerts(now = Date.now()) {
  if (activeOllamaAlert && now - activeOllamaAlertAt > 6000) {
    activeOllamaAlert = null;
    activeOllamaAlertAt = 0;
  }
  if (activeScreenAlert && now - activeScreenAlertAt > 8000) {
    activeScreenAlert = null;
    activeScreenAlertAt = 0;
  }
}

async function runScreenAudit(runVision, forceCapture = false) {
  if (screenAuditInFlight) return null;
  if (runVision && ollamaInFlight) return null;
  screenAuditInFlight = true;
  if (runVision) ollamaInFlight = true;
  try {
    const res = await api.auditScreen({
      baseUrl: settings.ollamaUrl,
      model: settings.ollamaModel,
      whitelist: settings.screenWhitelist,
      useOllama: Boolean(settings.ollamaEnabled),
      runVision,
      forceCapture
    });
    const timeStr = new Date().toLocaleTimeString('tr-TR');
    const winLabel = res.windowTitle || res.processName || 'Masaüstü';
    const winKey = `${res.processName || ''}|${res.windowTitle || ''}`;
    const windowChanged = Boolean(activeScreenWindowKey && winKey !== activeScreenWindowKey);
    activeScreenWindowKey = winKey;
    screenActiveWinText.textContent = `[${timeStr}] Pencere: ${winLabel}`;

    if (res.thumbnailDataUrl) {
      screenPreviewImg.src = res.thumbnailDataUrl;
      screenPreviewImg.classList.remove('hidden');
    }

    if (res.distracted) {
      screenAuditDot.className = 'badge-dot';
      screenAuditStatusText.textContent = res.reason;
      screenHudBadge.textContent = 'Ekran: İHLAL!';
      screenHudBadge.className = 'hud-chip alert';
      activeScreenAlert = {
        active: true,
        reason: res.reason,
        category: res.category
      };
      activeScreenAlertAt = Date.now();
    } else if (runVision || res.usedVision || res.ruleStatus === 'on_task' || windowChanged) {
      screenAuditDot.className = 'badge-dot connected';
      screenAuditStatusText.textContent = `Monitör Odaklı (${res.reason || 'Ders'})`;
      screenHudBadge.textContent = `Ekran: Odaklı`;
      screenHudBadge.className = 'hud-chip focus';
      activeScreenAlert = null;
      activeScreenAlertAt = 0;
      if (windowChanged && res.ruleStatus === 'needs_vision') {
        lastScreenVisionAt = 0; // Promptly audit new ambiguous window
      }
    }
    return res;
  } catch (err) {
    screenActiveWinText.textContent = `Ekran denetim hatası: ${err.message}`;
    return null;
  } finally {
    screenAuditInFlight = false;
    if (runVision) ollamaInFlight = false;
  }
}

function runScheduledAiChecks(src) {
  const now = Date.now();
  const isScreenProfile =
    settings.postureProfile === 'hybrid' || settings.postureProfile === 'screen';
  const screenActive = Boolean(settings.screenMonitorEnabled && isScreenProfile);

  if (!screenActive) {
    activeScreenAlert = null;
    activeScreenAlertAt = 0;
  } else if (now - lastScreenRuleAt >= 1500) {
    lastScreenRuleAt = now;
    runScreenAudit(false, false);
  }

  if (!settings.ollamaEnabled || !ollamaRunning || ollamaInFlight) return;

  const hasHands = Boolean(lastFrameResult?.handBoxes && lastFrameResult.handBoxes.length > 0);
  const camBaseMs = Math.max(3, Number(settings.ollamaIntervalSec || 4)) * 1000;
  const camIntervalMs = activeOllamaAlert
    ? 1200
    : hasHands
      ? Math.min(2000, camBaseMs)
      : camBaseMs;
  const cameraDue = Boolean(src) && now - lastOllamaCheckAt >= camIntervalMs;

  const screenIntervalMs = activeScreenAlert
    ? 2500
    : Math.max(4, Number(settings.screenCheckIntervalSec || 7)) * 1000;
  const screenDue = screenActive && now - lastScreenVisionAt >= screenIntervalMs;

  if (activeOllamaAlert && cameraDue) {
    lastOllamaCheckAt = now;
    lastOllamaTask = 'camera';
    runOllamaSnapshot(src);
  } else if (activeScreenAlert && screenDue) {
    lastScreenVisionAt = now;
    lastScreenRuleAt = now;
    lastOllamaTask = 'screen';
    runScreenAudit(true, false);
  } else if (cameraDue && screenDue) {
    if (lastOllamaTask === 'camera') {
      lastScreenVisionAt = now;
      lastScreenRuleAt = now;
      lastOllamaTask = 'screen';
      runScreenAudit(true, false);
    } else {
      lastOllamaCheckAt = now;
      lastOllamaTask = 'camera';
      runOllamaSnapshot(src);
    }
  } else if (screenDue) {
    lastScreenVisionAt = now;
    lastScreenRuleAt = now;
    lastOllamaTask = 'screen';
    runScreenAudit(true, false);
  } else if (cameraDue) {
    lastOllamaCheckAt = now;
    lastOllamaTask = 'camera';
    runOllamaSnapshot(src);
  }
}

// Smooth 60 FPS preview rendering loop (when window is visible)
function renderPreviewLoop() {
  const src = getActiveFrameSource();
  if (src) {
    if (previewCanvas.width !== src.w || previewCanvas.height !== src.h) {
      previewCanvas.width = src.w;
      previewCanvas.height = src.h;
    }
    previewCtx.drawImage(src.el, 0, 0, src.w, src.h);

    if (lastFrameResult && settings.showAiOverlay !== false) {
      vision.drawOverlays(
        previewCtx,
        src.w,
        src.h,
        lastFrameResult,
        evaluator.state === SESSION_STATES.ALERT,
        settings.categories,
        settings.postureProfile,
        lastGazeInfo
      );
    }

    fpsFrames += 1;
    const now = performance.now();
    if (now - lastFpsTick >= 1000) {
      const rtcTag =
        src.transport === 'h264'
          ? ' · APK H.264'
          : src.transport === 'webrtc'
            ? ' · WebRTC'
            : '';
      fpsBadge.textContent = `${fpsFrames} FPS (${src.w}x${src.h}${rtcTag})`;
      fpsFrames = 0;
      lastFpsTick = now;
    }
  }
  requestAnimationFrame(renderPreviewLoop);
}

// Background-safe AI detection loop (yield-sliced so preview runs smoothly at 60 FPS)
async function runDetectionTick() {
  const sessionActive =
    evaluator.state === SESSION_STATES.MONITORING ||
    evaluator.state === SESSION_STATES.WARNING ||
    evaluator.state === SESSION_STATES.ALERT;

  expireStaleAiAlerts(Date.now());

  const src = getActiveFrameSource();
  if (src) {
    try {
      let frameResult = null;
      if (vision.ready) {
        frameResult = await vision.analyzeFrameAsync(src.el, src.w, src.h);
        lastFrameResult = frameResult;
      }

      if (sessionActive) {
        runScheduledAiChecks(src);
        const observation = frameResult
          ? {
              ...frameResult,
              externalAiAlert: activeOllamaAlert,
              screenAlert: activeScreenAlert
            }
          : {
              nowMs: Date.now(),
              objects: [],
              handBoxes: [],
              facePresent: true,
              externalAiAlert: activeOllamaAlert,
              screenAlert: activeScreenAlert
            };
        const evalRes = evaluator.evaluateFrame(observation);
        lastGazeInfo = evalRes.gaze || null;
        updateGazeHudUi(lastGazeInfo);
        if (evalRes.sessionCompleted) {
          finishSession(true);
        } else {
          updateSessionUi(evalRes);
          syncAlertEffects(
            evalRes.activeAlert,
            evalRes.reason,
            evalRes.distractionDurationSec,
            evalRes.gentleNudge
          );
        }
      } else if (frameResult) {
        if (frameResult.facePresent && frameResult.headPose) {
          evaluator.lastValidPose = frameResult.headPose;
        }
        if (frameResult.facePresent && frameResult.blendshapes) {
          evaluator.lastValidBlendshapes = frameResult.blendshapes;
        }
        if (frameResult.facePresent && frameResult.faceMetrics) {
          evaluator.lastValidFaceMetrics = frameResult.faceMetrics;
        }
        if (frameResult.poseMetrics) {
          evaluator.lastValidPoseMetrics = frameResult.poseMetrics;
        }
        lastGazeInfo = evaluator.classifyCurrentGaze(frameResult);
        updateGazeHudUi(lastGazeInfo);
      }
    } catch (err) {
      console.warn('Kare işleme hatası:', err);
    }
  } else if (sessionActive) {
    runScheduledAiChecks(null);
    const evalRes = evaluator.evaluateFrame({
      nowMs: Date.now(),
      objects: [],
      handBoxes: [],
      facePresent: true,
      externalAiAlert: activeOllamaAlert,
      screenAlert: activeScreenAlert
    });
    if (evalRes.sessionCompleted) {
      finishSession(true);
    } else {
      updateSessionUi(evalRes);
      syncAlertEffects(
        evalRes.activeAlert,
        evalRes.reason,
        evalRes.distractionDurationSec,
        evalRes.gentleNudge
      );
    }
  }

  setTimeout(runDetectionTick, 130);
}

function bindEvents() {
  // Tabs
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabBtns.forEach((b) => b.classList.remove('active'));
      tabContents.forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });

  // Session start/pause/stop
  startBtn.addEventListener('click', () => {
    activeOllamaAlert = null;
    activeScreenAlert = null;
    lastOllamaCheckAt = 0;
    lastScreenRuleAt = 0;
    lastScreenVisionAt = 0;
    evaluator.updateSettings(settings);
    evaluator.start(Date.now());
    if (settings.ollamaEnabled && !ollamaRunning) {
      refreshOllamaStatus().catch(() => {});
    }
    if (
      !evaluator.hasCalibration &&
      !evaluator.screenTarget &&
      !evaluator.bookTarget &&
      lastFrameResult?.facePresent &&
      lastFrameResult?.headPose &&
      (lastFrameResult.faceSource === 'pose_profile' ||
        Math.abs(lastFrameResult.headPose.yaw) >= 30)
    ) {
      evaluator.calibrate(
        lastFrameResult.headPose,
        lastFrameResult.faceMetrics,
        lastFrameResult.poseMetrics || evaluator.lastValidPoseMetrics
      );
      calibrateBtn.textContent = 'Yan Profil Otomatik Kalibre Edildi ✓';
      setTimeout(() => {
        calibrateBtn.textContent = 'Mevcut Duruşumu Normal Say';
      }, 2200);
    }
    lastRenderedLogCount = -1;
    startBtn.disabled = true;
    pauseBtn.disabled = false;
    pauseBtn.textContent = 'Duraklat';
    stopBtn.disabled = false;
    updateSessionUi({
      state: evaluator.state,
      reason: null,
      warningProgress: 0,
      summary: evaluator.getSummary(Date.now())
    });
  });

  pauseBtn.addEventListener('click', () => {
    if (evaluator.state === SESSION_STATES.PAUSED) {
      evaluator.resume(Date.now());
      pauseBtn.textContent = 'Duraklat';
    } else {
      activeOllamaAlert = null;
      activeScreenAlert = null;
      evaluator.pause(Date.now());
      syncAlertEffects(false);
      pauseBtn.textContent = 'Devam Et';
    }
    updateSessionUi({
      state: evaluator.state,
      reason: null,
      warningProgress: 0,
      summary: evaluator.getSummary(Date.now())
    });
  });

  stopBtn.addEventListener('click', () => finishSession(false));

  // Calibration
  calibrateScreenBtn.addEventListener('click', async () => {
    const pose = lastFrameResult?.headPose || evaluator.lastValidPose;
    const bs = lastFrameResult?.blendshapes || evaluator.lastValidBlendshapes;
    const saved = evaluator.calibrateTarget('screen', pose, bs);
    if (saved) {
      await savePartialSettings({ gazeScreenTarget: saved });
      updateGazeTargetButtonsUi();
      calibrateScreenBtn.textContent = 'Ekran Açısı Kaydedildi ✓';
    } else {
      calibrateScreenBtn.textContent = 'Yüz Algılanamadı!';
    }
    setTimeout(updateGazeTargetButtonsUi, 1800);
  });

  calibrateBookBtn.addEventListener('click', async () => {
    const pose = lastFrameResult?.headPose || evaluator.lastValidPose;
    const bs = lastFrameResult?.blendshapes || evaluator.lastValidBlendshapes;
    const saved = evaluator.calibrateTarget('book', pose, bs);
    if (saved) {
      await savePartialSettings({ gazeBookTarget: saved });
      updateGazeTargetButtonsUi();
      calibrateBookBtn.textContent = 'Kitap Açısı Kaydedildi ✓';
    } else {
      calibrateBookBtn.textContent = 'Yüz Algılanamadı!';
    }
    setTimeout(updateGazeTargetButtonsUi, 1800);
  });

  calibrateBtn.addEventListener('click', () => {
    const ok = evaluator.calibrate(
      lastFrameResult?.headPose || evaluator.lastValidPose,
      lastFrameResult?.faceMetrics || evaluator.lastValidFaceMetrics,
      lastFrameResult?.poseMetrics || evaluator.lastValidPoseMetrics
    );
    calibrateBtn.textContent = ok ? 'Duruş Kalibre Edildi ✓' : 'Yüz Algılanamadı!';
    setTimeout(() => {
      calibrateBtn.textContent = 'Mevcut Duruşumu Normal Say';
    }, 1800);
  });

  resetCalibrateBtn.addEventListener('click', async () => {
    evaluator.resetCalibration();
    await savePartialSettings({ gazeScreenTarget: null, gazeBookTarget: null });
    updateGazeTargetButtonsUi();
    resetCalibrateBtn.textContent = 'Sıfırlandı ✓';
    setTimeout(() => {
      resetCalibrateBtn.textContent = 'Kalibrasyonu Sıfırla';
    }, 1400);
  });

  showAiOverlayToggle.addEventListener('change', () => {
    savePartialSettings({ showAiOverlay: showAiOverlayToggle.checked });
  });

  // Session mode & duration
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      await savePartialSettings({ sessionMode: btn.dataset.mode });
      applySettingsToUi();
    });
  });

  presetChips.forEach((chip) => {
    chip.addEventListener('click', async () => {
      const mins = Number(chip.dataset.min);
      await savePartialSettings({ durationMinutes: mins, sessionMode: 'timed' });
      applySettingsToUi();
    });
  });

  customMinutesInput.addEventListener('change', async () => {
    const mins = Math.max(1, Math.min(480, Number(customMinutesInput.value) || 25));
    await savePartialSettings({ durationMinutes: mins });
    applySettingsToUi();
  });

  // Camera source switch
  camSrcBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      await savePartialSettings({ cameraSource: btn.dataset.src });
      applySettingsToUi();
      await activateCameraSource();
    });
  });

  webcamSelect.addEventListener('change', async () => {
    await savePartialSettings({ selectedWebcamId: webcamSelect.value });
    if (settings.cameraSource === 'webcam') {
      await activateCameraSource();
    }
  });

  webcamQualitySelect.addEventListener('change', async () => {
    await savePartialSettings({ webcamQuality: webcamQualitySelect.value });
    if (settings.cameraSource === 'webcam') {
      await activateCameraSource();
    }
  });

  refreshWebcamsBtn.addEventListener('click', listWebcams);

  // USB Phone events
  scanUsbBtn.addEventListener('click', refreshUsbStatus);

  openApkOnPhoneBtn.addEventListener('click', async () => {
    openApkOnPhoneBtn.disabled = true;
    const prevLabel = openApkOnPhoneBtn.textContent;
    openApkOnPhoneBtn.textContent = usbApkInstalled
      ? 'Uygulama Açılıyor...'
      : 'APK Kuruluyor (Telefonda Onayla)...';
    usbDeviceStatusText.textContent = usbApkInstalled
      ? 'OdakKalkanı Kamera uygulaması açılıyor...'
      : 'OdakKalkani-Kamera.apk yükleniyor (ilk seferde telefondan onay gerekebilir)...';
    const serial = usbDeviceSelect.value || undefined;
    try {
      const res = await api.installAndLaunchUsbApk(serial);
      if (res.ok) {
        usbApkInstalled = true;
        openApkOnPhoneBtn.textContent = '60 FPS Uygulamasını Aç (APK)';
        usbDeviceStatusText.textContent =
          '60 FPS Kamera uygulaması açıldı — yayın otomatik bağlanacak!';
      } else {
        openApkOnPhoneBtn.textContent = prevLabel;
        usbDeviceStatusText.textContent = `APK Hatası: ${res.error}`;
      }
    } catch (err) {
      openApkOnPhoneBtn.textContent = prevLabel;
      usbDeviceStatusText.textContent = `APK Hatası: ${err.message}`;
    } finally {
      openApkOnPhoneBtn.disabled = false;
    }
  });

  openOnPhoneBtn.addEventListener('click', async () => {
    openOnPhoneBtn.disabled = true;
    const serial = usbDeviceSelect.value || undefined;
    const res = await api.openUsbPhoneCamera(serial);
    if (res.ok) {
      usbDeviceStatusText.textContent = 'Telefon tarayıcısı açıldı — Kamerayı Başlat butonuna dokun!';
    } else {
      usbDeviceStatusText.textContent = `Açılamadı: ${res.error}`;
    }
    openOnPhoneBtn.disabled = false;
  });

  copyUsbUrlBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(usbPhoneUrlInput.value);
      copyUsbUrlBtn.textContent = 'Kopyalandı!';
      setTimeout(() => {
        copyUsbUrlBtn.textContent = 'Kopyala';
      }, 1500);
    } catch (_) {}
  });

  // LAN Phone events
  lanIpSelect.addEventListener('change', async () => {
    const info = await api.setLanIp(lanIpSelect.value);
    renderLanInfo(info);
  });

  regenPinBtn.addEventListener('click', async () => {
    const info = await api.regeneratePin();
    renderLanInfo(info);
  });

  copyPhoneUrlBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(phoneUrlInput.value);
      copyPhoneUrlBtn.textContent = 'Kopyalandı!';
      setTimeout(() => {
        copyPhoneUrlBtn.textContent = 'Kopyala';
      }, 1500);
    } catch (_) {}
  });

  connectMjpegBtn.addEventListener('click', async () => {
    await savePartialSettings({
      cameraSource: 'mjpeg',
      mjpegUrl: mjpegUrlInput.value.trim()
    });
    applySettingsToUi();
    await activateCameraSource();
  });

  // Detection & alarm settings
  phoneModeSelect.addEventListener('change', () =>
    savePartialSettings({ phoneMode: phoneModeSelect.value })
  );
  postureProfileSelect.addEventListener('change', async () => {
    await savePartialSettings({ postureProfile: postureProfileSelect.value });
    updateScreenModeStatusText();
  });

  const syncCategories = () =>
    savePartialSettings({
      categories: {
        phone: catPhone.checked,
        electronics: catElectronics.checked,
        snacks: catSnacks.checked,
        drinks: catDrinks.checked,
        toysAndOther: catToys.checked
      }
    });
  [catPhone, catElectronics, catSnacks, catDrinks, catToys].forEach((el) =>
    el.addEventListener('change', syncCategories)
  );

  drowsinessToggle.addEventListener('change', () => {
    const enabled = drowsinessToggle.checked;
    sleepGraceRange.disabled = !enabled;
    if (!enabled && activeOllamaAlert?.category === 'sleep') {
      activeOllamaAlert = null;
      activeOllamaAlertAt = 0;
    }
    savePartialSettings({ drowsinessEnabled: enabled });
  });

  gentleNudgeEnabledToggle.addEventListener('change', async () => {
    await savePartialSettings({ gentleNudgeEnabled: gentleNudgeEnabledToggle.checked });
    applySettingsToUi();
  });

  nailBitingToggle.addEventListener('change', () =>
    savePartialSettings({ nailBitingEnabled: nailBitingToggle.checked })
  );

  postureCheckToggle.addEventListener('change', () =>
    savePartialSettings({ postureCheckEnabled: postureCheckToggle.checked })
  );

  testGentleBeepBtn.addEventListener('click', () => {
    alarm.configure({ volume: settings.alarmVolume });
    alarm.playGentleBeep();
  });

  graceSecRange.addEventListener('input', () => {
    graceSecVal.textContent = `${Number(graceSecRange.value).toFixed(1)} sn`;
  });
  graceSecRange.addEventListener('change', () =>
    savePartialSettings({ graceSec: Number(graceSecRange.value) })
  );

  absenceGraceRange.addEventListener('input', () => {
    absenceGraceVal.textContent = `${Number(absenceGraceRange.value).toFixed(1)} sn`;
  });
  absenceGraceRange.addEventListener('change', () =>
    savePartialSettings({ absenceGraceSec: Number(absenceGraceRange.value) })
  );

  lookAwayGraceRange.addEventListener('input', () => {
    lookAwayGraceVal.textContent = `${Number(lookAwayGraceRange.value).toFixed(1)} sn`;
  });
  lookAwayGraceRange.addEventListener('change', () =>
    savePartialSettings({ lookAwayGraceSec: Number(lookAwayGraceRange.value) })
  );

  sleepGraceRange.addEventListener('input', () => {
    sleepGraceVal.textContent = `${Number(sleepGraceRange.value).toFixed(1)} sn`;
  });
  sleepGraceRange.addEventListener('change', () =>
    savePartialSettings({ sleepGraceSec: Number(sleepGraceRange.value) })
  );

  confidenceRange.addEventListener('input', () => {
    confidenceVal.textContent = `%${Math.round(Number(confidenceRange.value) * 100)}`;
  });
  confidenceRange.addEventListener('change', () =>
    savePartialSettings({ confidenceThreshold: Number(confidenceRange.value) })
  );

  alarmSoundSelect.addEventListener('change', () =>
    savePartialSettings({ alarmSound: alarmSoundSelect.value })
  );

  pickAlarmFileBtn.addEventListener('click', async () => {
    const filePath = await api.pickAlarmAudio();
    if (!filePath) return;
    const dataUrl = await api.readAlarmAudio(filePath);
    if (dataUrl) {
      alarm.configure({ customDataUrl: dataUrl });
    }
    await savePartialSettings({ customAlarmPath: filePath, alarmSound: 'custom' });
    applySettingsToUi();
  });

  alarmVolumeRange.addEventListener('input', () => {
    const vol = Number(alarmVolumeRange.value);
    alarmVolumeVal.textContent = `%${Math.round(vol * 100)}`;
    alarm.configure({ volume: vol });
  });
  alarmVolumeRange.addEventListener('change', () =>
    savePartialSettings({ alarmVolume: Number(alarmVolumeRange.value) })
  );

  overlayClickThroughToggle.addEventListener('change', () =>
    savePartialSettings({ overlayClickThrough: overlayClickThroughToggle.checked })
  );

  testAlarmBtn.addEventListener('click', () => {
    if (isTestingAlarm) {
      clearTimeout(testAlarmTimer);
      isTestingAlarm = false;
      alarm.stop();
      stageFrame.classList.remove('alerting');
      stageAlertBanner.classList.add('hidden');
      api.hideOverlay();
      testAlarmBtn.textContent = 'Alarmı + Kırmızı Ekranı Test Et (3 sn)';
      return;
    }

    isTestingAlarm = true;
    testAlarmBtn.textContent = 'Testi Durdur';
    alarm.configure({ soundType: settings.alarmSound, volume: settings.alarmVolume });
    alarm.start();
    stageFrame.classList.add('alerting');
    stageAlertText.textContent = 'TEST ALARMI! Kırmızı ekran ve siren aktif.';
    stageAlertBanner.classList.remove('hidden');
    api.showOverlay({
      active: true,
      reason: 'TEST ALARMI! Telefon veya ders dışı nesne algılandığında böyle görünecek.',
      severity: 'alert',
      durationSec: 3
    });

    testAlarmTimer = setTimeout(() => {
      isTestingAlarm = false;
      alarm.stop();
      stageFrame.classList.remove('alerting');
      stageAlertBanner.classList.add('hidden');
      api.hideOverlay();
      testAlarmBtn.textContent = 'Alarmı + Kırmızı Ekranı Test Et (3 sn)';
    }, 3000);
  });

  // Ollama controls
  ollamaEnabledToggle.addEventListener('change', () => {
    if (!ollamaEnabledToggle.checked) activeOllamaAlert = null;
    savePartialSettings({ ollamaEnabled: ollamaEnabledToggle.checked });
  });

  ollamaModelSelect.addEventListener('change', () =>
    savePartialSettings({ ollamaModel: ollamaModelSelect.value })
  );

  ollamaUrlInput.addEventListener('change', async () => {
    await savePartialSettings({ ollamaUrl: ollamaUrlInput.value.trim() });
    await refreshOllamaStatus();
  });

  ollamaIntervalRange.addEventListener('input', () => {
    ollamaIntervalVal.textContent = `${ollamaIntervalRange.value} sn`;
  });
  ollamaIntervalRange.addEventListener('change', () =>
    savePartialSettings({ ollamaIntervalSec: Number(ollamaIntervalRange.value) })
  );

  installOllamaBtn.addEventListener('click', async () => {
    installOllamaBtn.disabled = true;
    ollamaStatusText.textContent = 'Ollama indiriliyor...';
    ollamaLastResult.textContent = 'Ollama otomatik indirme ve kurulum başlatıldı...';
    try {
      const res = await api.installOllama({
        baseUrl: settings.ollamaUrl,
        model: settings.ollamaModel
      });
      if (res && res.ok) {
        ollamaLastResult.textContent = 'Ollama ve vizyon modeli başarıyla kuruldu ve hazır!';
      } else {
        ollamaLastResult.textContent = `Ollama kurulamadı: ${res?.error || 'Bilinmeyen hata'}`;
      }
    } catch (err) {
      ollamaLastResult.textContent = `Ollama kurulum hatası: ${err.message}`;
    } finally {
      installOllamaBtn.disabled = false;
      await refreshOllamaStatus();
    }
  });

  startOllamaBtn.addEventListener('click', async () => {
    ollamaStatusText.textContent = 'Ollama başlatılıyor...';
    const res = await api.startOllama(settings.ollamaUrl);
    if (!res?.running && res?.error) {
      ollamaLastResult.textContent = res.error;
    }
    await refreshOllamaStatus();
  });

  refreshOllamaBtn.addEventListener('click', refreshOllamaStatus);

  testOllamaBtn.addEventListener('click', async () => {
    const src = getActiveFrameSource();
    if (!src) {
      ollamaLastResult.textContent = 'Önce aktif bir kamera görüntüsü olmalı.';
      return;
    }
    ollamaLastResult.textContent = 'Ollama ile kare analiz ediliyor...';
    await runOllamaSnapshot(src);
  });

  // Screen Auditor controls
  screenMonitorEnabledToggle.addEventListener('change', async () => {
    if (!screenMonitorEnabledToggle.checked) activeScreenAlert = null;
    await savePartialSettings({ screenMonitorEnabled: screenMonitorEnabledToggle.checked });
    updateScreenModeStatusText();
  });

  screenWhitelistInput.addEventListener('change', () =>
    savePartialSettings({ screenWhitelist: screenWhitelistInput.value.trim() })
  );

  screenIntervalRange.addEventListener('input', () => {
    screenIntervalVal.textContent = `${screenIntervalRange.value} sn`;
  });
  screenIntervalRange.addEventListener('change', () =>
    savePartialSettings({ screenCheckIntervalSec: Number(screenIntervalRange.value) })
  );

  testScreenAuditBtn.addEventListener('click', async () => {
    screenAuditStatusText.textContent = 'Ekran yakalanıyor ve analiz ediliyor...';
    await runScreenAudit(true, true);
  });

  clearHistoryBtn.addEventListener('click', async () => {
    await api.clearHistory();
    await renderHistory();
  });

  // Main process events
  api.onOllamaInstallProgress((prog) => {
    if (prog?.message) {
      ollamaStatusText.textContent = prog.message;
    }
  });

  api.onPhoneStatus((status) => {
    updatePhoneStatusUi(status);
  });

  api.onTrayAction(() => {
    if (!pauseBtn.disabled) pauseBtn.click();
  });

  api.onOverlayAction((action) => {
    if (action === 'toggle-pause' && !pauseBtn.disabled) {
      pauseBtn.click();
    }
  });
}

async function init() {
  settings = await api.getSettings();
  evaluator.updateSettings(settings);
  alarm.configure({ soundType: settings.alarmSound, volume: settings.alarmVolume });

  if (settings.customAlarmPath) {
    const dataUrl = await api.readAlarmAudio(settings.customAlarmPath).catch(() => null);
    if (dataUrl) alarm.configure({ customDataUrl: dataUrl });
  }

  applySettingsToUi();
  bindEvents();

  const info = await api.getLanInfo();
  renderLanInfo(info);
  connectDesktopWebSocket(info.desktopWsUrl);
  await renderHistory();
  await listWebcams();
  await refreshOllamaStatus();
  await activateCameraSource();

  modelBadge.textContent = 'AI Modelleri Yükleniyor...';
  vision
    .init()
    .then(() => {
      modelBadge.textContent = `AI Hazır (${vision.delegate})`;
    })
    .catch((err) => {
      console.error('Vision init error:', err);
      modelBadge.textContent = 'AI Yükleme Hatası';
    });

  requestAnimationFrame(renderPreviewLoop);
  runDetectionTick();
}

init().catch((err) => {
  console.error('Başlatma hatası:', err);
});
