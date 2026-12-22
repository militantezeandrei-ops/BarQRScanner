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

function withMonorepoEntryResolver(metroConfig) {
  const resolver = metroConfig.resolver ?? {};
  const upstreamResolveRequest = resolver.resolveRequest;

  return {
    ...metroConfig,
    resolver: {
      ...resolver,
      resolveRequest(context, moduleName, platform) {
        const resolve = (name) =>
          upstreamResolveRequest
            ? upstreamResolveRequest(context, name, platform)
            : context.resolveRequest(context, name, platform);

        try {
          return resolve(moduleName);
        } catch (err) {
          // On Windows, React Native Gradle Plugin passes --entry-file relative to apps/mobile
          // (e.g. "../../node_modules/expo-router/entry.js"), while @expo/metro-config sets
          // unstable_serverRoot to the monorepo root. Retry relative to apps/mobile when
          // Metro's synthetic server-root origin fails to resolve a relative specifier.
          const origin = context.originModulePath || '';
          const isServerRootOrigin =
            (origin.endsWith('/.') || origin.endsWith('\\.')) &&
            path.resolve(origin) === workspaceRoot;
          const isRelative = /^\.\.?[\\/]/.test(moduleName);

          if (isServerRootOrigin && isRelative) {
            const candidate = path.resolve(projectRoot, moduleName);
            const relFromWorkspace = path
              .relative(workspaceRoot, candidate)
              .replace(/\\/g, '/');

            if (
              relFromWorkspace &&
              !relFromWorkspace.startsWith('..') &&
              !path.isAbsolute(relFromWorkspace)
            ) {
              const fixedSpecifier = relFromWorkspace.startsWith('.')
                ? relFromWorkspace
                : `./${relFromWorkspace}`;
              try {
                return resolve(fixedSpecifier);
              } catch {
                // Re-throw the original error below if the retried specifier also fails.
              }
            }
          }

          throw err;
        }
      },
    },
  };
}

let finalConfig = config;
try {
  const { withNativeWind } = require('nativewind/metro');
  finalConfig = withNativeWind(config, { input: './global.css' });
} catch (err) {
  const message = err && err.message ? err.message : String(err);
  if (process.platform === 'win32' && /lightningcss/i.test(message)) {
    console.warn(
      '[metro.config.js] Skipping NativeWind locally on Windows because lightningcss could not load (missing VC++ Redistributable). EAS Linux cloud builds will still apply NativeWind normally.'
    );
    finalConfig = config;
  } else {
    throw err;
  }
}

module.exports = withMonorepoEntryResolver(finalConfig);
