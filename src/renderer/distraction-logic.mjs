/**
 * Pure focus-evaluation and distraction-detection logic for OdakKalkanı.
 * Shared between the Electron renderer (ESM) and Node.js unit tests.
 */

export const ALLOWED_STUDY_LABELS = new Set([
  'book',
  'laptop',
  'keyboard',
  'mouse',
  'chair',
  'dining table',
  'clock',
  'backpack'
]);

export const DISTRACTION_CATEGORIES = {
  phone: ['cell phone'],
  electronics: ['remote', 'tv'],
  snacks: ['banana', 'apple', 'sandwich', 'orange', 'pizza', 'donut', 'cake'],
  drinks: ['cup', 'bottle', 'wine glass', 'bowl'],
  toysAndOther: [
    'sports ball',
    'frisbee',
    'kite',
    'skateboard',
    'teddy bear',
    'scissors',
    'toothbrush',
    'hair drier',
    'handbag'
  ]
};

export const OBJECT_LABELS_TR = {
  person: 'Kişi',
  book: 'Kitap / Defter',
  laptop: 'Dizüstü Bilgisayar',
  keyboard: 'Klavye',
  mouse: 'Fare',
  chair: 'Sandalye',
  'dining table': 'Çalışma Masası',
  clock: 'Saat',
  backpack: 'Sırt Çantası',
  'cell phone': 'Telefon',
  remote: 'Kumanda',
  tv: 'Televizyon / Ekran',
  banana: 'Muz',
  apple: 'Elma',
  sandwich: 'Sandviç',
  orange: 'Portakal',
  pizza: 'Pizza',
  donut: 'Tatlı / Donut',
  cake: 'Pasta / Kek',
  cup: 'Bardak / Kupa',
  bottle: 'Şişe',
  'wine glass': 'Bardak',
  bowl: 'Kase',
  'sports ball': 'Top',
  frisbee: 'Frizbi',
  kite: 'Uçurtma',
  skateboard: 'Kaykay',
  'teddy bear': 'Peluş Oyuncak',
  scissors: 'Makas',
  toothbrush: 'Fırça',
  'hair drier': 'Kurutma Makinesi',
  handbag: 'Çanta'
};

export const POSTURE_PROFILES = {
  hybrid: {
    id: 'hybrid',
    label: 'Hibrit (Ekran + Defter)',
    maxYaw: 32,
    minPitch: -55,
    maxPitch: 24,
    calibratedMaxYaw: 26,
    calibratedMinPitch: -48,
    calibratedMaxPitch: 20
  },
  desk: {
    id: 'desk',
    label: 'Defter / Kitap',
    maxYaw: 30,
    minPitch: -62,
    maxPitch: 14,
    calibratedMaxYaw: 24,
    calibratedMinPitch: -22,
    calibratedMaxPitch: 16
  },
  screen: {
    id: 'screen',
    label: 'Bilgisayar / Ekran',
    maxYaw: 28,
    minPitch: -24,
    maxPitch: 24,
    calibratedMaxYaw: 22,
    calibratedMinPitch: -18,
    calibratedMaxPitch: 18
  }
};

export const SESSION_STATES = {
  IDLE: 'IDLE',
  MONITORING: 'MONITORING',
  WARNING: 'WARNING',
  ALERT: 'ALERT',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED'
};

export const DEFAULT_SETTINGS = {
  sessionMode: 'timed', // 'timed' | 'unlimited'
  durationMinutes: 25,
  cameraSource: 'webcam', // 'webcam' | 'usb-phone' | 'phone' | 'mjpeg'
  webcamQuality: '1080p60', // '720p30' | '1080p30' | '1080p60'
  selectedWebcamId: '',
  mjpegUrl: '',
  phoneMode: 'interaction', // 'interaction' | 'strict'
  postureProfile: 'hybrid', // 'hybrid' | 'desk' | 'screen'
  categories: {
    phone: true,
    electronics: true,
    snacks: true,
    drinks: false,
    toysAndOther: true
  },
  drowsinessEnabled: true,
  graceSec: 2.0,
  absenceGraceSec: 4.0,
  lookAwayGraceSec: 3.0,
  sleepGraceSec: 6.0,
  recoverySec: 0.8,
  confidenceThreshold: 0.35,
  alarmSound: 'siren', // 'siren' | 'beep' | 'classic' | 'custom'
  alarmVolume: 0.85,
  customAlarmPath: '',
  overlayClickThrough: true,
  showAiOverlay: true,
  ollamaEnabled: true,
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen2.5vl:3b',
  ollamaIntervalSec: 4,
  screenMonitorEnabled: true,
  screenCheckIntervalSec: 7,
  screenWhitelist: ''
};

