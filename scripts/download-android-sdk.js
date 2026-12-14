'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync, spawnSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_SDK_DIR = path.join(PROJECT_ROOT, 'tools', 'android-sdk');
const CMDLINE_URL = 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip';
const TARGET_PLATFORM = 'platforms;android-35';
const TARGET_BUILD_TOOLS = 'build-tools;35.0.0';

function findJava17Home() {
  const candidates = [
    process.env.JAVA_HOME_17_X64,
    process.env.JAVA_HOME,
    'C:\\Program Files\\Java\\jdk-17',
    'C:\\Program Files\\Eclipse Adoptium\\jdk-17',
    'C:\\Program Files\\Microsoft\\jdk-17'
  ].filter(Boolean);

  for (const dir of candidates) {
    const javac = path.join(dir, 'bin', 'javac.exe');
    if (!fs.existsSync(javac)) continue;
    try {
      const res = spawnSync(javac, ['-version'], { encoding: 'utf8' });
      const out = `${res.stdout || ''} ${res.stderr || ''}`;
      if (/\b17\./.test(out)) return dir;
    } catch (_) {}
  }

  for (const base of [
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Microsoft'
  ]) {
    if (!fs.existsSync(base)) continue;
    try {
      for (const entry of fs.readdirSync(base)) {
        if (!/17/.test(entry)) continue;
        const full = path.join(base, entry);
        if (fs.existsSync(path.join(full, 'bin', 'javac.exe'))) {
          return full;
        }
      }
    } catch (_) {}
  }

  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', 'javac.exe'))) {
    return process.env.JAVA_HOME;
  }
  return null;
}

function hasUsableSdk(sdkDir) {
  if (!sdkDir || !fs.existsSync(sdkDir)) return false;
  const platDir = path.join(sdkDir, 'platforms');
  const btDir = path.join(sdkDir, 'build-tools');
  if (!fs.existsSync(platDir) || !fs.existsSync(btDir)) return false;

  const hasAndroidJar = fs.readdirSync(platDir, { withFileTypes: true }).some((d) => {
    if (!d.isDirectory()) return false;
    const match = /^android-(\d+)$/.exec(d.name);
    if (!match || Number(match[1]) < 34) return false;
    return fs.existsSync(path.join(platDir, d.name, 'android.jar'));
  });

  const hasBuildTools = fs.readdirSync(btDir, { withFileTypes: true }).some((d) => {
    if (!d.isDirectory()) return false;
    const full = path.join(btDir, d.name);
    const hasAapt2 = fs.existsSync(path.join(full, 'aapt2.exe'));
    const hasZipalign = fs.existsSync(path.join(full, 'zipalign.exe'));
    const hasD8 =
      fs.existsSync(path.join(full, 'lib', 'd8.jar')) ||
      fs.existsSync(path.join(full, 'd8.bat'));
    const hasSigner =
      fs.existsSync(path.join(full, 'lib', 'apksigner.jar')) ||
      fs.existsSync(path.join(full, 'apksigner.bat'));
    return hasAapt2 && hasZipalign && hasD8 && hasSigner;
  });

  return hasAndroidJar && hasBuildTools;
}

function findExistingSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    DEFAULT_SDK_DIR,
    'C:\\Android\\android-sdk',
    'C:\\Program Files (x86)\\Android\\android-sdk',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null
  ].filter(Boolean);

  for (const dir of candidates) {
    if (hasUsableSdk(dir)) return dir;
  }
  return null;
}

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
  fs.mkdirSync(destDir, { recursive: true });
  try {
    execFileSync('tar', ['-xf', zipPath, '-C', destDir], { stdio: 'inherit' });
    return;
  } catch (err) {
    console.warn(`tar extraction failed (${err.message}), falling back to .NET ZipFile...`);
  }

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

