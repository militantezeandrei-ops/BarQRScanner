import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatBytes, formatDateFolder, formatShortDateTime } from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { getSignedParcelImageUrl } from '../../src/lib/supabase';
import { saveImageToDeviceGallery, shareParcelImage } from '../../src/lib/imageStorage';

type ZoomMode = 1 | 1.5 | 2.5;

/**
 * Full-Screen Parcel Image Viewer (Dark #0B0F14).
 * This is the dedicated screen opened ONLY when the user clicks an ImageActionIcon.
 */
export default function FullScreenParcelImageViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const parcels = useScannerStore((s) => s.parcels);
  const removeParcel = useScannerStore((s) => s.removeParcel);

  const parcel = parcels.find((p) => p.id === id);

  const [zoom, setZoom] = useState<ZoomMode>(1);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    parcel?.localImageUri ?? parcel?.remoteImageUrl ?? null
  );

  useEffect(() => {
    let active = true;
    async function resolveRemote() {
      if (!parcel) return;
      if (parcel.localImageUri) {
        setResolvedUrl(parcel.localImageUri);
        return;
      }
      if (parcel.remoteImageUrl) {
        setResolvedUrl(parcel.remoteImageUrl);
        return;
      }
      if (parcel.remoteImagePath) {
        const signed = await getSignedParcelImageUrl(parcel.remoteImagePath);
        if (active && signed) setResolvedUrl(signed);
      }
    }
    resolveRemote();
    return () => {
      active = false;
    };
  }, [parcel]);

  if (!parcel) {
    return (
      <SafeAreaView className="flex-1 bg-dark-surface items-center justify-center px-6">
        <StatusBar style="light" />
        <Text className="font-medium text-base text-dark-on-surface">Parcel image not found</Text>
        <Pressable onPress={() => router.back()} className="mt-4 px-4 py-2 rounded-md bg-emerald">
          <Text className="font-medium text-xs text-on-emerald">Go Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const handleShare = async () => {
    if (!parcel.localImageUri) {
      Alert.alert('Local file unavailable', 'Capture a live label photo via Scanner to share the JPG.');
      return;
    }
    try {
      await shareParcelImage(parcel.localImageUri);
    } catch (err) {
      Alert.alert('Share failed', err instanceof Error ? err.message : 'Unable to share image.');
    }
  };

  const handleSaveToDevice = async () => {
    if (!parcel.localImageUri) {
      Alert.alert('Local file unavailable', 'Capture a live label photo via Scanner to save to gallery.');
      return;
    }
    try {
      await saveImageToDeviceGallery(parcel.localImageUri);
      Alert.alert('Saved', `${parcel.imageFilename} saved to device Photos.`);
    } catch (err) {
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Could not save photo.');
    }
  };

  const handleDelete = () => {
    Alert.alert('Delete parcel & image', `Remove ${parcel.imageFilename}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await removeParcel(parcel.id);
          router.back();
        },
      },
    ]);
  };

  const folderText = `${formatDateFolder(parcel.scannedAt)}/${parcel.courier}/`;

  return (
    <SafeAreaView className="flex-1 bg-dark-surface justify-between">
      <StatusBar style="light" />

      {/* Top Viewer Bar */}
      <View className="px-4 py-3 flex-row items-center justify-between bg-dark-surface-container-low border-b border-dark-outline-variant">
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel="Close viewer"
          className="p-1"
        >
          <MaterialIcons name="arrow-back" size={24} color="#F8FAFC" />
        </Pressable>

        <View className="flex-1 items-center px-3">
          <Text className="font-mono text-sm text-dark-on-surface" numberOfLines={1}>
            {parcel.imageFilename}
          </Text>
          <Text className="font-sans text-xs text-dark-on-surface-variant">
            {parcel.courier} · {formatShortDateTime(parcel.scannedAt)}
          </Text>
        </View>

        <Pressable onPress={handleDelete} accessibilityLabel="Delete image" className="p-1">
          <MaterialIcons name="delete" size={22} color="#F87171" />
        </Pressable>
      </View>

      {/* Full-Screen Label Image Canvas */}
      <View className="flex-1 items-center justify-center px-3 py-4">
        {resolvedUrl ? (
          <ScrollView
            horizontal
            maximumZoomScale={3}
            minimumZoomScale={1}
            contentContainerStyle={{ alignItems: 'center', justifyContent: 'center', flexGrow: 1 }}
          >
            <Image
              source={{ uri: resolvedUrl }}
              resizeMode="contain"
              style={{
                width: 340 * zoom,
                height: 440 * zoom,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: '#1E293B',
              }}
            />
          </ScrollView>
        ) : (
          /* Clean visual label preview card for seeded records without a physical photo file yet */
          <View
            style={{ transform: [{ scale: zoom === 1 ? 1 : 1.08 }] }}
            className="w-full max-w-[330px] bg-white rounded-md p-5 border-2 border-dark-outline gap-3"
          >
            <View className="flex-row items-center justify-between border-b-2 border-slate-900 pb-2">
              <Text className="font-bold text-xl text-slate-900">{parcel.courier}</Text>
              <Text className="font-mono text-xs text-slate-600">{parcel.barcodeFormat}</Text>
            </View>
            <View className="gap-1">
              <Text className="font-sans text-xs text-slate-500">SHIPPING LABEL ARCHIVE</Text>
              <Text className="font-mono-bold text-lg text-slate-900">{parcel.trackingNumber}</Text>
              <Text className="font-sans text-xs text-slate-600">
                Batch {parcel.batchCode} · Scanned by {parcel.staffName} ({parcel.staffCode})
              </Text>
            </View>
            <View className="h-16 bg-slate-900/5 border border-dashed border-slate-300 rounded-sm items-center justify-center">
              <MaterialIcons name="qr-code-2" size={44} color="#0F172A" />
            </View>
            <Text className="font-mono text-[11px] text-slate-500 text-center">
              Live camera photos captured in Scanner will render here at full resolution.
            </Text>
          </View>
        )}

        {/* Zoom Pill */}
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
      </View>

      {/* Bottom Metadata & Actions */}
      <View className="bg-dark-surface-container-low border-t border-dark-outline-variant px-4 py-3.5 gap-3">
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="font-medium text-xs text-dark-on-surface-variant">Stored Folder</Text>
            <Text className="font-mono text-xs text-emerald">{folderText}</Text>
          </View>
          <Text className="font-sans text-xs text-dark-on-surface-variant">
            {formatBytes(parcel.imageSizeBytes)} · {parcel.imageWidth}×{parcel.imageHeight}
          </Text>
        </View>

        <View className="flex-row gap-2.5">
          <Pressable
            onPress={handleShare}
            className="flex-1 flex-row items-center justify-center gap-1.5 bg-dark-surface-container border border-dark-outline py-3 rounded-md"
          >
            <MaterialIcons name="share" size={18} color="#F8FAFC" />
            <Text className="font-medium text-xs text-dark-on-surface">Share image</Text>
          </Pressable>

          <Pressable
            onPress={handleSaveToDevice}
            className="flex-1 flex-row items-center justify-center gap-1.5 bg-emerald py-3 rounded-md"
          >
            <MaterialIcons name="download" size={18} color="#002113" />
            <Text className="font-medium text-xs text-on-emerald">Save to device</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
