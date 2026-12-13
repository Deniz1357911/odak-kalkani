'use strict';

const { spawn } = require('child_process');

const GAME_PROCESS_RE =
  /^(valorant|valorant-win64-shipping|cs2|csgo|leagueclient|league of legends|riotclientservices|minecraft|javaw|robloxplayerbeta|fortniteclient-win64-shipping|gta5|gtav|eldenring|cyberpunk2077|dota2|overwatch|r5apex|tslgame|pubg|fc24|fc25|fifa23|fifa24|rocketleague|genshinimpact|brawlhalla|epicgameslauncher|battle\.net|steamwebhelper)$/i;

const GAME_TITLE_RE =
  /\b(valorant|counter-strike|league of legends|minecraft|roblox|fortnite|grand theft auto|elden ring|cyberpunk 2077|dota 2|overwatch|apex legends|pubg|ea sports fc|rocket league|genshin impact)\b/i;

const SOCIAL_BLOCK_RE =
  /\b(instagram|tiktok|twitch|kick\.com|netflix|disney\+|prime video|exxen|blutv|reddit|9gag|facebook|twitter|x\.com)\b| \/ x$|\bshorts\b.*youtube|youtube.*\bshorts\b/i;

function evaluateWindowRule(processName = '', title = '', whitelistStr = '') {
  const proc = String(processName || '').trim();
  const winTitle = String(title || '').trim();
  const procLower = proc.toLowerCase();
  const titleLower = winTitle.toLowerCase();

  // Never flag OdakKalkanı itself
  if (
    procLower === 'odakkalkani' ||
    procLower === 'odak-kalkani' ||
    procLower === 'electron' ||
    titleLower.includes('odakkalkanı') ||
    titleLower.includes('odakkalkani')
  ) {
    return { status: 'on_task', category: 'study', reason: 'OdakKalkanı penceresi' };
  }

  // User-configured whitelist keywords
  const whitelist = String(whitelistStr || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const kw of whitelist) {
    if (procLower.includes(kw) || titleLower.includes(kw)) {
      return { status: 'on_task', category: 'study', reason: `İzinli liste (${kw})` };
    }
  }

  if (GAME_PROCESS_RE.test(proc) || GAME_TITLE_RE.test(winTitle)) {
    return {
      status: 'distracted',
      category: 'game',
      reason: `EKRAN İHLALİ: Oyun tespit edildi (${winTitle || proc})`
    };
  }

  if (SOCIAL_BLOCK_RE.test(winTitle) || SOCIAL_BLOCK_RE.test(proc)) {
    return {
      status: 'distracted',
      category: 'social',
      reason: `EKRAN İHLALİ: Ders dışı site/uygulama (${winTitle || proc})`
    };
  }

  return { status: 'needs_vision', category: 'unknown', reason: '' };
}

function getElectronApis() {
  try {
    const mod = require('electron');
    if (mod && typeof mod === 'object' && mod.desktopCapturer) {
      return { desktopCapturer: mod.desktopCapturer, screen: mod.screen };
    }
  } catch (_) {}
  return { desktopCapturer: null, screen: null };
}

