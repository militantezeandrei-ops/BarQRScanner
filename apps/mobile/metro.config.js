const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

try {
  const { withNativeWind } = require('nativewind/metro');
  module.exports = withNativeWind(config, { input: './global.css' });
} catch (err) {
  const message = err && err.message ? err.message : String(err);
  if (process.platform === 'win32' && /lightningcss/i.test(message)) {
    console.warn(
      '[metro.config.js] Skipping NativeWind locally on Windows because lightningcss could not load (missing VC++ Redistributable). EAS Linux cloud builds will still apply NativeWind normally.'
    );
    module.exports = config;
  } else {
    throw err;
  }
}
