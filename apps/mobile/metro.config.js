const Module = require('module');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const mobileNodeModules = path.resolve(projectRoot, 'node_modules');

// In npm workspaces, react-native may be nested in apps/mobile/node_modules while
// nativewind / react-native-css-interop are hoisted to root node_modules.
const existingNodePath = process.env.NODE_PATH
  ? process.env.NODE_PATH.split(path.delimiter).filter(Boolean)
  : [];
if (!existingNodePath.includes(mobileNodeModules)) {
  process.env.NODE_PATH = [mobileNodeModules, ...existingNodePath].join(path.delimiter);
  Module._initPaths();
}

const config = getDefaultConfig(projectRoot);
config.watchFolders = Array.from(new Set([...(config.watchFolders ?? []), workspaceRoot]));
config.resolver.nodeModulesPaths = [
  mobileNodeModules,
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
