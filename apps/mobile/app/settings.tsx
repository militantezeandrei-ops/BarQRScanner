import React from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useScannerStore } from '../src/store/useScannerStore';
import { ScreenHeader } from '../src/components/ScreenHeader';

export default function ScannerSettingsScreen() {
  const settings = useScannerStore((s) => s.settings);
  const updateSetting = useScannerStore((s) => s.updateSetting);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader title="Scanner Settings" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Continuous Scanning */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
          <Text className="font-medium text-xs text-light-on-surface-variant">
            CONTINUOUS SCANNING
          </Text>

          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 gap-0.5">
              <Text className="font-medium text-sm text-light-on-surface">
                Continuous auto-scan
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                Detect next barcode immediately via ML Kit without tapping a shutter.
              </Text>
            </View>
            <Switch
              value={settings.continuousAutoScan}
              onValueChange={(v) => updateSetting('continuousAutoScan', v)}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View className="border-t border-light-outline-variant" />

          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 gap-0.5">
              <Text className="font-medium text-sm text-light-on-surface">
                Auto-capture full label photo
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                Save entire shipping label image named by tracking number (viewed on icon tap).
              </Text>
            </View>
            <Switch
              value={settings.autoCapturePhoto}
              onValueChange={(v) => updateSetting('autoCapturePhoto', v)}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View className="border-t border-light-outline-variant" />

          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 gap-0.5">
              <Text className="font-medium text-sm text-light-on-surface">
                Block duplicate scans
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                Check current batch and SQLite daily index before saving.
              </Text>
            </View>
            <Switch
              value={settings.blockDuplicates}
              onValueChange={(v) => updateSetting('blockDuplicates', v)}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Audio & Hardware */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
          <Text className="font-medium text-xs text-light-on-surface-variant">
            AUDIO &amp; HARDWARE (EXPO AUDIO)
          </Text>

          <View className="flex-row items-center justify-between gap-3">
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Success bell notification
            </Text>
            <Switch
              value={settings.successBellEnabled}
              onValueChange={(v) => updateSetting('successBellEnabled', v)}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View className="border-t border-light-outline-variant" />

          <View className="flex-row items-center justify-between gap-3">
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Separate duplicate warning sound
            </Text>
            <Switch
              value={settings.duplicateSoundEnabled}
              onValueChange={(v) => updateSetting('duplicateSoundEnabled', v)}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View className="border-t border-light-outline-variant" />

          <View className="flex-row items-center justify-between gap-3">
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Auto-torch in low light
            </Text>
            <Switch
              value={settings.autoTorchLowLight}
              onValueChange={(v) => updateSetting('autoTorchLowLight', v)}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Storage Path Rule */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-1">
          <Text className="font-medium text-xs text-light-on-surface-variant">
            IMAGE ORGANIZATION RULE
          </Text>
          <Text className="font-mono text-sm text-light-on-surface">
            YYYY-MM-DD / Courier / &lt;tracking&gt;.jpg
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
