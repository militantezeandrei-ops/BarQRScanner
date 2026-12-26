#!/usr/bin/env node
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

const mobileDir = path.resolve(__dirname, '..');
const androidDir = path.join(mobileDir, 'android');
const buildsDir = path.join(mobileDir, 'builds');
const envFilePath = path.join(mobileDir, '.env');
const ensureLightningCssScript = path.join(__dirname, 'ensure-linux-lightningcss.js');

const PROFILES = {
  dev: {
    canonical: 'development',
    task: 'assembleDebug',
    artifactRel: path.join('app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    outputName: 'zdm-dev.apk',
    isApk: true,
    description: 'Development Client APK (debug, connects to Metro via expo start --dev-client)',
  },
  development: {
    canonical: 'development',
    task: 'assembleDebug',
    artifactRel: path.join('app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    outputName: 'zdm-dev.apk',
    isApk: true,
    description: 'Development Client APK (debug, connects to Metro via expo start --dev-client)',
  },
  preview: {
    canonical: 'preview',
    task: 'assembleRelease',
    artifactRel: path.join('app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
    outputName: 'zdm-preview.apk',
    isApk: true,
    description: 'Standalone Preview APK (release, embedded JS bundle, installable directly)',
  },
  release: {
    canonical: 'preview',
    task: 'assembleRelease',
    artifactRel: path.join('app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
    outputName: 'zdm-preview.apk',
    isApk: true,
    description: 'Standalone Preview APK (release, embedded JS bundle, installable directly)',
  },
  aab: {
    canonical: 'production',
    task: 'bundleRelease',
    artifactRel: path.join('app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab'),
    outputName: 'zdm-release.aab',
    isApk: false,
    description: 'Production Android App Bundle (.aab) for Play Store upload',
  },
  prod: {
    canonical: 'production',
    task: 'bundleRelease',
    artifactRel: path.join('app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab'),
    outputName: 'zdm-release.aab',
    isApk: false,
    description: 'Production Android App Bundle (.aab) for Play Store upload',
  },
  production: {
    canonical: 'production',
    task: 'bundleRelease',
    artifactRel: path.join('app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab'),
    outputName: 'zdm-release.aab',
    isApk: false,
    description: 'Production Android App Bundle (.aab) for Play Store upload',
  },
};

function printHelp() {
  console.log(`
ZDM Local Android Build Tool (bypasses EAS cloud build limits)

Usage:
  node ./scripts/build-android-local.js [options]

Options:
  --profile <name>    Build profile: development|dev (default), preview|release, aab|prod|production
  --arch <abis>       Comma-separated ABIs (e.g. arm64-v8a) passed as -PreactNativeArchitectures
  --clean             Pass --clean to expo prebuild (regenerates apps/mobile/android/)
  --prebuild-only     Run preflight checks, expo prebuild, and write local.properties, then exit
  --skip-prebuild     Skip expo prebuild when apps/mobile/android/ already exists
  --install           Install the built APK onto a connected device via adb install -r
  --check             Run preflight doctor only (exit 0 if ready, 1 if requirements missing)
  -h, --help          Show this help message

Examples:
  npm run mobile:doctor
  npm run mobile:build:dev:fast
  npm run mobile:build:preview:fast
  node ./scripts/build-android-local.js --profile development --arch arm64-v8a --install
`.trim());
}

function parseArgs(argv) {
  const opts = {
    profile: 'development',
    arch: null,
    clean: false,
    prebuildOnly: false,
    skipPrebuild: false,
    install: false,
    check: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--clean') {
      opts.clean = true;
    } else if (arg === '--prebuild-only') {
      opts.prebuildOnly = true;
    } else if (arg === '--skip-prebuild') {
      opts.skipPrebuild = true;
    } else if (arg === '--install') {
      opts.install = true;
    } else if (arg === '--check') {
      opts.check = true;
    } else if (arg === '--profile') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --profile');
      }
      opts.profile = next.toLowerCase();
      i += 1;
    } else if (arg.startsWith('--profile=')) {
      opts.profile = arg.slice('--profile='.length).toLowerCase();
    } else if (arg === '--arch') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --arch');
      }
      opts.arch = next;
      i += 1;
    } else if (arg.startsWith('--arch=')) {
      opts.arch = arg.slice('--arch='.length);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!PROFILES[opts.profile]) {
    throw new Error(
      `Unsupported profile "${opts.profile}". Use one of: development, dev, preview, release, aab, prod, production.`
    );
  }

  return opts;
}

