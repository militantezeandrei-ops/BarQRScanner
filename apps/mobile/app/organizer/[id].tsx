import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  buildOrganizedImagePath,
  CourierCode,
  COURIERS,
  formatBytes,
} from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { shareParcelImage } from '../../src/lib/imageStorage';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';

type ViewMode = 'split' | 'text' | 'image';

export default function BarcodeTextImageOrganizerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const parcels = useScannerStore((s) => s.parcels);
  const organizeParcel = useScannerStore((s) => s.organizeParcel);

  const parcel = parcels.find((p) => p.id === id);

  const [mode, setMode] = useState<ViewMode>('split');
  const [courier, setCourier] = useState<CourierCode>(parcel?.courier ?? 'UPS');
  const [batchCode, setBatchCode] = useState(parcel?.batchCode ?? '#B-402');
  const [trackingId, setTrackingId] = useState(parcel?.trackingNumber ?? '');

  if (!parcel) {
    return (
      <SafeAreaView className="flex-1 bg-light-surface">
        <ScreenHeader title="Code & Image" />
        <View className="flex-1 items-center justify-center">
          <Text className="font-medium text-sm text-light-on-surface-variant">
            Parcel record not found
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const previewPath = buildOrganizedImagePath(
    trackingId || parcel.trackingNumber,
    courier,
    parcel.scannedAt
  ).fullRelativePath;

  const handleSave = async () => {
    await organizeParcel(parcel.id, {
      courier,
      batchCode: batchCode.trim() || parcel.batchCode,
      trackingNumber: trackingId.trim() || parcel.trackingNumber,
    });
    Alert.alert('Saved', `Updated organized path to ${previewPath}`);
    router.back();
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(trackingId);
    Alert.alert('Copied', 'Tracking code copied.');
  };

  const handleExportJpg = async () => {
    if (!parcel.localImageUri) {
      Alert.alert('No local photo file', 'Scan a live parcel with the camera to export a JPG file.');
      return;
    }
    try {
      await shareParcelImage(parcel.localImageUri);
    } catch (err) {
      Alert.alert('Share error', err instanceof Error ? err.message : 'Unable to share JPG.');
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      <ScreenHeader
        title="Code & Image"
        rightSlot={
          <Pressable
            onPress={handleSave}
            className="px-3 py-1 rounded-full bg-light-primary"
          >
            <Text className="font-medium text-xs text-light-on-primary">Save ID</Text>
          </Pressable>
        }
      />

      {/* Segmented View Switcher */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-4 pb-3 pt-2">
        <View className="flex-row bg-light-surface-container-low p-1 rounded-md border border-light-outline-variant">
          {(
            [
              { key: 'split', label: 'Split View' },
              { key: 'text', label: 'Text Code' },
              { key: 'image', label: 'Label Image' },
            ] as const
          ).map((tab) => {
            const active = mode === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setMode(tab.key)}
                className={`flex-1 py-1.5 rounded-sm items-center ${
                  active ? 'bg-light-surface-container-lowest' : ''
                }`}
              >
                <Text
                  className={`font-medium text-xs ${
                    active ? 'text-light-on-surface' : 'text-light-on-surface-variant'
                  }`}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* SECTION 1: Decoded Text Code & Folder Organizer */}
        {mode !== 'image' ? (
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5">
                <MaterialIcons name="qr-code-2" size={18} color="#006C49" />
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  DECODED TEXT CODE
                </Text>
              </View>
              <View className="px-2.5 py-0.5 rounded-full bg-emerald-tint">
                <Text className="font-mono text-xs text-on-emerald-tint">
                  {parcel.barcodeFormat}
                </Text>
              </View>
            </View>

            <View className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-3 flex-row items-center justify-between gap-2">
              <Text className="font-mono-bold text-base text-light-on-surface flex-1">
                {trackingId}
              </Text>
              <Pressable
                onPress={handleCopy}
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant"
              >
                <MaterialIcons name="content-copy" size={15} color="#006C49" />
                <Text className="font-medium text-xs text-light-primary">Copy</Text>
              </Pressable>
            </View>

            <View className="pt-2 border-t border-light-outline-variant gap-3">
              <Text className="font-medium text-xs text-light-on-surface-variant">
                ORGANIZE ID &amp; FOLDER
              </Text>

              {/* Courier Chip Selector */}
              <View className="gap-1.5">
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  Courier folder
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {COURIERS.map((c) => {
                    const active = courier === c;
                    return (
                      <Pressable
                        key={c}
                        onPress={() => setCourier(c)}
                        className={`px-3 py-1.5 rounded-full ${
                          active
                            ? 'bg-light-primary'
                            : 'bg-light-surface-container-low border border-light-outline-variant'
                        }`}
                      >
                        <Text
                          className={`font-medium text-xs ${
                            active ? 'text-light-on-primary' : 'text-light-on-surface'
                          }`}
                        >
                          {c}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View className="gap-1">
                <Text className="font-medium text-xs text-light-on-surface-variant">Batch ID</Text>
                <TextInput
                  value={batchCode}
                  onChangeText={setBatchCode}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-3 py-2.5 font-mono text-sm text-light-on-surface"
                />
              </View>

              <View className="gap-1">
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  Organized ID / Filename
                </Text>
                <TextInput
                  value={trackingId}
                  onChangeText={setTrackingId}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-3 py-2.5 font-mono text-sm text-light-on-surface"
                />
              </View>

              <View className="bg-emerald-tint rounded-md px-3 py-2.5 flex-row items-center gap-2">
                <MaterialIcons name="folder" size={18} color="#065F46" />
                <Text className="font-mono text-xs text-on-emerald-tint flex-1" numberOfLines={1}>
                  {previewPath}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* SECTION 2: Parcel Label Image — NO inline image; icon opens full viewer */}
        {mode !== 'text' ? (
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5">
                <MaterialIcons name="image" size={18} color="#006C49" />
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  PARCEL LABEL IMAGE
                </Text>
              </View>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                {parcel.imageWidth}×{parcel.imageHeight} · {formatBytes(parcel.imageSizeBytes)}
              </Text>
            </View>

            {/* Compact Icon-Triggered Viewer Card (No Inline Photo) */}
            <View className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-4 flex-row items-center justify-between gap-3">
              <View className="flex-row items-center gap-3 flex-1 min-w-0">
                <ImageActionIcon
                  parcelId={parcel.id}
                  hasImage={Boolean(parcel.localImageUri || parcel.remoteImagePath)}
                  size="lg"
                />
                <View className="flex-1 min-w-0 gap-0.5">
                  <Text className="font-medium text-sm text-light-on-surface">
                    Image hidden in list view
                  </Text>
                  <Text className="font-sans text-xs text-light-on-surface-variant">
                    Tap the image icon to open the full-screen zoom viewer.
                  </Text>
                </View>
              </View>
            </View>

            <View className="flex-row gap-2.5">
              <Pressable
                onPress={handleSave}
                className="flex-1 flex-row items-center justify-center gap-1.5 bg-light-surface-container-low border border-light-outline-variant py-3 rounded-md"
              >
                <MaterialIcons name="drive-file-move" size={18} color="#0F172A" />
                <Text className="font-medium text-xs text-light-on-surface">Move folder</Text>
              </Pressable>

              <Pressable
                onPress={handleExportJpg}
                className="flex-1 flex-row items-center justify-center gap-1.5 bg-light-primary py-3 rounded-md"
              >
                <MaterialIcons name="download" size={18} color="#FFFFFF" />
                <Text className="font-medium text-xs text-light-on-primary">Export JPG</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
