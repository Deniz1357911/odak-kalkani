'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let logic;

test.before(async () => {
  const modUrl = pathToFileURL(
    path.resolve(__dirname, '..', 'src', 'renderer', 'distraction-logic.mjs')
  ).href;
  logic = await import(modUrl);
});

function focusedFrame(nowMs, extra = {}) {
  return {
    nowMs,
    facePresent: true,
    headPose: { yaw: 0, pitch: -10, roll: 0 },
    blendshapes: { eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1 },
    handBoxes: [],
    objects: [{ label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.95 } }],
    ...extra
  };
}

test('phone in hand triggers WARNING then ALERT after graceSec, and recovers when returned', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const evaluator = new FocusSessionEvaluator({ graceSec: 2.0, recoverySec: 1.5 });
  evaluator.start(1000);

  const phoneInHand = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'cell phone', score: 0.82, box: { xMin: 0.45, yMin: 0.72, xMax: 0.55, yMax: 0.88 } }
    ],
    handBoxes: [{ xMin: 0.44, yMin: 0.70, xMax: 0.56, yMax: 0.85 }]
  };

  // Frame 1-2: rolling window has < 3 hits -> still MONITORING
  let res = evaluator.evaluateFrame(focusedFrame(1200, phoneInHand));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  res = evaluator.evaluateFrame(focusedFrame(1300, phoneInHand));
  assert.equal(res.state, SESSION_STATES.MONITORING);

  // Frame 3: 3/5 hits -> WARNING
  res = evaluator.evaluateFrame(focusedFrame(1400, phoneInHand));
  assert.equal(res.state, SESSION_STATES.WARNING);
  assert.equal(res.category, 'phone');

  // Frame 3: still within 2.0s grace period
  res = evaluator.evaluateFrame(focusedFrame(2800, phoneInHand));
  assert.equal(res.state, SESSION_STATES.WARNING);

  // Frame 4: past 2.0s grace -> ALERT
  res = evaluator.evaluateFrame(focusedFrame(3500, phoneInHand));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.activeAlert, true);
  assert.match(res.reason, /TELEFON/i);

  // Return to study -> must stay ALERT until recoverySec (1.5s) passes
  res = evaluator.evaluateFrame(focusedFrame(4000));
  assert.equal(res.state, SESSION_STATES.ALERT);

  res = evaluator.evaluateFrame(focusedFrame(5600));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  assert.equal(res.activeAlert, false);
});

test('phone untouched far from hand on desk is ignored in interaction mode, triggered in strict mode', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;

  const deskPhone = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.7, yMax: 0.9 } },
      // Phone lying near bottom-right corner far from hand
      { label: 'cell phone', score: 0.85, box: { xMin: 0.80, yMin: 0.82, xMax: 0.90, yMax: 0.95 } }
    ],
    handBoxes: [{ xMin: 0.25, yMin: 0.65, xMax: 0.35, yMax: 0.75 }]
  };

  const interEval = new FocusSessionEvaluator({ phoneMode: 'interaction', graceSec: 1.0 });
  interEval.start(1000);
  for (let t = 1200; t <= 4000; t += 200) {
    const res = interEval.evaluateFrame(focusedFrame(t, deskPhone));
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }

  const strictEval = new FocusSessionEvaluator({ phoneMode: 'strict', graceSec: 1.0 });
  strictEval.start(1000);
  strictEval.evaluateFrame(focusedFrame(1200, deskPhone));
  strictEval.evaluateFrame(focusedFrame(1400, deskPhone));
  strictEval.evaluateFrame(focusedFrame(1600, deskPhone));
  const res = strictEval.evaluateFrame(focusedFrame(2700, deskPhone));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'phone');
});

test('non-study object near hand triggers alert, while allowed book/laptop near hand never triggers', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;

  const studyItems = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.1, yMin: 0.1, xMax: 0.9, yMax: 0.9 } },
      { label: 'book', score: 0.9, box: { xMin: 0.4, yMin: 0.6, xMax: 0.6, yMax: 0.8 } },
      { label: 'laptop', score: 0.9, box: { xMin: 0.2, yMin: 0.4, xMax: 0.5, yMax: 0.7 } }
    ],
    handBoxes: [{ xMin: 0.42, yMin: 0.62, xMax: 0.52, yMax: 0.72 }]
  };

  const ev = new FocusSessionEvaluator({ graceSec: 1.0 });
  ev.start(1000);
  for (let t = 1200; t <= 3500; t += 200) {
    const res = ev.evaluateFrame(focusedFrame(t, studyItems));
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }

  const remoteInHand = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.1, yMin: 0.1, xMax: 0.9, yMax: 0.9 } },
      { label: 'remote', score: 0.78, box: { xMin: 0.42, yMin: 0.62, xMax: 0.50, yMax: 0.74 } }
    ],
    handBoxes: [{ xMin: 0.40, yMin: 0.60, xMax: 0.52, yMax: 0.75 }]
  };

  ev.evaluateFrame(focusedFrame(4000, remoteInHand));
  ev.evaluateFrame(focusedFrame(4200, remoteInHand));
  const alertRes = ev.evaluateFrame(focusedFrame(5500, remoteInHand));
  assert.equal(alertRes.state, SESSION_STATES.ALERT);
  assert.equal(alertRes.category, 'object');
  assert.match(alertRes.reason, /Kumanda/i);
});

test('absence from desk triggers after absenceGraceSec', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ absenceGraceSec: 3.0 });
  ev.start(1000);

  const emptyFrame = (nowMs) => ({
    nowMs,
    facePresent: false,
    headPose: null,
    handBoxes: [],
    objects: []
  });

  let res = ev.evaluateFrame(emptyFrame(1500));
  assert.equal(res.state, SESSION_STATES.MONITORING);

  res = ev.evaluateFrame(emptyFrame(3500));
  assert.equal(res.state, SESSION_STATES.MONITORING);

  res = ev.evaluateFrame(emptyFrame(4600));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'absence');
  assert.match(res.reason, /MASADAN AYRILDIN/i);
});

