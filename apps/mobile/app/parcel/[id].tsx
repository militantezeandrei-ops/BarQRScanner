import React from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatBytes, formatShortDateTime } from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { exportParcelsToCsvAndShare } from '../../src/lib/exportService';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { StatusBadge } from '../../src/components/StatusBadge';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';

export default function ParcelDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const parcels = useScannerStore((s) => s.parcels);
  const removeParcel = useScannerStore((s) => s.removeParcel);

  const parcel = parcels.find((p) => p.id === id);

  if (!parcel) {
    return (
      <SafeAreaView className="flex-1 bg-light-surface">
        <ScreenHeader title="Parcel Details" backLabel="Parcels" />
        <View className="flex-1 items-center justify-center px-6 gap-2">
          <MaterialIcons name="search-off" size={40} color="#94A3B8" />
          <Text className="font-medium text-base text-light-on-surface">Parcel not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  const handleCopy = async () => {
    await Clipboard.setStringAsync(parcel.trackingNumber);
    Alert.alert('Copied', `${parcel.trackingNumber} copied to clipboard.`);
  };

  const handleExportRow = async () => {
    try {
      await exportParcelsToCsvAndShare([parcel], `parcel_${parcel.trackingNumber}`);
    } catch (err) {
      Alert.alert('Export error', err instanceof Error ? err.message : 'Unable to export row.');
    }
  };

  const handleDelete = () => {
    Alert.alert('Remove record', `Delete parcel ${parcel.trackingNumber} from local SQLite?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await removeParcel(parcel.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader
        title="Parcel Details"
        backLabel="Parcels"
        rightSlot={
          <Pressable onPress={handleExportRow} accessibilityLabel="Share parcel record">
            <MaterialIcons name="share" size={20} color="#475569" />
          </Pressable>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Label Image Access Card — NO inline photo rendered; tap icon to open full-screen viewer */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex-row items-center justify-between gap-3">
          <View className="flex-row items-center gap-3 flex-1 min-w-0">
            <ImageActionIcon
              parcelId={parcel.id}
              hasImage={Boolean(parcel.localImageUri || parcel.remoteImagePath)}
              size="lg"
            />
            <View className="flex-1 min-w-0 gap-0.5">
              <Text className="font-medium text-sm text-light-on-surface">
                Captured Label Photo
              </Text>
              <Text className="font-mono text-xs text-light-on-surface-variant" numberOfLines={1}>
                {parcel.imageFilename}
              </Text>
              <Text className="font-sans text-xs text-light-primary">
                Tap icon to view full screen · {formatBytes(parcel.imageSizeBytes)}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() =>
              router.push({ pathname: '/viewer/[id]', params: { id: parcel.id } })
            }
            className="w-10 h-10 rounded-full bg-emerald-tint items-center justify-center"
            accessibilityLabel="Open full screen viewer"
          >
            <MaterialIcons name="fullscreen" size={22} color="#006C49" />
          </Pressable>
        </View>

        {/* Tracking Header & Metadata Card */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-4">
          <View className="flex-row items-center justify-between">
            <StatusBadge status={parcel.status} syncStatus={parcel.syncStatus} />
            <Text className="font-mono text-xs text-light-on-surface-variant">
              {parcel.barcodeFormat}
            </Text>
          </View>

          <View className="flex-row items-center justify-between bg-light-surface-container-low rounded-md px-3 py-2.5 border border-light-outline-variant">
            <Text className="font-mono-bold text-base text-light-on-surface flex-1" selectable>
              {parcel.trackingNumber}
            </Text>
            <Pressable onPress={handleCopy} accessibilityLabel="Copy tracking number" className="p-1">
              <MaterialIcons name="content-copy" size={20} color="#006C49" />
            </Pressable>
          </View>

          {/* Metadata 2x2 Grid */}
          <View className="gap-3">
            <View className="flex-row gap-3">
              <View className="flex-1 gap-0.5">
                <Text className="font-medium text-xs text-light-on-surface-variant">Courier</Text>
                <Text className="font-medium text-sm text-light-on-surface">
                  {parcel.serviceLevel ?? parcel.courier}
                </Text>
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="font-medium text-xs text-light-on-surface-variant">Timestamp</Text>
                <Text className="font-sans text-sm text-light-on-surface">
                  {formatShortDateTime(parcel.scannedAt)}
                </Text>
              </View>
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1 gap-0.5">
                <Text className="font-medium text-xs text-light-on-surface-variant">Staff</Text>
                <Text className="font-sans text-sm text-light-on-surface">
                  {parcel.staffName} ({parcel.staffCode})
                </Text>
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="font-medium text-xs text-light-on-surface-variant">Batch</Text>
                <Text className="font-mono text-sm text-light-on-surface">
                  {parcel.batchCode}
                </Text>
              </View>
            </View>
          </View>

          <View className="pt-3 border-t border-light-outline-variant gap-1">
            <Text className="font-medium text-xs text-light-on-surface-variant">
              Organized Image Path
            </Text>
            <Text className="font-mono text-xs text-light-on-surface">
              {parcel.remoteImagePath ?? parcel.imageFilename}
            </Text>
          </View>
        </View>

        {/* Organize Code & Folder Link */}
        <Pressable
          onPress={() =>
            router.push({ pathname: '/organizer/[id]', params: { id: parcel.id } })
          }
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-4 py-3.5 flex-row items-center justify-between active:bg-light-surface-container-low"
        >
          <View className="flex-row items-center gap-2.5">
            <MaterialIcons name="qr-code-2" size={20} color="#006C49" />
            <Text className="font-medium text-sm text-light-on-surface">
              Open Barcode Text &amp; Folder Organizer
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={20} color="#475569" />
        </Pressable>

        {/* Actions */}
        <View className="flex-row gap-3">
          <Pressable
            onPress={handleExportRow}
            className="flex-1 flex-row items-center justify-center gap-1.5 bg-light-primary px-3 py-3.5 rounded-md"
          >
            <MaterialIcons name="download" size={18} color="#FFFFFF" />
            <Text className="font-medium text-xs text-light-on-primary">Export CSV row</Text>
          </Pressable>

          <Pressable
            onPress={handleDelete}
            className="flex-1 flex-row items-center justify-center gap-1.5 bg-light-surface-container-lowest border border-light-outline-variant px-3 py-3.5 rounded-md"
          >
            <MaterialIcons name="delete" size={18} color="#DC2626" />
            <Text className="font-medium text-xs text-light-error">Remove record</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
