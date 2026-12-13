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
