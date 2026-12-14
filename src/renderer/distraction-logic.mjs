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

export const IGNORED_BACKGROUND_LABELS = new Set([
  'bed',
  'couch',
  'potted plant',
  'vase',
  'bench',
  'suitcase',
  'tie',
  'umbrella',
  'refrigerator',
  'oven',
  'microwave',
  'sink',
  'toilet',
  'toaster'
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
    maxYaw: 38,
    minPitch: -60,
    maxPitch: 28,
    calibratedMaxYaw: 34,
    calibratedMinPitch: -52,
    calibratedMaxPitch: 34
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
  gentleNudgeEnabled: true,
  nailBitingEnabled: true,
  postureCheckEnabled: true,
  nailBiteGraceSec: 1.8,
  postureGraceSec: 4.0,
  graceSec: 2.0,
  absenceGraceSec: 4.0,
  lookAwayGraceSec: 3.0,
  sleepGraceSec: 6.0,
  recoverySec: 0.8,
  gazeScreenTarget: null,
  gazeBookTarget: null,
  confidenceThreshold: 0.45,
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

export function isComputerStudyProfile(postureProfile) {
  return postureProfile === 'hybrid' || postureProfile === 'screen';
}

export function isAllowedStudyLabel(label, postureProfile = 'hybrid') {
  if (!label) return false;
  const key = String(label).toLowerCase();
  if (ALLOWED_STUDY_LABELS.has(key)) return true;
  return key === 'tv' && isComputerStudyProfile(postureProfile);
}

export function getTurkishObjectLabel(rawLabel, postureProfile = null) {
  if (!rawLabel) return 'Bilinmeyen Nesne';
  const key = String(rawLabel).toLowerCase();
  if (key === 'tv' && isComputerStudyProfile(postureProfile)) {
    return 'Monitör / Ekran';
  }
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

export function boxOverlapRatio(innerBox, outerBox) {
  const a = normalizeBox(innerBox);
  const b = normalizeBox(outerBox);
  if (!a || !b) return 0;
  const xOverlap = Math.max(0, Math.min(a.xMax, b.xMax) - Math.max(a.xMin, b.xMin));
  const yOverlap = Math.max(0, Math.min(a.yMax, b.yMax) - Math.max(a.yMin, b.yMin));
  const interArea = xOverlap * yOverlap;
  const innerArea = (a.xMax - a.xMin) * (a.yMax - a.yMin);
  if (innerArea <= 0) return 0;
  return interArea / innerArea;
}

export function boxIoU(boxA, boxB) {
  const a = normalizeBox(boxA);
  const b = normalizeBox(boxB);
  if (!a || !b) return 0;
  const xOverlap = Math.max(0, Math.min(a.xMax, b.xMax) - Math.max(a.xMin, b.xMin));
  const yOverlap = Math.max(0, Math.min(a.yMax, b.yMax) - Math.max(a.yMin, b.yMin));
  const interArea = xOverlap * yOverlap;
  const areaA = (a.xMax - a.xMin) * (a.yMax - a.yMin);
  const areaB = (b.xMax - b.xMin) * (b.yMax - b.yMin);
  const unionArea = areaA + areaB - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

export function isPlausiblePhoneBox(box) {
  const b = normalizeBox(box);
  if (!b) return false;
  const w = b.xMax - b.xMin;
  const h = b.yMax - b.yMin;
  if (w <= 0 || h <= 0) return false;
  const area = w * h;
  const aspectRatio = Math.max(w / h, h / w);
  return area >= 0.002 && area <= 0.25 && aspectRatio <= 4.5;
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

function landmarkVisibility(pt) {
  if (!pt || typeof pt.x !== 'number' || typeof pt.y !== 'number') return 0;
  return typeof pt.visibility === 'number' ? pt.visibility : 1;
}

/**
 * Estimates { yaw, pitch, roll } from MediaPipe PoseLandmarker landmarks (works on side profiles).
 */
export function poseLandmarksToHeadPose(landmarks, worldLandmarks = null, aspectRatio = 16 / 9) {
  if (!Array.isArray(landmarks) || landmarks.length < 13) return null;

  const noseVis = landmarkVisibility(landmarks[0]);
  const earLVis = landmarkVisibility(landmarks[7]);
  const earRVis = landmarkVisibility(landmarks[8]);
  const eyeLVis = landmarkVisibility(landmarks[2]);
  const eyeRVis = landmarkVisibility(landmarks[5]);

  if (noseVis < 0.35) return null;
  if (Math.max(earLVis, earRVis, eyeLVis, eyeRVis) < 0.35) return null;

  const useWorld = Array.isArray(worldLandmarks) && worldLandmarks.length >= 13;
  const pts = useWorld ? worldLandmarks : landmarks;
  const xScale = useWorld ? 1 : Number(aspectRatio) || 16 / 9;

  const readPt = (idx) => {
    const p = pts[idx];
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return null;
    return {
      x: p.x * xScale,
      y: p.y,
      z: Number(p.z ?? 0)
    };
  };

  const nose = readPt(0);
  if (!nose) return null;

  let earMid = null;
  if (Math.max(earLVis, earRVis) >= 0.15) {
    const pL = readPt(7);
    const pR = readPt(8);
    const wL = pL ? Math.max(0, earLVis) : 0;
    const wR = pR ? Math.max(0, earRVis) : 0;
    const wSum = wL + wR;
    if (wSum > 0) {
      earMid = {
        x: ((pL ? pL.x * wL : 0) + (pR ? pR.x * wR : 0)) / wSum,
        y: ((pL ? pL.y * wL : 0) + (pR ? pR.y * wR : 0)) / wSum,
        z: ((pL ? pL.z * wL : 0) + (pR ? pR.z * wR : 0)) / wSum
      };
    }
  }

  if (!earMid) {
    const pL = readPt(2);
    const pR = readPt(5);
    const wL = pL ? Math.max(0, eyeLVis) : 0;
    const wR = pR ? Math.max(0, eyeRVis) : 0;
    const wSum = wL + wR;
    if (wSum <= 0) return null;
    earMid = {
      x: ((pL ? pL.x * wL : 0) + (pR ? pR.x * wR : 0)) / wSum,
      y: ((pL ? pL.y * wL : 0) + (pR ? pR.y * wR : 0)) / wSum,
      z: ((pL ? pL.z * wL : 0) + (pR ? pR.z * wR : 0)) / wSum
    };
  }

  const dx = nose.x - earMid.x;
  const dy = nose.y - earMid.y;
  const dz = -(nose.z - earMid.z);
  const radToDeg = 180 / Math.PI;

  const yaw = Math.max(-120, Math.min(120, Math.atan2(dx, dz) * radToDeg));
  const horiz = Math.max(0.02, Math.hypot(dx, dz));
  const pitch = Math.max(-80, Math.min(80, -Math.atan2(dy, horiz) * radToDeg));

  let roll = 0;
  if (Math.abs(yaw) <= 40 && eyeLVis >= 0.35 && eyeRVis >= 0.35) {
    const eyeL = readPt(2);
    const eyeR = readPt(5);
    if (eyeL && eyeR) {
      const dxEye = Math.max(0.01, Math.abs(eyeR.x - eyeL.x));
      const dyEye = eyeR.y - eyeL.y;
      roll = Math.max(-45, Math.min(45, Math.atan2(dyEye, dxEye) * radToDeg));
    }
  }

  return {
    yaw: Number(yaw.toFixed(2)),
    pitch: Number(pitch.toFixed(2)),
    roll: Number(roll.toFixed(2))
  };
}

/**
 * Extracts headPose, faceBox, mouthBox and faceMetrics from PoseLandmarker landmarks.
 */
export function poseLandmarksToHeadData(landmarks, worldLandmarks = null, aspectRatio = 16 / 9) {
  const headPose = poseLandmarksToHeadPose(landmarks, worldLandmarks, aspectRatio);
  if (!headPose) return null;

  let xMin = 1;
  let yMin = 1;
  let xMax = 0;
  let yMax = 0;
  let count = 0;
  for (let i = 0; i <= 10; i += 1) {
    const pt = landmarks[i];
    if (landmarkVisibility(pt) < 0.25) continue;
    count += 1;
    if (pt.x < xMin) xMin = pt.x;
    if (pt.y < yMin) yMin = pt.y;
    if (pt.x > xMax) xMax = pt.x;
    if (pt.y > yMax) yMax = pt.y;
  }
  if (count === 0) return null;

  const rawW = xMax - xMin;
  const rawH = yMax - yMin;
  const span = Math.max(0.06, rawW, rawH);
  const cx = (xMin + xMax) / 2;
  const cy = (yMin + yMax) / 2;
  const halfW = Math.max(rawW / 2, span / 2) + 0.35 * span;
  const halfH = Math.max(rawH / 2, span / 2) + 0.45 * span;

  const faceBox = normalizeBox({
    xMin: cx - halfW,
    yMin: cy - halfH,
    xMax: cx + halfW,
    yMax: cy + halfH
  });

  let mouthBox = null;
  const mL = landmarks[9];
  const mR = landmarks[10];
  if (landmarkVisibility(mL) >= 0.3 && landmarkVisibility(mR) >= 0.3) {
    mouthBox = normalizeBox({
      xMin: Math.min(mL.x, mR.x) - 0.02,
      yMin: Math.min(mL.y, mR.y) - 0.02,
      xMax: Math.max(mL.x, mR.x) + 0.02,
      yMax: Math.max(mL.y, mR.y) + 0.02
    });
  } else {
    const nose = landmarks[0];
    mouthBox = normalizeBox({
      xMin: nose.x - 0.02,
      yMin: nose.y + 0.01,
      xMax: nose.x + 0.02,
      yMax: nose.y + 0.04
    });
  }

  const faceMetrics = {
    centerY: (faceBox.yMin + faceBox.yMax) / 2,
    eyeDist: null
  };

  return { headPose, faceBox, mouthBox, faceMetrics };
}

/**
 * Extracts shoulder-relative head height metrics from PoseLandmarker landmarks
 * to detect sleeping postures (head collapsed on desk, slouched/buried in arms)
 * from both frontal and side-profile views.
 */
export function extractPoseSleepMetrics(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 13) return null;

  const visL = landmarkVisibility(landmarks[11]);
  const visR = landmarkVisibility(landmarks[12]);
  const shoulderVis = Math.max(visL, visR);
  if (shoulderVis < 0.35) return null;

  let sxSum = 0;
  let sySum = 0;
  let swSum = 0;
  if (visL >= 0.35 && landmarks[11]) {
    sxSum += landmarks[11].x * visL;
    sySum += landmarks[11].y * visL;
    swSum += visL;
  }
  if (visR >= 0.35 && landmarks[12]) {
    sxSum += landmarks[12].x * visR;
    sySum += landmarks[12].y * visR;
    swSum += visR;
  }
  if (swSum <= 0) return null;
  const shoulderMidX = sxSum / swSum;
  const shoulderMidY = sySum / swSum;

  const headIndices = [0, 7, 8, 2, 5];
  let hxSum = 0;
  let hySum = 0;
  let hCount = 0;
  for (const idx of headIndices) {
    const pt = landmarks[idx];
    if (landmarkVisibility(pt) >= 0.25) {
      hxSum += pt.x;
      hySum += pt.y;
      hCount += 1;
    }
  }

  let headOccluded = false;
  if (hCount === 0) {
    for (const idx of [0, 7, 8]) {
      const pt = landmarks[idx];
      if (
        pt &&
        typeof pt.x === 'number' &&
        typeof pt.y === 'number' &&
        pt.x >= 0 &&
        pt.x <= 1 &&
        pt.y >= 0 &&
        pt.y <= 1
      ) {
        hxSum += pt.x;
        hySum += pt.y;
        hCount += 1;
      }
    }
    if (hCount === 0) return null;
    headOccluded = true;
  }

  const headX = hxSum / hCount;
  const headY = hySum / hCount;
  const headAboveShoulder = Number((shoulderMidY - headY).toFixed(4));

  return {
    headX,
    headY,
    shoulderMidX,
    shoulderMidY,
    headAboveShoulder,
    shoulderVis,
    headOccluded
  };
}

export function buildForbiddenLabelMap(
  categories = DEFAULT_SETTINGS.categories,
  postureProfile = null
) {
  const map = new Map();
  const cfg = { ...DEFAULT_SETTINGS.categories, ...(categories || {}) };
  const allowMonitor = isComputerStudyProfile(postureProfile);

  for (const [catKey, labels] of Object.entries(DISTRACTION_CATEGORIES)) {
    if (!cfg[catKey]) continue;
    for (const label of labels) {
      if (label === 'tv' && allowMonitor) continue;
      map.set(label, catKey);
    }
  }
  return map;
}

export function extractEyeGazeVector(blendshapes) {
  if (!blendshapes || typeof blendshapes !== 'object') return null;
  const outL = Number(blendshapes.eyeLookOutLeft ?? 0);
  const inL = Number(blendshapes.eyeLookInLeft ?? 0);
  const outR = Number(blendshapes.eyeLookOutRight ?? 0);
  const inR = Number(blendshapes.eyeLookInRight ?? 0);
  const upL = Number(blendshapes.eyeLookUpLeft ?? 0);
  const upR = Number(blendshapes.eyeLookUpRight ?? 0);
  const downL = Number(blendshapes.eyeLookDownLeft ?? 0);
  const downR = Number(blendshapes.eyeLookDownRight ?? 0);

  // Positive eyeH = looking right from camera view, negative = left; eyeV positive = up
  const lookRight = (inL + outR) / 2;
  const lookLeft = (outL + inR) / 2;
  const eyeH = Number(Math.max(-1, Math.min(1, lookRight - lookLeft)).toFixed(3));
  const eyeV = Number(Math.max(-1, Math.min(1, (upL + upR) / 2 - (downL + downR) / 2)).toFixed(3));
  return { eyeH, eyeV };
}

function normalizedTargetDist(yaw, pitch, target, tolYaw, tolPitch) {
  const dyaw = (yaw - Number(target.yaw || 0)) / tolYaw;
  const dpitch = (pitch - Number(target.pitch || 0)) / tolPitch;
  return Math.hypot(dyaw, dpitch);
}

function segmentCorridorInfo(yaw, pitch, screenTarget, bookTarget, tolYaw, tolPitch) {
  const ax = Number(screenTarget.yaw || 0);
  const ay = Number(screenTarget.pitch || 0);
  const bx = Number(bookTarget.yaw || 0);
  const by = Number(bookTarget.pitch || 0);
  const dx = (bx - ax) / tolYaw;
  const dy = (by - ay) / tolPitch;
  const len2 = dx * dx + dy * dy;
  const px = (yaw - ax) / tolYaw;
  const py = (pitch - ay) / tolPitch;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
  const dist = Math.hypot(px - t * dx, py - t * dy);
  return { dist, t };
}

function isTargetAllowed(target, postureProfile) {
  if (postureProfile === 'desk') return target === 'book';
  if (postureProfile === 'screen') return target === 'screen';
  return target === 'screen' || target === 'book';
}

function getDisallowedReason(target, postureProfile) {
  if (target === 'screen' && postureProfile === 'desk') {
    return 'DEFTER MODU: Ekrana değil kitaba odaklan!';
  }
  if (target === 'book' && postureProfile === 'screen') {
    return 'EKRAN MODU: Bilgisayar ekranına odaklan!';
  }
  return 'DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN';
}

export function classifyGazeTarget({
  headPose,
  blendshapes = null,
  faceSource = 'face_mesh',
  postureProfile = 'hybrid',
  screenTarget = null,
  bookTarget = null,
  baseYaw = 0,
  basePitch = 0,
  hasCalibration = false
} = {}) {
  if (!headPose || typeof headPose.yaw !== 'number' || typeof headPose.pitch !== 'number') {
    return {
      target: 'unknown',
      labelTr: 'Algılanmadı',
      allowed: true,
      reason: null,
      eyeDrift: false,
      calibratedMatch: false
    };
  }

  const isPoseProfile = faceSource === 'pose_profile';
  const profile = POSTURE_PROFILES[postureProfile] || POSTURE_PROFILES.hybrid;
  const hasNamedTargets = Boolean(screenTarget || bookTarget);
  const eyeVec = !isPoseProfile ? extractEyeGazeVector(blendshapes) : null;

  if (hasNamedTargets) {
    const yaw = headPose.yaw;
    const pitch = headPose.pitch;
    const scrTolYaw = 30 + (isPoseProfile ? 12 : 0);
    const scrTolPitch = 24 + (isPoseProfile ? 8 : 0);
    const bookTolYaw = 30 + (isPoseProfile ? 12 : 0);
    const bookTolPitch = 26 + (isPoseProfile ? 8 : 0);

    const dScreen = screenTarget
      ? normalizedTargetDist(yaw, pitch, screenTarget, scrTolYaw, scrTolPitch)
      : Infinity;
    const dBook = bookTarget
      ? normalizedTargetDist(yaw, pitch, bookTarget, bookTolYaw, bookTolPitch)
      : Infinity;

    let matchedTarget = null;
    let matchedTargetRef = null;

    if (dScreen <= 1.0 || dBook <= 1.0) {
      if (dScreen <= dBook) {
        matchedTarget = 'screen';
        matchedTargetRef = screenTarget;
      } else {
        matchedTarget = 'book';
        matchedTargetRef = bookTarget;
      }
    } else if (screenTarget && bookTarget) {
      const cor = segmentCorridorInfo(yaw, pitch, screenTarget, bookTarget, 28, 22);
      if (cor.dist <= 1.0) {
        matchedTarget = cor.t < 0.5 ? 'screen' : 'book';
        matchedTargetRef = cor.t < 0.5 ? screenTarget : bookTarget;
      }
    } else if (postureProfile === 'hybrid') {
      if (
        screenTarget &&
        !bookTarget &&
        pitch <= Number(screenTarget.pitch || 0) - 15 &&
        pitch >= Number(screenTarget.pitch || 0) - 60 &&
        Math.abs(yaw - Number(screenTarget.yaw || 0)) <= 38
      ) {
        matchedTarget = 'book';
      } else if (
        bookTarget &&
        !screenTarget &&
        pitch >= Number(bookTarget.pitch || 0) + 12 &&
        pitch <= Number(bookTarget.pitch || 0) + 54 &&
        Math.abs(yaw - Number(bookTarget.yaw || 0)) <= 42
      ) {
        matchedTarget = 'screen';
      }
    }

    let eyeDrift = false;
    if (matchedTarget && matchedTargetRef && eyeVec && typeof matchedTargetRef.eyeH === 'number') {
      if (
        Math.abs(eyeVec.eyeH - matchedTargetRef.eyeH) > 0.65 ||
        Math.abs(eyeVec.eyeV - Number(matchedTargetRef.eyeV ?? 0)) > 0.75
      ) {
        eyeDrift = true;
      }
    }

    if (matchedTarget && !eyeDrift) {
      const allowed = isTargetAllowed(matchedTarget, postureProfile);
      return {
        target: matchedTarget,
        labelTr: matchedTarget === 'screen' ? 'Ekran' : 'Kitap',
        allowed,
        reason: allowed ? null : getDisallowedReason(matchedTarget, postureProfile),
        eyeDrift: false,
        calibratedMatch: true
      };
    }

    return {
      target: 'outside',
      labelTr: 'Dışarı',
      allowed: false,
      reason: 'DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN',
      eyeDrift,
      calibratedMatch: false
    };
  }

  // Case B: Uncalibrated / single-point baseline calibration
  const relYaw = Math.abs(headPose.yaw - baseYaw);
  const relPitch = headPose.pitch - basePitch;
  const limitYaw =
    (hasCalibration ? profile.calibratedMaxYaw : profile.maxYaw) +
    (isPoseProfile ? 12 : 0);
  const limitMinPitch =
    (hasCalibration ? profile.calibratedMinPitch : profile.minPitch) -
    (isPoseProfile ? 8 : 0);
  const limitMaxPitch =
    (hasCalibration ? profile.calibratedMaxPitch : profile.maxPitch) +
    (isPoseProfile ? 8 : 0);

  const ignoreEyeUpForMonitorGlance =
    postureProfile === 'hybrid' && headPose.pitch < -10;
  const eyeDrift =
    !isPoseProfile &&
    Boolean(
      blendshapes &&
        ((Number(blendshapes.eyeLookOutLeft ?? 0) > 0.78 &&
          Number(blendshapes.eyeLookInRight ?? 0) > 0.70) ||
          (Number(blendshapes.eyeLookOutRight ?? 0) > 0.78 &&
            Number(blendshapes.eyeLookInLeft ?? 0) > 0.70) ||
          (!ignoreEyeUpForMonitorGlance &&
            Number(blendshapes.eyeLookUpLeft ?? 0) > 0.80 &&
            Number(blendshapes.eyeLookUpRight ?? 0) > 0.80))
    );

  const outOfBounds =
    relYaw > limitYaw ||
    relPitch < limitMinPitch ||
    relPitch > limitMaxPitch ||
    eyeDrift;

  if (outOfBounds) {
    return {
      target: 'outside',
      labelTr: 'Dışarı',
      allowed: false,
      reason: 'DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN',
      eyeDrift,
      calibratedMatch: false
    };
  }

  let inferredTarget = 'screen';
  if (postureProfile === 'desk') {
    inferredTarget = 'book';
  } else if (postureProfile === 'hybrid' && (relPitch <= -16 || headPose.pitch <= -18)) {
    inferredTarget = 'book';
  }

  return {
    target: inferredTarget,
    labelTr: inferredTarget === 'book' ? 'Kitap' : 'Ekran',
    allowed: true,
    reason: null,
    eyeDrift: false,
    calibratedMatch: false
  };
}

export class FocusSessionEvaluator {
  constructor(initialSettings = {}) {
    this.settings = this._mergeSettings(initialSettings);
    this.state = SESSION_STATES.IDLE;
    this.baseYaw = 0;
    this.basePitch = 0;
    this.baseRoll = 0;
    this.baseFaceY = null;
    this.baseEyeDist = null;
    this.baseHeadAboveShoulder = null;
    this.hasCalibration = false;
    this.screenTarget = this.settings.gazeScreenTarget || null;
    this.bookTarget = this.settings.gazeBookTarget || null;
    this.lastValidPose = null;
    this.lastValidFaceMetrics = null;
    this.lastValidPoseMetrics = null;
    this.lastValidBlendshapes = null;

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

    // Motion tracking for sleep stillness detection
    this._prevHeadPos = null;
    this._prevHandCenters = [];
    this._prevMotionTs = null;
    this._sleepReason = null;

    // Rolling windows for anti-flicker
    this._phoneWindow = [];
    this._objectWindow = [];

    // Timers for continuous absence / look-away / drowsiness / gentle nudges
    this._absenceStartTs = null;
    this._lookAwayStartTs = null;
    this._drowsyStartTs = null;
    this._nailBiteStartTs = null;
    this._postureStartTs = null;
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
    if (Object.prototype.hasOwnProperty.call(partial || {}, 'gazeScreenTarget')) {
      this.screenTarget = partial.gazeScreenTarget || null;
    }
    if (Object.prototype.hasOwnProperty.call(partial || {}, 'gazeBookTarget')) {
      this.bookTarget = partial.gazeBookTarget || null;
    }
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

  calibrate(
    pose = this.lastValidPose,
    faceMetrics = this.lastValidFaceMetrics,
    poseMetrics = this.lastValidPoseMetrics
  ) {
    if (!pose || typeof pose.yaw !== 'number' || typeof pose.pitch !== 'number') {
      return false;
    }
    this.baseYaw = pose.yaw;
    this.basePitch = pose.pitch;
    this.baseRoll = typeof pose.roll === 'number' ? pose.roll : 0;
    if (faceMetrics && typeof faceMetrics.centerY === 'number') {
      this.baseFaceY = faceMetrics.centerY;
      this.baseEyeDist = faceMetrics.eyeDist || this.baseEyeDist;
    } else if (
      poseMetrics &&
      typeof poseMetrics.headY === 'number' &&
      poseMetrics.headAboveShoulder > 0.04
    ) {
      this.baseFaceY = poseMetrics.headY;
    }
    if (
      poseMetrics &&
      typeof poseMetrics.headAboveShoulder === 'number' &&
      poseMetrics.headAboveShoulder > 0.04
    ) {
      this.baseHeadAboveShoulder = poseMetrics.headAboveShoulder;
    }
    this.hasCalibration = true;
    this._lookAwayStartTs = null;
    this._postureStartTs = null;
    this._drowsyStartTs = null;
    this._sleepReason = null;
    return true;
  }

  resetCalibration() {
    this.baseYaw = 0;
    this.basePitch = 0;
    this.baseRoll = 0;
    this.baseFaceY = null;
    this.baseEyeDist = null;
    this.baseHeadAboveShoulder = null;
    this.hasCalibration = false;
    this.screenTarget = null;
    this.bookTarget = null;
    this.settings.gazeScreenTarget = null;
    this.settings.gazeBookTarget = null;
  }

  calibrateTarget(
    kind,
    pose = this.lastValidPose,
    blendshapes = this.lastValidBlendshapes
  ) {
    if (!pose || typeof pose.yaw !== 'number' || typeof pose.pitch !== 'number') {
      return null;
    }
    const eyeVec = extractEyeGazeVector(blendshapes);
    const target = {
      yaw: Number(pose.yaw),
      pitch: Number(pose.pitch),
      eyeH: eyeVec ? eyeVec.eyeH : 0,
      eyeV: eyeVec ? eyeVec.eyeV : 0
    };
    if (kind === 'screen') {
      this.screenTarget = target;
      this.settings.gazeScreenTarget = target;
    } else if (kind === 'book') {
      this.bookTarget = target;
      this.settings.gazeBookTarget = target;
    } else {
      return null;
    }
    this._lookAwayStartTs = null;
    return target;
  }

  setGazeTargets(screenTarget = null, bookTarget = null) {
    this.screenTarget = screenTarget || null;
    this.bookTarget = bookTarget || null;
    this.settings.gazeScreenTarget = this.screenTarget;
    this.settings.gazeBookTarget = this.bookTarget;
  }

  classifyCurrentGaze(observation = {}) {
    if (!observation || !observation.facePresent || !observation.headPose) {
      return {
        target: 'unknown',
        labelTr: 'Algılanmadı',
        allowed: true,
        reason: null,
        eyeDrift: false,
        calibratedMatch: false
      };
    }
    return classifyGazeTarget({
      headPose: observation.headPose,
      blendshapes: observation.blendshapes || null,
      faceSource: observation.faceSource || 'face_mesh',
      postureProfile: this.settings.postureProfile,
      screenTarget: this.screenTarget,
      bookTarget: this.bookTarget,
      baseYaw: this.baseYaw,
      basePitch: this.basePitch,
      hasCalibration: this.hasCalibration
    });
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
    this._sleepReason = null;
    this._prevHeadPos = null;
    this._prevHandCenters = [];
    this._prevMotionTs = null;
    this._nailBiteStartTs = null;
    this._postureStartTs = null;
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
    const fingertips = Array.isArray(observation.fingertips) ? observation.fingertips : [];
    const mouthBox = observation.mouthBox ? normalizeBox(observation.mouthBox) : null;
    const faceMetrics = observation.faceMetrics || null;
    const poseMetrics = observation.poseMetrics || null;
    const faceBox = observation.faceBox ? normalizeBox(observation.faceBox) : null;
    const facePresent = Boolean(observation.facePresent);
    const faceSource = observation.faceSource || 'face_mesh';
    const posePresent = Boolean(observation.posePresent);
    const headPose = observation.headPose || null;
    const blendshapes = observation.blendshapes || null;

    if (facePresent && headPose) {
      this.lastValidPose = headPose;
    }
    if (facePresent && blendshapes) {
      this.lastValidBlendshapes = blendshapes;
    }
    if (facePresent && faceMetrics && typeof faceMetrics.centerY === 'number') {
      this.lastValidFaceMetrics = faceMetrics;
      if (this.baseFaceY == null) {
        this.baseFaceY = faceMetrics.centerY;
        this.baseEyeDist = faceMetrics.eyeDist || null;
        if (headPose && typeof headPose.roll === 'number') {
          this.baseRoll = headPose.roll;
        }
      }
    }
    if (
      poseMetrics &&
      poseMetrics.shoulderVis >= 0.35 &&
      typeof poseMetrics.headAboveShoulder === 'number'
    ) {
      this.lastValidPoseMetrics = poseMetrics;
      if (this.baseHeadAboveShoulder == null && poseMetrics.headAboveShoulder > 0.04) {
        this.baseHeadAboveShoulder = poseMetrics.headAboveShoulder;
      }
      if (
        this.baseFaceY == null &&
        typeof poseMetrics.headY === 'number' &&
        poseMetrics.headAboveShoulder > 0.04
      ) {
        this.baseFaceY = poseMetrics.headY;
      }
    }

    // Motion / Stillness Estimation for Sleep Sensor
    const headPos = faceBox
      ? boxCenter(faceBox)
      : poseMetrics && typeof poseMetrics.headX === 'number' && typeof poseMetrics.headY === 'number'
        ? { x: poseMetrics.headX, y: poseMetrics.headY }
        : faceMetrics && typeof faceMetrics.centerY === 'number'
          ? { x: 0.5, y: faceMetrics.centerY }
          : null;
    const handCenters = handBoxes.map(boxCenter).filter(Boolean);
    let headSpeed = 0;
    let handSpeed = 0;
    if (this._prevMotionTs != null) {
      const dtSec = (nowMs - this._prevMotionTs) / 1000;
      if (dtSec > 0 && dtSec <= 2.5) {
        const effDt = Math.max(0.05, dtSec);
        if (headPos && this._prevHeadPos) {
          headSpeed = Math.hypot(headPos.x - this._prevHeadPos.x, headPos.y - this._prevHeadPos.y) / effDt;
        }
        if (handCenters.length > 0 && this._prevHandCenters.length > 0) {
          let maxMinDist = 0;
          for (const hc of handCenters) {
            let minDist = Infinity;
            for (const prevHc of this._prevHandCenters) {
              const d = Math.hypot(hc.x - prevHc.x, hc.y - prevHc.y);
              if (d < minDist) minDist = d;
            }
            if (minDist < Infinity && minDist > maxMinDist) {
              maxMinDist = minDist;
            }
          }
          handSpeed = maxMinDist / effDt;
        }
      }
    }
    this._prevHeadPos = headPos;
    this._prevHandCenters = handCenters;
    this._prevMotionTs = nowMs;
    const isStill = headSpeed <= 0.055 && handSpeed <= 0.11;

    const threshold = Number(this.settings.confidenceThreshold ?? 0.45);
    const forbiddenMap = buildForbiddenLabelMap(
      this.settings.categories,
      this.settings.postureProfile
    );

    const studyHardwareBoxes = objects
      .filter((o) => {
        const lbl = String(o.label || '').toLowerCase();
        const score = Number(o.score ?? 0);
        if (lbl === 'book') {
          return (!o.persisted && score >= 0.15) || (o.persisted && score >= 0.24);
        }
        return (
          (lbl === 'laptop' || lbl === 'keyboard' || lbl === 'mouse') &&
          score >= 0.35
        );
      })
      .map((o) => normalizeBox(o.box))
      .filter(Boolean);

    // 1. Evaluate Phone Detection
    let phoneSignal = false;
    const minPhoneScore = Math.max(
      threshold,
      this.settings.phoneMode === 'strict' ? 0.45 : 0.50
    );
    const phones = objects.filter((o) => {
      if (String(o.label).toLowerCase() !== 'cell phone') return false;
      if (!forbiddenMap.has('cell phone')) return false;
      if (Number(o.score ?? 0) < minPhoneScore) return false;
      const pBox = normalizeBox(o.box);
      if (!isPlausiblePhoneBox(pBox)) return false;
      const overlapsStudyItem = studyHardwareBoxes.some(
        (sb) => boxOverlapRatio(pBox, sb) > 0.5
      );
      return !overlapsStudyItem;
    });

    if (phones.length > 0) {
      if (this.settings.phoneMode === 'strict') {
        phoneSignal = true;
      } else {
        for (const phone of phones) {
          const pBox = normalizeBox(phone.box);
          const pScore = Number(phone.score ?? 0);
          const center = boxCenter(pBox);
          const nearHand = handBoxes.some((hb) => boxesNearOrOverlap(pBox, hb, 0.08));
          const heldUp = Boolean(center && center.y < 0.65 && pScore >= 0.65);
          let moved = false;
          if (center && this._lastPhoneCenter) {
            const dist = Math.hypot(
              center.x - this._lastPhoneCenter.x,
              center.y - this._lastPhoneCenter.y
            );
            if (dist > 0.045 && pScore >= 0.60) moved = true;
          }
          if (center) this._lastPhoneCenter = center;

          if (nearHand || heldUp || moved) {
            phoneSignal = true;
            break;
          }
        }
      }
    } else {
      this._lastPhoneCenter = null;
    }

    const phoneHits = this._pushWindow(this._phoneWindow, phoneSignal, 5);
    const phoneConfirmed =
      this.state === SESSION_STATES.ALERT ? phoneSignal : phoneHits >= 3;

    // 2. Evaluate Other Non-Study Objects (excluding cell phone & allowed/background items)
    let objectSignal = null;
    for (const obj of objects) {
      const label = String(obj.label || '').toLowerCase();
      if (
        label === 'cell phone' ||
        label === 'person' ||
        isAllowedStudyLabel(label, this.settings.postureProfile) ||
        IGNORED_BACKGROUND_LABELS.has(label)
      ) {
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
    if (!personPresent && !facePresent && !posePresent) {
      if (this._absenceStartTs == null) this._absenceStartTs = nowMs;
      if ((nowMs - this._absenceStartTs) / 1000 >= Number(this.settings.absenceGraceSec ?? 4.0)) {
        absenceTriggered = true;
      }
    } else {
      this._absenceStartTs = null;
    }

    // 4. Evaluate Looking Away ("DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN")
    let lookAwayTriggered = false;
    let lookAwayReason = 'DERSTEN KOPTUN! KİTAP/EKRANA ODAKLAN';
    const gazeInfo =
      facePresent && headPose
        ? classifyGazeTarget({
            headPose,
            blendshapes,
            faceSource,
            postureProfile: this.settings.postureProfile,
            screenTarget: this.screenTarget,
            bookTarget: this.bookTarget,
            baseYaw: this.baseYaw,
            basePitch: this.basePitch,
            hasCalibration: this.hasCalibration
          })
        : {
            target: 'unknown',
            labelTr: 'Algılanmadı',
            allowed: true,
            reason: null,
            eyeDrift: false,
            calibratedMatch: false
          };

    if (facePresent && headPose) {
      if (!gazeInfo.allowed && gazeInfo.target !== 'unknown') {
        if (this._lookAwayStartTs == null) this._lookAwayStartTs = nowMs;
        if ((nowMs - this._lookAwayStartTs) / 1000 >= Number(this.settings.lookAwayGraceSec ?? 3.0)) {
          lookAwayTriggered = true;
          lookAwayReason = gazeInfo.reason || lookAwayReason;
        }
      } else {
        this._lookAwayStartTs = null;
      }
    } else {
      this._lookAwayStartTs = null;
    }

    // 5. Multi-Signal Sleep Sensor ("Uyuma Sensörü" — posture + stillness, never missing eyes alone)
    let drowsyTriggered = false;
    let sleepProgress = 0;
    let sleepPostureDetected = false;
    if (this.settings.drowsinessEnabled) {
      const headY = poseMetrics?.headY ?? faceMetrics?.centerY ?? null;
      const headDrop =
        this.baseFaceY != null && headY != null ? headY - this.baseFaceY : null;
      const relPitch = headPose ? headPose.pitch - this.basePitch : 0;
      const relRoll = headPose ? Math.abs(headPose.roll - this.baseRoll) : 0;
      const blinkL = Number(blendshapes?.eyeBlinkLeft ?? 0);
      const blinkR = Number(blendshapes?.eyeBlinkRight ?? 0);
      const eyesClearlyClosed = Boolean(
        facePresent &&
          blendshapes &&
          faceSource !== 'pose_profile' &&
          blinkL > 0.72 &&
          blinkR > 0.72
      );

      const headOnDesk = Boolean(
        (posePresent || facePresent) &&
          isStill &&
          ((poseMetrics &&
            poseMetrics.shoulderVis >= 0.35 &&
            poseMetrics.headAboveShoulder <= 0.035 &&
            (this.baseHeadAboveShoulder == null ||
              this.baseHeadAboveShoulder - poseMetrics.headAboveShoulder >= 0.065)) ||
            (headDrop != null && headDrop >= 0.16))
      );

      const headSlumpedBack = Boolean(
        facePresent &&
          headPose &&
          isStill &&
          ((eyesClearlyClosed && relPitch >= 16) ||
            (headPose.pitch >= 20 && relPitch >= 22))
      );

      const eyesClosedInSleepPosture = Boolean(
        eyesClearlyClosed &&
          isStill &&
          !(relPitch < -25 && (headDrop == null || headDrop < 0.09)) &&
          (relRoll >= 16 ||
            relPitch >= 14 ||
            (headDrop != null && headDrop >= 0.08))
      );

      const headSideSlumpAsleep = Boolean(
        facePresent && headPose && isStill && relRoll >= 28
      );

      sleepPostureDetected = Boolean(
        headOnDesk || headSlumpedBack || eyesClosedInSleepPosture || headSideSlumpAsleep
      );

      if (sleepPostureDetected) {
        if (this._drowsyStartTs == null) this._drowsyStartTs = nowMs;
        const sleepGraceSec = Math.max(2, Number(this.settings.sleepGraceSec ?? 6.0));
        const elapsedSleepSec = (nowMs - this._drowsyStartTs) / 1000;
        sleepProgress = Math.min(1, elapsedSleepSec / sleepGraceSec);
        const sleepReason = headOnDesk
          ? 'UYUMA TESPİT EDİLDİ! Başını masaya koyma, uyan ve derse dön!'
          : headSlumpedBack
            ? 'UYUMA TESPİT EDİLDİ! Başın geriye düştü, uyan ve derse dön!'
            : 'UYUMA TESPİT EDİLDİ! Uyan ve derse odaklan!';
        if (elapsedSleepSec >= sleepGraceSec) {
          drowsyTriggered = true;
          this._sleepReason = sleepReason;
        }
      } else {
        this._drowsyStartTs = null;
        this._sleepReason = null;
        sleepProgress = 0;
      }
    } else {
      this._drowsyStartTs = null;
      this._sleepReason = null;
      sleepProgress = 0;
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
    } else if (drowsyTriggered) {
      detectedReason = this._sleepReason || 'UYUMA TESPİT EDİLDİ! Uyan ve derse odaklan!';
      detectedCategory = 'drowsiness';
      immediateAlert = true; // sleepGraceSec already elapsed
    } else if (lookAwayTriggered) {
      detectedReason = lookAwayReason;
      detectedCategory = 'look_away';
      immediateAlert = true; // lookAwayGraceSec already elapsed
    } else if (externalAiAlert && externalAiAlert.active) {
      if (externalAiAlert.category === 'sleep') {
        if (this.settings.drowsinessEnabled && isStill) {
          detectedReason =
            externalAiAlert.reason || 'UYUMA TESPİT EDİLDİ! Uyan ve derse odaklan!';
          detectedCategory = 'drowsiness';
        }
      } else {
        detectedReason =
          externalAiAlert.reason || 'YAPAY ZEKA UYARISI: Ders dışı aktivite tespit edildi!';
        detectedCategory = 'ollama_ai';
      }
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
          this._sleepReason = null;
        }
      }
    }

    const distractionDurationSec =
      this.state === SESSION_STATES.ALERT && this._pendingStartTs != null
        ? Math.max(0, Math.round((nowMs - this._pendingStartTs) / 1000))
        : 0;

    // 6. Gentle Nudge Checks (Nail Biting & Posture Correction — calm minik bip-bip)
    let gentleNudge = { active: false, type: null, reason: null };
    if (this.settings.gentleNudgeEnabled && this.state !== SESSION_STATES.ALERT) {
      // 6a. Nail Biting
      let nailHit = false;
      if (this.settings.nailBitingEnabled && mouthBox && fingertips.length > 0) {
        const drinkNearMouth = objects.some((o) => {
          const lbl = String(o.label || '').toLowerCase();
          return (
            (lbl === 'cup' || lbl === 'bottle' || lbl === 'wine glass') &&
            boxesNearOrOverlap(o.box, mouthBox, 0.05)
          );
        });
        if (!drinkNearMouth) {
          nailHit = fingertips.some(
            (pt) =>
              pt &&
              pt.x >= mouthBox.xMin - 0.035 &&
              pt.x <= mouthBox.xMax + 0.035 &&
              pt.y >= mouthBox.yMin - 0.035 &&
              pt.y <= mouthBox.yMax + 0.035
          );
        }
      }
      if (nailHit) {
        if (this._nailBiteStartTs == null) this._nailBiteStartTs = nowMs;
        if ((nowMs - this._nailBiteStartTs) / 1000 >= Number(this.settings.nailBiteGraceSec ?? 1.8)) {
          gentleNudge = {
            active: true,
            type: 'nail_biting',
            reason: 'Tırnaklarını yeme! Ellerini yüzünden indir.'
          };
        }
      } else {
        this._nailBiteStartTs = null;
      }

      // 6b. Posture / Slouching Correction
      let postureHit = false;
      if (
        !gentleNudge.active &&
        this.settings.postureCheckEnabled &&
        facePresent &&
        faceMetrics &&
        this.baseFaceY != null
      ) {
        const slouched = faceMetrics.centerY - this.baseFaceY > 0.085;
        const tooClose =
          this.baseEyeDist && faceMetrics.eyeDist
            ? faceMetrics.eyeDist / this.baseEyeDist > 1.28
            : false;
        const headSlumped = headPose ? Math.abs(headPose.roll - this.baseRoll) > 22 : false;
        postureHit = slouched || tooClose || headSlumped;
      }
      if (postureHit) {
        if (this._postureStartTs == null) this._postureStartTs = nowMs;
        if ((nowMs - this._postureStartTs) / 1000 >= Number(this.settings.postureGraceSec ?? 4.0)) {
          gentleNudge = {
            active: true,
            type: 'bad_posture',
            reason: 'Duruşunu düzelt! Dik otur.'
          };
        }
      } else {
        this._postureStartTs = null;
      }
    } else {
      this._nailBiteStartTs = null;
      this._postureStartTs = null;
    }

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
      sleepProgress,
      sleepPostureDetected,
      gaze: {
        target: gazeInfo.target,
        labelTr: gazeInfo.labelTr,
        allowed: gazeInfo.allowed,
        calibratedMatch: gazeInfo.calibratedMatch
      },
      gentleNudge,
      sessionCompleted: false,
      summary: this.getSummary(nowMs)
    };
  }
}