export function getTurkishObjectLabel(rawLabel) {
  if (!rawLabel) return 'Bilinmeyen Nesne';
  const key = String(rawLabel).toLowerCase();
  return OBJECT_LABELS_TR[key] || rawLabel;
}

export function normalizeBox(box) {
  if (!box) return null;
  const xMin = Math.max(0, Math.min(1, Number(box.xMin ?? 0)));
  const yMin = Math.max(0, Math.min(1, Number(box.yMin ?? 0)));
  const xMax = Math.max(0, Math.min(1, Number(box.xMax ?? 0)));
  const yMax = Math.max(0, Math.min(1, Number(box.yMax ?? 0)));
  return {
    xMin: Math.min(xMin, xMax),
    yMin: Math.min(yMin, yMax),
    xMax: Math.max(xMin, xMax),
    yMax: Math.max(yMin, yMax)
  };
}

export function boxCenter(box) {
  const b = normalizeBox(box);
  if (!b) return null;
  return {
    x: (b.xMin + b.xMax) / 2,
    y: (b.yMin + b.yMax) / 2
  };
}

export function boxesNearOrOverlap(boxA, boxB, marginNorm = 0) {
  const a = normalizeBox(boxA);
  const b = normalizeBox(boxB);
  if (!a || !b) return false;
  const m = Math.max(0, Number(marginNorm) || 0);
  return !(
    a.xMax + m < b.xMin ||
    b.xMax + m < a.xMin ||
    a.yMax + m < b.yMin ||
    b.yMax + m < a.yMin
  );
}

export function handLandmarksToBox(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length === 0) return null;
  let xMin = 1;
  let yMin = 1;
  let xMax = 0;
  let yMax = 0;
  let valid = 0;

  for (const pt of landmarks) {
    if (!pt || typeof pt.x !== 'number' || typeof pt.y !== 'number') continue;
    valid += 1;
    if (pt.x < xMin) xMin = pt.x;
    if (pt.y < yMin) yMin = pt.y;
    if (pt.x > xMax) xMax = pt.x;
    if (pt.y > yMax) yMax = pt.y;
  }

  if (valid === 0) return null;
  return normalizeBox({ xMin, yMin, xMax, yMax });
}

/**
 * Extracts { yaw, pitch, roll } in degrees from a 4x4 transformation matrix.
 * Supports MediaPipe MatrixData ({ rows: 4, columns: 4, data: [...] }) or flat 16-element array.
 * Handles column-major OpenGL/MediaPipe 4x4 layout as default, or row-major if layout === 'ROW_MAJOR'.
 */
export function matrixToHeadPose(matrixData) {
  if (!matrixData) return null;
  const data = Array.isArray(matrixData) || ArrayBuffer.isView(matrixData)
    ? matrixData
    : matrixData.data;

  if (!data || data.length < 16) return null;

  const isRowMajor = matrixData.layout === 'ROW_MAJOR';

  // Extract 3x3 rotation matrix R[row][col]
  const r00 = data[0];
  const r01 = isRowMajor ? data[1] : data[4];
  const r02 = isRowMajor ? data[2] : data[8];

  const r10 = isRowMajor ? data[4] : data[1];
  const r11 = data[5];
  const r12 = isRowMajor ? data[6] : data[9];

  const r20 = isRowMajor ? data[8] : data[2];
  const r21 = isRowMajor ? data[9] : data[6];
  const r22 = data[10];

  // Camera coordinates: +X right, +Y up, +Z toward viewer.
  // Pitch around X axis, Yaw around Y axis, Roll around Z axis.
  const radToDeg = 180 / Math.PI;
  const clamp = (v) => Math.max(-1, Math.min(1, v));

  // Using YXZ / Tait-Bryan extraction appropriate for head pose:
  // yaw = atan2(r02, r22) or atan2(-r20, sqrt(r00^2 + r10^2))
  // Wait: For pure Y rotation R_y(yaw): r00=cos, r02=sin, r20=-sin, r22=cos => atan2(r02, r22) = yaw
  // For pure X rotation R_x(pitch): r11=cos, r12=-sin, r21=sin, r22=cos => atan2(r21, r11) = pitch
  // Let's handle general gimbal safely:
  const yawRad = Math.atan2(r02, Math.hypot(r00, r01));
  const pitchRad = Math.atan2(-r12, r22);
  const rollRad = Math.atan2(r10, r11);

  return {
    yaw: Number((yawRad * radToDeg).toFixed(2)),
    pitch: Number((-pitchRad * radToDeg).toFixed(2)), // negative = looking down, positive = looking up
    roll: Number((rollRad * radToDeg).toFixed(2))
  };
}

