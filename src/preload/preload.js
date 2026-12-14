'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('odakApi', {
  getLanInfo: () => ipcRenderer.invoke('lan:getInfo'),
  setLanIp: (ip) => ipcRenderer.invoke('lan:setIp', ip),
  regeneratePin: () => ipcRenderer.invoke('lan:regeneratePin'),

  showOverlay: (payload) => ipcRenderer.invoke('overlay:show', payload),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  setOverlayClickThrough: (enabled) => ipcRenderer.invoke('overlay:setClickThrough', enabled),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial) => ipcRenderer.invoke('settings:save', partial),

  getHistory: () => ipcRenderer.invoke('history:get'),
  addHistoryEntry: (entry) => ipcRenderer.invoke('history:add', entry),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  pickAlarmAudio: () => ipcRenderer.invoke('audio:pickFile'),
  readAlarmAudio: (filePath) => ipcRenderer.invoke('audio:readFile', filePath),

  getUsbStatus: () => ipcRenderer.invoke('usb:getStatus'),
  setupUsbTunnel: (serial) => ipcRenderer.invoke('usb:setupTunnel', serial),
  openUsbPhoneCamera: (serial) => ipcRenderer.invoke('usb:openOnPhone', serial),
  installAndLaunchUsbApk: (serial, forceInstall = false) =>
    ipcRenderer.invoke('usb:installAndLaunchApk', { serial, forceInstall }),
  launchUsbApk: (serial) => ipcRenderer.invoke('usb:launchApk', serial),

  getOllamaStatus: (baseUrl) => ipcRenderer.invoke('ollama:status', baseUrl),
  startOllama: (baseUrl) => ipcRenderer.invoke('ollama:start', baseUrl),
  installOllama: (payload) => ipcRenderer.invoke('ollama:install', payload),
  analyzeWithOllama: (payload) => ipcRenderer.invoke('ollama:analyze', payload),
  onOllamaInstallProgress: (cb) => {
    const handler = (_ev, prog) => cb(prog);
    ipcRenderer.on('ollama:installProgress', handler);
    return () => ipcRenderer.removeListener('ollama:installProgress', handler);
  },

  auditScreen: (payload) => ipcRenderer.invoke('screen:audit', payload),
  getActiveWindow: () => ipcRenderer.invoke('screen:getActiveWindow'),

  updateTrayStatus: (status) => ipcRenderer.send('tray:updateStatus', status),

  onPhoneStatus: (cb) => {
    const handler = (_ev, status) => cb(status);
    ipcRenderer.on('phone:status', handler);
    return () => ipcRenderer.removeListener('phone:status', handler);
  },
  onTrayAction: (cb) => {
    const handler = (_ev, action) => cb(action);
    ipcRenderer.on('tray:action', handler);
    return () => ipcRenderer.removeListener('tray:action', handler);
  },
  onOverlayAction: (cb) => {
    const handler = (_ev, action) => cb(action);
    ipcRenderer.on('overlay:action', handler);
    return () => ipcRenderer.removeListener('overlay:action', handler);
  }
});