test('downward notebook gaze allowed in hybrid/desk modes while horizontal look-away triggers', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'hybrid', lookAwayGraceSec: 3.0 });
  ev.start(1000);

  // Looking down -40 deg at notebook should stay MONITORING
  for (let t = 1200; t <= 6000; t += 500) {
    const res = ev.evaluateFrame(focusedFrame(t, { headPose: { yaw: 5, pitch: -40, roll: 0 } }));
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }

  // Looking far sideways (yaw 55 deg) for >= 3.0s should trigger look_away
  ev.evaluateFrame(focusedFrame(6500, { headPose: { yaw: 55, pitch: 0, roll: 0 } }));
  const res = ev.evaluateFrame(focusedFrame(9700, { headPose: { yaw: 55, pitch: 0, roll: 0 } }));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'look_away');
});

test('calibration shifts head pose baseline accurately', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'screen', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  // Side-mounted camera sees user naturally at yaw=35 deg
  ev.evaluateFrame(focusedFrame(1200, { headPose: { yaw: 35, pitch: -5, roll: 0 } }));
  assert.equal(ev.calibrate(), true);
  assert.equal(ev.baseYaw, 35);

  // Staying around yaw=40 deg is only +5 deg relative -> MONITORING
  const res = ev.evaluateFrame(focusedFrame(4000, { headPose: { yaw: 40, pitch: -5, roll: 0 } }));
  assert.equal(res.state, SESSION_STATES.MONITORING);
});

test('single-frame glitch is filtered out by rolling window', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ graceSec: 0 });
  ev.start(1000);

  const phoneHit = {
    objects: [{ label: 'cell phone', score: 0.9, box: { xMin: 0.4, yMin: 0.3, xMax: 0.5, yMax: 0.5 } }],
    handBoxes: [{ xMin: 0.38, yMin: 0.28, xMax: 0.52, yMax: 0.52 }]
  };

  // Single 1-frame spike followed by normal frames
  let res = ev.evaluateFrame(focusedFrame(1200, phoneHit));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  res = ev.evaluateFrame(focusedFrame(1400));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  res = ev.evaluateFrame(focusedFrame(1600));
  assert.equal(res.state, SESSION_STATES.MONITORING);
});

test('matrixToHeadPose extracts zero angles for identity and valid yaw for Y-rotation', () => {
  const { matrixToHeadPose } = logic;
  const identity = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ];
  const poseId = matrixToHeadPose(identity);
  assert.equal(poseId.yaw, 0);
  assert.equal(poseId.pitch, 0);
  assert.equal(poseId.roll, 0);

  // Column-major Y rotation by +30 deg
  const rad = (30 * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rotY = [
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    0, 0, 0, 1
  ];
  const poseY = matrixToHeadPose(rotY);
  assert.ok(Math.abs(poseY.yaw - 30) < 0.5, `Expected ~30 deg yaw, got ${poseY.yaw}`);
});

test('externalAiAlert from Ollama triggers WARNING then ALERT and recovers when cleared', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ graceSec: 1.5, recoverySec: 1.5 });
  ev.start(1000);

  const aiAlert = { active: true, reason: 'YAPAY ZEKA UYARISI: Oyun konsolu tutuyor' };

  let res = ev.evaluateFrame(focusedFrame(1200, { externalAiAlert: aiAlert }));
  assert.equal(res.state, SESSION_STATES.WARNING);
  assert.equal(res.category, 'ollama_ai');

  res = ev.evaluateFrame(focusedFrame(3000, { externalAiAlert: aiAlert }));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.activeAlert, true);
  assert.match(res.reason, /Oyun konsolu/i);

  // Clear Ollama alert -> stays ALERT until recoverySec (1.5s) elapses
  res = ev.evaluateFrame(focusedFrame(3500, { externalAiAlert: null }));
  assert.equal(res.state, SESSION_STATES.ALERT);

  res = ev.evaluateFrame(focusedFrame(5100, { externalAiAlert: null }));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  assert.equal(res.activeAlert, false);
});

test('desk mode flags head lifted up away from book while calibrated downward gaze is allowed', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'desk', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  // Calibrate at normal book-reading angle (-28 deg)
  ev.evaluateFrame(focusedFrame(1200, { headPose: { yaw: 0, pitch: -28, roll: 0 } }));
  assert.equal(ev.calibrate(), true);

  // Reading book comfortably around -28 deg -> MONITORING
  let res = ev.evaluateFrame(focusedFrame(4000, { headPose: { yaw: 4, pitch: -30, roll: 0 } }));
  assert.equal(res.state, SESSION_STATES.MONITORING);

  // Lifting head up to pitch +5 (+33 deg relative > calibratedMaxPitch 16) for >= 2.0s -> ALERT
  ev.evaluateFrame(focusedFrame(4500, { headPose: { yaw: 0, pitch: 5, roll: 0 } }));
  res = ev.evaluateFrame(focusedFrame(6700, { headPose: { yaw: 0, pitch: 5, roll: 0 } }));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'look_away');
});

test('screen mode flags looking down at lap while normal screen gaze is allowed', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'screen', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  let res = ev.evaluateFrame(focusedFrame(3500, { headPose: { yaw: 0, pitch: -5, roll: 0 } }));
  assert.equal(res.state, SESSION_STATES.MONITORING);

  ev.evaluateFrame(focusedFrame(4000, { headPose: { yaw: 0, pitch: -32, roll: 0 } }));
  res = ev.evaluateFrame(focusedFrame(6200, { headPose: { yaw: 0, pitch: -32, roll: 0 } }));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'look_away');
});

test('eye-gaze drift triggers look_away even with straight head', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'screen', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  const gazeAway = {
    headPose: { yaw: 0, pitch: 0, roll: 0 },
    blendshapes: {
      eyeBlinkLeft: 0.1,
      eyeBlinkRight: 0.1,
      eyeLookOutLeft: 0.82,
      eyeLookInRight: 0.75
    }
  };

  // Single-eye jitter must NOT trigger
  ev.evaluateFrame(focusedFrame(1100, {
    headPose: { yaw: 0, pitch: 0, roll: 0 },
    blendshapes: { eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1, eyeLookOutLeft: 0.82, eyeLookInRight: 0.2 }
  }));
  let res = ev.evaluateFrame(focusedFrame(3500, {
    headPose: { yaw: 0, pitch: 0, roll: 0 },
    blendshapes: { eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1, eyeLookOutLeft: 0.82, eyeLookInRight: 0.2 }
  }));
  assert.equal(res.state, SESSION_STATES.MONITORING);

  // Both eyes drifting strongly triggers ALERT
  ev.evaluateFrame(focusedFrame(4000, gazeAway));
  res = ev.evaluateFrame(focusedFrame(6200, gazeAway));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'look_away');
});

