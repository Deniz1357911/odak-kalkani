'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const ANDROID_CAM_DIR = path.join(PROJECT_ROOT, 'android-cam');
const BUILD_DIR = path.join(ANDROID_CAM_DIR, 'build');
const SRC_DIR = path.join(ANDROID_CAM_DIR, 'src');
const RES_DIR = path.join(ANDROID_CAM_DIR, 'res');
const MANIFEST_PATH = path.join(ANDROID_CAM_DIR, 'AndroidManifest.xml');
const KEYSTORE_PATH = path.join(ANDROID_CAM_DIR, 'odak-kamera.keystore');
const OUT_APK_DIR = path.join(PROJECT_ROOT, 'assets', 'apk');
const OUT_APK_PATH = path.join(OUT_APK_DIR, 'OdakKalkani-Kamera.apk');

function findJava17Home() {
  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    process.env.JAVA_HOME_17_X64,
    process.env.JAVA_HOME,
    'C:\\Program Files\\Java\\jdk-17',
    'C:\\Program Files\\Eclipse Adoptium\\jdk-17',
    'C:\\Program Files\\Microsoft\\jdk-17'
  ].filter(Boolean);

  for (const dir of candidates) {
    const javac = path.join(dir, 'bin', `javac${exeExt}`);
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
        if (fs.existsSync(path.join(full, 'bin', `javac${exeExt}`))) {
          return full;
        }
      }
    } catch (_) {}
  }

  if (
    process.env.JAVA_HOME &&
    fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', `javac${exeExt}`))
  ) {
    return process.env.JAVA_HOME;
  }
  return null;
}