export function buildForbiddenLabelMap(categories = DEFAULT_SETTINGS.categories) {
  const map = new Map();
  const cfg = { ...DEFAULT_SETTINGS.categories, ...(categories || {}) };

  for (const [catKey, labels] of Object.entries(DISTRACTION_CATEGORIES)) {
    if (!cfg[catKey]) continue;
    for (const label of labels) {
      map.set(label, catKey);
    }
  }
  return map;
}

export class FocusSessionEvaluator {
  constructor(initialSettings = {}) {
    this.settings = this._mergeSettings(initialSettings);
    this.state = SESSION_STATES.IDLE;
    this.baseYaw = 0;
    this.basePitch = 0;
    this.hasCalibration = false;
    this.lastValidPose = null;

    this.focusedMs = 0;
    this.distractedMs = 0;
    this.alertCount = 0;
    this.logs = [];

    this._lastTs = null;
    this._sessionStartTs = null;
    this._targetDurationMs = null;

    this._pendingReason = null;
    this._pendingCategory = null;
    this._pendingStartTs = null;
    this._recoveryStartTs = null;
    this._lastPhoneCenter = null;

    // Rolling windows for anti-flicker (last 4 frames)
    this._phoneWindow = [];
    this._objectWindow = [];

    // Timers for continuous absence / look-away / drowsiness
    this._absenceStartTs = null;
    this._lookAwayStartTs = null;
    this._drowsyStartTs = null;
  }

  _mergeSettings(partial = {}) {
    return {
      ...DEFAULT_SETTINGS,
      ...partial,
      categories: {
        ...DEFAULT_SETTINGS.categories,
        ...(partial.categories || {})
      }
    };
  }

  updateSettings(partial = {}) {
    this.settings = this._mergeSettings({ ...this.settings, ...partial });
  }

  start(nowMs = Date.now()) {
    this.state = SESSION_STATES.MONITORING;
    this.focusedMs = 0;
    this.distractedMs = 0;
    this.alertCount = 0;
    this.logs = [];
    this._lastTs = nowMs;
    this._sessionStartTs = nowMs;
    this._targetDurationMs =
      this.settings.sessionMode === 'timed'
        ? Math.max(1, Number(this.settings.durationMinutes || 25)) * 60 * 1000
        : null;
    this._resetDetectors();
  }

  pause(nowMs = Date.now()) {
    if (this.state === SESSION_STATES.IDLE || this.state === SESSION_STATES.COMPLETED) return;
    this._accumulateTime(nowMs);
    this.state = SESSION_STATES.PAUSED;
    this._lastTs = nowMs;
    this._resetDetectors();
  }

  resume(nowMs = Date.now()) {
    if (this.state !== SESSION_STATES.PAUSED) return;
    this.state = SESSION_STATES.MONITORING;
    this._lastTs = nowMs;
    this._resetDetectors();
  }

  stop(nowMs = Date.now()) {
    if (this.state !== SESSION_STATES.IDLE && this.state !== SESSION_STATES.COMPLETED) {
      this._accumulateTime(nowMs);
    }
    this.state = SESSION_STATES.COMPLETED;
    this._resetDetectors();
    return this.getSummary(nowMs);
  }

  reset() {
    this.state = SESSION_STATES.IDLE;
    this.focusedMs = 0;
    this.distractedMs = 0;
    this.alertCount = 0;
    this.logs = [];
    this._lastTs = null;
    this._sessionStartTs = null;
    this._targetDurationMs = null;
    this._resetDetectors();
  }

