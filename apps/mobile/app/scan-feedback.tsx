import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatTimeHms } from '@scantrack/shared';
import { useScannerStore } from '../src/store/useScannerStore';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { ImageActionIcon } from '../src/components/ImageActionIcon';

export default function ScanFeedbackScreen() {
  const router = useRouter();
  const parcels = useScannerStore((s) => s.parcels);
  const lastFeedback = useScannerStore((s) => s.lastFeedback);
  const clearLastFeedback = useScannerStore((s) => s.clearLastFeedback);

  const verifiedSample =
    lastFeedback?.type === 'success'
      ? lastFeedback.parcel
      : parcels.find((p) => p.status === 'verified') ?? parcels[0];

  const dupSample =
    lastFeedback?.type === 'duplicate'
      ? lastFeedback.parcel
      : parcels.find((p) => p.status === 'duplicate');

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-dark-surface">
      <StatusBar style="light" />
      <ScreenHeader
        title="Scan feedback"
        backLabel="Scanner"
        dark
        rightSlot={
          <Text className="font-mono text-xs text-emerald">
            #{parcels.length.toLocaleString()}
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
              <ImageActionIcon parcelId={verifiedSample.id} variant="dark" size="lg" />
              <View className="flex-1 min-w-0 gap-0.5">
                <Text className="font-mono-bold text-base text-dark-on-surface" numberOfLines={1}>
                  {verifiedSample.trackingNumber}
                </Text>
                <Text className="font-sans text-xs text-dark-on-surface-variant">
                  {verifiedSample.serviceLevel ?? verifiedSample.courier} ·{' '}
                  {formatTimeHms(verifiedSample.scannedAt)}
                </Text>
                <Text className="font-mono text-xs text-emerald" numberOfLines={1}>
                  {verifiedSample.remoteImagePath ?? verifiedSample.imageFilename}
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
                <Text className="font-medium text-xs text-dark-on-surface">View parcel</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* State 2: Duplicate Warning Card (NO inline thumbnail; clickable icon opens viewer) */}
        {dupSample ? (
          <View className="bg-dark-surface-container-low border border-duplicate rounded-lg p-4 gap-3.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5 px-3 py-1 rounded-full bg-duplicate">
                <MaterialIcons name="error" size={16} color="#FFFFFF" />
                <Text className="font-medium text-xs text-white">Duplicate Blocked</Text>
              </View>
              <View className="flex-row items-center gap-1">
                <MaterialIcons name="volume-up" size={16} color="#F87171" />
                <Text className="font-medium text-xs text-dark-error">Warning Tone</Text>
              </View>
            </View>

            <View className="flex-row items-center gap-3">
              <ImageActionIcon
                parcelId={dupSample.duplicateOfId ?? dupSample.id}
                variant="dark"
                size="lg"
              />
              <View className="flex-1 min-w-0 gap-0.5">
                <Text className="font-mono-bold text-base text-dark-on-surface" numberOfLines={1}>
                  {dupSample.trackingNumber}
                </Text>
                <Text className="font-sans text-xs text-dark-error">
                  Already scanned at{' '}
                  {formatTimeHms(dupSample.duplicateOriginalTime ?? dupSample.scannedAt)} by{' '}
                  {dupSample.duplicateOriginalStaff ?? dupSample.staffName}
                </Text>
                <Text className="font-sans text-xs text-dark-on-surface-variant">
                  Skipped · No duplicate record created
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
