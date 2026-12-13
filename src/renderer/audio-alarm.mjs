export class AlarmAudioEngine {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this._loopTimer = null;
    this._customAudioEl = null;
    this._activeNodes = [];
    this.soundType = 'siren';
    this.volume = 0.85;
    this.customDataUrl = null;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  configure({ soundType, volume, customDataUrl }) {
    if (soundType) this.soundType = soundType;
    if (typeof volume === 'number') this.volume = Math.max(0, Math.min(1, volume));
    if (customDataUrl !== undefined) this.customDataUrl = customDataUrl;
    if (this._customAudioEl) {
      this._customAudioEl.volume = this.volume;
    }
  }

  _stopActiveNodes() {
    for (const node of this._activeNodes) {
      try {
        if (node && node.gain && this.ctx) {
          node.gain.cancelScheduledValues(this.ctx.currentTime);
          node.gain.setValueAtTime(0, this.ctx.currentTime);
        }
      } catch (_) {}
      try { node.stop(); } catch (_) {}
      try { node.disconnect(); } catch (_) {}
    }
    this._activeNodes = [];
  }

  _playSirenCycle() {
    this._ensureContext();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.linearRampToValueAtTime(1180, now + 0.42);
    osc.frequency.linearRampToValueAtTime(640, now + 0.85);

    const vol = Math.max(0.01, this.volume * 0.45);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.05);
    gain.gain.setValueAtTime(vol, now + 0.78);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.9);
    this._activeNodes.push(osc, gain);
  }

  _playBeepCycle() {
    this._ensureContext();
    const now = this.ctx.currentTime;
    const vol = Math.max(0.01, this.volume * 0.5);
    [0, 0.2, 0.4].forEach((offset) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(980, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(vol, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
      this._activeNodes.push(osc, gain);
    });
  }

  _playClassicCycle() {
    this._ensureContext();
    const now = this.ctx.currentTime;
    const vol = Math.max(0.01, this.volume * 0.45);
    for (let i = 0; i < 6; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 1100 : 820, now + i * 0.12);
      gain.gain.setValueAtTime(vol, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.11);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.12);
      this._activeNodes.push(osc, gain);
    }
  }

  start() {
    if (this.isPlaying) return;
    this.isPlaying = true;

    if (this.soundType === 'custom' && this.customDataUrl) {
      try {
        this._customAudioEl = new Audio(this.customDataUrl);
        this._customAudioEl.loop = true;
        this._customAudioEl.volume = this.volume;
        this._customAudioEl.play().catch(() => {
          this._startSynthLoop();
        });
        return;
      } catch (_) {}
    }

    this._startSynthLoop();
  }

  _startSynthLoop() {
    const tick = () => {
      if (!this.isPlaying) return;
      this._stopActiveNodes();
      if (this.soundType === 'beep') {
        this._playBeepCycle();
      } else if (this.soundType === 'classic') {
        this._playClassicCycle();
      } else {
        this._playSirenCycle();
      }
      this._loopTimer = setTimeout(tick, 950);
    };
    tick();
  }

  stop() {
    this.isPlaying = false;
    clearTimeout(this._loopTimer);
    this._loopTimer = null;
    this._stopActiveNodes();
    if (this._customAudioEl) {
      try {
        this._customAudioEl.pause();
        this._customAudioEl.currentTime = 0;
      } catch (_) {}
      this._customAudioEl = null;
    }
  }

  playGentleBeep() {
    try {
      this._ensureContext();
      const now = this.ctx.currentTime;
      const vol = Math.max(0.06, this.volume * 0.25);
      const freqs = [740, 920];
      freqs.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + idx * 0.11;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.075);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.085);
      });
    } catch (_) {}
  }

  playCompletionChime() {
    try {
      this._ensureContext();
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const vol = Math.max(0.05, this.volume * 0.3);
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.13);
        gain.gain.setValueAtTime(0.001, now + idx * 0.13);
        gain.gain.exponentialRampToValueAtTime(vol, now + idx * 0.13 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.13 + 0.45);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.13);
        osc.stop(now + idx * 0.13 + 0.48);
      });
    } catch (_) {}
  }
}