  calibrate(pose = this.lastValidPose) {
    if (!pose || typeof pose.yaw !== 'number' || typeof pose.pitch !== 'number') {
      return false;
    }
    this.baseYaw = pose.yaw;
    this.basePitch = pose.pitch;
    this.hasCalibration = true;
    this._lookAwayStartTs = null;
    return true;
  }

  resetCalibration() {
    this.baseYaw = 0;
    this.basePitch = 0;
    this.hasCalibration = false;
  }

  _resetDetectors() {
    this._pendingReason = null;
    this._pendingCategory = null;
    this._pendingStartTs = null;
    this._recoveryStartTs = null;
    this._lastPhoneCenter = null;
    this._phoneWindow = [];
    this._objectWindow = [];
    this._absenceStartTs = null;
    this._lookAwayStartTs = null;
    this._drowsyStartTs = null;
  }

  _pushWindow(arr, hit, maxLen = 4) {
    arr.push(Boolean(hit));
    if (arr.length > maxLen) arr.shift();
    let count = 0;
    for (const v of arr) if (v) count += 1;
    return count;
  }

  _accumulateTime(nowMs) {
    if (this._lastTs == null) {
      this._lastTs = nowMs;
      return;
    }
    const dt = Math.max(0, nowMs - this._lastTs);
    if (this.state === SESSION_STATES.MONITORING || this.state === SESSION_STATES.WARNING) {
      this.focusedMs += dt;
    } else if (this.state === SESSION_STATES.ALERT) {
      this.distractedMs += dt;
    }
    this._lastTs = nowMs;
  }

  _recordLog(type, reason, category, nowMs) {
    this.logs.unshift({
      timestamp: nowMs,
      type,
      reason,
      category
    });
    if (this.logs.length > 200) {
      this.logs.length = 200;
    }
  }

  getSummary(nowMs = Date.now()) {
    const totalActive = this.focusedMs + this.distractedMs;
    const focusScore = totalActive > 0 ? Math.round((this.focusedMs / totalActive) * 100) : 100;
    const elapsedMs = this._sessionStartTs != null ? Math.max(0, nowMs - this._sessionStartTs) : 0;
    const remainingMs =
      this._targetDurationMs != null ? Math.max(0, this._targetDurationMs - totalActive) : null;

    return {
      state: this.state,
      focusedMs: this.focusedMs,
      distractedMs: this.distractedMs,
      totalActiveMs: totalActive,
      elapsedMs,
      remainingMs,
      focusScore,
      alertCount: this.alertCount,
      logs: this.logs
    };
  }

