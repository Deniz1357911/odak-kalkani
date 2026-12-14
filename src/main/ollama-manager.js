'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const { URL } = require('url');
const { spawn, spawnSync } = require('child_process');

const VISION_MODEL_RE = /vl|llava|vision|gemma3|minicpm|moondream|bakllava/i;
const OLLAMA_SETUP_URL = 'https://ollama.com/download/OllamaSetup.exe';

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

function downloadFileWithProgress(
  endpointUrl,
  destPath,
  onProgress = () => {},
  isCancelled = () => false,
  redirectsLeft = 5
) {
  return new Promise((resolve, reject) => {
    if (isCancelled()) {
      return reject(new Error('İndirme iptal edildi.'));
    }

    const parsed = new URL(endpointUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(parsed, { timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) {
          return reject(new Error('Çok fazla yönlendirme'));
        }
        const nextUrl = new URL(res.headers.location, endpointUrl).toString();
        return resolve(
          downloadFileWithProgress(nextUrl, destPath, onProgress, isCancelled, redirectsLeft - 1)
        );
      }

      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Ollama kurulum dosyası indirilemedi (HTTP ${res.statusCode})`));
      }

      const tmpPath = `${destPath}.part`;
      const out = fs.createWriteStream(tmpPath);
      const total = Number(res.headers['content-length'] || 0);
      let downloaded = 0;
      let lastReportAt = 0;

      const cleanupTmp = () => {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch (_) {}
      };

      res.on('data', (chunk) => {
        if (isCancelled()) {
          req.destroy(new Error('İndirme iptal edildi.'));
          out.destroy();
          cleanupTmp();
          return;
        }
        downloaded += chunk.length;
        const now = Date.now();
        if (now - lastReportAt >= 250 || (total > 0 && downloaded >= total)) {
          lastReportAt = now;
          const percent = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null;
          const downloadedMb = Number((downloaded / (1024 * 1024)).toFixed(1));
          const totalMb = total > 0 ? Number((total / (1024 * 1024)).toFixed(1)) : null;
          onProgress({
            phase: 'downloading',
            percent,
            downloadedMb,
            totalMb,
            message:
              percent != null
                ? `Ollama indiriliyor: %${percent} (${downloadedMb}/${totalMb} MB)`
                : `Ollama indiriliyor: ${downloadedMb} MB`
          });
        }
      });

      res.pipe(out);

      out.on('finish', () => {
        out.close((closeErr) => {
          if (closeErr) {
            cleanupTmp();
            return reject(closeErr);
          }
          if (total > 0 && downloaded < total) {
            cleanupTmp();
            return reject(new Error(`İndirme tamamlanamadı (${downloaded}/${total})`));
          }
          try {
            if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
            fs.renameSync(tmpPath, destPath);
            resolve(downloaded);
          } catch (renameErr) {
            cleanupTmp();
            reject(renameErr);
          }
        });
      });

      out.on('error', (err) => {
        cleanupTmp();
        reject(err);
      });
    });

    req.on('timeout', () => req.destroy(new Error('Ollama indirme zaman aşımı')));
    req.on('error', reject);
  });
}

function runProcessWait(exePath, args, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    let child = null;

    const finish = (err, code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (err) reject(err);
      else resolve(code);
    };

    try {
      child = spawn(exePath, args, {
        windowsHide: true,
        stdio: 'ignore'
      });
    } catch (err) {
      return finish(err);
    }

    timer = setTimeout(() => {
      try { child.kill(); } catch (_) {}
      finish(new Error('Kurulum zaman aşımına uğradı.'));
    }, timeoutMs);

    child.on('error', (err) => finish(err));
    child.on('exit', (code) => {
      if (code === 0) finish(null, 0);
      else finish(new Error(`Kurulum çıkış kodu: ${code}`));
    });
  });
}

class OllamaManager {
  constructor() {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    this.defaultExe = path.join(localAppData, 'Programs', 'Ollama', 'ollama.exe');
    this.programFilesExe = path.join(
      process.env.ProgramFiles || 'C:\\Program Files',
      'Ollama',
      'ollama.exe'
    );
    this._installPromise = null;
  }

  findExecutable() {
    if (fs.existsSync(this.defaultExe)) return this.defaultExe;
    if (fs.existsSync(this.programFilesExe)) return this.programFilesExe;

    try {
      const res = spawnSync('where.exe', ['ollama'], {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 2500
      });
      if (res.status === 0 && res.stdout) {
        const lines = res.stdout
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const candidate of lines) {
          if (candidate.toLowerCase().endsWith('.exe') && fs.existsSync(candidate)) {
            return candidate;
          }
        }
      }
    } catch (_) {}

    return null;
  }

  isInstalled() {
    return Boolean(this.findExecutable());
  }

  _resolveExe() {
    return this.findExecutable();
  }

  async checkStatus(baseUrl = 'http://127.0.0.1:11434') {
    const cleanBase = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const installed = this.isInstalled();
    try {
      const data = await requestJson(`${cleanBase}/api/tags`, 'GET', null, 3000);
      const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
      const visionModels = models.filter((name) => VISION_MODEL_RE.test(name));
      return {
        running: true,
        installed: true,
        models,
        visionModels
      };
    } catch (err) {
      return {
        running: false,
        installed,
        models: [],
        visionModels: [],
        error: err.message
      };
    }
  }

  async startService(baseUrl = 'http://127.0.0.1:11434') {
    const current = await this.checkStatus(baseUrl);
    if (current.running) return current;

    const exePath = this.findExecutable();
    if (!exePath) {
      return {
        running: false,
        installed: false,
        models: [],
        visionModels: [],
        error: 'Ollama bu bilgisayarda kurulu değil.'
      };
    }

    let spawnError = null;
    try {
      const child = spawn(exePath, ['serve'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.on('error', (err) => {
        spawnError = err;
      });
      child.unref();
    } catch (err) {
      return {
        running: false,
        installed: this.isInstalled(),
        models: [],
        visionModels: [],
        error: `Ollama başlatılamadı: ${err.message}`
      };
    }

    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      if (spawnError) {
        return {
          running: false,
          installed: this.isInstalled(),
          models: [],
          visionModels: [],
          error: `Ollama başlatılamadı: ${spawnError.message}`
        };
      }
      const status = await this.checkStatus(baseUrl);
      if (status.running) return status;
    }

    return {
      running: false,
      installed: this.isInstalled(),
      models: [],
      visionModels: [],
      error: 'Ollama servisi zamanında yanıt vermedi.'
    };
  }

  async installOllama(onProgress = () => {}, isCancelled = () => false) {
    const existingExe = this.findExecutable();
    if (existingExe) {
      return { ok: true, alreadyInstalled: true, exePath: existingExe };
    }
    if (isCancelled()) {
      return { ok: false, cancelled: true, error: 'İptal edildi.' };
    }
    if (this._installPromise) {
      return this._installPromise;
    }

    this._installPromise = (async () => {
      const installerPath = path.join(os.tmpdir(), 'OdakKalkani-OllamaSetup.exe');
      let lastError = 'Ollama kurulamadı.';

      // Primary method: Official silent user-space OllamaSetup.exe
      try {
        onProgress({
          phase: 'downloading',
          percent: 0,
          message: 'Ollama kurulum dosyası indiriliyor...'
        });
        await downloadFileWithProgress(OLLAMA_SETUP_URL, installerPath, onProgress, isCancelled);
        if (isCancelled()) {
          return { ok: false, cancelled: true, error: 'İptal edildi.' };
        }
        onProgress({
          phase: 'installing',
          percent: null,
          message: 'Ollama sessizce kuruluyor...'
        });
        await runProcessWait(
          installerPath,
          ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'],
          300000
        );

        const deadline = Date.now() + 10000;
        while (Date.now() < deadline) {
          const found = this.findExecutable();
          if (found) {
            return { ok: true, method: 'installer', exePath: found };
          }
          await new Promise((r) => setTimeout(r, 500));
        }
        lastError = 'Kurulum tamamlandı ancak ollama.exe bulunamadı.';
      } catch (err) {
        if (isCancelled()) {
          return { ok: false, cancelled: true, error: 'İptal edildi.' };
        }
        lastError = err.message;
      } finally {
        try {
          if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
        } catch (_) {}
      }

      // Fallback method: winget silent install
      if (!isCancelled()) {
        try {
          const wingetCheck = spawnSync('where.exe', ['winget'], {
            windowsHide: true,
            timeout: 2500
          });
          if (wingetCheck.status === 0) {
            onProgress({
              phase: 'installing',
              percent: null,
              message: 'Ollama winget ile kuruluyor...'
            });
            await runProcessWait(
              'winget',
              [
                'install',
                '-e',
                '--id',
                'Ollama.Ollama',
                '--accept-package-agreements',
                '--accept-source-agreements',
                '--silent'
              ],
              300000
            );
            const found = this.findExecutable();
            if (found) {
              return { ok: true, method: 'winget', exePath: found };
            }
          }
        } catch (wingetErr) {
          lastError = `${lastError} (winget: ${wingetErr.message})`;
        }
      }

      return { ok: false, error: lastError };
    })();

    try {
      return await this._installPromise;
    } finally {
      this._installPromise = null;
    }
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
      'An open book, notebook, computer monitor, mouse, keyboard, or laptop on the desk (even if the student touches/uses the mouse, keyboard, or monitor) is normal studying (distracted=false).\n' +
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
