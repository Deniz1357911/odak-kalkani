'use strict';

const path = require('path');
const { BrowserWindow, screen } = require('electron');

class OverlayManager {
  constructor({ overlayUrl, preloadPath }) {
    this.overlayUrl = overlayUrl;
    this.preloadPath = preloadPath;
    this.windows = [];
    this.clickThrough = true;
    this.isActive = false;
    this.lastPayload = { active: false, reason: '', severity: 'alert', durationSec: 0 };
    this._displayListenersBound = false;
  }

  init() {
    this._rebuildWindows();
    if (!this._displayListenersBound) {
      this._displayListenersBound = true;
      this._onDisplayChange = () => {
        this._rebuildWindows();
        if (this.isActive) {
          this.show(this.lastPayload);
        }
      };
      screen.on('display-added', this._onDisplayChange);
      screen.on('display-removed', this._onDisplayChange);
      screen.on('display-metrics-changed', this._onDisplayChange);
    }
  }

  _rebuildWindows() {
    this.destroyWindows();
    const displays = screen.getAllDisplays();
    for (const display of displays) {
      const { x, y, width, height } = display.bounds;
      const win = new BrowserWindow({
        x,
        y,
        width,
        height,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        focusable: false,
        hasShadow: false,
        show: false,
        alwaysOnTop: true,
        webPreferences: {
          preload: this.preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false
        }
      });

      win.setAlwaysOnTop(true, 'screen-saver');
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      win.setContentProtection(true);
      win.setIgnoreMouseEvents(this.clickThrough, { forward: true });
      win.loadURL(this.overlayUrl).catch(() => {});

      win.webContents.on('did-finish-load', () => {
        win.webContents.send('overlay:update', this.lastPayload);
      });

      this.windows.push(win);
    }
  }

  setClickThrough(enabled) {
    this.clickThrough = Boolean(enabled);
    for (const win of this.windows) {
      if (!win.isDestroyed()) {
        win.setIgnoreMouseEvents(this.clickThrough, { forward: true });
      }
    }
  }

  show(payload = {}) {
    this.isActive = true;
    this.lastPayload = {
      active: true,
      reason: payload.reason || 'DİKKAT DAĞINIKLIĞI TESPİT EDİLDİ!',
      severity: payload.severity || 'alert',
      durationSec: Number(payload.durationSec || 0),
      clickThrough: this.clickThrough
    };

    if (this.windows.length === 0) {
      this._rebuildWindows();
    }

    for (const win of this.windows) {
      if (win.isDestroyed()) continue;
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setIgnoreMouseEvents(this.clickThrough, { forward: true });
      win.webContents.send('overlay:update', this.lastPayload);
      if (!win.isVisible()) {
        win.showInactive();
      }
    }
  }

  hide() {
    this.isActive = false;
    this.lastPayload = { active: false, reason: '', severity: 'alert', durationSec: 0 };
    for (const win of this.windows) {
      if (win.isDestroyed()) continue;
      win.webContents.send('overlay:update', this.lastPayload);
      if (win.isVisible()) {
        win.hide();
      }
    }
  }

  destroyWindows() {
    for (const win of this.windows) {
      if (!win.isDestroyed()) {
        win.destroy();
      }
    }
    this.windows = [];
  }

  dispose() {
    if (this._displayListenersBound && this._onDisplayChange) {
      screen.removeListener('display-added', this._onDisplayChange);
      screen.removeListener('display-removed', this._onDisplayChange);
      screen.removeListener('display-metrics-changed', this._onDisplayChange);
      this._displayListenersBound = false;
    }
    this.destroyWindows();
  }
}

module.exports = { OverlayManager };