  /**
   * Evaluates one vision frame and advances the session state machine.
   *
   * @param {Object} observation
   * @param {number} [observation.nowMs] - monotonic timestamp in ms
   * @param {Array<{label: string, score: number, box: {xMin:number,yMin:number,xMax:number,yMax:number}}>} [observation.objects]
   * @param {Array<{xMin:number,yMin:number,xMax:number,yMax:number}>} [observation.handBoxes]
   * @param {boolean} [observation.facePresent]
   * @param {{yaw:number,pitch:number,roll?:number}|null} [observation.headPose]
   * @param {{eyeBlinkLeft?:number,eyeBlinkRight?:number}|null} [observation.blendshapes]
   */
  evaluateFrame(observation = {}) {
    const nowMs = typeof observation.nowMs === 'number' ? observation.nowMs : Date.now();

    if (
      this.state === SESSION_STATES.IDLE ||
      this.state === SESSION_STATES.PAUSED ||
      this.state === SESSION_STATES.COMPLETED
    ) {
      return {
        state: this.state,
        activeAlert: false,
        reason: null,
        category: null,
        warningProgress: 0,
        distractionDurationSec: 0,
        sessionCompleted: this.state === SESSION_STATES.COMPLETED,
        summary: this.getSummary(nowMs)
      };
    }

    this._accumulateTime(nowMs);

    // Check timed completion
    if (
      this._targetDurationMs != null &&
      this.focusedMs + this.distractedMs >= this._targetDurationMs
    ) {
      this.stop(nowMs);
      return {
        state: this.state,
        activeAlert: false,
        reason: 'Hedef süre tamamlandı!',
        category: 'completed',
        warningProgress: 0,
        distractionDurationSec: 0,
        sessionCompleted: true,
        summary: this.getSummary(nowMs)
      };
    }

    const objects = Array.isArray(observation.objects) ? observation.objects : [];
    const handBoxes = Array.isArray(observation.handBoxes) ? observation.handBoxes : [];
    const facePresent = Boolean(observation.facePresent);
    const headPose = observation.headPose || null;
    const blendshapes = observation.blendshapes || null;

    if (facePresent && headPose) {
      this.lastValidPose = headPose;
    }

    const threshold = Number(this.settings.confidenceThreshold ?? 0.35);
    const forbiddenMap = buildForbiddenLabelMap(this.settings.categories);

    // 1. Evaluate Phone Detection
    let phoneSignal = false;
    const phones = objects.filter(
      (o) =>
        String(o.label).toLowerCase() === 'cell phone' &&
        Number(o.score ?? 0) >= threshold &&
        forbiddenMap.has('cell phone')
    );

    if (phones.length > 0) {
      if (this.settings.phoneMode === 'strict') {
        phoneSignal = true;
      } else {
        // Interaction mode: phone near/in hand, held up in upper 65% of frame, moved significantly, or looked down at
        for (const phone of phones) {
          const pBox = normalizeBox(phone.box);
          const center = boxCenter(pBox);
          const nearHand = handBoxes.some((hb) => boxesNearOrOverlap(pBox, hb, 0.12));
          const heldUp = center && center.y < 0.65;
          let moved = false;
          if (center && this._lastPhoneCenter) {
            const dist = Math.hypot(
              center.x - this._lastPhoneCenter.x,
              center.y - this._lastPhoneCenter.y
            );
            if (dist > 0.045) moved = true;
          }
          if (center) this._lastPhoneCenter = center;

          const lookingDownAtPhone =
            facePresent && headPose && headPose.pitch - this.basePitch < -22;

          if (nearHand || heldUp || moved || lookingDownAtPhone) {
            phoneSignal = true;
            break;
          }
        }
      }
    } else {
      this._lastPhoneCenter = null;
    }

    const phoneHits = this._pushWindow(this._phoneWindow, phoneSignal, 4);
    const phoneConfirmed =
      this.state === SESSION_STATES.ALERT ? phoneSignal : phoneHits >= 2;

    // 2. Evaluate Other Non-Study Objects (excluding cell phone & allowed study items)
    let objectSignal = null;
    for (const obj of objects) {
      const label = String(obj.label || '').toLowerCase();
      if (label === 'cell phone' || label === 'person' || ALLOWED_STUDY_LABELS.has(label)) {
        continue;
      }
      if (!forbiddenMap.has(label)) continue;

      const score = Number(obj.score ?? 0);
      if (score < threshold) continue;

      const oBox = normalizeBox(obj.box);
      const nearHand = handBoxes.some((hb) => boxesNearOrOverlap(oBox, hb, 0.10));
      const strictHit = this.settings.phoneMode === 'strict' && score >= Math.max(threshold, 0.55);

      if (nearHand || strictHit) {
        objectSignal = label;
        break;
      }
    }

    const objectHits = this._pushWindow(this._objectWindow, Boolean(objectSignal), 4);
    const objectConfirmed =
      this.state === SESSION_STATES.ALERT
        ? objectSignal
        : objectHits >= 2
          ? objectSignal
          : null;

    // 3. Evaluate Absence ("MASADAN AYRILDIN!")
    const personPresent = objects.some(
      (o) => String(o.label).toLowerCase() === 'person' && Number(o.score ?? 0) >= 0.25
    );
    let absenceTriggered = false;
    if (!personPresent && !facePresent) {
      if (this._absenceStartTs == null) this._absenceStartTs = nowMs;
      if ((nowMs - this._absenceStartTs) / 1000 >= Number(this.settings.absenceGraceSec ?? 4.0)) {
        absenceTriggered = true;
      }
    } else {
      this._absenceStartTs = null;
    }

    // 4. Evaluate Looking Away ("DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN")
    let lookAwayTriggered = false;
    const profile =
      POSTURE_PROFILES[this.settings.postureProfile] || POSTURE_PROFILES.hybrid;
    if (facePresent && headPose) {
      const relYaw = Math.abs(headPose.yaw - this.baseYaw);
      const relPitch = headPose.pitch - this.basePitch;
      const limitYaw = this.hasCalibration ? profile.calibratedMaxYaw : profile.maxYaw;
      const limitMinPitch = this.hasCalibration ? profile.calibratedMinPitch : profile.minPitch;
      const limitMaxPitch = this.hasCalibration ? profile.calibratedMaxPitch : profile.maxPitch;

      const eyeDrift = Boolean(
        blendshapes &&
          ((Number(blendshapes.eyeLookOutLeft ?? 0) > 0.78 &&
            Number(blendshapes.eyeLookInRight ?? 0) > 0.70) ||
            (Number(blendshapes.eyeLookOutRight ?? 0) > 0.78 &&
              Number(blendshapes.eyeLookInLeft ?? 0) > 0.70) ||
            (Number(blendshapes.eyeLookUpLeft ?? 0) > 0.80 &&
              Number(blendshapes.eyeLookUpRight ?? 0) > 0.80))
      );

      const outOfBounds =
        relYaw > limitYaw ||
        relPitch < limitMinPitch ||
        relPitch > limitMaxPitch ||
        eyeDrift;

      if (outOfBounds) {
        if (this._lookAwayStartTs == null) this._lookAwayStartTs = nowMs;
        if ((nowMs - this._lookAwayStartTs) / 1000 >= Number(this.settings.lookAwayGraceSec ?? 3.0)) {
          lookAwayTriggered = true;
        }
      } else {
        this._lookAwayStartTs = null;
      }
    } else {
      this._lookAwayStartTs = null;
    }

    // 5. Evaluate Drowsiness ("UYUKLAMA TESPİT EDİLDİ! UYAN!")
    let drowsyTriggered = false;
    if (this.settings.drowsinessEnabled && facePresent && blendshapes) {
      const blinkL = Number(blendshapes.eyeBlinkLeft ?? 0);
      const blinkR = Number(blendshapes.eyeBlinkRight ?? 0);
      const pitch = headPose ? headPose.pitch - this.basePitch : 0;
      const eyesClosed = blinkL > 0.65 && blinkR > 0.65 && pitch > -30;
      if (eyesClosed) {
        if (this._drowsyStartTs == null) this._drowsyStartTs = nowMs;
        if ((nowMs - this._drowsyStartTs) / 1000 >= Number(this.settings.sleepGraceSec ?? 6.0)) {
          drowsyTriggered = true;
        }
      } else {
        this._drowsyStartTs = null;
      }
    } else {
      this._drowsyStartTs = null;
    }

    // Determine highest priority active distraction
    let detectedReason = null;
    let detectedCategory = null;
    let immediateAlert = false;

    const externalAiAlert = observation.externalAiAlert || null;
    const screenAlert = observation.screenAlert || null;

    if (phoneConfirmed) {
      detectedReason = 'TELEFON TESPİT EDİLDİ! Telefonu bırak ve derse dön.';
      detectedCategory = 'phone';
    } else if (objectConfirmed) {
      const trName = getTurkishObjectLabel(objectConfirmed);
      detectedReason = `DERS DIŞI NESNE (${trName.toUpperCase()})! Elinden bırak ve derse odaklan.`;
      detectedCategory = 'object';
    } else if (screenAlert && screenAlert.active) {
      detectedReason =
        screenAlert.reason || 'EKRAN İHLALİ! Bilgisayarda ders dışı aktivite tespit edildi.';
      detectedCategory = 'screen_distraction';
    } else if (absenceTriggered) {
      detectedReason = 'MASADAN AYRILDIN! Çalışma alanına geri dön.';
      detectedCategory = 'absence';
      immediateAlert = true; // absenceGraceSec already elapsed
    } else if (lookAwayTriggered) {
      detectedReason = 'DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN';
      detectedCategory = 'look_away';
      immediateAlert = true; // lookAwayGraceSec already elapsed
    } else if (drowsyTriggered) {
      detectedReason = 'UYUKLAMA TESPİT EDİLDİ! UYAN!';
      detectedCategory = 'drowsiness';
      immediateAlert = true; // sleepGraceSec already elapsed
    } else if (externalAiAlert && externalAiAlert.active) {
      detectedReason =
        externalAiAlert.reason || 'YAPAY ZEKA UYARISI: Ders dışı aktivite tespit edildi!';
      detectedCategory = 'ollama_ai';
    }

    // State Transitions
    const graceMs = Math.max(0, Number(this.settings.graceSec ?? 2.0)) * 1000;
    const recoveryMs = Math.max(0.2, Number(this.settings.recoverySec ?? 0.8)) * 1000;
    let warningProgress = 0;

    if (detectedReason) {
      this._recoveryStartTs = null;

      if (this.state === SESSION_STATES.MONITORING) {
        if (immediateAlert || graceMs === 0) {
          this.state = SESSION_STATES.ALERT;
          this._pendingReason = detectedReason;
          this._pendingCategory = detectedCategory;
          this._pendingStartTs = nowMs;
          this.alertCount += 1;
          this._recordLog('alert', detectedReason, detectedCategory, nowMs);
        } else {
          this.state = SESSION_STATES.WARNING;
          this._pendingReason = detectedReason;
          this._pendingCategory = detectedCategory;
          this._pendingStartTs = nowMs;
          warningProgress = 0;
        }
      } else if (this.state === SESSION_STATES.WARNING) {
        if (this._pendingCategory !== detectedCategory) {
          this._pendingReason = detectedReason;
          this._pendingCategory = detectedCategory;
          if (immediateAlert) {
            this.state = SESSION_STATES.ALERT;
            this._pendingStartTs = nowMs;
            this.alertCount += 1;
            this._recordLog('alert', detectedReason, detectedCategory, nowMs);
          } else {
            this._pendingStartTs = nowMs;
          }
        }
        const elapsedWarn = nowMs - (this._pendingStartTs ?? nowMs);
        warningProgress = graceMs > 0 ? Math.min(1, elapsedWarn / graceMs) : 1;
        if (immediateAlert || elapsedWarn >= graceMs) {
          this.state = SESSION_STATES.ALERT;
          this.alertCount += 1;
          this._recordLog('alert', detectedReason, detectedCategory, nowMs);
        }
      } else if (this.state === SESSION_STATES.ALERT) {
        // Update reason if category escalated (e.g., absence -> phone)
        if (this._pendingCategory !== detectedCategory) {
          this._pendingReason = detectedReason;
          this._pendingCategory = detectedCategory;
          this._recordLog('alert', detectedReason, detectedCategory, nowMs);
        }
      }
    } else {
      // No distraction in this frame
      if (this.state === SESSION_STATES.WARNING || this.state === SESSION_STATES.ALERT) {
        if (this._recoveryStartTs == null) {
          this._recoveryStartTs = nowMs;
        }
        if (nowMs - this._recoveryStartTs >= recoveryMs) {
          const prevState = this.state;
          this.state = SESSION_STATES.MONITORING;
          if (prevState === SESSION_STATES.ALERT) {
            this._recordLog('recovered', 'Odaklanmaya geri dönüldü.', 'recovery', nowMs);
          }
          this._pendingReason = null;
          this._pendingCategory = null;
          this._pendingStartTs = null;
          this._recoveryStartTs = null;
          this._phoneWindow = [];
          this._objectWindow = [];
          this._absenceStartTs = null;
          this._lookAwayStartTs = null;
          this._drowsyStartTs = null;
        }
      }
    }

    const distractionDurationSec =
      this.state === SESSION_STATES.ALERT && this._pendingStartTs != null
        ? Math.max(0, Math.round((nowMs - this._pendingStartTs) / 1000))
        : 0;

    return {
      state: this.state,
      activeAlert: this.state === SESSION_STATES.ALERT,
      reason:
        this.state === SESSION_STATES.ALERT || this.state === SESSION_STATES.WARNING
          ? this._pendingReason
          : null,
      category:
        this.state === SESSION_STATES.ALERT || this.state === SESSION_STATES.WARNING
          ? this._pendingCategory
          : null,
      warningProgress,
      distractionDurationSec,
      sessionCompleted: false,
      summary: this.getSummary(nowMs)
    };
  }
}