function runSdkManager(sdkmanagerBat, args, javaHome, inputText) {
  const env = { ...process.env };
  if (javaHome) {
    env.JAVA_HOME = javaHome;
    env.PATH = `${path.join(javaHome, 'bin')};${env.PATH || ''}`;
  }
  env.ANDROID_HOME = DEFAULT_SDK_DIR;
  env.ANDROID_SDK_ROOT = DEFAULT_SDK_DIR;
  if (process.platform === 'win32') {
    const winTrust = '-Djavax.net.ssl.trustStoreType=Windows-ROOT';
    env.SDKMANAGER_OPTS = env.SDKMANAGER_OPTS ? `${env.SDKMANAGER_OPTS} ${winTrust}` : winTrust;
  }

  const res = spawnSync(
    'cmd.exe',
    ['/c', sdkmanagerBat, `--sdk_root=${DEFAULT_SDK_DIR}`, ...args],
    {
      env,
      input: inputText || undefined,
      stdio: ['pipe', 'inherit', 'inherit']
    }
  );
  if (res.status !== 0) {
    throw new Error(`sdkmanager failed with code ${res.status} for args: ${args.join(' ')}`);
  }
}

async function main() {
  const existing = findExistingSdk();
  if (existing) {
    console.log(`[OK] Android SDK already available at ${existing}`);
    return;
  }

  const javaHome = findJava17Home();
  if (!javaHome) {
    throw new Error('JDK 17+ not found. Install JDK 17 (e.g. C:\\Program Files\\Java\\jdk-17).');
  }
  console.log(`[OK] Using JDK at ${javaHome}`);

  const cmdlineRoot = path.join(DEFAULT_SDK_DIR, 'cmdline-tools');
  const latestDir = path.join(cmdlineRoot, 'latest');
  const sdkmanagerBat = path.join(latestDir, 'bin', 'sdkmanager.bat');

  if (!fs.existsSync(sdkmanagerBat)) {
    fs.mkdirSync(DEFAULT_SDK_DIR, { recursive: true });
    const zipPath = path.join(DEFAULT_SDK_DIR, 'commandlinetools.zip');
    console.log('[DL] Downloading Android Command Line Tools...');
    const bytes = await downloadFile(CMDLINE_URL, zipPath);
    console.log(`[OK] Downloaded ${(bytes / (1024 * 1024)).toFixed(2)} MB. Extracting...`);

    const tempExtract = path.join(DEFAULT_SDK_DIR, '_cmdline_extract');
    fs.rmSync(tempExtract, { recursive: true, force: true });
    extractZip(zipPath, tempExtract);

    const extractedInner = path.join(tempExtract, 'cmdline-tools');
    if (!fs.existsSync(extractedInner)) {
      throw new Error('Extracted archive did not contain cmdline-tools directory');
    }

    fs.mkdirSync(cmdlineRoot, { recursive: true });
    fs.rmSync(latestDir, { recursive: true, force: true });
    fs.renameSync(extractedInner, latestDir);
    fs.rmSync(tempExtract, { recursive: true, force: true });
    try { fs.unlinkSync(zipPath); } catch (_) {}
  }

  if (!fs.existsSync(sdkmanagerBat)) {
    throw new Error(`sdkmanager.bat not found at ${sdkmanagerBat}`);
  }

  console.log('[SDK] Accepting Android SDK licenses...');
  const yesSpam = `${'y\n'.repeat(40)}`;
  runSdkManager(sdkmanagerBat, ['--licenses'], javaHome, yesSpam);

  console.log(`[SDK] Installing ${TARGET_PLATFORM} and ${TARGET_BUILD_TOOLS}...`);
  runSdkManager(sdkmanagerBat, [TARGET_PLATFORM, TARGET_BUILD_TOOLS], javaHome, yesSpam);

  if (!hasUsableSdk(DEFAULT_SDK_DIR)) {
    throw new Error(`SDK installation completed but required files missing in ${DEFAULT_SDK_DIR}`);
  }

  console.log(`[OK] Android SDK ready at ${DEFAULT_SDK_DIR}`);
}

main().catch((err) => {
  console.error('Android SDK setup failed:', err);
  process.exit(1);
});