test('screenAlert triggers WARNING then ALERT and recovers when back on task', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ graceSec: 1.5, recoverySec: 1.5 });
  ev.start(1000);

  const screenAlert = {
    active: true,
    category: 'game',
    reason: 'EKRAN İHLALİ: Oyun tespit edildi (VALORANT)'
  };

  let res = ev.evaluateFrame(focusedFrame(1200, { screenAlert }));
  assert.equal(res.state, SESSION_STATES.WARNING);
  assert.equal(res.category, 'screen_distraction');

  res = ev.evaluateFrame(focusedFrame(3000, { screenAlert }));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.match(res.reason, /VALORANT/i);

  res = ev.evaluateFrame(focusedFrame(3500, { screenAlert: null }));
  assert.equal(res.state, SESSION_STATES.ALERT);

  res = ev.evaluateFrame(focusedFrame(5100, { screenAlert: null }));
  assert.equal(res.state, SESSION_STATES.MONITORING);
});

test('rapid recovery clears internal rolling buffers cleanly without re-triggering', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ graceSec: 1.0, recoverySec: 0.8 });
  ev.start(1000);

  const phoneHit = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'cell phone', score: 0.85, box: { xMin: 0.4, yMin: 0.3, xMax: 0.5, yMax: 0.5 } }
    ],
    handBoxes: [{ xMin: 0.38, yMin: 0.28, xMax: 0.52, yMax: 0.52 }]
  };

  ev.evaluateFrame(focusedFrame(1100, phoneHit));
  ev.evaluateFrame(focusedFrame(1200, phoneHit));
  ev.evaluateFrame(focusedFrame(1300, phoneHit));
  let res = ev.evaluateFrame(focusedFrame(2400, phoneHit));
  assert.equal(res.state, SESSION_STATES.ALERT);

  // Clean frames for 0.9s (> recoverySec 0.8s)
  ev.evaluateFrame(focusedFrame(2600));
  res = ev.evaluateFrame(focusedFrame(3500));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  assert.equal(ev._phoneWindow.length, 0);
  assert.equal(ev._objectWindow.length, 0);

  // A single noisy phone frame right after recovery must NOT re-trigger
  res = ev.evaluateFrame(focusedFrame(3700, phoneHit));
  assert.equal(res.state, SESSION_STATES.MONITORING);
});

test('bed and couch background items are ignored and never trigger alerts', () => {
  const { FocusSessionEvaluator, SESSION_STATES, IGNORED_BACKGROUND_LABELS } = logic;
  assert.equal(IGNORED_BACKGROUND_LABELS.has('bed'), true);
  assert.equal(IGNORED_BACKGROUND_LABELS.has('couch'), true);

  const ev = new FocusSessionEvaluator({ phoneMode: 'strict', graceSec: 0.5 });
  ev.start(1000);
  const roomClutter = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'bed', score: 0.92, box: { xMin: 0.0, yMin: 0.4, xMax: 0.9, yMax: 0.95 } },
      { label: 'couch', score: 0.85, box: { xMin: 0.0, yMin: 0.5, xMax: 0.6, yMax: 0.9 } }
    ],
    handBoxes: [{ xMin: 0.3, yMin: 0.6, xMax: 0.4, yMax: 0.7 }]
  };
  for (let t = 1100; t <= 3000; t += 200) {
    const res = ev.evaluateFrame(focusedFrame(t, roomClutter));
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }
});

test('low-confidence or book-overlapping fake cell phone detections do not trigger false phone alert', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ graceSec: 0.5 });
  ev.start(1000);

  const fakePhoneFrames = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'book', score: 0.8, box: { xMin: 0.35, yMin: 0.55, xMax: 0.65, yMax: 0.85 } },
      // Overlapping >50% with book -> false phone detection
      { label: 'cell phone', score: 0.75, box: { xMin: 0.40, yMin: 0.60, xMax: 0.52, yMax: 0.78 } },
      // Separate low-confidence (<0.50) phone noise
      { label: 'cell phone', score: 0.40, box: { xMin: 0.10, yMin: 0.60, xMax: 0.18, yMax: 0.72 } }
    ],
    handBoxes: [{ xMin: 0.38, yMin: 0.58, xMax: 0.54, yMax: 0.80 }]
  };

  for (let t = 1100; t <= 3000; t += 200) {
    const res = ev.evaluateFrame(focusedFrame(t, fakePhoneFrames));
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }
});

test('nail biting emits gentleNudge without red ALERT, ignores cup sipping, and respects toggles', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ nailBiteGraceSec: 1.8 });
  ev.start(1000);

  const bitingFrame = {
    mouthBox: { xMin: 0.46, yMin: 0.36, xMax: 0.54, yMax: 0.41 },
    fingertips: [{ x: 0.50, y: 0.39 }]
  };

  let res = ev.evaluateFrame(focusedFrame(1200, bitingFrame));
  assert.equal(res.gentleNudge.active, false);

  res = ev.evaluateFrame(focusedFrame(3100, bitingFrame));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  assert.equal(res.activeAlert, false);
  assert.equal(res.gentleNudge.active, true);
  assert.equal(res.gentleNudge.type, 'nail_biting');

  // Cup near mouth (drinking water) must NOT trigger nail biting
  const drinkingFrame = {
    mouthBox: { xMin: 0.46, yMin: 0.36, xMax: 0.54, yMax: 0.41 },
    fingertips: [{ x: 0.50, y: 0.39 }],
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'cup', score: 0.8, box: { xMin: 0.44, yMin: 0.34, xMax: 0.56, yMax: 0.48 } }
    ]
  };
  res = ev.evaluateFrame(focusedFrame(3500, drinkingFrame));
  assert.equal(res.gentleNudge.active, false);

  // Disabled toggle suppresses nail biting nudge
  ev.updateSettings({ nailBitingEnabled: false });
  res = ev.evaluateFrame(focusedFrame(6000, bitingFrame));
  assert.equal(res.gentleNudge.active, false);
});