function listValidPlatformDirs(sdkDir) {
  const platDir = path.join(sdkDir, 'platforms');
  if (!fs.existsSync(platDir)) return [];
  return fs
    .readdirSync(platDir, { withFileTypes: true })
    .filter((d) => {
      if (!d.isDirectory()) return false;
      const m = /^android-(\d+)$/.exec(d.name);
      if (!m || Number(m[1]) < 34) return false;
      return fs.existsSync(path.join(platDir, d.name, 'android.jar'));
    })
    .map((d) => d.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

function listValidBuildToolsDirs(sdkDir) {
  const btDir = path.join(sdkDir, 'build-tools');
  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const batExt = process.platform === 'win32' ? '.bat' : '';
  if (!fs.existsSync(btDir)) return [];
  return fs
    .readdirSync(btDir, { withFileTypes: true })
    .filter((d) => {
      if (!d.isDirectory()) return false;
      const full = path.join(btDir, d.name);
      const hasAapt2 = fs.existsSync(path.join(full, `aapt2${exeExt}`));
      const hasZipalign = fs.existsSync(path.join(full, `zipalign${exeExt}`));
      const hasD8 =
        fs.existsSync(path.join(full, 'lib', 'd8.jar')) ||
        fs.existsSync(path.join(full, `d8${batExt}`));
      const hasSigner =
        fs.existsSync(path.join(full, 'lib', 'apksigner.jar')) ||
        fs.existsSync(path.join(full, `apksigner${batExt}`));
      return hasAapt2 && hasZipalign && hasD8 && hasSigner;
    })
    .map((d) => d.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

function resolveSdkDir() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(PROJECT_ROOT, 'tools', 'android-sdk'),
    'C:\\Android\\android-sdk',
    'C:\\Program Files (x86)\\Android\\android-sdk',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null
  ].filter(Boolean);

  for (const dir of candidates) {
    if (listValidPlatformDirs(dir).length > 0 && listValidBuildToolsDirs(dir).length > 0) {
      return dir;
    }
  }
  throw new Error(
    'Android SDK bulunamadı. Önce `npm run download-android-sdk` çalıştırın.'
  );
}

function pickPreferredDir(parentDir, validNames, preferredOrder = []) {
  for (const pref of preferredOrder) {
    if (validNames.includes(pref)) return path.join(parentDir, pref);
  }
  if (validNames.length === 0) {
    throw new Error(`No valid entries found in ${parentDir}`);
  }
  return path.join(parentDir, validNames[0]);
}

function collectFiles(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, ext, out);
    } else if (!ext || entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out;
}

function runTool(cmd, args, opts = {}) {
  const isBat = process.platform === 'win32' && /\.(bat|cmd)$/i.test(cmd);
  if (isBat) {
    execFileSync('cmd.exe', ['/c', cmd, ...args], { stdio: 'inherit', ...opts });
  } else {
    execFileSync(cmd, args, { stdio: 'inherit', ...opts });
  }
}

function buildApk() {
  const javaHome = findJava17Home();
  const sdkDir = resolveSdkDir();
  const validPlatforms = listValidPlatformDirs(sdkDir);
  const validBuildTools = listValidBuildToolsDirs(sdkDir);
  const platformDir = pickPreferredDir(path.join(sdkDir, 'platforms'), validPlatforms, [
    'android-35',
    'android-34'
  ]);
  const buildToolsDir = pickPreferredDir(path.join(sdkDir, 'build-tools'), validBuildTools, [
    '35.0.0',
    '34.0.0'
  ]);

  const androidJar = path.join(platformDir, 'android.jar');
  if (!fs.existsSync(androidJar)) {
    throw new Error(`android.jar not found at ${androidJar}`);
  }

  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const batExt = process.platform === 'win32' ? '.bat' : '';

  const aapt2 = path.join(buildToolsDir, `aapt2${exeExt}`);
  const zipalign = path.join(buildToolsDir, `zipalign${exeExt}`);
  const d8Jar = path.join(buildToolsDir, 'lib', 'd8.jar');
  const d8Bat = path.join(buildToolsDir, `d8${batExt}`);
  const apksignerJar = path.join(buildToolsDir, 'lib', 'apksigner.jar');
  const apksignerBat = path.join(buildToolsDir, `apksigner${batExt}`);

  const jdkBin = (name) =>
    javaHome ? path.join(javaHome, 'bin', `${name}${exeExt}`) : `${name}${exeExt}`;

  const javaExe = jdkBin('java');
  const javac = jdkBin('javac');
  const jarTool = jdkBin('jar');
  const keytool = jdkBin('keytool');

  const env = { ...process.env };
  if (javaHome) {
    env.JAVA_HOME = javaHome;
    env.PATH = `${path.join(javaHome, 'bin')}${path.delimiter}${env.PATH || ''}`;
  }

  console.log(`[APK] SDK: ${sdkDir}`);
  console.log(`[APK] Platform: ${path.basename(platformDir)}, BuildTools: ${path.basename(buildToolsDir)}`);

  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
  const genDir = path.join(BUILD_DIR, 'gen');
  const classesDir = path.join(BUILD_DIR, 'classes');
  const dexDir = path.join(BUILD_DIR, 'dex');
  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(classesDir, { recursive: true });
  fs.mkdirSync(dexDir, { recursive: true });
  fs.mkdirSync(OUT_APK_DIR, { recursive: true });

  const resZip = path.join(BUILD_DIR, 'res.zip');
  const unsignedApk = path.join(BUILD_DIR, 'unsigned.apk');
  const alignedApk = path.join(BUILD_DIR, 'aligned.apk');

  console.log('[1/7] Compiling Android resources...');
  runTool(aapt2, ['compile', '--dir', RES_DIR, '-o', resZip], { env });

  console.log('[2/7] Linking manifest & resources...');
  runTool(
    aapt2,
    [
      'link',
      '-o',
      unsignedApk,
      '-I',
      androidJar,
      '--manifest',
      MANIFEST_PATH,
      '--java',
      genDir,
      '-R',
      resZip,
      '--auto-add-overlay'
    ],
    { env }
  );

  console.log('[3/7] Compiling Java sources...');
  const javaFiles = [...collectFiles(genDir, '.java'), ...collectFiles(SRC_DIR, '.java')];
  if (javaFiles.length === 0) {
    throw new Error(`No Java source files found in ${SRC_DIR}`);
  }
  runTool(
    javac,
    ['--release', '11', '-encoding', 'UTF-8', '-classpath', androidJar, '-d', classesDir, ...javaFiles],
    { env }
  );

  console.log('[4/7] Converting bytecode to DEX (d8)...');
  const classFiles = collectFiles(classesDir, '.class');
  if (fs.existsSync(d8Jar)) {
    runTool(
      javaExe,
      ['-Xmx1024M', '-Xss1m', '-cp', d8Jar, 'com.android.tools.r8.D8', '--min-api', '26', '--lib', androidJar, '--output', dexDir, ...classFiles],
      { env }
    );
  } else {
    runTool(d8Bat, ['--min-api', '26', '--lib', androidJar, '--output', dexDir, ...classFiles], { env });
  }

  console.log('[5/7] Packaging classes.dex into APK...');
  const dexFiles = fs.readdirSync(dexDir).filter((f) => f.endsWith('.dex'));
  if (dexFiles.length === 0) {
    throw new Error('d8 produced no .dex files');
  }
  runTool(jarTool, ['uf', unsignedApk, ...dexFiles], { env, cwd: dexDir });

  console.log('[6/7] Zipaligning APK...');
  runTool(zipalign, ['-f', '-p', '4', unsignedApk, alignedApk], { env });

  if (!fs.existsSync(KEYSTORE_PATH)) {
    console.log('[KEY] Generating deterministic signing keystore...');
    runTool(
      keytool,
      [
        '-genkeypair',
        '-alias',
        'odakkalkani',
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-keystore',
        KEYSTORE_PATH,
        '-storepass',
        'odakkalkani',
        '-keypass',
        'odakkalkani',
        '-dname',
        'CN=OdakKalkani, O=OdakKalkani, C=TR'
      ],
      { env }
    );
  }

  console.log('[7/7] Signing & verifying APK...');
  const signArgs = [
    'sign',
    '--ks',
    KEYSTORE_PATH,
    '--ks-key-alias',
    'odakkalkani',
    '--ks-pass',
    'pass:odakkalkani',
    '--key-pass',
    'pass:odakkalkani',
    '--out',
    OUT_APK_PATH,
    alignedApk
  ];
  if (fs.existsSync(apksignerJar)) {
    runTool(javaExe, ['-Xmx1024M', '-Xss1m', '-jar', apksignerJar, ...signArgs], { env });
    runTool(javaExe, ['-Xmx1024M', '-Xss1m', '-jar', apksignerJar, 'verify', OUT_APK_PATH], { env });
  } else {
    runTool(apksignerBat, signArgs, { env });
    runTool(apksignerBat, ['verify', OUT_APK_PATH], { env });
  }

  const stat = fs.statSync(OUT_APK_PATH);
  console.log(`[OK] APK ready: ${OUT_APK_PATH} (${(stat.size / 1024).toFixed(1)} KB)`);
}

try {
  buildApk();
} catch (err) {
  console.error('APK build failed:', err);
  process.exit(1);
}
