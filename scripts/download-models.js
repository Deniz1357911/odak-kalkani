'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const MODELS_DIR = path.join(__dirname, '..', 'models');

const MODELS = [
  {
    name: 'efficientdet_lite2.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/float16/1/efficientdet_lite2.tflite',
    minBytes: 1024 * 1024
  },
  {
    name: 'face_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    minBytes: 1024 * 1024
  },
  {
    name: 'hand_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    minBytes: 1024 * 1024
  },
  {
    name: 'pose_landmarker_lite.task',
    url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    minBytes: 1024 * 1024
  }
];

function downloadFile(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        if (redirectsLeft <= 0) {
          res.resume();
          return reject(new Error(`Too many redirects for ${url}`));
        }
        const nextUrl = new URL(res.headers.location, url).toString();
        res.resume();
        return resolve(downloadFile(nextUrl, destPath, redirectsLeft - 1));
      }

      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} while downloading ${url}`));
      }

      const tmpPath = `${destPath}.part`;
      const out = fs.createWriteStream(tmpPath);
      let downloaded = 0;
      const total = Number(res.headers['content-length'] || 0);

      res.on('data', (chunk) => {
        downloaded += chunk.length;
      });

      res.pipe(out);

      out.on('finish', () => {
        out.close((closeErr) => {
          if (closeErr) return reject(closeErr);
          if (total > 0 && downloaded !== total) {
            try { fs.unlinkSync(tmpPath); } catch (_) {}
            return reject(new Error(`Incomplete download for ${destPath}: ${downloaded}/${total}`));
          }
          fs.renameSync(tmpPath, destPath);
          resolve(downloaded);
        });
      });

      out.on('error', (err) => {
        try { fs.unlinkSync(tmpPath); } catch (_) {}
        reject(err);
      });
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

async function main() {
  fs.mkdirSync(MODELS_DIR, { recursive: true });

  for (const model of MODELS) {
    const dest = path.join(MODELS_DIR, model.name);
    if (fs.existsSync(dest)) {
      const stat = fs.statSync(dest);
      if (stat.size >= model.minBytes) {
        console.log(`[OK] ${model.name} already exists (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
        continue;
      }
    }

    console.log(`[DL] Downloading ${model.name}...`);
    const bytes = await downloadFile(model.url, dest);
    if (bytes < model.minBytes) {
      throw new Error(`${model.name} is unexpectedly small (${bytes} bytes)`);
    }
    console.log(`[OK] ${model.name} downloaded (${(bytes / (1024 * 1024)).toFixed(2)} MB)`);
  }

  console.log('All MediaPipe models are ready.');
}

main().catch((err) => {
  console.error('Model download failed:', err);
  process.exit(1);
});
