'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  sessionMode: 'timed',
  durationMinutes: 25,
  cameraSource: 'webcam',
  webcamQuality: '1080p60',
  selectedWebcamId: '',
  mjpegUrl: '',
  phoneMode: 'interaction',
  postureProfile: 'hybrid',
  categories: {
    phone: true,
    electronics: true,
    snacks: true,
    drinks: false,
    toysAndOther: true
  },
  drowsinessEnabled: true,
  gentleNudgeEnabled: true,
  nailBitingEnabled: true,
  postureCheckEnabled: true,
  nailBiteGraceSec: 1.8,
  postureGraceSec: 4.0,
  graceSec: 2.0,
  absenceGraceSec: 4.0,
  lookAwayGraceSec: 3.0,
  sleepGraceSec: 6.0,
  recoverySec: 0.8,
  gazeScreenTarget: null,
  gazeBookTarget: null,
  confidenceThreshold: 0.45,
  alarmSound: 'siren',
  alarmVolume: 0.85,
  customAlarmPath: '',
  overlayClickThrough: true,
  showAiOverlay: true,
  ollamaEnabled: true,
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen2.5vl:3b',
  ollamaIntervalSec: 4,
  screenMonitorEnabled: true,
  screenCheckIntervalSec: 7,
  screenWhitelist: ''
};

class AppStore {
  constructor(userDataDir) {
    this.baseDir = userDataDir;
    this.settingsPath = path.join(this.baseDir, 'settings.json');
    this.historyPath = path.join(this.baseDir, 'history.json');
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  _readJson(filePath, fallback) {
    try {
      if (!fs.existsSync(filePath)) return fallback;
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  _writeJsonAtomic(filePath, data) {
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  getSettings() {
    const saved = this._readJson(this.settingsPath, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      categories: {
        ...DEFAULT_SETTINGS.categories,
        ...(saved.categories || {})
      }
    };
  }

  saveSettings(partial) {
    const merged = {
      ...this.getSettings(),
      ...(partial || {}),
      categories: {
        ...this.getSettings().categories,
        ...((partial && partial.categories) || {})
      }
    };
    this._writeJsonAtomic(this.settingsPath, merged);
    return merged;
  }

  getHistory() {
    const list = this._readJson(this.historyPath, []);
    return Array.isArray(list) ? list : [];
  }

  addHistoryEntry(entry) {
    const history = this.getHistory();
    history.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      endedAt: Date.now(),
      ...entry
    });
    if (history.length > 100) {
      history.length = 100;
    }
    this._writeJsonAtomic(this.historyPath, history);
    return history;
  }

  clearHistory() {
    this._writeJsonAtomic(this.historyPath, []);
    return [];
  }
}

module.exports = {
  AppStore,
  DEFAULT_SETTINGS
};