test('slouching or leaning too close emits bad_posture gentleNudge and respects toggle', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureGraceSec: 4.0 });
  ev.start(1000);

  // Baseline initialized from first face frame
  let res = ev.evaluateFrame(
    focusedFrame(1100, { faceMetrics: { centerY: 0.35, eyeDist: 0.10 } })
  );
  assert.equal(res.gentleNudge.active, false);

  // Slouching down (+0.11 > 0.085) for >= 4.0s
  ev.evaluateFrame(focusedFrame(1500, { faceMetrics: { centerY: 0.46, eyeDist: 0.10 } }));
  res = ev.evaluateFrame(focusedFrame(5600, { faceMetrics: { centerY: 0.46, eyeDist: 0.10 } }));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  assert.equal(res.activeAlert, false);
  assert.equal(res.gentleNudge.active, true);
  assert.equal(res.gentleNudge.type, 'bad_posture');

  // Toggle off disables gentleNudge
  ev.updateSettings({ gentleNudgeEnabled: false });
  res = ev.evaluateFrame(focusedFrame(6000, { faceMetrics: { centerY: 0.46, eyeDist: 0.10 } }));
  assert.equal(res.gentleNudge.active, false);
});

test('boxIoU computes disjoint, identical, and overlapping box ratios accurately', () => {
  const { boxIoU } = logic;
  const a = { xMin: 0.1, yMin: 0.2, xMax: 0.5, yMax: 0.6 };
  const b = { xMin: 0.6, yMin: 0.2, xMax: 0.9, yMax: 0.6 };
  assert.equal(boxIoU(a, b), 0);
  assert.ok(Math.abs(boxIoU(a, a) - 1) < 1e-6);

  // Overlapping right half of 0.4x0.4 box `a` with shifted 0.4x0.4 box `c`: inter = 0.2*0.4 = 0.08, union = 0.16+0.16-0.08 = 0.24 => 1/3
  const c = { xMin: 0.3, yMin: 0.2, xMax: 0.7, yMax: 0.6 };
  assert.ok(Math.abs(boxIoU(a, c) - 1 / 3) < 1e-6);
});

function makePoseLandmarks({
  nose = { x: 0.5, y: 0.4, z: -0.15, visibility: 0.95 },
  eyeL = { x: 0.54, y: 0.36, z: -0.1, visibility: 0.9 },
  eyeR = { x: 0.46, y: 0.36, z: -0.1, visibility: 0.9 },
  earL = { x: 0.58, y: 0.38, z: 0.0, visibility: 0.9 },
  earR = { x: 0.42, y: 0.38, z: 0.0, visibility: 0.9 },
  mouthL = { x: 0.52, y: 0.44, z: -0.12, visibility: 0.85 },
  mouthR = { x: 0.48, y: 0.44, z: -0.12, visibility: 0.85 }
} = {}) {
  const arr = Array.from({ length: 15 }, (_, idx) => ({
    x: 0.5,
    y: 0.4,
    z: 0,
    visibility: idx <= 10 ? 0.5 : 0.9
  }));
  arr[0] = nose;
  arr[2] = eyeL;
  arr[5] = eyeR;
  arr[7] = earL;
  arr[8] = earR;
  arr[9] = mouthL;
  arr[10] = mouthR;
  return arr;
}

test('poseLandmarksToHeadPose and poseLandmarksToHeadData handle frontal, 80-deg side profile, pitch and low-visibility rejection', () => {
  const { poseLandmarksToHeadPose, poseLandmarksToHeadData } = logic;

  // Frontal world landmarks
  const frontalWorld = makePoseLandmarks({
    nose: { x: 0, y: 0, z: -0.15, visibility: 0.95 },
    eyeL: { x: 0.04, y: -0.04, z: -0.1, visibility: 0.9 },
    eyeR: { x: -0.04, y: -0.04, z: -0.1, visibility: 0.9 },
    earL: { x: 0.08, y: 0, z: 0, visibility: 0.9 },
    earR: { x: -0.08, y: 0, z: 0, visibility: 0.9 }
  });
  const frontalPose = poseLandmarksToHeadPose(makePoseLandmarks(), frontalWorld);
  assert.ok(frontalPose);
  assert.ok(Math.abs(frontalPose.yaw) < 2);
  assert.ok(Math.abs(frontalPose.pitch) < 2);

  // ~80-deg side profile facing +X
  const sideWorld = makePoseLandmarks({
    nose: { x: 0.14, y: 0, z: -0.025, visibility: 0.95 },
    earL: { x: 0, y: 0, z: 0, visibility: 0.1 },
    earR: { x: 0, y: 0, z: 0, visibility: 0.95 },
    eyeL: { x: 0.08, y: -0.03, z: -0.02, visibility: 0.2 },
    eyeR: { x: 0.08, y: -0.03, z: -0.02, visibility: 0.9 }
  });
  const sideLm = makePoseLandmarks({
    earL: { x: 0.45, y: 0.38, z: 0, visibility: 0.1 },
    earR: { x: 0.42, y: 0.38, z: 0, visibility: 0.95 }
  });
  const sideData = poseLandmarksToHeadData(sideLm, sideWorld);
  assert.ok(sideData);
  assert.ok(sideData.headPose.yaw > 70 && sideData.headPose.yaw < 88, `Expected ~80° yaw, got ${sideData.headPose.yaw}`);
  assert.equal(sideData.headPose.roll, 0);
  assert.ok(sideData.faceBox && sideData.mouthBox && sideData.faceMetrics);

  // Looking down at book -> negative pitch
  const downWorld = makePoseLandmarks({
    nose: { x: 0, y: 0.09, z: -0.12, visibility: 0.95 },
    earL: { x: 0.08, y: 0, z: 0, visibility: 0.9 },
    earR: { x: -0.08, y: 0, z: 0, visibility: 0.9 }
  });
  const downPose = poseLandmarksToHeadPose(makePoseLandmarks(), downWorld);
  assert.ok(downPose.pitch < -25, `Expected negative pitch, got ${downPose.pitch}`);

  // Looking up -> positive pitch
  const upWorld = makePoseLandmarks({
    nose: { x: 0, y: -0.09, z: -0.12, visibility: 0.95 },
    earL: { x: 0.08, y: 0, z: 0, visibility: 0.9 },
    earR: { x: -0.08, y: 0, z: 0, visibility: 0.9 }
  });
  const upPose = poseLandmarksToHeadPose(makePoseLandmarks(), upWorld);
  assert.ok(upPose.pitch > 25, `Expected positive pitch, got ${upPose.pitch}`);

  // Low nose visibility -> null
  const occludedLm = makePoseLandmarks({
    nose: { x: 0.5, y: 0.4, z: 0, visibility: 0.1 }
  });
  assert.equal(poseLandmarksToHeadPose(occludedLm, frontalWorld), null);
});