function quoteWinArg(arg) {
  if (/^[a-zA-Z0-9_./:=\\-]+$/.test(arg)) {
    return arg;
  }
  return `"${arg.replace(/"/g, '\\"')}"`;
}

function runCommand(command, args, options = {}) {
  const { cwd = mobileDir, env = process.env, capture = false } = options;
  const stdio = capture ? 'pipe' : 'inherit';

  if (IS_WIN) {
    const cmdLine = [quoteWinArg(command), ...args.map(quoteWinArg)].join(' ');
    return spawnSync(cmdLine, { cwd, env, stdio, shell: true, encoding: 'utf8' });
  }

  return spawnSync(command, args, { cwd, env, stdio, encoding: 'utf8' });
}

function listSubdirs(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return [];
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function findPrefixedDirs(parentDir, prefix) {
  try {
    if (!fs.existsSync(parentDir)) return [];
    return fs
      .readdirSync(parentDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
      .map((entry) => path.join(parentDir, entry.name))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function javaBinForHome(javaHome) {
  return path.join(javaHome, 'bin', IS_WIN ? 'java.exe' : 'java');
}

function parseJavaVersion(javaCmd) {
  const res = spawnSync(javaCmd, ['-version'], { encoding: 'utf8', stdio: 'pipe' });
  if (res.error || res.status !== 0) {
    return null;
  }
  const output = `${res.stderr || ''}\n${res.stdout || ''}`;
  const match = output.match(/version\s+"(\d+)(?:\.(\d+))?/);
  if (!match) {
    return { major: null, raw: output.trim().split('\n')[0] || 'unknown' };
  }
  const first = Number(match[1]);
  const second = match[2] ? Number(match[2]) : 0;
  const major = first === 1 ? second : first;
  return { major, raw: output.trim().split('\n')[0] || `Java ${major}` };
}

function detectJavaHomeFromBinary(javaCmd) {
  const res = spawnSync(javaCmd, ['-XshowSettings:properties', '-version'], {
    encoding: 'utf8',
    stdio: 'pipe',
  });
  const output = `${res.stderr || ''}\n${res.stdout || ''}`;
  const match = output.match(/^\s*java\.home\s*=\s*(.+)$/m);
  return match ? match[1].trim() : null;
}

function detectJava() {
  const candidates = [];

  if (process.env.JAVA_HOME && process.env.JAVA_HOME.trim()) {
    candidates.push(process.env.JAVA_HOME.trim());
  }

  if (IS_LINUX) {
    candidates.push(
      '/usr/lib/jvm/java-17-openjdk-amd64',
      '/usr/lib/jvm/java-17-openjdk-arm64',
      '/usr/lib/jvm/java-17-openjdk',
      '/usr/lib/jvm/temurin-17-jdk-amd64',
      '/usr/lib/jvm/temurin-17-jdk-arm64',
      '/usr/lib/jvm/zulu-17-amd64'
    );
    candidates.push(...findPrefixedDirs('/usr/lib/jvm', 'java-17-'));
    candidates.push(...findPrefixedDirs('/usr/lib/jvm', 'temurin-17'));
    candidates.push(
      '/usr/lib/jvm/java-21-openjdk-amd64',
      '/usr/lib/jvm/java-21-openjdk'
    );
  } else if (IS_WIN) {
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    candidates.push(
      path.join(programFiles, 'Android', 'Android Studio', 'jbr'),
      ...findPrefixedDirs(path.join(programFiles, 'Eclipse Adoptium'), 'jdk-17'),
      ...findPrefixedDirs(path.join(programFiles, 'Microsoft'), 'jdk-17'),
      ...findPrefixedDirs(path.join(programFiles, 'Java'), 'jdk-17'),
      ...findPrefixedDirs(path.join(programFiles, 'Zulu'), 'zulu-17'),
      ...findPrefixedDirs(path.join(programFiles, 'Eclipse Adoptium'), 'jdk-21'),
      ...findPrefixedDirs(path.join(programFiles, 'Microsoft'), 'jdk-21')
    );
  } else if (IS_MAC) {
    const macRes = spawnSync('/usr/libexec/java_home', ['-v', '17'], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    if (macRes.status === 0 && macRes.stdout.trim()) {
      candidates.push(macRes.stdout.trim());
    }
    candidates.push(
      '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
      '/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home',
      '/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home',
      '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
      '/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home'
    );
  }

  const seen = new Set();
  for (const home of candidates) {
    if (!home || seen.has(home)) continue;
    seen.add(home);
    const bin = javaBinForHome(home);
    if (fs.existsSync(bin)) {
      const info = parseJavaVersion(bin);
      if (info && info.major !== null && info.major >= 17 && info.major <= 21) {
        return { javaHome: home, javaBin: bin, ...info, source: home === process.env.JAVA_HOME ? 'JAVA_HOME' : 'detected' };
      }
    }
  }

  // Fallback to java on PATH
  const pathJava = IS_WIN ? 'java.exe' : 'java';
  const pathInfo = parseJavaVersion(pathJava);
  if (pathInfo) {
    const detectedHome = detectJavaHomeFromBinary(pathJava);
    return {
      javaHome: detectedHome,
      javaBin: pathJava,
      ...pathInfo,
      source: 'PATH',
    };
  }

  return null;
}

function detectAndroidSdk() {
  const candidates = [];
  if (process.env.ANDROID_HOME && process.env.ANDROID_HOME.trim()) {
    candidates.push({ dir: process.env.ANDROID_HOME.trim(), source: 'ANDROID_HOME' });
  }
  if (process.env.ANDROID_SDK_ROOT && process.env.ANDROID_SDK_ROOT.trim()) {
    candidates.push({ dir: process.env.ANDROID_SDK_ROOT.trim(), source: 'ANDROID_SDK_ROOT' });
  }

  if (IS_WIN) {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      { dir: path.join(localAppData, 'Android', 'Sdk'), source: 'detected' },
      { dir: 'C:\\Android\\Sdk', source: 'detected' }
    );
  } else if (IS_MAC) {
    candidates.push({ dir: path.join(os.homedir(), 'Library', 'Android', 'sdk'), source: 'detected' });
  } else {
    candidates.push(
      { dir: '/opt/android-sdk', source: 'detected' },
      { dir: path.join(os.homedir(), 'Android', 'Sdk'), source: 'detected' },
      { dir: path.join(os.homedir(), 'android-sdk'), source: 'detected' }
    );
  }

  const seen = new Set();
  for (const candidate of candidates) {
    if (!candidate.dir || seen.has(candidate.dir)) continue;
    seen.add(candidate.dir);
    if (fs.existsSync(candidate.dir) && fs.statSync(candidate.dir).isDirectory()) {
      const platformToolsDir = path.join(candidate.dir, 'platform-tools');
      const adbBin = path.join(platformToolsDir, IS_WIN ? 'adb.exe' : 'adb');
      return {
        sdkDir: candidate.dir,
        source: candidate.source,
        hasAdb: fs.existsSync(adbBin),
        adbBin,
        platforms: listSubdirs(path.join(candidate.dir, 'platforms')),
        buildTools: listSubdirs(path.join(candidate.dir, 'build-tools')),
        ndk: listSubdirs(path.join(candidate.dir, 'ndk')),
        cmake: listSubdirs(path.join(candidate.dir, 'cmake')),
      };
    }
  }

  return null;
}

function findLightningCssDir(startDir) {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, 'node_modules', 'lightningcss');
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return null;
    }
    dir = parent;
  }
}

function checkLightningCss() {
  const lightningDir = findLightningCssDir(mobileDir);
  if (!lightningDir) {
    return { ok: false, message: 'lightningcss not found in node_modules (run npm install at repo root).' };
  }
  try {
    require(lightningDir);
    return { ok: true, message: `Loaded OK (${lightningDir})` };
  } catch (err) {
    return {
      ok: false,
      message: err && err.message ? err.message : String(err),
    };
  }
}

function inspectEnvFile() {
  if (!fs.existsSync(envFilePath)) {
    return { exists: false, hasUrl: false, hasKey: false };
  }
  const content = fs.readFileSync(envFilePath, 'utf8');
  let hasUrl = false;
  let hasKey = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (key === 'EXPO_PUBLIC_SUPABASE_URL' && val.length > 0 && !val.includes('your-project-ref')) {
      hasUrl = true;
    }
    if (key === 'EXPO_PUBLIC_SUPABASE_ANON_KEY' && val.length > 0 && !val.includes('your-supabase-anon-key')) {
      hasKey = true;
    }
  }
  return { exists: true, hasUrl, hasKey };
}

function printJdkInstallInstructions() {
  console.log('\nHow to install JDK 17:');
  if (IS_WIN) {
    console.log('  - winget install EclipseAdoptium.Temurin.17.JDK');
    console.log('  - Or install Android Studio (its bundled JBR works automatically)');
  } else if (IS_MAC) {
    console.log('  - brew install --cask temurin@17');
    console.log('  - Or install Android Studio (its bundled JBR works automatically)');
  } else {
    console.log('  - sudo apt-get update && sudo apt-get install -y openjdk-17-jdk');
  }
}

function printSdkInstallInstructions() {
  console.log('\nHow to install Android SDK:');
  if (IS_WIN) {
    console.log('  - Install Android Studio -> SDK Manager -> install:');
    console.log('    Android SDK Platform 35, Build-Tools 35.0.0, Platform-Tools, NDK, CMake 3.22.1');
    console.log('  - Set ANDROID_HOME=%LOCALAPPDATA%\\Android\\Sdk');
  } else if (IS_MAC) {
    console.log('  - Install Android Studio -> SDK Manager -> install:');
    console.log('    Android SDK Platform 35, Build-Tools 35.0.0, Platform-Tools, NDK, CMake 3.22.1');
    console.log('  - Set ANDROID_HOME=$HOME/Library/Android/sdk');
  } else {
    console.log('  - Install Android command-line tools to $HOME/Android/Sdk (or /opt/android-sdk)');
    console.log('  - Install platform-tools, platforms;android-35, build-tools;35.0.0, ndk, cmake;3.22.1');
    console.log('  - Set ANDROID_HOME to that SDK path');
  }
}

function escapeLocalPropertiesPath(sdkDir) {
  return sdkDir.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
}

function writeLocalProperties(sdkDir) {
  const localPropsPath = path.join(androidDir, 'local.properties');
  const sdkLine = `sdk.dir=${escapeLocalPropertiesPath(sdkDir)}`;
  let lines = [];
  if (fs.existsSync(localPropsPath)) {
    lines = fs
      .readFileSync(localPropsPath, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.length > 0 && !line.startsWith('sdk.dir='));
  }
  lines.unshift(sdkLine);
  fs.writeFileSync(localPropsPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(`[ok] Wrote ${localPropsPath}`);
}

function ensureHeifwriterManifestOverride() {
  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) return;

  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (xml.includes('androidx.heifwriter')) return;

  if (!xml.includes('xmlns:tools=')) {
    xml = xml.replace(
      /<manifest\b([^>]*)>/,
      '<manifest$1 xmlns:tools="http://schemas.android.com/tools">'
    );
  }

  if (/<uses-sdk\b[^>]*tools:overrideLibrary="([^"]*)"/.test(xml)) {
    xml = xml.replace(
      /(<uses-sdk\b[^>]*tools:overrideLibrary=")([^"]*)(")/,
      (_, prefix, existing, suffix) => {
        const libs = existing
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (!libs.includes('androidx.heifwriter')) {
          libs.push('androidx.heifwriter');
        }
        return `${prefix}${libs.join(',')}${suffix}`;
      }
    );
  } else if (/<uses-sdk\b([^>]*?)\s*\/>/.test(xml)) {
    xml = xml.replace(
      /<uses-sdk\b([^>]*?)\s*\/>/,
      '<uses-sdk$1 tools:overrideLibrary="androidx.heifwriter"/>'
    );
  } else {
    xml = xml.replace(
      /(<manifest\b[^>]*>)/,
      '$1\n  <uses-sdk tools:overrideLibrary="androidx.heifwriter"/>'
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log(`[ok] Added tools:overrideLibrary="androidx.heifwriter" to ${manifestPath}`);
}

function buildChildEnv(javaInfo, sdkInfo) {
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const pathParts = (env[pathKey] || '').split(path.delimiter).filter(Boolean);
  const prepend = [];

  if (javaInfo && javaInfo.javaHome) {
    env.JAVA_HOME = javaInfo.javaHome;
    prepend.push(path.join(javaInfo.javaHome, 'bin'));
  }

  if (sdkInfo && sdkInfo.sdkDir) {
    env.ANDROID_HOME = sdkInfo.sdkDir;
    env.ANDROID_SDK_ROOT = sdkInfo.sdkDir;
    prepend.push(path.join(sdkInfo.sdkDir, 'platform-tools'));
  }

  const mergedPath = [...prepend, ...pathParts].filter((p, idx, arr) => arr.indexOf(p) === idx);
  env[pathKey] = mergedPath.join(path.delimiter);
  env.CI = '1';
  env.EXPO_NO_TELEMETRY = '1';
  return env;
}

function runPreflight(options) {
  let ok = true;
  console.log('=== ZDM Local Android Build Preflight ===');
  console.log(`OS:       ${process.platform} (${process.arch})`);
  console.log(`Memory:   ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB`);
  console.log(`Mobile:   ${mobileDir}`);

  // Node check
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor >= 18) {
    console.log(`[ok] Node.js v${process.versions.node}`);
  } else {
    console.log(`[error] Node.js v${process.versions.node} detected; Node 18+ is required.`);
    ok = false;
  }

  // Windows path length warning
  if (IS_WIN && mobileDir.length > 65) {
    console.log(
      `[warn] Windows path length (${mobileDir.length} chars) is long. CMake/Ninja builds may hit the 260-character limit. Consider moving the repo closer to a drive root (e.g. C:\\dev\\BarQRScanner).`
    );
  }

  // Java check
  const javaInfo = detectJava();
  if (!javaInfo) {
    console.log('[error] Java/JDK not found.');
    printJdkInstallInstructions();
    ok = false;
  } else if (javaInfo.major === null || javaInfo.major < 17 || javaInfo.major >= 22) {
    console.log(
      `[error] Unsupported JDK detected: ${javaInfo.raw} (major=${javaInfo.major}). Expo SDK 52 / React Native 0.76 requires JDK 17–21 (JDK 17 recommended).`
    );
    printJdkInstallInstructions();
    ok = false;
  } else if (javaInfo.major === 17) {
    console.log(`[ok] JDK 17: ${javaInfo.javaHome || javaInfo.javaBin} (${javaInfo.source})`);
  } else {
    console.log(
      `[warn] JDK ${javaInfo.major} detected (${javaInfo.javaHome || javaInfo.javaBin}). Expo SDK 52 recommends JDK 17 if Gradle/Kotlin errors occur.`
    );
  }

  // Android SDK check
  const sdkInfo = detectAndroidSdk();
  if (!sdkInfo) {
    console.log('[error] Android SDK not found.');
    printSdkInstallInstructions();
    ok = false;
  } else {
    console.log(`[ok] Android SDK: ${sdkInfo.sdkDir} (${sdkInfo.source})`);
    console.log(`     platform-tools (adb): ${sdkInfo.hasAdb ? 'installed' : 'MISSING'}`);
    console.log(`     platforms:            ${sdkInfo.platforms.length ? sdkInfo.platforms.join(', ') : 'none'}`);
    console.log(`     build-tools:          ${sdkInfo.buildTools.length ? sdkInfo.buildTools.join(', ') : 'none'}`);
    console.log(`     ndk:                  ${sdkInfo.ndk.length ? sdkInfo.ndk.join(', ') : 'none (Gradle/sdkmanager will install if needed)'}`);
    console.log(`     cmake:                ${sdkInfo.cmake.length ? sdkInfo.cmake.join(', ') : 'none (Gradle/sdkmanager will install if needed)'}`);
  }

  // NativeWind / lightningcss check
  const lcss = checkLightningCss();
  if (lcss.ok) {
    console.log(`[ok] NativeWind lightningcss: ${lcss.message}`);
  } else if (IS_LINUX) {
    if (options.check) {
      console.log(`[warn] lightningcss not currently loadable (${lcss.message}). Prebuild/build will auto-run ensure-linux-lightningcss.js.`);
    } else {
      console.log('[info] Running ensure-linux-lightningcss.js for Linux NativeWind support...');
      const fixRes = runCommand(process.execPath, [ensureLightningCssScript], { cwd: mobileDir });
      if (fixRes.status !== 0) {
        console.log('[error] ensure-linux-lightningcss.js failed.');
        ok = false;
      }
    }
  } else if (IS_WIN) {
    console.log(
      `[warn] NativeWind lightningcss could not load on Windows: ${lcss.message}\n` +
        '       Install Microsoft Visual C++ 2015–2022 Redistributable (x64) so Metro applies NativeWind styles during local builds.'
    );
  } else {
    console.log(`[warn] lightningcss check failed: ${lcss.message}`);
  }

  // Supabase .env check (informational only)
  const envInfo = inspectEnvFile();
  if (envInfo.hasUrl && envInfo.hasKey) {
    console.log('[ok] Supabase .env: EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY configured');
  } else if (envInfo.exists) {
    console.log('[info] Supabase .env exists but URL/anon key are incomplete or placeholders (offline Personal Mode still works).');
  } else {
    console.log('[info] No apps/mobile/.env found (offline Personal Mode works out of the box; copy apps/mobile/.env.example for cloud text sync).');
  }

  console.log('=========================================\n');
  return { ok, javaInfo, sdkInfo };
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[error] ${err.message}`);
    console.error('Run with --help for usage.');
    process.exit(1);
  }

  if (options.help) {
    printHelp();
    process.exit(0);
  }

  const profile = PROFILES[options.profile];
  const { ok, javaInfo, sdkInfo } = runPreflight(options);

  if (options.check) {
    process.exit(ok ? 0 : 1);
  }

  if (!ok) {
    console.error('[error] Preflight checks failed. Fix the errors above and retry.');
    process.exit(1);
  }

  const childEnv = buildChildEnv(javaInfo, sdkInfo);

  // Step 1: Prebuild (when needed)
  const androidExists = fs.existsSync(androidDir);
  const shouldPrebuild = options.prebuildOnly || options.clean || !androidExists;

  if (options.skipPrebuild && !androidExists) {
    console.error(`[error] --skip-prebuild was specified, but ${androidDir} does not exist.`);
    process.exit(1);
  }

  if (shouldPrebuild && !(options.skipPrebuild && androidExists)) {
    const prebuildArgs = ['expo', 'prebuild', '--platform', 'android', '--no-install'];
    if (options.clean) {
      prebuildArgs.push('--clean');
    }
    console.log(`[step] Running: npx ${prebuildArgs.join(' ')}`);
    const pbRes = runCommand(IS_WIN ? 'npx.cmd' : 'npx', prebuildArgs, {
      cwd: mobileDir,
      env: childEnv,
    });
    if (pbRes.status !== 0) {
      console.error(`[error] expo prebuild failed (exit code ${pbRes.status}).`);
      process.exit(pbRes.status || 1);
    }
  } else {
    console.log('[step] Skipping expo prebuild (apps/mobile/android/ already exists).');
  }

  // Write local.properties and ensure gradlew is executable
  writeLocalProperties(sdkInfo.sdkDir);
  ensureHeifwriterManifestOverride();
  const gradlewPath = path.join(androidDir, IS_WIN ? 'gradlew.bat' : 'gradlew');
  if (!IS_WIN && fs.existsSync(gradlewPath)) {
    fs.chmodSync(gradlewPath, 0o755);
  }

  if (options.prebuildOnly) {
    console.log('[done] Prebuild complete. Ready to run Gradle build.');
    process.exit(0);
  }

  // Step 2: Gradle build
  const gradleArgs = [profile.task];
  if (options.arch) {
    gradleArgs.push(`-PreactNativeArchitectures=${options.arch}`);
  }
  if (os.totalmem() >= 10 * 1024 ** 3) {
    gradleArgs.push('-Dorg.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m');
  }

  console.log(`[step] Profile: ${profile.canonical} — ${profile.description}`);
  console.log(`[step] Running: ${IS_WIN ? 'gradlew.bat' : './gradlew'} ${gradleArgs.join(' ')}`);
  const gradleRes = runCommand(IS_WIN ? 'gradlew.bat' : './gradlew', gradleArgs, {
    cwd: androidDir,
    env: childEnv,
  });
  if (gradleRes.status !== 0) {
    console.error(`[error] Gradle build failed (exit code ${gradleRes.status}).`);
    process.exit(gradleRes.status || 1);
  }

  // Step 3: Copy artifact to apps/mobile/builds/
  const artifactPath = path.join(androidDir, profile.artifactRel);
  if (!fs.existsSync(artifactPath)) {
    console.error(`[error] Expected build artifact not found at: ${artifactPath}`);
    process.exit(1);
  }

  fs.mkdirSync(buildsDir, { recursive: true });
  const destPath = path.join(buildsDir, profile.outputName);
  fs.copyFileSync(artifactPath, destPath);
  const sizeMb = (fs.statSync(destPath).size / (1024 * 1024)).toFixed(2);

  console.log('\n=== Build Successful ===');
  console.log(`Profile:  ${profile.canonical}`);
  console.log(`Artifact: ${destPath}`);
  console.log(`Size:     ${sizeMb} MB`);

  if (options.install) {
    if (!profile.isApk) {
      console.log('[warn] --install only applies to APK profiles; skipping adb install for .aab.');
    } else if (!sdkInfo.hasAdb) {
      console.error(`[error] adb not found at ${sdkInfo.adbBin}. Cannot install APK automatically.`);
      process.exit(1);
    } else {
      console.log(`[step] Installing onto connected Android device: adb install -r ${destPath}`);
      const installRes = runCommand(sdkInfo.adbBin, ['install', '-r', destPath], {
        cwd: mobileDir,
        env: childEnv,
      });
      if (installRes.status !== 0) {
        console.error(`[error] adb install failed (exit code ${installRes.status}).`);
        process.exit(installRes.status || 1);
      }
      console.log('[ok] Installed successfully.');
    }
  } else if (profile.canonical === 'development') {
    console.log('\nNext steps:');
    console.log(`  1. Install on your Android phone (USB): adb install -r "${destPath}"`);
    console.log('     (Or transfer the APK file to your phone and install it.)');
    console.log('  2. Start the Expo Dev Client bundler: npm run mobile:dev');
    console.log('  3. Open ZDM on your phone and connect to Metro.');
  } else if (profile.canonical === 'preview') {
    console.log('\nNext steps:');
    console.log(`  1. Install on your Android phone (USB): adb install -r "${destPath}"`);
    console.log('     (Or transfer the APK file to your phone — no Metro server needed.)');
  } else {
    console.log('\nNext steps:');
    console.log(`  Upload "${destPath}" to Google Play Console.`);
  }
}

main();
