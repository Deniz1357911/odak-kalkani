(function () {
  const video = document.getElementById('video');
  const pinInput = document.getElementById('pinInput');
  const facingSelect = document.getElementById('facingSelect');
  const resSelect = document.getElementById('resSelect');
  const fpsSelect = document.getElementById('fpsSelect');
  const qualitySelect = document.getElementById('qualitySelect');
  const toggleBtn = document.getElementById('toggleBtn');
  const dimBtn = document.getElementById('dimBtn');
  const dimOverlay = document.getElementById('dimOverlay');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const modeBadge = document.getElementById('modeBadge');
  const fpsChip = document.getElementById('fpsChip');
  const resChip = document.getElementById('resChip');
  const hintText = document.getElementById('hintText');

  const params = new URLSearchParams(window.location.search);
  const isUsbMode = params.get('mode') === 'usb';
  if (params.get('pin')) {
    pinInput.value = params.get('pin');
  }
  if (isUsbMode && modeBadge) {
    modeBadge.classList.remove('hidden');
  }

  const STORAGE_KEY = isUsbMode ? 'odak_phone_prefs_usb' : 'odak_phone_prefs_lan';
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      if (saved.res) resSelect.value = saved.res;
      if (saved.fps) fpsSelect.value = saved.fps;
      if (saved.quality) qualitySelect.value = saved.quality;
      if (saved.facing) facingSelect.value = saved.facing;
    } else if (isUsbMode) {
      resSelect.value = '1920x1080';
      fpsSelect.value = '60';
      qualitySelect.value = '1.0';
    }
  } catch (_) {}

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          res: resSelect.value,
          fps: fpsSelect.value,
          quality: qualitySelect.value,
          facing: facingSelect.value
        })
      );
    } catch (_) {}
  }

  const MAX_WS_BUFFER = 4 * 1024 * 1024;
  let stream = null;
  let ws = null;
  let running = false;
  let timerId = null;
  let rafId = null;
  let reconnectTimer = null;
  let wakeLock = null;
  let sentFrames = 0;
  let lastFpsTick = performance.now();
  let lastSendAt = 0;
  let encodingBusy = false;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });

  function setStatus(mode, text) {
    statusDot.className = `dot ${mode}`;
    statusText.textContent = text;
  }

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      }
    } catch (_) {}
  }

  async function releaseWakeLock() {
    try {
      if (wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch (_) {}
  }

  function parseResolution() {
    const [w, h] = resSelect.value.split('x').map((v) => Number(v) || 640);
    return { width: w, height: h };
  }

  async function startCamera() {
    stopCamera();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new Error('Bu tarayıcıda kamera izni açılamadı. Lütfen adresi Google Chrome ile aç.');
    }

    const { width, height } = parseResolution();
    const facingMode = facingSelect.value;
    const fps = Math.max(4, Math.min(60, Number(fpsSelect.value) || 12));

    const candidates = [
      {
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: width },
          height: { ideal: height },
          frameRate: { ideal: fps }
        }
      },
      {
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      },
      {
        audio: false,
        video: { facingMode: { ideal: facingMode } }
      },
      {
        audio: false,
        video: true
      }
    ];

    let lastErr = null;
    for (const constraints of candidates) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
          throw err;
        }
      }
    }

    if (!stream) {
      throw lastErr || new Error('Kamera açılamadı.');
    }

    video.srcObject = stream;
    await video.play();
    resChip.textContent = `${video.videoWidth || width}x${video.videoHeight || height}`;
  }

  function stopCamera() {
    if (stream) {
      for (const t of stream.getTracks()) {
        t.stop();
      }
      stream = null;
    }
    video.srcObject = null;
  }

  function connectSocket() {
    if (!running) return;
    const pin = pinInput.value.trim();
    if (!pin) {
      setStatus('err', 'PIN Gerekli');
      hintText.textContent = 'Lütfen masaüstü uygulamasındaki 6 haneli PIN kodunu gir.';
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws-phone?pin=${encodeURIComponent(pin)}`;
    setStatus('warn', 'Bağlanıyor...');

    ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {
      setStatus('live', 'Yayın Aktif');
      hintText.textContent = isUsbMode
        ? 'USB kablosu üzerinden masaüstüne canlı görüntü aktarılıyor.'
        : 'Masaüstüne canlı görüntü aktarılıyor.';
      const info = {
        type: 'hello',
        device: navigator.userAgent.slice(0, 80),
        width: video.videoWidth || 0,
        height: video.videoHeight || 0
      };
      try {
        ws.send(JSON.stringify(info));
      } catch (_) {}
    };

    ws.onclose = (ev) => {
      if (!running) {
        setStatus('', 'Bağlı Değil');
        return;
      }
      if (ev.code === 4001) {
        setStatus('err', 'Geçersiz PIN');
        hintText.textContent = 'PIN hatalı. Masaüstündeki güncel PIN ile tekrar dene.';
        stopAll();
        return;
      }
      setStatus('warn', 'Yeniden Bağlanıyor...');
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectSocket, 1500);
    };

    ws.onerror = () => {
      setStatus('err', 'Bağlantı Hatası');
    };
  }

  function scheduleNextFrame() {
    if (!running) return;
    const fps = Math.max(4, Math.min(60, Number(fpsSelect.value) || 12));
    if (fps >= 24 && document.visibilityState === 'visible') {
      rafId = requestAnimationFrame(captureAndSend);
    } else {
      const intervalMs = Math.max(15, Math.round(1000 / fps));
      timerId = setTimeout(captureAndSend, intervalMs);
    }
  }

  function captureAndSend() {
    if (!running) return;
    const fps = Math.max(4, Math.min(60, Number(fpsSelect.value) || 12));
    const minIntervalMs = 1000 / fps;
    const now = performance.now();

    if (
      now - lastSendAt < minIntervalMs * 0.85 ||
      encodingBusy ||
      !ws ||
      ws.readyState !== WebSocket.OPEN ||
      ws.bufferedAmount > MAX_WS_BUFFER ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      scheduleNextFrame();
      return;
    }

    lastSendAt = now;
    const targetW = video.videoWidth;
    const targetH = video.videoHeight;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      resChip.textContent = `${targetW}x${targetH}`;
    }

    encodingBusy = true;
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const quality = Math.max(0.4, Math.min(1.0, Number(qualitySelect.value) || 0.72));

    canvas.toBlob(
      (blob) => {
        encodingBusy = false;
        if (
          blob &&
          running &&
          ws &&
          ws.readyState === WebSocket.OPEN &&
          ws.bufferedAmount < MAX_WS_BUFFER
        ) {
          ws.send(blob);
          sentFrames += 1;
          const tick = performance.now();
          if (tick - lastFpsTick >= 1000) {
            fpsChip.textContent = `${sentFrames} FPS`;
            sentFrames = 0;
            lastFpsTick = tick;
          }
        }
        scheduleNextFrame();
      },
      'image/jpeg',
      quality
    );
  }

  async function startAll() {
    try {
      running = true;
      toggleBtn.textContent = 'Bağlantıyı Kes';
      toggleBtn.classList.add('active');
      dimBtn.disabled = false;
      await requestWakeLock();
      await startCamera();
      connectSocket();
      scheduleNextFrame();
    } catch (err) {
      running = false;
      toggleBtn.textContent = 'Kamerayı Başlat';
      toggleBtn.classList.remove('active');
      dimBtn.disabled = true;
      setStatus('err', 'Kamera Hatası');
      hintText.textContent = `Kamera açılamadı: ${err.message || err}`;
      stopCamera();
    }
  }

  function stopAll() {
    running = false;
    clearTimeout(timerId);
    cancelAnimationFrame(rafId);
    clearTimeout(reconnectTimer);
    if (ws) {
      try { ws.close(); } catch (_) {}
      ws = null;
    }
    stopCamera();
    releaseWakeLock();
    dimOverlay.classList.add('hidden');
    toggleBtn.textContent = 'Kamerayı Başlat';
    toggleBtn.classList.remove('active');
    dimBtn.disabled = true;
    fpsChip.textContent = '0 FPS';
    setStatus('', 'Bağlı Değil');
  }

  toggleBtn.addEventListener('click', () => {
    if (running) {
      stopAll();
    } else {
      startAll();
    }
  });

  [facingSelect, resSelect, fpsSelect].forEach((el) => {
    el.addEventListener('change', async () => {
      savePrefs();
      if (!running) return;
      try {
        await startCamera();
      } catch (err) {
        hintText.textContent = `Kamera değiştirilemedi: ${err.message}`;
      }
    });
  });

  qualitySelect.addEventListener('change', savePrefs);

  dimBtn.addEventListener('click', () => {
    dimOverlay.classList.remove('hidden');
  });

  let lastTap = 0;
  dimOverlay.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastTap < 350) {
      dimOverlay.classList.add('hidden');
    }
    lastTap = now;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && running) {
      requestWakeLock();
    }
  });
})();
