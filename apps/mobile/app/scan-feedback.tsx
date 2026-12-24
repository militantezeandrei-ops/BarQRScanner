import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatTime12h } from '@scantrack/shared';
import { useScannerStore } from '../src/store/useScannerStore';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { ImageActionIcon } from '../src/components/ImageActionIcon';

export default function ScanFeedbackScreen() {
  const router = useRouter();
  const totalCount = useScannerStore((s) => s.totalCount);
  const lastFeedback = useScannerStore((s) => s.lastFeedback);
  const clearLastFeedback = useScannerStore((s) => s.clearLastFeedback);

  const fallbackParcels =
    !lastFeedback ? useScannerStore.getState().parcels : [];

  const verifiedSample =
    lastFeedback?.type === 'success'
      ? lastFeedback.parcel
      : fallbackParcels.find((p) => p.status === 'verified') ?? fallbackParcels[0];

  const dupSample =
    lastFeedback?.type === 'duplicate'
      ? lastFeedback.parcel
      : fallbackParcels.find((p) => p.status === 'duplicate');

  const dupOriginalList =
    lastFeedback?.type === 'duplicate'
      ? lastFeedback.originalParcel?.listType ?? null
      : null;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-dark-surface">
      <StatusBar style="light" />
      <ScreenHeader
        title="Scan feedback"
        backLabel="Scanner"
        dark
        rightSlot={
          <Text className="font-mono text-xs text-emerald">
            #{totalCount.toLocaleString()}
          </Text>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 32 }}
      >
        {/* State 1: Scan Success Card (NO inline thumbnail; clickable icon opens viewer) */}
        {verifiedSample ? (
          <View className="bg-dark-surface-container-low border border-emerald rounded-lg p-4 gap-3.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5 px-3 py-1 rounded-full bg-emerald">
                <MaterialIcons name="check-circle" size={16} color="#002113" />
                <Text className="font-medium text-xs text-on-emerald">Parcel Captured</Text>
              </View>
              <View className="flex-row items-center gap-1">
                <MaterialIcons name="notifications-active" size={16} color="#10B981" />
                <Text className="font-medium text-xs text-emerald">Success Bell</Text>
              </View>
            </View>

            <View className="flex-row items-center gap-3">
              <ImageActionIcon
                parcelId={verifiedSample.id}
                hasImage={Boolean(verifiedSample.localImageUri)}
                variant="dark"
                size="lg"
              />
              <View className="flex-1 min-w-0 gap-0.5">
                <Text className="font-mono-bold text-base text-dark-on-surface" numberOfLines={1}>
                  {verifiedSample.trackingNumber}
                </Text>
                <Text className="font-mono text-xs text-dark-on-surface-variant">
                  {verifiedSample.courier} · {formatTime12h(verifiedSample.scannedAt)}
                </Text>
              </View>
            </View>

            <View className="flex-row gap-2.5 pt-1">
              <Pressable
                onPress={() => router.back()}
                className="flex-1 bg-emerald py-2.5 rounded-md items-center"
              >
                <Text className="font-medium text-xs text-on-emerald">Continue scanning</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/parcel/[id]', params: { id: verifiedSample.id } })
                }
                className="flex-1 bg-dark-surface-container border border-dark-outline py-2.5 rounded-md items-center"
              >
                <Text className="font-medium text-xs text-dark-on-surface">Details</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* State 2: Duplicate Warning Card */}
        {dupSample ? (
          <View className="bg-dark-surface-container-low border border-duplicate rounded-lg p-4 gap-3.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5 px-3 py-1 rounded-full bg-duplicate">
                <MaterialIcons name="error" size={16} color="#FFFFFF" />
                <Text className="font-medium text-xs text-white">Duplicate Skipped</Text>
              </View>
              <View className="flex-row items-center gap-1">
                <MaterialIcons name="volume-up" size={16} color="#F87171" />
                <Text className="font-medium text-xs text-dark-error">Warning Tone</Text>
              </View>
            </View>

            <View className="flex-row items-center gap-3">
              <ImageActionIcon
                parcelId={dupSample.duplicateOfId ?? dupSample.id}
                hasImage={Boolean(dupSample.localImageUri)}
                variant="dark"
                size="lg"
              />
              <View className="flex-1 min-w-0 gap-0.5">
                <Text className="font-mono-bold text-base text-dark-on-surface" numberOfLines={1}>
                  {dupSample.trackingNumber}
                </Text>
                <Text className="font-mono text-xs text-dark-error">
                  {dupOriginalList
                    ? `Already in ${
                        dupOriginalList === 'refund' ? 'Refund/Cancel' : 'Scans'
                      } · ${formatTime12h(
                        dupSample.duplicateOriginalTime ?? dupSample.scannedAt
                      )}`
                    : `Already scanned at ${formatTime12h(
                        dupSample.duplicateOriginalTime ?? dupSample.scannedAt
                      )}`}
                </Text>
              </View>
            </View>

            <View className="flex-row gap-2.5 pt-1">
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/parcel/[id]',
                    params: { id: dupSample.duplicateOfId ?? dupSample.id },
                  })
                }
                className="flex-1 bg-dark-surface-container border border-dark-outline py-2.5 rounded-md items-center"
              >
                <Text className="font-medium text-xs text-dark-on-surface">Inspect original</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  clearLastFeedback();
                  router.back();
                }}
                className="flex-1 bg-duplicate py-2.5 rounded-md items-center"
              >
                <Text className="font-medium text-xs text-white">Dismiss alert</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
