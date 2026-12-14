import {
  IGNORED_BACKGROUND_LABELS,
  boxIoU,
  buildForbiddenLabelMap,
  extractPoseSleepMetrics,
  getTurkishObjectLabel,
  handLandmarksToBox,
  isAllowedStudyLabel,
  matrixToHeadPose,
  poseLandmarksToHeadData
} from './distraction-logic.mjs';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export class VisionEngine {
  constructor() {
    this.objectDetector = null;
    this.faceLandmarker = null;
    this.handLandmarker = null;
    this.poseLandmarker = null;
    this.faceCropLandmarker = null;
    this.bookZoomDetector = null;
    this.delegate = 'GPU';
    this.ready = false;
    this._lastTs = 0;
    this._frameCounter = 0;
    this._bookScanPass = 0;
    this._recentBooks = [];
    this._smoothedPoseHeadPose = null;

    this._headCropCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this._headCropCtx = this._headCropCanvas
      ? this._headCropCanvas.getContext('2d', { alpha: false })
      : null;
    if (this._headCropCanvas) {
      this._headCropCanvas.width = 320;
      this._headCropCanvas.height = 320;
    }

    this._bookCropCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this._bookCropCtx = this._bookCropCanvas
      ? this._bookCropCanvas.getContext('2d', { alpha: false })
      : null;
    if (this._bookCropCanvas) {
      this._bookCropCanvas.width = 448;
      this._bookCropCanvas.height = 448;
    }

    this._aiCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this._aiCtx = this._aiCanvas
      ? this._aiCanvas.getContext('2d', { alpha: false })
      : null;
  }

  async init() {
    if (this.ready) return;

    const vision = await import('/vendor/mediapipe/vision_bundle.mjs');
    const {
      FilesetResolver,
      ObjectDetector,
      FaceLandmarker,
      HandLandmarker,
      PoseLandmarker
    } = vision;
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');

    const createTasks = async (delegate) => {
      const [
        objectDetector,
        faceLandmarker,
        handLandmarker,
        poseLandmarker,
        faceCropLandmarker,
        bookZoomDetector
      ] = await Promise.all([
        ObjectDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/efficientdet_lite2.tflite',
            delegate
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.14,
          maxResults: 20
        }),
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/face_landmarker.task',
            delegate
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.18,
          minFacePresenceConfidence: 0.18,
          minTrackingConfidence: 0.18,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        }),
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/hand_landmarker.task',
            delegate
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.35,
          minTrackingConfidence: 0.35
        }),
        PoseLandmarker
          ? PoseLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: '/models/pose_landmarker_lite.task',
                delegate
              },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.28,
              minPosePresenceConfidence: 0.28,
              minTrackingConfidence: 0.28
            }).catch((err) => {
              console.warn('PoseLandmarker yüklenemedi:', err);
              return null;
            })
          : Promise.resolve(null),
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/face_landmarker.task',
            delegate
          },
          runningMode: 'IMAGE',
          numFaces: 1,
          minFaceDetectionConfidence: 0.15,
          minFacePresenceConfidence: 0.15,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        }).catch((err) => {
          console.warn('FaceCropLandmarker yüklenemedi:', err);
          return null;
        }),
        ObjectDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: '/models/efficientdet_lite2.tflite',
            delegate
          },
          runningMode: 'IMAGE',
          categoryAllowlist: ['book'],
          scoreThreshold: 0.13,
          maxResults: 6
        }).catch((err) => {
          console.warn('BookZoomDetector yüklenemedi:', err);
          return null;
        })
      ]);
      return {
        objectDetector,
        faceLandmarker,
        handLandmarker,
        poseLandmarker,
        faceCropLandmarker,
        bookZoomDetector
      };
    };

    try {
      const tasks = await createTasks('GPU');
      this.objectDetector = tasks.objectDetector;
      this.faceLandmarker = tasks.faceLandmarker;
      this.handLandmarker = tasks.handLandmarker;
      this.poseLandmarker = tasks.poseLandmarker;
      this.faceCropLandmarker = tasks.faceCropLandmarker;
      this.bookZoomDetector = tasks.bookZoomDetector;
      this.delegate = 'GPU';
    } catch (gpuErr) {
      console.warn('GPU delegate başarısız, CPU moduna geçiliyor:', gpuErr);
      const tasks = await createTasks('CPU');
      this.objectDetector = tasks.objectDetector;
      this.faceLandmarker = tasks.faceLandmarker;
      this.handLandmarker = tasks.handLandmarker;
      this.poseLandmarker = tasks.poseLandmarker;
      this.faceCropLandmarker = tasks.faceCropLandmarker;
      this.bookZoomDetector = tasks.bookZoomDetector;
      this.delegate = 'CPU';
    }

    this.ready = true;
  }

  _extractFaceDataFromResult(faceRes, mapPt = null) {
    const rawLm = faceRes?.faceLandmarks?.[0] || null;
    if (!rawLm || rawLm.length === 0) return null;

    const faceLm = mapPt ? rawLm.map(mapPt) : rawLm;

    let fxMin = 1, fyMin = 1, fxMax = 0, fyMax = 0;
    for (const pt of faceLm) {
      if (!pt || typeof pt.x !== 'number' || typeof pt.y !== 'number') continue;
      if (pt.x < fxMin) fxMin = pt.x;
      if (pt.y < fyMin) fyMin = pt.y;
      if (pt.x > fxMax) fxMax = pt.x;
      if (pt.y > fyMax) fyMax = pt.y;
    }
    const faceBox =
      fxMax > fxMin && fyMax > fyMin
        ? {
            xMin: Math.max(0, fxMin - 0.02),
            yMin: Math.max(0, fyMin - 0.02),
            xMax: Math.min(1, fxMax + 0.02),
            yMax: Math.min(1, fyMax + 0.02)
          }
        : null;

    let mouthBox = null;
    const mouthPts = [faceLm[13], faceLm[14], faceLm[61], faceLm[291]].filter(Boolean);
    if (mouthPts.length >= 2) {
      let mxMin = 1, myMin = 1, mxMax = 0, myMax = 0;
      for (const p of mouthPts) {
        if (p.x < mxMin) mxMin = p.x;
        if (p.y < myMin) myMin = p.y;
        if (p.x > mxMax) mxMax = p.x;
        if (p.y > myMax) myMax = p.y;
      }
      mouthBox = {
        xMin: Math.max(0, mxMin - 0.015),
        yMin: Math.max(0, myMin - 0.015),
        xMax: Math.min(1, mxMax + 0.015),
        yMax: Math.min(1, myMax + 0.015)
      };
    }

    let faceMetrics = null;
    const forehead = faceLm[10];
    const chin = faceLm[152];
    const leftEye = faceLm[33];
    const rightEye = faceLm[263];
    if (forehead && chin && leftEye && rightEye) {
      faceMetrics = {
        centerY: (forehead.y + chin.y) / 2,
        eyeDist: Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y)
      };
    }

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
      let eyeLookDownLeft = 0;
      let eyeLookDownRight = 0;
      for (const c of bsCats) {
        if (c.categoryName === 'eyeBlinkLeft') eyeBlinkLeft = c.score;
        else if (c.categoryName === 'eyeBlinkRight') eyeBlinkRight = c.score;
        else if (c.categoryName === 'eyeLookOutLeft') eyeLookOutLeft = c.score;
        else if (c.categoryName === 'eyeLookInLeft') eyeLookInLeft = c.score;
        else if (c.categoryName === 'eyeLookOutRight') eyeLookOutRight = c.score;
        else if (c.categoryName === 'eyeLookInRight') eyeLookInRight = c.score;
        else if (c.categoryName === 'eyeLookUpLeft') eyeLookUpLeft = c.score;
        else if (c.categoryName === 'eyeLookUpRight') eyeLookUpRight = c.score;
        else if (c.categoryName === 'eyeLookDownLeft') eyeLookDownLeft = c.score;
        else if (c.categoryName === 'eyeLookDownRight') eyeLookDownRight = c.score;
      }
      blendshapes = {
        eyeBlinkLeft,
        eyeBlinkRight,
        eyeLookOutLeft,
        eyeLookInLeft,
        eyeLookOutRight,
        eyeLookInRight,
        eyeLookUpLeft,
        eyeLookUpRight,
        eyeLookDownLeft,
        eyeLookDownRight
      };
    }

    return { faceLm, faceBox, mouthBox, faceMetrics, headPose, blendshapes };
  }

  _computeHeadCropRoi(poseLm, objects, width, height) {
    if (Array.isArray(poseLm) && poseLm.length >= 11) {
      let xMin = 1, yMin = 1, xMax = 0, yMax = 0, count = 0;
      for (let i = 0; i <= 10; i += 1) {
        const pt = poseLm[i];
        const vis = typeof pt?.visibility === 'number' ? pt.visibility : 1;
        if (!pt || vis < 0.25) continue;
        count += 1;
        if (pt.x < xMin) xMin = pt.x;
        if (pt.y < yMin) yMin = pt.y;
        if (pt.x > xMax) xMax = pt.x;
        if (pt.y > yMax) yMax = pt.y;
      }
      if (count >= 2) {
        const pw = (xMax - xMin) * width;
        const ph = (yMax - yMin) * height;
        const pcx = ((xMin + xMax) / 2) * width;
        const pcy = ((yMin + yMax) / 2) * height;
        const side = Math.min(Math.min(width, height), Math.max(96, Math.max(pw, ph) * 2.2));
        const px = Math.max(0, Math.min(width - side, pcx - side / 2));
        const py = Math.max(0, Math.min(height - side, pcy - side / 2));
        return { x: px / width, y: py / height, w: side / width, h: side / height };
      }
    }

    let bestPerson = null;
    let bestArea = 0;
    for (const obj of objects) {
      if (obj.label !== 'person') continue;
      const area = (obj.box.xMax - obj.box.xMin) * (obj.box.yMax - obj.box.yMin);
      if (area > bestArea) {
        bestArea = area;
        bestPerson = obj.box;
      }
    }
    if (!bestPerson) return null;

    const pw = (bestPerson.xMax - bestPerson.xMin) * width;
    const ph = (bestPerson.yMax - bestPerson.yMin) * height * 0.42;
    const pcx = ((bestPerson.xMin + bestPerson.xMax) / 2) * width;
    const pcy = bestPerson.yMin * height + ph / 2;
    const side = Math.min(Math.min(width, height), Math.max(96, Math.max(pw, ph) * 1.15));
    const px = Math.max(0, Math.min(width - side, pcx - side / 2));
    const py = Math.max(0, Math.min(height - side, pcy - side / 2));
    return { x: px / width, y: py / height, w: side / width, h: side / height };
  }

  _runBookZoomScan(source, width, height, objects, handBoxes) {
    this._bookScanPass += 1;
    let roi;
    if (this._bookScanPass % 2 === 1) {
      roi = { x: 0, y: 0.34, w: 1, h: 0.66 };
    } else if (handBoxes.length > 0) {
      let hxMin = 1, hyMin = 1, hxMax = 0, hyMax = 0;
      for (const hb of handBoxes) {
        if (hb.xMin < hxMin) hxMin = hb.xMin;
        if (hb.yMin < hyMin) hyMin = hb.yMin;
        if (hb.xMax > hxMax) hxMax = hb.xMax;
        if (hb.yMax > hyMax) hyMax = hb.yMax;
      }
      const cx = (hxMin + hxMax) / 2;
      const cy = Math.min(1, (hyMin + hyMax) / 2 + 0.05);
      const rw = 0.62;
      const rh = 0.62;
      roi = {
        x: Math.max(0, Math.min(1 - rw, cx - rw / 2)),
        y: Math.max(0, Math.min(1 - rh, cy - rh / 2)),
        w: rw,
        h: rh
      };
    } else {
      roi = { x: 0.14, y: 0.34, w: 0.72, h: 0.66 };
    }

    const sx = roi.x * width;
    const sy = roi.y * height;
    const sw = Math.max(1, roi.w * width);
    const sh = Math.max(1, roi.h * height);
    this._bookCropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 448, 448);
    const res = this.bookZoomDetector.detect(this._bookCropCanvas);

    for (const det of res?.detections || []) {
      const cat = det.categories?.[0];
      const box = det.boundingBox;
      if (!cat || !box) continue;
      const label = String(cat.categoryName || '').toLowerCase();
      const score = Number(cat.score || 0);
      if (label !== 'book' || score < 0.13) continue;

      const mappedBox = {
        xMin: Math.max(0, roi.x + (box.originX / 448) * roi.w),
        yMin: Math.max(0, roi.y + (box.originY / 448) * roi.h),
        xMax: Math.min(1, roi.x + ((box.originX + box.width) / 448) * roi.w),
        yMax: Math.min(1, roi.y + ((box.originY + box.height) / 448) * roi.h)
      };

      const existing = objects.find(
        (o) => o.label === 'book' && boxIoU(o.box, mappedBox) > 0.40
      );
      if (!existing) {
        objects.push({ label: 'book', score, box: mappedBox });
      } else if (score > existing.score) {
        existing.score = score;
        existing.box = mappedBox;
      }
    }
  }

  _updateBookPersistence(objects, nowMs) {
    const freshBooks = objects.filter((o) => o.label === 'book');
    const matched = new Set();

    for (const fb of freshBooks) {
      let bestMatch = null;
      let bestIoU = 0.30;
      for (const rb of this._recentBooks) {
        const iou = boxIoU(fb.box, rb.box);
        if (iou > bestIoU) {
          bestIoU = iou;
          bestMatch = rb;
        }
      }
      if (bestMatch) {
        bestMatch.box = {
          xMin: lerp(bestMatch.box.xMin, fb.box.xMin, 0.65),
          yMin: lerp(bestMatch.box.yMin, fb.box.yMin, 0.65),
          xMax: lerp(bestMatch.box.xMax, fb.box.xMax, 0.65),
          yMax: lerp(bestMatch.box.yMax, fb.box.yMax, 0.65)
        };
        bestMatch.score = lerp(bestMatch.score, fb.score, 0.65);
        bestMatch.lastSeenMs = nowMs;
        matched.add(bestMatch);
      } else {
        const entry = {
          box: { ...fb.box },
          score: fb.score,
          lastSeenMs: nowMs
        };
        this._recentBooks.push(entry);
        matched.add(entry);
      }
    }

    this._recentBooks = this._recentBooks
      .filter((entry) => nowMs - entry.lastSeenMs <= 2500)
      .sort((a, b) => b.lastSeenMs - a.lastSeenMs || b.score - a.score)
      .slice(0, 4);

    for (const entry of this._recentBooks) {
      if (matched.has(entry)) continue;
      objects.push({
        label: 'book',
        score: Number(Math.max(0.15, entry.score * 0.92).toFixed(3)),
        box: { ...entry.box },
        persisted: true
      });
    }
  }

  _prepareDetectInput(source, width, height) {
    let detectSource = source;
    let detectW = width;
    let detectH = height;
    if (this._aiCtx && (width > 640 || height > 640)) {
      const scale = 640 / Math.max(width, height);
      detectW = Math.max(64, Math.round(width * scale));
      detectH = Math.max(64, Math.round(height * scale));
      if (this._aiCanvas.width !== detectW || this._aiCanvas.height !== detectH) {
        this._aiCanvas.width = detectW;
        this._aiCanvas.height = detectH;
      }
      this._aiCtx.drawImage(source, 0, 0, detectW, detectH);
      detectSource = this._aiCanvas;
    }
    return { detectSource, detectW, detectH };
  }

  _parseDetections(objRes, handRes, detectW, detectH) {
    const objects = [];
    for (const det of objRes?.detections || []) {
      const cat0 = det.categories?.[0];
      const box = det.boundingBox;
      if (!cat0 || !box) continue;
      const normBox = {
        xMin: box.originX / detectW,
        yMin: box.originY / detectH,
        xMax: (box.originX + box.width) / detectW,
        yMax: (box.originY + box.height) / detectH
      };
      const label0 = String(cat0.categoryName || '').toLowerCase();
      const score0 = Number(cat0.score || 0);
      if ((label0 === 'book' && score0 >= 0.14) || score0 >= 0.24) {
        objects.push({ label: label0, score: score0, box: normBox });
      }
      const secondaryBook = det.categories
        ?.slice(1)
        .find((c) => String(c.categoryName || '').toLowerCase() === 'book' && Number(c.score || 0) >= 0.14);
      if (
        secondaryBook &&
        label0 !== 'book' &&
        (label0 === 'dining table' || label0 === 'bed' || score0 < 0.30)
      ) {
        objects.push({
          label: 'book',
          score: Number(secondaryBook.score || 0),
          box: normBox
        });
      }
    }

    const handBoxes = [];
    const fingertips = [];
    const tipIndices = [4, 8, 12, 16, 20];
    for (const lm of handRes?.landmarks || []) {
      const box = handLandmarksToBox(lm);
      if (box) handBoxes.push(box);
      for (const idx of tipIndices) {
        const pt = lm[idx];
        if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
          fingertips.push({ x: pt.x, y: pt.y });
        }
      }
    }

    return { objects, handBoxes, fingertips };
  }

  _finalizeFrame(source, width, height, objects, handBoxes, fingertips, faceRes, poseRes, nowMs) {
    this._updateBookPersistence(objects, nowMs);

    const poseLm = poseRes?.landmarks?.[0] || null;
    const poseWorldLm = poseRes?.worldLandmarks?.[0] || null;
    const posePresent = Boolean(poseLm && poseLm.length > 0);
    const poseMetrics = poseLm ? extractPoseSleepMetrics(poseLm) : null;

    let facePresent = false;
    let faceSource = null;
    let faceBox = null;
    let mouthBox = null;
    let faceMetrics = null;
    let headPose = null;
    let blendshapes = null;
    let faceLandmarks = null;

    // Layer 1: Full-frame FaceLandmarker
    const primaryFace = this._extractFaceDataFromResult(faceRes);
    if (primaryFace) {
      facePresent = true;
      faceSource = 'face_mesh';
      faceBox = primaryFace.faceBox;
      mouthBox = primaryFace.mouthBox;
      faceMetrics = primaryFace.faceMetrics;
      headPose = primaryFace.headPose;
      blendshapes = primaryFace.blendshapes;
      faceLandmarks = primaryFace.faceLm;
      this._smoothedPoseHeadPose = null;
    } else if (this.faceCropLandmarker && this._headCropCtx && this._frameCounter % 2 === 0) {
      // Layer 2: Zoomed head-crop FaceLandmarker
      const roi = this._computeHeadCropRoi(poseLm, objects, width, height);
      if (roi && roi.w > 0.02 && roi.h > 0.02) {
        try {
          this._headCropCtx.drawImage(
            source,
            roi.x * width,
            roi.y * height,
            roi.w * width,
            roi.h * height,
            0,
            0,
            320,
            320
          );
          const cropRes = this.faceCropLandmarker.detect(this._headCropCanvas);
          const cropFace = this._extractFaceDataFromResult(cropRes, (p) => ({
            x: roi.x + p.x * roi.w,
            y: roi.y + p.y * roi.h,
            z: p.z
          }));
          if (cropFace) {
            facePresent = true;
            faceSource = 'face_crop';
            faceBox = cropFace.faceBox;
            mouthBox = cropFace.mouthBox;
            faceMetrics = cropFace.faceMetrics;
            headPose = cropFace.headPose;
            blendshapes = cropFace.blendshapes;
            faceLandmarks = cropFace.faceLm;
            this._smoothedPoseHeadPose = null;
          }
        } catch (_) {}
      }
    }

    // Layer 3: PoseLandmarker side-profile fallback
    if (!facePresent && poseLm) {
      const poseHead = poseLandmarksToHeadData(poseLm, poseWorldLm, width / height);
      if (poseHead) {
        const rawPose = poseHead.headPose;
        if (this._smoothedPoseHeadPose) {
          this._smoothedPoseHeadPose = {
            yaw: Number(lerp(this._smoothedPoseHeadPose.yaw, rawPose.yaw, 0.35).toFixed(2)),
            pitch: Number(lerp(this._smoothedPoseHeadPose.pitch, rawPose.pitch, 0.35).toFixed(2)),
            roll: Number(lerp(this._smoothedPoseHeadPose.roll, rawPose.roll, 0.35).toFixed(2))
          };
        } else {
          this._smoothedPoseHeadPose = { ...rawPose };
        }
        facePresent = true;
        faceSource = 'pose_profile';
        headPose = this._smoothedPoseHeadPose;
        faceBox = poseHead.faceBox;
        mouthBox = poseHead.mouthBox;
        faceMetrics = poseHead.faceMetrics;
      } else {
        this._smoothedPoseHeadPose = null;
      }
    } else if (!facePresent) {
      this._smoothedPoseHeadPose = null;
    }

    return {
      nowMs,
      objects,
      handBoxes,
      fingertips,
      facePresent,
      faceSource,
      faceBox,
      posePresent,
      poseMetrics,
      headPose,
      blendshapes,
      mouthBox,
      faceMetrics,
      faceLandmarks
    };
  }

  /**
   * Synchronous analysis across all models (kept for compatibility).
   */
  analyzeFrame(source, width, height) {
    if (!this.ready || !source || !width || !height) {
      return null;
    }

    const nowMs = Date.now();
    this._frameCounter += 1;
    const ts = Math.max(performance.now(), this._lastTs + 1);
    this._lastTs = ts;

    const { detectSource, detectW, detectH } = this._prepareDetectInput(source, width, height);
    const objRes = this.objectDetector.detectForVideo(detectSource, ts);
    const faceRes = this.faceLandmarker.detectForVideo(detectSource, ts);
    const handRes = this.handLandmarker.detectForVideo(detectSource, ts);
    const poseRes = this.poseLandmarker ? this.poseLandmarker.detectForVideo(detectSource, ts) : null;

    const { objects, handBoxes, fingertips } = this._parseDetections(objRes, handRes, detectW, detectH);
    const hasFreshBook = objects.some((o) => o.label === 'book');
    if (
      this.bookZoomDetector &&
      this._bookCropCtx &&
      (this._frameCounter % 3 === 0 || (!hasFreshBook && this._frameCounter % 2 === 0))
    ) {
      try {
        this._runBookZoomScan(source, width, height, objects, handBoxes);
      } catch (_) {}
    }

    return this._finalizeFrame(source, width, height, objects, handBoxes, fingertips, faceRes, poseRes, nowMs);
  }

  /**
   * Yield-sliced asynchronous frame analysis so preview rendering stays at 60 FPS
   * and background tabs keep running smoothly.
   */
  async analyzeFrameAsync(source, width, height) {
    if (!this.ready || !source || !width || !height) {
      return null;
    }

    const nowMs = Date.now();
    this._frameCounter += 1;
    const ts = Math.max(performance.now(), this._lastTs + 1);
    this._lastTs = ts;

    const { detectSource, detectW, detectH } = this._prepareDetectInput(source, width, height);
    const objRes = this.objectDetector.detectForVideo(detectSource, ts);
    await yieldFrame();
    if (!this.ready) return null;

    const faceRes = this.faceLandmarker.detectForVideo(detectSource, ts);
    await yieldFrame();
    if (!this.ready) return null;

    const handRes = this.handLandmarker.detectForVideo(detectSource, ts);
    await yieldFrame();
    if (!this.ready) return null;

    const poseRes = this.poseLandmarker ? this.poseLandmarker.detectForVideo(detectSource, ts) : null;
    const { objects, handBoxes, fingertips } = this._parseDetections(objRes, handRes, detectW, detectH);

    const hasFreshBook = objects.some((o) => o.label === 'book');
    if (
      this.bookZoomDetector &&
      this._bookCropCtx &&
      (this._frameCounter % 3 === 0 || (!hasFreshBook && this._frameCounter % 2 === 0))
    ) {
      await yieldFrame();
      if (!this.ready) return null;
      try {
        this._runBookZoomScan(source, width, height, objects, handBoxes);
      } catch (_) {}
    }

    if (!faceRes?.faceLandmarks?.[0]?.length && this.faceCropLandmarker && this._headCropCtx && this._frameCounter % 2 === 0) {
      await yieldFrame();
      if (!this.ready) return null;
    }

    return this._finalizeFrame(source, width, height, objects, handBoxes, fingertips, faceRes, poseRes, nowMs);
  }

  drawOverlays(
    ctx,
    width,
    height,
    frameResult,
    isAlerting = false,
    categories = null,
    postureProfile = 'hybrid',
    gazeInfo = null
  ) {
    if (!ctx || !frameResult) return;
    ctx.save();
    ctx.lineWidth = 2;
    ctx.font = '600 13px "Segoe UI", sans-serif';
    const forbiddenMap = buildForbiddenLabelMap(categories, postureProfile);

    // Draw objects
    for (const obj of frameResult.objects) {
      if (obj.label === 'person' || IGNORED_BACKGROUND_LABELS.has(obj.label)) continue;
      const isAllowed = isAllowedStudyLabel(obj.label, postureProfile);
      const isForbidden = forbiddenMap.has(obj.label);
      if (!isAllowed && !isForbidden) continue;

      const x = obj.box.xMin * width;
      const y = obj.box.yMin * height;
      const w = (obj.box.xMax - obj.box.xMin) * width;
      const h = (obj.box.yMax - obj.box.yMin) * height;
      const color = isAllowed ? '#22c55e' : '#ef4444';

      ctx.strokeStyle = color;
      ctx.strokeRect(x, y, w, h);

      const labelText = `${getTurkishObjectLabel(obj.label, postureProfile)} ${Math.round(obj.score * 100)}%`;
      const textWidth = ctx.measureText(labelText).width;
      const labelY = Math.max(20, y);

      ctx.fillStyle = isAllowed ? 'rgba(21, 128, 61, 0.85)' : 'rgba(185, 28, 28, 0.9)';
      ctx.fillRect(x, labelY - 20, textWidth + 12, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(labelText, x + 6, labelY - 5);
    }

    // Draw face tracking box
    if (frameResult.faceBox) {
      const fx = frameResult.faceBox.xMin * width;
      const fy = frameResult.faceBox.yMin * height;
      const fw = (frameResult.faceBox.xMax - frameResult.faceBox.xMin) * width;
      const fh = (frameResult.faceBox.yMax - frameResult.faceBox.yMin) * height;
      const faceColor = isAlerting
        ? '#ef4444'
        : frameResult.faceSource === 'pose_profile'
          ? '#38bdf8'
          : '#22c55e';
      const faceTag =
        frameResult.faceSource === 'pose_profile'
          ? 'Yüz (Yan Profil)'
          : frameResult.faceSource === 'face_crop'
            ? 'Yüz (Yakın)'
            : 'Yüz';

      ctx.strokeStyle = faceColor;
      ctx.strokeRect(fx, fy, fw, fh);

      const tagW = ctx.measureText(faceTag).width;
      const tagY = Math.max(20, fy);
      ctx.fillStyle = isAlerting
        ? 'rgba(185, 28, 28, 0.88)'
        : frameResult.faceSource === 'pose_profile'
          ? 'rgba(2, 132, 199, 0.85)'
          : 'rgba(21, 128, 61, 0.85)';
      ctx.fillRect(fx, tagY - 20, tagW + 12, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(faceTag, fx + 6, tagY - 5);

      if (frameResult.headPose) {
        const cx = fx + fw / 2;
        const cy = fy + fh * 0.45;
        const yawRad = (Number(frameResult.headPose.yaw || 0) * Math.PI) / 180;
        const pitchRad = (Number(frameResult.headPose.pitch || 0) * Math.PI) / 180;
        const arrowLen = Math.max(48, Math.min(110, Math.max(fw, fh) * 0.72));
        const ex = cx + Math.sin(yawRad) * arrowLen;
        const ey = cy - Math.sin(pitchRad) * arrowLen;
        const arrowAllowed = gazeInfo ? gazeInfo.allowed !== false : !isAlerting;
        const arrowColor = isAlerting
          ? '#ef4444'
          : arrowAllowed
            ? '#22c55e'
            : '#f59e0b';

        ctx.save();
        ctx.strokeStyle = arrowColor;
        ctx.fillStyle = arrowColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        const angle = Math.atan2(ey - cy, ex - cx);
        const headLen = 10;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - headLen * Math.cos(angle - Math.PI / 6), ey - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(ex - headLen * Math.cos(angle + Math.PI / 6), ey - headLen * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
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
      const prefix = frameResult.faceSource === 'pose_profile' ? 'Yan Profil:' : 'Bakış:';
      const targetPart =
        gazeInfo && gazeInfo.target && gazeInfo.target !== 'unknown'
          ? ` ${gazeInfo.labelTr}${gazeInfo.calibratedMatch ? ' ✓' : ''} |`
          : '';
      const hud = `${prefix}${targetPart} Yatay ${Math.round(yaw)}° · Dikey ${Math.round(pitch)}°`;
      ctx.fillStyle = isAlerting ? 'rgba(185, 28, 28, 0.85)' : 'rgba(15, 23, 42, 0.78)';
      const tw = ctx.measureText(hud).width;
      ctx.fillRect(10, height - 32, tw + 16, 24);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(hud, 18, height - 15);
    } else {
      const hud = 'Yüz Algılanmadı';
      ctx.fillStyle = 'rgba(51, 65, 85, 0.78)';
      const tw = ctx.measureText(hud).width;
      ctx.fillRect(10, height - 32, tw + 16, 24);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(hud, 18, height - 15);
    }

    ctx.restore();
  }

  dispose() {
    try { this.objectDetector?.close(); } catch (_) {}
    try { this.faceLandmarker?.close(); } catch (_) {}
    try { this.handLandmarker?.close(); } catch (_) {}
    try { this.poseLandmarker?.close(); } catch (_) {}
    try { this.faceCropLandmarker?.close(); } catch (_) {}
    try { this.bookZoomDetector?.close(); } catch (_) {}
    this.ready = false;
  }
}