test('side-profile pose_profile session tolerates jitter, avoids absence when posePresent, and triggers look_away when lifting head', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({
    postureProfile: 'desk',
    lookAwayGraceSec: 2.0,
    absenceGraceSec: 2.0
  });
  ev.start(1000);

  // Calibrate at 72 deg side profile reading book at -28 deg pitch
  assert.equal(ev.calibrate({ yaw: 72, pitch: -28, roll: 0 }, { centerY: 0.4, eyeDist: null }), true);

  // Slight side-profile yaw jitter (+30 deg relative <= calibratedMaxYaw 24 + 12 = 36) should stay MONITORING,
  // even when objectDetector misses 'person' and only posePresent is true
  for (let t = 1500; t <= 4500; t += 500) {
    const res = ev.evaluateFrame({
      nowMs: t,
      facePresent: true,
      faceSource: 'pose_profile',
      posePresent: true,
      headPose: { yaw: 102, pitch: -30, roll: 0 },
      blendshapes: { eyeLookOutLeft: 0.9, eyeLookInRight: 0.9 },
      objects: []
    });
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }

  // Lifting head sharply upward (+5 deg vs -28 deg = +33 deg > 16 + 8 = 24) triggers look_away
  ev.evaluateFrame({
    nowMs: 5000,
    facePresent: true,
    faceSource: 'pose_profile',
    posePresent: true,
    headPose: { yaw: 72, pitch: 5, roll: 0 },
    objects: []
  });
  const resAway = ev.evaluateFrame({
    nowMs: 7200,
    facePresent: true,
    faceSource: 'pose_profile',
    posePresent: true,
    headPose: { yaw: 72, pitch: 5, roll: 0 },
    objects: []
  });
  assert.equal(resAway.state, SESSION_STATES.ALERT);
  assert.equal(resAway.category, 'look_away');
});

test('fresh low-confidence side book suppresses false overlapping phone, while stale persisted low-score book does not', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;

  // Fresh side-angle book at score 0.18 (>= 0.15) suppresses overlapping phone
  const evFresh = new FocusSessionEvaluator({ phoneMode: 'strict', graceSec: 0.5 });
  evFresh.start(1000);
  const freshBookFrames = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'book', score: 0.18, persisted: false, box: { xMin: 0.35, yMin: 0.55, xMax: 0.65, yMax: 0.85 } },
      { label: 'cell phone', score: 0.72, box: { xMin: 0.42, yMin: 0.60, xMax: 0.54, yMax: 0.78 } }
    ],
    handBoxes: [{ xMin: 0.40, yMin: 0.58, xMax: 0.55, yMax: 0.80 }]
  };
  for (let t = 1100; t <= 2500; t += 200) {
    const res = evFresh.evaluateFrame(focusedFrame(t, freshBookFrames));
    assert.equal(res.state, SESSION_STATES.MONITORING);
  }

  // Stale persisted book at score 0.18 (< 0.24) must NOT suppress a real cell phone
  const evStale = new FocusSessionEvaluator({ phoneMode: 'strict', graceSec: 0.5 });
  evStale.start(1000);
  const staleBookFrames = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'book', score: 0.18, persisted: true, box: { xMin: 0.35, yMin: 0.55, xMax: 0.65, yMax: 0.85 } },
      { label: 'cell phone', score: 0.72, box: { xMin: 0.42, yMin: 0.60, xMax: 0.54, yMax: 0.78 } }
    ],
    handBoxes: [{ xMin: 0.40, yMin: 0.58, xMax: 0.55, yMax: 0.80 }]
  };
  evStale.evaluateFrame(focusedFrame(1100, staleBookFrames));
  evStale.evaluateFrame(focusedFrame(1300, staleBookFrames));
  evStale.evaluateFrame(focusedFrame(1500, staleBookFrames));
  const alertRes = evStale.evaluateFrame(focusedFrame(2200, staleBookFrames));
  assert.equal(alertRes.state, SESSION_STATES.ALERT);
  assert.equal(alertRes.category, 'phone');
});

test('extractPoseSleepMetrics detects upright vs desk-collapsed head and returns null without visible shoulders', () => {
  const { extractPoseSleepMetrics } = logic;
  const lm = makePoseLandmarks({
    nose: { x: 0.5, y: 0.34, z: -0.1, visibility: 0.9 },
    eyeL: { x: 0.53, y: 0.31, z: -0.1, visibility: 0.9 },
    eyeR: { x: 0.47, y: 0.31, z: -0.1, visibility: 0.9 },
    earL: { x: 0.56, y: 0.33, z: 0, visibility: 0.9 },
    earR: { x: 0.44, y: 0.33, z: 0, visibility: 0.9 }
  });
  lm[11] = { x: 0.62, y: 0.58, z: 0, visibility: 0.9 };
  lm[12] = { x: 0.38, y: 0.58, z: 0, visibility: 0.9 };

  const upright = extractPoseSleepMetrics(lm);
  assert.ok(upright);
  assert.ok(upright.headAboveShoulder > 0.20, `Expected >0.20, got ${upright.headAboveShoulder}`);
  assert.equal(upright.headOccluded, false);

  // Head collapsed on desk (head buried down near shoulder level, face landmarks occluded)
  const collapsedLm = makePoseLandmarks({
    nose: { x: 0.5, y: 0.59, z: 0, visibility: 0.1 },
    eyeL: { x: 0.52, y: 0.58, z: 0, visibility: 0.1 },
    eyeR: { x: 0.48, y: 0.58, z: 0, visibility: 0.1 },
    earL: { x: 0.54, y: 0.57, z: 0, visibility: 0.1 },
    earR: { x: 0.46, y: 0.57, z: 0, visibility: 0.1 }
  });
  collapsedLm[11] = { x: 0.62, y: 0.58, z: 0, visibility: 0.85 };
  collapsedLm[12] = { x: 0.38, y: 0.58, z: 0, visibility: 0.85 };

  const collapsed = extractPoseSleepMetrics(collapsedLm);
  assert.ok(collapsed);
  assert.ok(collapsed.headAboveShoulder <= 0.02, `Expected <=0.02, got ${collapsed.headAboveShoulder}`);
  assert.equal(collapsed.headOccluded, true);

  // Missing / low-visibility shoulders -> null
  collapsedLm[11].visibility = 0.1;
  collapsedLm[12].visibility = 0.2;
  assert.equal(extractPoseSleepMetrics(collapsedLm), null);
});

