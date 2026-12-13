'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('splashApi', {
  onStatus: (cb) => {
    const handler = (_ev, payload) => cb(payload);
    ipcRenderer.on('splash:status', handler);
    return () => ipcRenderer.removeListener('splash:status', handler);
  },
  skipWait: () => ipcRenderer.send('splash:skip')
});
