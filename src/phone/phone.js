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
      qualitySelect.value = '0.85';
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
  let vfcId = null;
  let reconnectTimer = null;
  let wakeLock = null;
  let sentFrames = 0;
  let lastFpsTick = performance.now();
  let lastSendAt = 0;
  let encodingBusy = false;

  // Local WebRTC state
  let pc = null;
  let rtcSender = null;
  let webrtcConnected = false;
  let rtcStatsTimer = null;
  let rtcFallbackTimer = null;
  let pendingIce = [];
  let lastRtcFramesSent = 0;
  let lastRtcStatsAt = 0;

  // OffscreenCanvas (faster in Chromium/Android) with fallback to HTMLCanvasElement
  const useOffscreen = typeof OffscreenCanvas !== 'undefined';
  const canvas = useOffscreen ? new OffscreenCanvas(640, 480) : document.createElement('canvas');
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

  function getTargetFps() {
    return Math.max(4, Math.min(60, Number(fpsSelect.value) || 12));
  }

  async function applySenderFramerate(sender, fps) {
    if (!sender || typeof sender.getParameters !== 'function') return;
    try {
      const p = sender.getParameters();
      p.degradationPreference = 'maintain-framerate';
      if (!Array.isArray(p.encodings) || p.encodings.length === 0) {
        p.encodings = [{}];
      }
      p.encodings[0].maxBitrate = 18000000;
      p.encodings[0].maxFramerate = fps;
      p.encodings[0].scaleResolutionDownBy = 1;
      await sender.setParameters(p);
    } catch (_) {}
  }

  function closeWebRtc() {
    clearInterval(rtcStatsTimer);
    rtcStatsTimer = null;
    clearTimeout(rtcFallbackTimer);
    rtcFallbackTimer = null;
    webrtcConnected = false;
    rtcSender = null;
    pendingIce = [];
    lastRtcFramesSent = 0;
    lastRtcStatsAt = 0;
    if (pc) {
      try { pc.onicecandidate = null; } catch (_) {}
      try { pc.onconnectionstatechange = null; } catch (_) {}
      try { pc.oniceconnectionstatechange = null; } catch (_) {}
      try { pc.close(); } catch (_) {}
      pc = null;
    }
  }

  async function startWebRtc() {
    if (
      !running ||
      !stream ||
      !ws ||
      ws.readyState !== WebSocket.OPEN ||
      typeof RTCPeerConnection !== 'function'
    ) {
      return;
    }

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return;

    closeWebRtc();

    const peer = new RTCPeerConnection({ iceServers: [] });
    pc = peer;
    rtcSender = peer.addTrack(videoTrack, stream);

    if (typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.getCapabilities === 'function') {
      try {
        const caps = RTCRtpSender.getCapabilities('video');
        const transceiver = peer.getTransceivers().find((t) => t.sender === rtcSender);
        if (caps?.codecs?.length && transceiver && typeof transceiver.setCodecPreferences === 'function') {
          const h264 = caps.codecs.filter((c) => c.mimeType.toLowerCase() === 'video/h264');
          const rest = caps.codecs.filter((c) => c.mimeType.toLowerCase() !== 'video/h264');
          if (h264.length > 0) {
            transceiver.setCodecPreferences([...h264, ...rest]);
          }
        }
      } catch (_) {}
    }

    applySenderFramerate(rtcSender, getTargetFps());

    peer.onicecandidate = (ev) => {
      if (pc !== peer) return;
      if (ev.candidate && ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'rtc-ice', candidate: ev.candidate }));
        } catch (_) {}
      }
    };

    const handleRtcState = () => {
      if (pc !== peer) return;
      const connState = peer.connectionState || peer.iceConnectionState;
      const iceState = peer.iceConnectionState;
      if (
        connState === 'connected' ||
        iceState === 'connected' ||
        iceState === 'completed'
      ) {
        if (!webrtcConnected) {
          webrtcConnected = true;
          clearTimeout(rtcFallbackTimer);
          rtcFallbackTimer = null;
          clearTimeout(timerId);
          cancelAnimationFrame(rafId);
          if (vfcId != null && typeof video.cancelVideoFrameCallback === 'function') {
            try { video.cancelVideoFrameCallback(vfcId); } catch (_) {}
            vfcId = null;
          }
          applySenderFramerate(rtcSender, getTargetFps());
          setStatus('live', 'WebRTC Aktif');
          hintText.textContent = 'WebRTC donanım akışı aktif (yerel ağ — yüksek FPS)';

          lastRtcFramesSent = 0;
          lastRtcStatsAt = performance.now();
          rtcStatsTimer = setInterval(async () => {
            if (!webrtcConnected || pc !== peer || !ws || ws.readyState !== WebSocket.OPEN) {
              return;
            }
            try {
              const stats = await peer.getStats();
              let fps = 0;
              stats.forEach((report) => {
                if (
                  report.type === 'outbound-rtp' &&
                  (report.kind === 'video' || report.mediaType === 'video')
                ) {
                  if (typeof report.framesPerSecond === 'number' && report.framesPerSecond > 0) {
                    fps = Math.round(report.framesPerSecond);
                  } else if (typeof report.framesSent === 'number') {
                    const nowTs = performance.now();
                    const dt = (nowTs - lastRtcStatsAt) / 1000;
                    if (lastRtcFramesSent > 0 && dt > 0.2) {
                      fps = Math.max(0, Math.round((report.framesSent - lastRtcFramesSent) / dt));
                    }
                    lastRtcFramesSent = report.framesSent;
                    lastRtcStatsAt = nowTs;
                  }
                }
              });
              fpsChip.textContent = `${fps} FPS · RTC`;
              ws.send(
                JSON.stringify({
                  type: 'rtc-stats',
                  transport: 'webrtc',
                  fps,
                  width: video.videoWidth || 0,
                  height: video.videoHeight || 0
                })
              );
            } catch (_) {}
          }, 1000);
        }
      } else if (
        connState === 'failed' ||
        connState === 'disconnected' ||
        connState === 'closed' ||
        iceState === 'failed' ||
        iceState === 'disconnected' ||
        iceState === 'closed'
      ) {
        if (running) {
          closeWebRtc();
          setStatus('live', 'Yayın Aktif');
          hintText.textContent = isUsbMode
            ? 'USB kablosu üzerinden optimize JPEG akışı aktif.'
            : 'JPEG yedek akışı aktif.';
          scheduleNextFrame();
        }
      }
    };

    peer.onconnectionstatechange = handleRtcState;
    peer.oniceconnectionstatechange = handleRtcState;

    rtcFallbackTimer = setTimeout(() => {
      if (pc === peer && !webrtcConnected) {
        closeWebRtc();
      }
    }, 5000);

    try {
      const offer = await peer.createOffer();
      if (pc !== peer) return;
      await peer.setLocalDescription(offer);
      if (pc !== peer || !ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'rtc-offer', sdp: peer.localDescription }));
    } catch (_) {
      if (pc === peer) closeWebRtc();
    }
  }

  async function startCamera() {
    stopCamera();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new Error('Bu tarayıcıda kamera izni açılamadı. Lütfen adresi Google Chrome ile aç.');
    }

    const { width, height } = parseResolution();
    const facingMode = facingSelect.value;
    const fps = getTargetFps();

    const candidates = [];
    if (fps >= 50) {
      candidates.push({
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: width },
          height: { ideal: height },
          frameRate: { min: 50, ideal: fps, max: fps }
        }
      });
      if (width > 1280) {
        candidates.push({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { min: 50, ideal: fps, max: fps }
          }
        });
      }
    }
    candidates.push(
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
    );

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

    const activeTrack = stream.getVideoTracks()[0];
    if (activeTrack && 'contentHint' in activeTrack) {
      try { activeTrack.contentHint = 'motion'; } catch (_) {}
    }

    video.srcObject = stream;
    await video.play();
    const ts = activeTrack?.getSettings ? activeTrack.getSettings() : {};
    const fpsTag = ts.frameRate ? `@${Math.round(ts.frameRate)}` : '';
    resChip.textContent = `${video.videoWidth || width}x${video.videoHeight || height}${fpsTag}`;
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
      startWebRtc();
    };

    ws.onmessage = async (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const msg = JSON.parse(ev.data);
        if (!msg) return;
        if (msg.type === 'rtc-request-offer') {
          startWebRtc();
        } else if (msg.type === 'rtc-answer' && pc && msg.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          while (pendingIce.length > 0 && pc) {
            const c = pendingIce.shift();
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          await applySenderFramerate(rtcSender, getTargetFps());
        } else if (msg.type === 'rtc-ice' && pc && msg.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          } else {
            pendingIce.push(msg.candidate);
          }
        }
      } catch (_) {}
    };

    ws.onclose = (ev) => {
      closeWebRtc();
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

  function scheduleNextFrame(delayMs = null) {
    if (!running || webrtcConnected) return;
    clearTimeout(timerId);
    cancelAnimationFrame(rafId);
    if (vfcId != null && typeof video.cancelVideoFrameCallback === 'function') {
      try { video.cancelVideoFrameCallback(vfcId); } catch (_) {}
      vfcId = null;
    }
    const fps = getTargetFps();
    if (typeof delayMs === 'number' && delayMs > 4) {
      timerId = setTimeout(captureAndSend, Math.round(delayMs));
    } else if (
      typeof video.requestVideoFrameCallback === 'function' &&
      document.visibilityState === 'visible' &&
      video.readyState >= 2
    ) {
      vfcId = video.requestVideoFrameCallback(() => {
        vfcId = null;
        captureAndSend();
      });
    } else {
      const wait =
        typeof delayMs === 'number'
          ? Math.max(0, Math.round(delayMs))
          : Math.max(4, Math.round(1000 / fps));
      timerId = setTimeout(captureAndSend, wait);
    }
  }

  function encodeCanvasBlob(quality) {
    if (useOffscreen && typeof canvas.convertToBlob === 'function') {
      return canvas.convertToBlob({ type: 'image/jpeg', quality });
    }
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    });
  }

  async function captureAndSend() {
    if (!running || webrtcConnected) return;
    const fps = getTargetFps();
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
      const wait = Math.max(4, minIntervalMs - (now - lastSendAt));
      scheduleNextFrame(wait);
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
    const tStart = performance.now();
    try {
      ctx.drawImage(video, 0, 0, targetW, targetH);
      const quality = Math.max(0.4, Math.min(1.0, Number(qualitySelect.value) || 0.72));
      const blob = await encodeCanvasBlob(quality);
      if (
        blob &&
        running &&
        !webrtcConnected &&
        ws &&
        ws.readyState === WebSocket.OPEN &&
        ws.bufferedAmount < MAX_WS_BUFFER
      ) {
        ws.send(blob);
        sentFrames += 1;
        const tick = performance.now();
        if (tick - lastFpsTick >= 1000) {
          fpsChip.textContent = `${sentFrames} FPS · JPEG`;
          sentFrames = 0;
          lastFpsTick = tick;
        }
      }
    } catch (_) {
    } finally {
      encodingBusy = false;
    }

    const encodeElapsedMs = performance.now() - tStart;
    scheduleNextFrame(Math.max(0, minIntervalMs - encodeElapsedMs));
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
      scheduleNextFrame(0);
    } catch (err) {
      running = false;
      closeWebRtc();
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
    if (vfcId != null && typeof video.cancelVideoFrameCallback === 'function') {
      try { video.cancelVideoFrameCallback(vfcId); } catch (_) {}
      vfcId = null;
    }
    clearTimeout(reconnectTimer);
    closeWebRtc();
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
        const newTrack = stream?.getVideoTracks()?.[0];
        if (webrtcConnected && rtcSender && newTrack) {
          try {
            await rtcSender.replaceTrack(newTrack);
            await applySenderFramerate(rtcSender, getTargetFps());
          } catch (_) {
            startWebRtc();
          }
        }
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