test('missing eyes or side-profile upright studying never falsely triggers sleep sensor', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ sleepGraceSec: 4.0, absenceGraceSec: 4.0 });
  ev.start(1000);
  ev.calibrate(
    { yaw: 68, pitch: -15, roll: 0 },
    null,
    { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 }
  );

  for (let t = 1200; t <= 18000; t += 500) {
    const res = ev.evaluateFrame({
      nowMs: t,
      facePresent: true,
      faceSource: 'pose_profile',
      posePresent: true,
      headPose: { yaw: 68, pitch: -15, roll: 0 },
      blendshapes: null,
      poseMetrics: { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 },
      objects: [{ label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } }]
    });
    assert.equal(res.state, SESSION_STATES.MONITORING);
    assert.equal(res.sleepPostureDetected, false);
    assert.equal(res.sleepProgress, 0);
  }
});

test('looking down reading a book at normal height never triggers sleep sensor', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'desk', sleepGraceSec: 4.0 });
  ev.start(1000);

  ev.evaluateFrame(focusedFrame(1100, {
    headPose: { yaw: 0, pitch: -18, roll: 0 },
    faceMetrics: { centerY: 0.35, eyeDist: 0.10 },
    poseMetrics: { headX: 0.5, headY: 0.35, shoulderMidY: 0.58, headAboveShoulder: 0.23, shoulderVis: 0.9 }
  }));
  assert.equal(ev.calibrate(), true);

  for (let t = 1500; t <= 12000; t += 500) {
    const res = ev.evaluateFrame(focusedFrame(t, {
      headPose: { yaw: 2, pitch: -34, roll: 0 },
      blendshapes: { eyeBlinkLeft: 0.85, eyeBlinkRight: 0.85 },
      faceMetrics: { centerY: 0.39, eyeDist: 0.10 },
      poseMetrics: { headX: 0.5, headY: 0.39, shoulderMidY: 0.58, headAboveShoulder: 0.19, shoulderVis: 0.9 }
    }));
    assert.equal(res.state, SESSION_STATES.MONITORING);
    assert.equal(res.sleepPostureDetected, false);
  }
});

test('head collapsed on desk while motionless triggers sleep sensor after sleepGraceSec and recovers on wake-up', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ sleepGraceSec: 5.0, recoverySec: 0.8 });
  ev.start(1000);

  // Upright baseline
  ev.evaluateFrame(focusedFrame(1100, {
    posePresent: true,
    poseMetrics: { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 },
    faceBox: { xMin: 0.42, yMin: 0.24, xMax: 0.58, yMax: 0.44 }
  }));

  // Head collapses onto desk (motion frame at t=1600, then motionless from t=2000 onward)
  const sleepingDesk = (nowMs) => ({
    nowMs,
    facePresent: false,
    posePresent: true,
    poseMetrics: { headX: 0.5, headY: 0.59, shoulderMidY: 0.58, headAboveShoulder: -0.01, shoulderVis: 0.9, headOccluded: true },
    handBoxes: [],
    objects: [{ label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.35, xMax: 0.8, yMax: 0.95 } }]
  });

  // Transition frame while head is moving down onto desk -> stillness not yet reached
  let res = ev.evaluateFrame(sleepingDesk(1600));
  assert.equal(res.sleepPostureDetected, false);

  // Still on desk at t=2000 -> sleep timer starts
  res = ev.evaluateFrame(sleepingDesk(2000));
  assert.equal(res.sleepPostureDetected, true);
  assert.equal(res.state, SESSION_STATES.MONITORING);

  res = ev.evaluateFrame(sleepingDesk(4500));
  assert.equal(res.sleepPostureDetected, true);
  assert.ok(Math.abs(res.sleepProgress - 0.5) < 0.05);
  assert.equal(res.state, SESSION_STATES.MONITORING);

  res = ev.evaluateFrame(sleepingDesk(7100));
  assert.equal(res.state, SESSION_STATES.ALERT);
  assert.equal(res.category, 'drowsiness');
  assert.match(res.reason, /Masaya koyma|UYUMA/i);

  // Wake up -> recovers cleanly
  ev.evaluateFrame(focusedFrame(7500, {
    posePresent: true,
    poseMetrics: { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 },
    faceBox: { xMin: 0.42, yMin: 0.24, xMax: 0.58, yMax: 0.44 }
  }));
  res = ev.evaluateFrame(focusedFrame(8400, {
    posePresent: true,
    poseMetrics: { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 },
    faceBox: { xMin: 0.42, yMin: 0.24, xMax: 0.58, yMax: 0.44 }
  }));
  assert.equal(res.state, SESSION_STATES.MONITORING);
  assert.equal(res.sleepProgress, 0);
});

