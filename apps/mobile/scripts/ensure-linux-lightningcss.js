'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (process.platform !== 'linux') {
  process.exit(0);
}

function findLightningCssPkgJson(startDir) {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, 'node_modules', 'lightningcss', 'package.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error('Could not locate node_modules/lightningcss/package.json');
    }
    dir = parent;
  }
}

const lightningPkgJsonPath = findLightningCssPkgJson(__dirname);
const lightningPkg = JSON.parse(fs.readFileSync(lightningPkgJsonPath, 'utf8'));
const lightningVersion = lightningPkg.version;
const nodeModulesDir = path.resolve(path.dirname(lightningPkgJsonPath), '..');

const pkgName =
  process.arch === 'arm64' ? 'lightningcss-linux-arm64-gnu' : 'lightningcss-linux-x64-gnu';
const targetDir = path.join(nodeModulesDir, pkgName);

if (fs.existsSync(targetDir)) {
  try {
    require(path.join(nodeModulesDir, 'lightningcss'));
    console.log(`[ensure-linux-lightningcss] ${pkgName}@${lightningVersion} is already available.`);
    process.exit(0);
  } catch {
    // Reinstall cleanly below if the existing directory is incomplete/corrupted.
  }
}

const tmpDir = path.join(os.tmpdir(), 'eas-lightningcss-fix');
fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });

try {
  console.log(`[ensure-linux-lightningcss] Installing ${pkgName}@${lightningVersion} for EAS Linux build...`);
  execFileSync(
    'npm',
    ['install', '--prefix', tmpDir, '--no-audit', '--no-fund', '--no-save', `${pkgName}@${lightningVersion}`],
    { stdio: 'inherit' }
  );

  const sourceDir = path.join(tmpDir, 'node_modules', pkgName);
  if (!fs.existsSync(sourceDir)) {
    throw new Error(`Expected installed package at ${sourceDir}`);
  }

  fs.cpSync(sourceDir, targetDir, { recursive: true, force: true });
  require(path.join(nodeModulesDir, 'lightningcss'));
  console.log(`[ensure-linux-lightningcss] Installed and verified ${pkgName}@${lightningVersion}.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
