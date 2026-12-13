'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');

const TOOLS_DIR = path.join(__dirname, '..', 'tools');
const ZIP_PATH = path.join(TOOLS_DIR, 'platform-tools.zip');
const ADB_EXE = path.join(TOOLS_DIR, 'platform-tools', 'adb.exe');
const DOWNLOAD_URL = 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip';

function downloadFile(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        if (redirectsLeft <= 0) {
          res.resume();
          return reject(new Error('Too many redirects'));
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
        out.close((err) => {
          if (err) return reject(err);
          if (total > 0 && downloaded !== total) {
            try { fs.unlinkSync(tmpPath); } catch (_) {}
            return reject(new Error(`Incomplete download: ${downloaded}/${total}`));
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

    req.on('error', reject);
  });
}

function extractZip(zipPath, destDir) {
  const targetSubdir = path.join(destDir, 'platform-tools');
  fs.rmSync(targetSubdir, { recursive: true, force: true });

  try {
    execFileSync('tar', ['-xf', zipPath, '-C', destDir], { stdio: 'inherit' });
  } catch (tarErr) {
    console.warn(`tar extraction failed (${tarErr.message}), falling back to .NET ZipFile...`);
  }

  if (fs.existsSync(ADB_EXE)) {
    return;
  }

  fs.rmSync(targetSubdir, { recursive: true, force: true });
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replace(/'/g, "''")}', '${destDir.replace(/'/g, "''")}')`
    ],
    { stdio: 'inherit' }
  );
}

async function main() {
  if (fs.existsSync(ADB_EXE)) {
    console.log(`[OK] adb.exe already exists at ${ADB_EXE}`);
    return;
  }

  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  console.log('[DL] Downloading Android Platform Tools (adb.exe)...');
  const bytes = await downloadFile(DOWNLOAD_URL, ZIP_PATH);
  console.log(`[OK] Downloaded ${(bytes / (1024 * 1024)).toFixed(2)} MB. Extracting...`);

  extractZip(ZIP_PATH, TOOLS_DIR);

  if (!fs.existsSync(ADB_EXE)) {
    throw new Error(`Extraction finished but adb.exe not found at ${ADB_EXE}`);
  }

  try { fs.unlinkSync(ZIP_PATH); } catch (_) {}
  console.log(`[OK] Android Platform Tools ready at ${ADB_EXE}`);
}

main().catch((err) => {
  console.error('ADB download failed:', err);
  process.exit(1);
});
