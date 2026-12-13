import {
  ALLOWED_STUDY_LABELS,
  getTurkishObjectLabel,
  handLandmarksToBox,
  matrixToHeadPose
} from './distraction-logic.mjs';

export class VisionEngine {
  constructor() {
    this.objectDetector = null;
    this.faceLandmarker = null;
    this.handLandmarker = null;
    this.delegate = 'GPU';
    this.ready = false;
    this._lastTs = 0;
  }

  async init() {
    if (this.ready) return;

    const vision = await import('/vendor/mediapipe/vision_bundle.mjs');
    const { FilesetResolver, ObjectDetector, FaceLandmarker, HandLandmarker } = vision;
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');

    const createTasks = async (delegate) => {
      const [objectDetector, faceLandmarker, handLandmarker] = await Promise.all([
        ObjectDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/efficientdet_lite2.tflite',
            delegate
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.24,
          maxResults: 12
        }),
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/face_landmarker.task',
            delegate
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        }),
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/hand_landmarker.task',
            delegate
          },
          runningMode: 'VIDEO',
          numHands: 2
        })
      ]);
      return { objectDetector, faceLandmarker, handLandmarker };
    };

    try {
      const tasks = await createTasks('GPU');
      this.objectDetector = tasks.objectDetector;
      this.faceLandmarker = tasks.faceLandmarker;
      this.handLandmarker = tasks.handLandmarker;
      this.delegate = 'GPU';
    } catch (gpuErr) {
      console.warn('GPU delegate başarısız, CPU moduna geçiliyor:', gpuErr);
      const tasks = await createTasks('CPU');
      this.objectDetector = tasks.objectDetector;
      this.faceLandmarker = tasks.faceLandmarker;
      this.handLandmarker = tasks.handLandmarker;
      this.delegate = 'CPU';
    }

    this.ready = true;
  }

  /**
   * Runs ObjectDetector, FaceLandmarker and HandLandmarker on a video or canvas frame.
   * @param {HTMLVideoElement|HTMLCanvasElement|ImageBitmap} source
   * @param {number} width
   * @param {number} height
   */
  analyzeFrame(source, width, height) {
    if (!this.ready || !source || !width || !height) {
      return null;
    }

    const ts = Math.max(performance.now(), this._lastTs + 1);
    this._lastTs = ts;

    const objRes = this.objectDetector.detectForVideo(source, ts);
    const faceRes = this.faceLandmarker.detectForVideo(source, ts);
    const handRes = this.handLandmarker.detectForVideo(source, ts);

    const objects = [];
    for (const det of objRes?.detections || []) {
      const cat = det.categories?.[0];
      const box = det.boundingBox;
      if (!cat || !box) continue;
      objects.push({
        label: String(cat.categoryName || '').toLowerCase(),
        score: Number(cat.score || 0),
        box: {
          xMin: box.originX / width,
          yMin: box.originY / height,
          xMax: (box.originX + box.width) / width,
          yMax: (box.originY + box.height) / height
        }
      });
    }

    const handBoxes = [];
    for (const lm of handRes?.landmarks || []) {
      const box = handLandmarksToBox(lm);
      if (box) handBoxes.push(box);
    }

    const facePresent = Boolean(faceRes?.faceLandmarks && faceRes.faceLandmarks.length > 0);
    let headPose = null;
    if (faceRes?.facialTransformationMatrixes && faceRes.facialTransformationMatrixes.length > 0) {
      headPose = matrixToHeadPose(faceRes.facialTransformationMatrixes[0]);
    }

    let blendshapes = null;
    const bsCats = faceRes?.faceBlendshapes?.[0]?.categories;
    if (Array.isArray(bsCats)) {
      let eyeBlinkLeft = 0;
      let eyeBlinkRight = 0;
      let eyeLookOutLeft = 0;
      let eyeLookInLeft = 0;
      let eyeLookOutRight = 0;
      let eyeLookInRight = 0;
      let eyeLookUpLeft = 0;
      let eyeLookUpRight = 0;
      for (const c of bsCats) {
        if (c.categoryName === 'eyeBlinkLeft') eyeBlinkLeft = c.score;
        else if (c.categoryName === 'eyeBlinkRight') eyeBlinkRight = c.score;
        else if (c.categoryName === 'eyeLookOutLeft') eyeLookOutLeft = c.score;
        else if (c.categoryName === 'eyeLookInLeft') eyeLookInLeft = c.score;
        else if (c.categoryName === 'eyeLookOutRight') eyeLookOutRight = c.score;
        else if (c.categoryName === 'eyeLookInRight') eyeLookInRight = c.score;
        else if (c.categoryName === 'eyeLookUpLeft') eyeLookUpLeft = c.score;
        else if (c.categoryName === 'eyeLookUpRight') eyeLookUpRight = c.score;
      }
      blendshapes = {
        eyeBlinkLeft,
        eyeBlinkRight,
        eyeLookOutLeft,
        eyeLookInLeft,
        eyeLookOutRight,
        eyeLookInRight,
        eyeLookUpLeft,
        eyeLookUpRight
      };
    }

    return {
      nowMs: Date.now(),
      objects,
      handBoxes,
      facePresent,
      headPose,
      blendshapes,
      faceLandmarks: faceRes?.faceLandmarks?.[0] || null
    };
  }

  drawOverlays(ctx, width, height, frameResult, isAlerting = false) {
    if (!ctx || !frameResult) return;
    ctx.save();
    ctx.lineWidth = 2;
    ctx.font = '600 13px "Segoe UI", sans-serif';

    // Draw objects
    for (const obj of frameResult.objects) {
      if (obj.label === 'person') continue;
      const x = obj.box.xMin * width;
      const y = obj.box.yMin * height;
      const w = (obj.box.xMax - obj.box.xMin) * width;
      const h = (obj.box.yMax - obj.box.yMin) * height;

      const isAllowed = ALLOWED_STUDY_LABELS.has(obj.label);
      const color = isAllowed ? '#22c55e' : '#ef4444';

      ctx.strokeStyle = color;
      ctx.strokeRect(x, y, w, h);

      const labelText = `${getTurkishObjectLabel(obj.label)} ${Math.round(obj.score * 100)}%`;
      const textWidth = ctx.measureText(labelText).width;
      const labelY = Math.max(20, y);

      ctx.fillStyle = isAllowed ? 'rgba(21, 128, 61, 0.85)' : 'rgba(185, 28, 28, 0.9)';
      ctx.fillRect(x, labelY - 20, textWidth + 12, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(labelText, x + 6, labelY - 5);
    }

    // Draw hands
    for (const hb of frameResult.handBoxes) {
      const x = hb.xMin * width;
      const y = hb.yMin * height;
      const w = (hb.xMax - hb.xMin) * width;
      const h = (hb.yMax - hb.yMin) * height;
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
    }

    // Head pose HUD
    if (frameResult.headPose) {
      const { yaw, pitch } = frameResult.headPose;
      const hud = `Bakış Açısı: Yatay ${Math.round(yaw)}° | Dikey ${Math.round(pitch)}°`;
      ctx.fillStyle = isAlerting ? 'rgba(185, 28, 28, 0.85)' : 'rgba(15, 23, 42, 0.78)';
      const tw = ctx.measureText(hud).width;
      ctx.fillRect(10, height - 32, tw + 16, 24);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(hud, 18, height - 15);
    }

    ctx.restore();
  }

  dispose() {
    try { this.objectDetector?.close(); } catch (_) {}
    try { this.faceLandmarker?.close(); } catch (_) {}
    try { this.handLandmarker?.close(); } catch (_) {}
    this.ready = false;
  }
}