test('active hand or head movement prevents sleep sensor from triggering while writing/adjusting', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ sleepGraceSec: 4.0 });
  ev.start(1000);

  ev.evaluateFrame(focusedFrame(1100, {
    posePresent: true,
    poseMetrics: { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 }
  }));

  // Slumped head position but hand is moving significantly every 0.4s (e.g. writing or adjusting)
  for (let i = 0; i < 20; i += 1) {
    const t = 1500 + i * 400;
    const handX = i % 2 === 0 ? 0.30 : 0.42;
    const res = ev.evaluateFrame(focusedFrame(t, {
      posePresent: true,
      poseMetrics: { headX: 0.5, headY: 0.56, shoulderMidY: 0.58, headAboveShoulder: 0.02, shoulderVis: 0.9 },
      handBoxes: [{ xMin: handX, yMin: 0.6, xMax: handX + 0.1, yMax: 0.72 }]
    }));
    assert.equal(res.state, SESSION_STATES.MONITORING);
    assert.equal(res.sleepPostureDetected, false);
  }
});

test('eyes closed with tilted head OR head slumped back while motionless triggers drowsiness with priority over look_away', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;

  // Case A: tilted head + closed eyes
  const evTilt = new FocusSessionEvaluator({ sleepGraceSec: 4.0, lookAwayGraceSec: 2.0 });
  evTilt.start(1000);
  evTilt.evaluateFrame(focusedFrame(1100, { headPose: { yaw: 0, pitch: -5, roll: 0 } }));
  const tiltFrame = (nowMs) => focusedFrame(nowMs, {
    headPose: { yaw: 0, pitch: -5, roll: 20 },
    blendshapes: { eyeBlinkLeft: 0.85, eyeBlinkRight: 0.85 }
  });
  evTilt.evaluateFrame(tiltFrame(1500));
  const resTilt = evTilt.evaluateFrame(tiltFrame(5600));
  assert.equal(resTilt.state, SESSION_STATES.ALERT);
  assert.equal(resTilt.category, 'drowsiness');

  // Case B: head slumped back while motionless (exceeds lookAway pitch limit too, drowsiness wins!)
  const evBack = new FocusSessionEvaluator({ postureProfile: 'screen', sleepGraceSec: 4.0, lookAwayGraceSec: 2.0 });
  evBack.start(1000);
  evBack.evaluateFrame(focusedFrame(1100, { headPose: { yaw: 0, pitch: 0, roll: 0 } }));
  const backFrame = (nowMs) => focusedFrame(nowMs, {
    headPose: { yaw: 0, pitch: 26, roll: 0 },
    blendshapes: { eyeBlinkLeft: 0.2, eyeBlinkRight: 0.2 }
  });
  evBack.evaluateFrame(backFrame(1500));
  const resBack = evBack.evaluateFrame(backFrame(5600));
  assert.equal(resBack.state, SESSION_STATES.ALERT);
  assert.equal(resBack.category, 'drowsiness');
  assert.match(resBack.reason, /geriye düştü|UYUMA/i);
});

test('drowsinessEnabled=false disables both posture sleep detection and Ollama sleep alerts', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ drowsinessEnabled: false, sleepGraceSec: 2.0, graceSec: 0 });
  ev.start(1000);

  ev.evaluateFrame(focusedFrame(1100, {
    posePresent: true,
    poseMetrics: { headX: 0.5, headY: 0.34, shoulderMidY: 0.58, headAboveShoulder: 0.24, shoulderVis: 0.9 }
  }));

  for (let t = 1500; t <= 6000; t += 500) {
    const res = ev.evaluateFrame({
      nowMs: t,
      facePresent: false,
      posePresent: true,
      poseMetrics: { headX: 0.5, headY: 0.59, shoulderMidY: 0.58, headAboveShoulder: -0.01, shoulderVis: 0.9 },
      externalAiAlert: { active: true, category: 'sleep', reason: 'Masada uyuyor' },
      objects: [{ label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.3, xMax: 0.8, yMax: 0.9 } }]
    });
    assert.equal(res.state, SESSION_STATES.MONITORING);
    assert.equal(res.sleepPostureDetected, false);
  }
});

