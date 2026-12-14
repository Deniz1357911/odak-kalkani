'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { OllamaManager } = require('../src/main/ollama-manager');

test('startService returns running=false and installed=false without ENOENT when Ollama is missing', async () => {
  const mgr = new OllamaManager();
  mgr.findExecutable = () => null;

  // Bind nothing on port 19434 so checkStatus immediately fails cleanly
  const res = await mgr.startService('http://127.0.0.1:19434');
  assert.equal(res.running, false);
  assert.equal(res.installed, false);
  assert.match(res.error || '', /kurulu değil/i);
});

test('checkStatus reports running=false and installed boolean on unreachable localhost port', async () => {
  const mgr = new OllamaManager();
  mgr.findExecutable = () => 'C:\\Fake\\ollama.exe';

  const status = await mgr.checkStatus('http://127.0.0.1:19435');
  assert.equal(status.running, false);
  assert.equal(status.installed, true);
  assert.deepEqual(status.models, []);
  assert.deepEqual(status.visionModels, []);
});

test('installOllama skips cleanly if already installed or immediately cancelled', async () => {
  const mgrInstalled = new OllamaManager();
  mgrInstalled.findExecutable = () => 'C:\\Programs\\Ollama\\ollama.exe';

  const already = await mgrInstalled.installOllama();
  assert.equal(already.ok, true);
  assert.equal(already.alreadyInstalled, true);

  const mgrCancelled = new OllamaManager();
  mgrCancelled.findExecutable = () => null;

  const cancelled = await mgrCancelled.installOllama(() => {}, () => true);
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.cancelled, true);
});