const PS_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WinFocusHelper {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
Write-Output '{"ready":true}'
while (($line = [Console]::In.ReadLine()) -ne $null) {
  try {
    $hwnd = [WinFocusHelper]::GetForegroundWindow()
    $sb = New-Object System.Text.StringBuilder 512
    [void][WinFocusHelper]::GetWindowText($hwnd, $sb, $sb.Capacity)
    [uint32]$procId = 0
    [void][WinFocusHelper]::GetWindowThreadProcessId($hwnd, [ref]$procId)
    $pname = ""
    if ($procId -gt 0) {
      $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
      if ($p) { $pname = $p.ProcessName }
    }
    $obj = @{ processName = $pname; title = $sb.ToString() }
    Write-Output ($obj | ConvertTo-Json -Compress)
  } catch {
    Write-Output '{"processName":"","title":""}'
  }
}
`;

class ScreenAuditor {
  constructor(ollamaManager) {
    this.ollamaManager = ollamaManager;
    this._ps = null;
    this._buffer = '';
    this._pending = [];
    this._ready = false;
  }

  _ensureHelper() {
    if (this._ps && !this._ps.killed) return;
    this._buffer = '';
    this._ready = false;
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    this._ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );

    this._ps.stderr.on('data', (errChunk) => {
      const msg = errChunk.toString('utf8').trim();
      if (msg && !msg.startsWith('#< CLIXML')) {
        console.warn('ScreenAuditor PS stderr:', msg);
      }
    });

    this._ps.stdout.on('data', (chunk) => {
      this._buffer += chunk.toString('utf8');
      const lines = this._buffer.split(/\r?\n/);
      this._buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && parsed.ready === true) {
            this._ready = true;
            continue;
          }
          const next = this._pending.shift();
          if (next) {
            clearTimeout(next.timer);
            next.resolve({
              processName: String(parsed.processName || ''),
              title: String(parsed.title || '')
            });
          }
        } catch (_) {
          const next = this._pending.shift();
          if (next) {
            clearTimeout(next.timer);
            next.resolve({ processName: '', title: '' });
          }
        }
      }
    });

    this._ps.on('exit', () => {
      this._ps = null;
      this._ready = false;
      while (this._pending.length > 0) {
        const p = this._pending.shift();
        clearTimeout(p.timer);
        p.resolve({ processName: '', title: '' });
      }
    });
  }

  getActiveWindow() {
    if (process.platform !== 'win32') {
      return Promise.resolve({ processName: '', title: '' });
    }
    return new Promise((resolve) => {
      try {
        const isFirstBoot = !this._ready;
        this._ensureHelper();
        const timeoutMs = isFirstBoot ? 6000 : 2000;
        const timer = setTimeout(() => {
          const idx = this._pending.findIndex((p) => p.resolve === resolve);
          if (idx >= 0) this._pending.splice(idx, 1);
          resolve({ processName: '', title: '' });
        }, timeoutMs);
        this._pending.push({ resolve, timer });
        this._ps.stdin.write('q\n');
      } catch (_) {
        resolve({ processName: '', title: '' });
      }
    });
  }

  async captureActiveScreenBase64() {
    const { desktopCapturer, screen } = getElectronApis();
    if (!desktopCapturer) return null;

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 960, height: 540 }
    });
    if (!sources || sources.length === 0) return null;

    let chosen = sources[0];
    if (screen && sources.length > 1) {
      try {
        const cursorDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const match = sources.find((s) => String(s.display_id) === String(cursorDisplay.id));
        if (match) chosen = match;
      } catch (_) {}
    }

    const jpg = chosen.thumbnail.toJPEG(75);
    return jpg.toString('base64');
  }

  async auditScreen({
    baseUrl,
    model,
    whitelist,
    useOllama = true,
    runVision = true,
    forceCapture = false
  }) {
    const win = await this.getActiveWindow();
    const rule = evaluateWindowRule(win.processName, win.title, whitelist);

    if (rule.status === 'on_task' && !forceCapture) {
      return {
        distracted: false,
        ruleStatus: rule.status,
        category: rule.category,
        reason: rule.reason,
        windowTitle: win.title,
        processName: win.processName,
        usedVision: false,
        thumbnailDataUrl: null
      };
    }

    if (rule.status === 'distracted' && !forceCapture) {
      return {
        distracted: true,
        ruleStatus: rule.status,
        category: rule.category,
        reason: rule.reason,
        windowTitle: win.title,
        processName: win.processName,
        usedVision: false,
        thumbnailDataUrl: null
      };
    }

    if ((!useOllama || !runVision || !this.ollamaManager) && !forceCapture) {
      return {
        distracted: false,
        ruleStatus: rule.status,
        category: 'study',
        reason: '',
        windowTitle: win.title,
        processName: win.processName,
        usedVision: false,
        thumbnailDataUrl: null
      };
    }

    const b64 = await this.captureActiveScreenBase64();
    if (!b64) {
      return {
        distracted: rule.status === 'distracted',
        ruleStatus: rule.status,
        category: rule.status === 'distracted' ? rule.category : 'study',
        reason: rule.status === 'distracted' ? rule.reason : 'Ekran yakalanamadı',
        windowTitle: win.title,
        processName: win.processName,
        usedVision: false,
        thumbnailDataUrl: null
      };
    }

    const thumbnailDataUrl = `data:image/jpeg;base64,${b64}`;

    if (rule.status === 'distracted') {
      return {
        distracted: true,
        ruleStatus: rule.status,
        category: rule.category,
        reason: rule.reason,
        windowTitle: win.title,
        processName: win.processName,
        usedVision: false,
        thumbnailDataUrl
      };
    }

    if (!useOllama || !this.ollamaManager) {
      return {
        distracted: false,
        ruleStatus: rule.status,
        category: 'study',
        reason: 'Ekran yakalandı (Ollama kapalı)',
        windowTitle: win.title,
        processName: win.processName,
        usedVision: false,
        thumbnailDataUrl
      };
    }

    const aiRes = await this.ollamaManager.analyzeScreen({
      baseUrl,
      model,
      imageBase64: b64,
      windowTitle: win.title,
      processName: win.processName
    });

    return {
      distracted: !aiRes.onTask,
      ruleStatus: rule.status,
      category: aiRes.category,
      reason: aiRes.onTask
        ? aiRes.reason || 'Ekran ders odaklı'
        : `EKRAN İHLALİ: ${aiRes.reason || 'Monitörde ders dışı içerik'}`,
      windowTitle: win.title,
      processName: win.processName,
      usedVision: true,
      thumbnailDataUrl
    };
  }

  dispose() {
    if (this._ps && !this._ps.killed) {
      try {
        this._ps.kill();
      } catch (_) {}
    }
    this._ps = null;
    this._ready = false;
  }
}

module.exports = {
  ScreenAuditor,
  evaluateWindowRule
};
