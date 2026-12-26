import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatBytes, formatDateTime12h } from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { saveImageToDeviceGallery, shareParcelImage } from '../../src/lib/imageStorage';

type ZoomMode = 1 | 1.5 | 2.5;

export default function FullScreenParcelImageViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const parcel = useScannerStore((s) => (id ? s.getParcelById(id) : null));
  const removeParcelPhoto = useScannerStore((s) => s.removeParcelPhoto);

  const [zoom, setZoom] = useState<ZoomMode>(1);
  const localImageUri = parcel?.localImageUri ?? null;

  if (!parcel) {
    return (
      <SafeAreaView className="flex-1 bg-dark-surface items-center justify-center px-6">
        <StatusBar style="light" />
        <Text className="font-medium text-base text-dark-on-surface">Record not found</Text>
        <Pressable onPress={() => router.back()} className="mt-4 px-4 py-2 rounded-md bg-emerald">
          <Text className="font-medium text-xs text-on-emerald">Go Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const handleCapturePhoto = () => {
    router.navigate({ pathname: '/(tabs)/scanner', params: { captureForId: parcel.id } });
  };

  const handleShare = async () => {
    if (!parcel.localImageUri) return;
    try {
      await shareParcelImage(parcel.localImageUri);
    } catch (err) {
      Alert.alert('Share failed', err instanceof Error ? err.message : 'Unable to share image.');
    }
  };

  const handleSaveToDevice = async () => {
    if (!parcel.localImageUri) return;
    try {
      const saved = await saveImageToDeviceGallery(parcel.localImageUri);
      if (saved) {
        Alert.alert('Saved', `${parcel.imageFilename} saved to Photos.`);
      } else {
        Alert.alert(
          'Permission needed',
          'Allow Photos access in app settings to save images to your Gallery.'
        );
      }
    } catch (err) {
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Could not save photo.');
    }
  };

  const handleDeletePhoto = () => {
    if (!localImageUri) return;
    Alert.alert(
      'Delete photo',
      `Delete only the photo for ${parcel.trackingNumber}? The tracking number will be kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Photo',
          style: 'destructive',
          onPress: async () => {
            await removeParcelPhoto(parcel.id);
            setZoom(1);
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-dark-surface justify-between">
      <StatusBar style="light" />

      {/* Top Viewer Bar */}
      <View className="px-4 py-3 flex-row items-center justify-between bg-dark-surface-container-low border-b border-dark-outline-variant">
        <Pressable onPress={() => router.back()} accessibilityLabel="Close viewer" className="p-1">
          <MaterialIcons name="arrow-back" size={24} color="#F8FAFC" />
        </Pressable>

        <View className="flex-1 items-center px-3">
          <Text className="font-mono text-sm text-dark-on-surface" numberOfLines={1}>
            {parcel.trackingNumber}
          </Text>
          <Text className="font-mono text-xs text-dark-on-surface-variant">
            {parcel.courier} · {formatDateTime12h(parcel.scannedAt)}
          </Text>
        </View>

        {localImageUri ? (
          <Pressable onPress={handleDeletePhoto} accessibilityLabel="Delete photo" className="p-1">
            <MaterialIcons name="delete" size={22} color="#F87171" />
          </Pressable>
        ) : (
          <View className="w-8" />
        )}
      </View>

      {/* Main Canvas */}
      <View className="flex-1 items-center justify-center px-4 py-4">
        {localImageUri ? (
          <>
            <ScrollView
              horizontal
              maximumZoomScale={3}
              minimumZoomScale={1}
              contentContainerStyle={{ alignItems: 'center', justifyContent: 'center', flexGrow: 1 }}
            >
              <Image
                key={localImageUri}
                source={{ uri: localImageUri }}
                resizeMode="contain"
                style={{
                  width: (parcel.imageWidth > 0 && parcel.imageWidth === parcel.imageHeight ? 320 : 340) * zoom,
                  height: (parcel.imageWidth > 0 && parcel.imageWidth === parcel.imageHeight ? 320 : 440) * zoom,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: '#1E293B',
                }}
              />
            </ScrollView>

            <View className="mt-4 flex-row items-center gap-1 bg-dark-surface-container border border-dark-outline-variant rounded-full p-1">
              {(
                [
                  { val: 1, label: 'Fit' },
                  { val: 1.5, label: '1.5x' },
                  { val: 2.5, label: '2.5x' },
                ] as const
              ).map((z) => {
                const active = zoom === z.val;
                return (
                  <Pressable
                    key={z.label}
                    onPress={() => setZoom(z.val)}
                    className={`px-3.5 py-1.5 rounded-full ${active ? 'bg-emerald' : ''}`}
                  >
                    <Text
                      className={`font-mono text-xs ${
                        active ? 'text-on-emerald' : 'text-dark-on-surface'
                      }`}
                    >
                      {z.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          <View className="items-center gap-4 px-6">
            <View className="w-16 h-16 rounded-full bg-dark-surface-container border border-dark-outline items-center justify-center">
              <MaterialIcons name="add-a-photo" size={30} color="#94A3B8" />
            </View>
            <Text className="font-medium text-base text-dark-on-surface text-center">
              No photo captured yet
            </Text>
            <Pressable
              onPress={handleCapturePhoto}
              className="flex-row items-center gap-2 bg-emerald px-5 py-3 rounded-full active:opacity-90"
            >
              <MaterialIcons name="photo-camera" size={18} color="#002113" />
              <Text className="font-medium text-xs text-on-emerald">Capture Photo</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Bottom Footer */}
      {localImageUri ? (
        <View className="bg-dark-surface-container-low border-t border-dark-outline-variant px-4 py-3.5 gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="font-mono text-xs text-emerald flex-1" numberOfLines={1}>
              {parcel.remoteImagePath ?? parcel.imageFilename}
            </Text>
            <Text className="font-mono text-xs text-dark-on-surface-variant shrink-0 pl-2">
              {parcel.imageWidth > 0 && parcel.imageHeight > 0
                ? `${parcel.imageWidth}×${parcel.imageHeight} · ${formatBytes(parcel.imageSizeBytes)}`
                : formatBytes(parcel.imageSizeBytes)}
            </Text>
          </View>

          <View className="flex-row gap-2.5">
            <Pressable
              onPress={() => void handleShare()}
              className="flex-1 flex-row items-center justify-center gap-1.5 bg-dark-surface-container border border-dark-outline py-3 rounded-md"
            >
              <MaterialIcons name="share" size={18} color="#F8FAFC" />
              <Text className="font-medium text-xs text-dark-on-surface">Share</Text>
            </Pressable>

            <Pressable
              onPress={handleCapturePhoto}
              className="flex-1 flex-row items-center justify-center gap-1.5 bg-dark-surface-container border border-dark-outline py-3 rounded-md"
            >
              <MaterialIcons name="photo-camera" size={18} color="#F8FAFC" />
              <Text className="font-medium text-xs text-dark-on-surface">Retake</Text>
            </Pressable>

            <Pressable
              onPress={() => void handleSaveToDevice()}
              className="flex-1 flex-row items-center justify-center gap-1.5 bg-emerald py-3 rounded-md"
            >
              <MaterialIcons name="download" size={18} color="#002113" />
              <Text className="font-medium text-xs text-on-emerald">Save</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
