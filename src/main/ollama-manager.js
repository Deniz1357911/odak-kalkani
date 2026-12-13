'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { URL } = require('url');
const { spawn } = require('child_process');

const VISION_MODEL_RE = /vl|llava|vision|gemma3|minicpm|moondream|bakllava/i;

function requestJson(endpointUrl, method = 'GET', bodyObj = null, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(endpointUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const body = bodyObj ? JSON.stringify(bodyObj) : null;

    const req = client.request(
      parsed,
      {
        method,
        timeout: timeoutMs,
        headers: body
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(body)
            }
          : {}
      },
      (res) => {
        let chunks = '';
        res.on('data', (d) => {
          chunks += d;
        });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            return reject(new Error(`Ollama HTTP ${res.statusCode}: ${chunks.slice(0, 180)}`));
          }
          try {
            resolve(JSON.parse(chunks));
          } catch (err) {
            reject(new Error(`Ollama JSON hatası: ${err.message}`));
          }
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error('Ollama zaman aşımı')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

class OllamaManager {
  constructor() {
    this.defaultExe = path.join(
      process.env.LOCALAPPDATA || 'C:\\Users\\Dtiry\\AppData\\Local',
      'Programs',
      'Ollama',
      'ollama.exe'
    );
  }

  _resolveExe() {
    if (fs.existsSync(this.defaultExe)) {
      return this.defaultExe;
    }
    return 'ollama';
  }

  async checkStatus(baseUrl = 'http://127.0.0.1:11434') {
    const cleanBase = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    try {
      const data = await requestJson(`${cleanBase}/api/tags`, 'GET', null, 3000);
      const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
      const visionModels = models.filter((name) => VISION_MODEL_RE.test(name));
      return {
        running: true,
        models,
        visionModels
      };
    } catch (err) {
      return {
        running: false,
        models: [],
        visionModels: [],
        error: err.message
      };
    }
  }

  async startService(baseUrl = 'http://127.0.0.1:11434') {
    const current = await this.checkStatus(baseUrl);
    if (current.running) return current;

    try {
      const child = spawn(this._resolveExe(), ['serve'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
    } catch (err) {
      return {
        running: false,
        models: [],
        visionModels: [],
        error: `Ollama başlatılamadı: ${err.message}`
      };
    }

    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      const status = await this.checkStatus(baseUrl);
      if (status.running) return status;
    }

    return {
      running: false,
      models: [],
      visionModels: [],
      error: 'Ollama servisi zamanında yanıt vermedi.'
    };
  }

  pullModel(baseUrl = 'http://127.0.0.1:11434', model = 'qwen2.5vl:3b', onProgress = () => {}) {
    const cleanBase = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const parsed = new URL(`${cleanBase}/api/pull`);
    const client = parsed.protocol === 'https:' ? https : http;
    const body = JSON.stringify({ model, stream: true });

    return new Promise((resolve, reject) => {
      const req = client.request(
        parsed,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body)
          }
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 400) {
            return reject(new Error(`Ollama pull HTTP ${res.statusCode}`));
          }
          let buffer = '';
          res.on('data', (chunk) => {
            buffer += chunk.toString('utf8');
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              try {
                const evt = JSON.parse(trimmed);
                if (evt.error) {
                  return reject(new Error(evt.error));
                }
                const total = Number(evt.total || 0);
                const completed = Number(evt.completed || 0);
                const percent = total > 0 ? Math.round((completed / total) * 100) : null;
                onProgress({
                  status: evt.status || 'İndiriliyor...',
                  total,
                  completed,
                  percent
                });
              } catch (_) {}
            }
          });
          res.on('end', () => resolve({ ok: true, model }));
          res.on('error', reject);
        }
      );

      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  async warmUp(baseUrl = 'http://127.0.0.1:11434', model = 'qwen2.5vl:3b') {
    const cleanBase = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    try {
      await requestJson(
        `${cleanBase}/api/generate`,
        'POST',
        {
          model,
          prompt: '',
          keep_alive: '10m',
          stream: false
        },
        60000
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async analyzeFrame({ baseUrl, model, imageBase64 }) {
    const cleanBase = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const prompt =
      'Look carefully at this webcam photo of a student at a desk (the camera may view the student from the front or from a side angle/profile).\n' +
      'Default is distracted=false (studying or normal).\n' +
      'An open book or notebook lying flat or tilted on the desk, seen from the front or side, is normal studying (distracted=false).\n' +
      'Set distracted=true, category="phone" or "object" ONLY IF you CLEARLY see the person actively holding/playing with a smartphone or a non-study object (like slime, keychain, toy, game controller, snack) in their hands right now.\n' +
      'Set distracted=true, category="sleep" ONLY IF the student is unmistakably sleeping in a sleeping posture right now (head resting down on desk/arms, or head slumped back/sideways with eyes clearly closed).\n' +
      'Looking down at a book/notebook, writing, side-angle view, or eyes simply not visible to the camera is NOT sleeping (distracted MUST be false).\n' +
      'Do NOT mistake dark rectangles, open books, notebooks, pens, hands, keyboards, or shadows for a smartphone. Do NOT report absence unless the person is completely gone.\n' +
      'If the person is sitting normally, seen from the side, looking at the screen/book, writing with a pen, or hands are empty/not clearly holding a distraction, distracted MUST be false.\n' +
      'Never guess or copy example words. Reply ONLY as valid JSON: {"distracted": boolean, "category": "phone"|"object"|"sleep"|"study", "item": "clearly seen object or none", "reason": "kısa Türkçe açıklama (distracted=false ise boş)"}';

    const data = await requestJson(
      `${cleanBase}/api/generate`,
      'POST',
      {
        model: model || 'qwen2.5vl:3b',
        prompt,
        images: [imageBase64],
        stream: false,
        format: 'json',
        keep_alive: '10m',
        options: {
          temperature: 0.1
        }
      },
      60000
    );

    const text = String(data.response || '');
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      const item = String(parsed.item || '').trim();
      const category = String(parsed.category || '').trim();
      const itemLower = item.toLowerCase();
      const emptyItem = !item || itemLower === 'none' || itemLower === 'yok';
      let distracted = Boolean(parsed.distracted);
      if (distracted && category === 'study' && emptyItem) {
        distracted = false;
      }
      if (distracted && category === 'object' && emptyItem) {
        distracted = false;
      }
      return {
        distracted,
        category,
        item: category === 'sleep' && emptyItem ? '' : item,
        reason: distracted ? String(parsed.reason || '') : ''
      };
    }
    return { distracted: false, category: 'study', item: '', reason: '' };
  }

  async analyzeScreen({ baseUrl, model, imageBase64, windowTitle, processName }) {
    const cleanBase = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const prompt =
      `Look at this desktop screenshot. Active window: "${windowTitle || ''}" (${processName || ''}).\n` +
      'Default is on_task=true unless you CLEARLY see a video game, social media feed, movie/TV show, or non-educational entertainment video.\n' +
      'Study videos/lectures/question-solving on YouTube, PDFs, notes, IDEs, browsers with study material, or OdakKalkanı MUST be on_task=true.\n' +
      'Never guess or copy example words. Reply ONLY as valid JSON: {"on_task": boolean, "category": "study"|"game"|"video"|"social"|"other", "reason": "kısa Türkçe açıklama (on_task=true ise boş)"}';

    const data = await requestJson(
      `${cleanBase}/api/generate`,
      'POST',
      {
        model: model || 'qwen2.5vl:3b',
        prompt,
        images: [imageBase64],
        stream: false,
        format: 'json',
        keep_alive: '10m',
        options: {
          temperature: 0.1
        }
      },
      60000
    );

    const text = String(data.response || '');
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      const onTask = Boolean(parsed.on_task);
      return {
        onTask,
        category: String(parsed.category || 'study'),
        reason: onTask ? '' : String(parsed.reason || '')
      };
    }
    return { onTask: true, category: 'study', reason: '' };
  }
}

module.exports = { OllamaManager };
