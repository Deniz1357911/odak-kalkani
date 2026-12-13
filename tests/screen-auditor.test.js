'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateWindowRule } = require('../src/main/screen-auditor');

test('evaluateWindowRule detects games immediately', () => {
  const r1 = evaluateWindowRule('VALORANT-Win64-Shipping', 'VALORANT  ', '');
  assert.equal(r1.status, 'distracted');
  assert.equal(r1.category, 'game');

  const r2 = evaluateWindowRule('cs2', 'Counter-Strike 2', '');
  assert.equal(r2.status, 'distracted');
  assert.equal(r2.category, 'game');
});

test('evaluateWindowRule detects social and streaming apps immediately', () => {
  const r1 = evaluateWindowRule('chrome', 'Instagram - Google Chrome', '');
  assert.equal(r1.status, 'distracted');
  assert.equal(r1.category, 'social');

  const r2 = evaluateWindowRule('msedge', 'Twitch - Canlı Yayın', '');
  assert.equal(r2.status, 'distracted');
  assert.equal(r2.category, 'social');

  const r3 = evaluateWindowRule('opera', 'Komik Video - YouTube Shorts - Opera', '');
  assert.equal(r3.status, 'distracted');
  assert.equal(r3.category, 'social');
});

test('evaluateWindowRule ignores OdakKalkanı and respects user whitelist', () => {
  const selfRes = evaluateWindowRule('OdakKalkanı', 'OdakKalkanı — Akıllı Ders', '');
  assert.equal(selfRes.status, 'on_task');

  const whiteRes = evaluateWindowRule('chrome', 'Instagram Matematik Grubu', 'instagram');
  assert.equal(whiteRes.status, 'on_task');
});

test('evaluateWindowRule marks YouTube, PDF, and IDE windows as needs_vision', () => {
  const yt = evaluateWindowRule('chrome', 'TYT Matematik Soru Çözümü - YouTube', '');
  assert.equal(yt.status, 'needs_vision');

  const code = evaluateWindowRule('Code', 'app.js - Visual Studio Code', '');
  assert.equal(code.status, 'needs_vision');
});