test('monitor (tv) and mouse in hybrid/screen modes are allowed, while phone in front of monitor still alerts', () => {
  const {
    FocusSessionEvaluator,
    SESSION_STATES,
    buildForbiddenLabelMap,
    getTurkishObjectLabel,
    isAllowedStudyLabel
  } = logic;

  assert.equal(isAllowedStudyLabel('tv', 'hybrid'), true);
  assert.equal(isAllowedStudyLabel('tv', 'screen'), true);
  assert.equal(isAllowedStudyLabel('tv', 'desk'), false);
  assert.equal(getTurkishObjectLabel('tv', 'hybrid'), 'Monitör / Ekran');
  assert.equal(getTurkishObjectLabel('tv', 'desk'), 'Televizyon / Ekran');
  assert.equal(buildForbiddenLabelMap(undefined, 'hybrid').has('tv'), false);
  assert.equal(buildForbiddenLabelMap(undefined, 'screen').has('tv'), false);
  assert.equal(buildForbiddenLabelMap(undefined, 'desk').has('tv'), true);

  // Hand holding mouse near/overlapping monitor in hybrid & screen modes -> never alerts
  for (const profile of ['hybrid', 'screen']) {
    const ev = new FocusSessionEvaluator({ postureProfile: profile, graceSec: 0.5 });
    ev.start(1000);
    const frameData = {
      objects: [
        { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
        { label: 'tv', score: 0.85, box: { xMin: 0.35, yMin: 0.30, xMax: 0.75, yMax: 0.72 } },
        { label: 'mouse', score: 0.75, box: { xMin: 0.58, yMin: 0.65, xMax: 0.68, yMax: 0.76 } }
      ],
      handBoxes: [{ xMin: 0.56, yMin: 0.62, xMax: 0.70, yMax: 0.78 }]
    };
    for (let t = 1200; t <= 3500; t += 200) {
      const res = ev.evaluateFrame(focusedFrame(t, frameData));
      assert.equal(res.state, SESSION_STATES.MONITORING);
    }
  }

  // Real cell phone held in front of monitor in hybrid mode STILL triggers phone alert
  const evPhone = new FocusSessionEvaluator({ postureProfile: 'hybrid', graceSec: 0.5 });
  evPhone.start(1000);
  const phoneInFrontOfMonitor = {
    objects: [
      { label: 'person', score: 0.9, box: { xMin: 0.2, yMin: 0.1, xMax: 0.8, yMax: 0.9 } },
      { label: 'tv', score: 0.85, box: { xMin: 0.35, yMin: 0.30, xMax: 0.75, yMax: 0.72 } },
      { label: 'cell phone', score: 0.80, box: { xMin: 0.48, yMin: 0.42, xMax: 0.58, yMax: 0.60 } }
    ],
    handBoxes: [{ xMin: 0.46, yMin: 0.40, xMax: 0.60, yMax: 0.62 }]
  };
  evPhone.evaluateFrame(focusedFrame(1100, phoneInFrontOfMonitor));
  evPhone.evaluateFrame(focusedFrame(1300, phoneInFrontOfMonitor));
  evPhone.evaluateFrame(focusedFrame(1500, phoneInFrontOfMonitor));
  const resPhone = evPhone.evaluateFrame(focusedFrame(2200, phoneInFrontOfMonitor));
  assert.equal(resPhone.state, SESSION_STATES.ALERT);
  assert.equal(resPhone.category, 'phone');
});

test('dual-zone screen & book targets allow switching between screen, book, and corridor in hybrid mode, while outside alerts', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'hybrid', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  // Calibrate screen to the left/up and book down/center-right
  const scr = ev.calibrateTarget('screen', { yaw: -35, pitch: 5, roll: 0 });
  const bk = ev.calibrateTarget('book', { yaw: 10, pitch: -34, roll: 0 });
  assert.ok(scr && bk);

  // Looking at Screen, Book, and Corridor between them must stay MONITORING
  let rScr = ev.evaluateFrame(focusedFrame(2000, { headPose: { yaw: -36, pitch: 4, roll: 0 } }));
  assert.equal(rScr.state, SESSION_STATES.MONITORING);
  assert.equal(rScr.gaze.target, 'screen');
  assert.equal(rScr.gaze.calibratedMatch, true);

  let rMid = ev.evaluateFrame(focusedFrame(4000, { headPose: { yaw: -12, pitch: -14, roll: 0 } }));
  assert.equal(rMid.state, SESSION_STATES.MONITORING);
  assert.equal(rMid.gaze.allowed, true);

  let rBook = ev.evaluateFrame(focusedFrame(6000, { headPose: { yaw: 12, pitch: -33, roll: 0 } }));
  assert.equal(rBook.state, SESSION_STATES.MONITORING);
  assert.equal(rBook.gaze.target, 'book');

  // Looking far away to the right (+65 yaw) for >= 2.0s triggers look_away
  ev.evaluateFrame(focusedFrame(6500, { headPose: { yaw: 65, pitch: 0, roll: 0 } }));
  const rOut = ev.evaluateFrame(focusedFrame(8700, { headPose: { yaw: 65, pitch: 0, roll: 0 } }));
  assert.equal(rOut.state, SESSION_STATES.ALERT);
  assert.equal(rOut.category, 'look_away');
});

test('desk mode blocks looking at saved screenTarget while allowing saved bookTarget', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'desk', lookAwayGraceSec: 2.0 });
  ev.start(1000);
  ev.setGazeTargets(
    { yaw: -25, pitch: 6, eyeH: 0, eyeV: 0 },
    { yaw: 5, pitch: -32, eyeH: 0, eyeV: 0 }
  );

  // Looking at book -> MONITORING
  const rBook = ev.evaluateFrame(focusedFrame(3500, { headPose: { yaw: 5, pitch: -32, roll: 0 } }));
  assert.equal(rBook.state, SESSION_STATES.MONITORING);
  assert.equal(rBook.gaze.target, 'book');

  // Looking at screen when PC is disallowed (desk mode) -> ALERT with specific screen reason
  ev.evaluateFrame(focusedFrame(4000, { headPose: { yaw: -25, pitch: 6, roll: 0 } }));
  const rScr = ev.evaluateFrame(focusedFrame(6200, { headPose: { yaw: -25, pitch: 6, roll: 0 } }));
  assert.equal(rScr.state, SESSION_STATES.ALERT);
  assert.equal(rScr.category, 'look_away');
  assert.match(rScr.reason, /DEFTER MODU/i);
});

test('single-point book calibration in hybrid mode allows looking up at monitor for video solutions', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'hybrid', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  // Calibrate while looking down at book (-28 deg)
  ev.evaluateFrame(focusedFrame(1200, { headPose: { yaw: 0, pitch: -28, roll: 0 } }));
  assert.equal(ev.calibrate(), true);

  // Looking up to monitor (pitch +4 = +32 deg relative, <= calibratedMaxPitch 34) with eyes glancing slightly up
  const rUp = ev.evaluateFrame(
    focusedFrame(4500, {
      headPose: { yaw: 4, pitch: 4, roll: 0 },
      blendshapes: { eyeLookUpLeft: 0.72, eyeLookUpRight: 0.72, eyeLookOutLeft: 0.2, eyeLookInRight: 0.2 }
    })
  );
  assert.equal(rUp.state, SESSION_STATES.MONITORING);
});

test('calibrated off-axis screenTarget suppresses false eyeDrift while catching real eye deviation', () => {
  const { FocusSessionEvaluator, SESSION_STATES } = logic;
  const ev = new FocusSessionEvaluator({ postureProfile: 'hybrid', lookAwayGraceSec: 2.0 });
  ev.start(1000);

  // User watches video solution with camera placed off-axis -> eyeH saved around -0.45
  ev.calibrateTarget(
    'screen',
    { yaw: -28, pitch: 4, roll: 0 },
    { eyeLookOutLeft: 0.80, eyeLookInRight: 0.72, eyeLookOutRight: 0.1, eyeLookInLeft: 0.1 }
  );

  // Normal glance keeping same saved eye angle stays MONITORING
  const rNormal = ev.evaluateFrame(
    focusedFrame(4000, {
      headPose: { yaw: -26, pitch: 3, roll: 0 },
      blendshapes: { eyeLookOutLeft: 0.80, eyeLookInRight: 0.72, eyeLookOutRight: 0.1, eyeLookInLeft: 0.1 }
    })
  );
  assert.equal(rNormal.state, SESSION_STATES.MONITORING);
  assert.equal(rNormal.gaze.target, 'screen');
});
