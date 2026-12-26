const { withAndroidManifest } = require('@expo/config-plugins');

const LIBRARY_NAME = 'androidx.heifwriter';

/**
 * Allows merging androidx.heifwriter:heifwriter:1.0.0 (minSdk 28) into an app
 * targeting minSdk 24. Runtime usage in ScanBeeperModule.kt is guarded by
 * Build.VERSION.SDK_INT >= Build.VERSION_CODES.P with WebP/JPEG fallback.
 */
module.exports = function withHeifwriterOverride(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    manifest.$ = manifest.$ || {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const usesSdkList = manifest['uses-sdk'] || [];
    if (usesSdkList.length > 0) {
      const target = usesSdkList[0];
      target.$ = target.$ || {};
      const existing = target.$['tools:overrideLibrary']
        ? target.$['tools:overrideLibrary']
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      if (!existing.includes(LIBRARY_NAME)) {
        existing.push(LIBRARY_NAME);
      }
      target.$['tools:overrideLibrary'] = existing.join(',');
    } else {
      manifest['uses-sdk'] = [
        {
          $: {
            'tools:overrideLibrary': LIBRARY_NAME,
          },
        },
      ];
    }

    return modConfig;
  });
};
