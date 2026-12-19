import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CourierCode, formatBytes, formatDateFolder, formatTimeHms } from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { exportParcelsToCsvAndShare } from '../../src/lib/exportService';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', 'UPS', 'FedEx', 'DHL', 'USPS'];

export default function ParcelImagesArchiveScreen() {
  const router = useRouter();
  const parcels = useScannerStore((s) => s.parcels);
  const selectedIds = useScannerStore((s) => s.selectedParcelIds);
  const toggleSelect = useScannerStore((s) => s.toggleSelectParcel);
  const selectAll = useScannerStore((s) => s.selectAllParcels);
  const clearSelection = useScannerStore((s) => s.clearSelection);

  const [selectedCourier, setSelectedCourier] = useState<CourierCode | 'ALL'>('ALL');

  const filtered = useMemo(() => {
    return parcels.filter((p) =>
      selectedCourier === 'ALL' ? true : p.courier === selectedCourier
    );
  }, [parcels, selectedCourier]);

  // Group into organized folders: YYYY-MM-DD / Courier
  const groupedFolders = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const p of filtered) {
      const folderKey = `${formatDateFolder(p.scannedAt)} / ${p.courier}`;
      const list = map.get(folderKey) ?? [];
      list.push(p);
      map.set(folderKey, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleExportSelected = async () => {
    const target =
      selectedIds.length > 0
        ? parcels.filter((p) => selectedIds.includes(p.id))
        : filtered;
    try {
      await exportParcelsToCsvAndShare(target, 'scantrack-image-manifest');
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Could not export manifest.');
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      {/* Header */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-4 pt-3 pb-3 gap-3">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-baseline gap-2">
            <Text className="font-bold text-2xl text-light-on-surface">Images</Text>
            <Text className="font-medium text-xs text-light-on-surface-variant">
              {filtered.length.toLocaleString()} labels
            </Text>
          </View>

          <Pressable
            onPress={handleExportSelected}
            className="flex-row items-center gap-1 px-3 py-1.5 rounded-full bg-light-primary"
          >
            <MaterialIcons name="folder-zip" size={16} color="#FFFFFF" />
            <Text className="font-medium text-xs text-light-on-primary">Export Index</Text>
          </Pressable>
        </View>

        {/* Bulk Selection Bar */}
        <View className="flex-row items-center justify-between bg-emerald-tint rounded-md px-3 py-2">
          <View className="flex-row items-center gap-2">
            <MaterialIcons name="check-box" size={18} color="#065F46" />
            <Text className="font-medium text-xs text-on-emerald-tint">
              {selectedIds.length} selected · Tap image icon to preview
            </Text>
          </View>
          <View className="flex-row items-center gap-3">
            <Pressable onPress={selectedIds.length === parcels.length ? clearSelection : selectAll}>
              <Text className="font-medium text-xs text-on-emerald-tint">
                {selectedIds.length === parcels.length ? 'Clear' : 'Select all'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Courier Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
          <View className="flex-row items-center gap-2 px-1">
            {FILTER_COURIERS.map((c) => {
              const active = selectedCourier === c;
              const count =
                c === 'ALL' ? parcels.length : parcels.filter((p) => p.courier === c).length;
              return (
                <Pressable
                  key={c}
                  onPress={() => setSelectedCourier(c)}
                  className={`px-3 py-1.5 rounded-full ${
                    active
                      ? 'bg-light-secondary'
                      : 'bg-light-surface-container-low border border-light-outline-variant'
                  }`}
                >
                  <Text
                    className={`font-medium text-xs ${
                      active ? 'text-light-on-secondary' : 'text-light-on-surface'
                    }`}
                  >
                    {c === 'ALL' ? `All (${count})` : `${c} (${count})`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Organized Folders — NO inline image previews; clickable ImageActionIcon per file */}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 110 }}
      >
        {groupedFolders.map(([folderLabel, items]) => (
          <View key={folderLabel} className="gap-2.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5">
                <MaterialIcons name="folder" size={18} color="#006C49" />
                <Text className="font-mono text-xs text-light-on-surface">{folderLabel}</Text>
              </View>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                {items.length} {items.length === 1 ? 'file' : 'files'}
              </Text>
            </View>

            <View className="gap-2">
              {items.map((parcel) => {
                const isSelected = selectedIds.includes(parcel.id);
                return (
                  <View
                    key={parcel.id}
                    className={`bg-light-surface-container-lowest rounded-md p-3 flex-row items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-2 border-emerald'
                        : 'border border-light-outline-variant'
                    }`}
                  >
                    <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                      <Pressable
                        onPress={() => toggleSelect(parcel.id)}
                        accessibilityLabel={`Select ${parcel.imageFilename}`}
                        className="p-0.5"
                      >
                        <MaterialIcons
                          name={isSelected ? 'check-circle' : 'radio-button-unchecked'}
                          size={22}
                          color={isSelected ? '#10B981' : '#94A3B8'}
                        />
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/organizer/[id]', params: { id: parcel.id } })
                        }
                        className="flex-1 min-w-0 gap-0.5"
                      >
                        <Text
                          className="font-mono text-xs text-light-on-surface"
                          numberOfLines={1}
                        >
                          {parcel.imageFilename}
                        </Text>
                        <Text className="font-sans text-xs text-light-on-surface-variant">
                          {formatTimeHms(parcel.scannedAt)} · {formatBytes(parcel.imageSizeBytes)}
                        </Text>
                      </Pressable>
                    </View>

                    {/* Clickable Icon Button to View Image Full-Screen */}
                    <ImageActionIcon
                      parcelId={parcel.id}
                      hasImage={Boolean(parcel.localImageUri || parcel.remoteImagePath)}
                      size="sm"
                    />
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
