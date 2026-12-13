'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayApi', {
  onUpdate: (cb) => {
    const handler = (_ev, payload) => cb(payload);
    ipcRenderer.on('overlay:update', handler);
    return () => ipcRenderer.removeListener('overlay:update', handler);
  },
  sendAction: (action) => ipcRenderer.send('overlay:actionFromWindow', action)
});
