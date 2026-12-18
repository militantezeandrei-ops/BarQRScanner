import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { CourierCode, CSV_COLUMNS, formatBytes } from '@scantrack/shared';
import { useScannerStore } from '../src/store/useScannerStore';
import { exportParcelsToCsvAndShare } from '../src/lib/exportService';
import { ScreenHeader } from '../src/components/ScreenHeader';

type ExportScope = 'all' | 'active_batch' | 'selected';
const COURIER_OPTIONS: Array<CourierCode | 'ALL'> = ['ALL', 'UPS', 'FedEx', 'DHL', 'USPS'];

export default function ExportCenterScreen() {
  const parcels = useScannerStore((s) => s.parcels);
  const activeBatch = useScannerStore((s) => s.activeBatch);
  const selectedIds = useScannerStore((s) => s.selectedParcelIds);

  const [scope, setScope] = useState<ExportScope>('all');
  const [courier, setCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [isExporting, setIsExporting] = useState(false);

  const targetParcels = useMemo(() => {
    let base = parcels;
    if (scope === 'active_batch' && activeBatch) {
      base = base.filter((p) => p.batchId === activeBatch.id);
    } else if (scope === 'selected') {
      base = base.filter((p) => selectedIds.includes(p.id));
    }
    if (courier !== 'ALL') {
      base = base.filter((p) => p.courier === courier);
    }
    return base;
  }, [parcels, activeBatch, selectedIds, scope, courier]);

  const totalBytes = targetParcels.reduce((acc, p) => acc + (p.imageSizeBytes || 0), 0);

  const handleExportCsv = async () => {
    if (targetParcels.length === 0) {
      Alert.alert('Nothing to export', 'Select a scope or courier filter that contains parcels.');
      return;
    }
    setIsExporting(true);
    try {
      const { rowCount } = await exportParcelsToCsvAndShare(
        targetParcels,
        `scantrack_${scope}_${courier.toLowerCase()}`
      );
      Alert.alert('CSV Ready', `Generated and shared ${rowCount} parcel rows via PapaParse.`);
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader title="Export Center" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Export Scope */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
          <Text className="font-medium text-base text-light-on-surface">Export scope</Text>

          {(
            [
              {
                key: 'all',
                title: 'All daily records',
                subtitle: `${parcels.length.toLocaleString()} parcels · Local SQLite`,
              },
              {
                key: 'active_batch',
                title: `Daily batch ${activeBatch?.code ?? '#B-402'}`,
                subtitle: `${
                  activeBatch
                    ? parcels.filter((p) => p.batchId === activeBatch.id).length
                    : 0
                } parcels · ${activeBatch?.name ?? 'Active batch'}`,
              },
              {
                key: 'selected',
                title: 'Selected parcels only',
                subtitle: `${selectedIds.length} parcels marked in Images/Parcels`,
              },
            ] as const
          ).map((item) => {
            const active = scope === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setScope(item.key)}
                className={`flex-row items-center justify-between p-3 rounded-md ${
                  active
                    ? 'border-2 border-emerald bg-emerald-tint/40'
                    : 'border border-light-outline-variant bg-light-surface-container-lowest'
                }`}
              >
                <View className="flex-1 pr-2">
                  <Text className="font-medium text-sm text-light-on-surface">{item.title}</Text>
                  <Text className="font-sans text-xs text-light-on-surface-variant">
                    {item.subtitle}
                  </Text>
                </View>
                <MaterialIcons
                  name={active ? 'radio-button-checked' : 'radio-button-unchecked'}
                  size={20}
                  color={active ? '#006C49' : '#94A3B8'}
                />
              </Pressable>
            );
          })}
        </View>

        {/* Courier Filter */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
          <Text className="font-medium text-base text-light-on-surface">Filter by courier</Text>
          <View className="flex-row flex-wrap gap-2">
            {COURIER_OPTIONS.map((c) => {
              const active = courier === c;
              return (
                <Pressable
                  key={c}
                  onPress={() => setCourier(c)}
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
                    {c === 'ALL' ? 'All couriers' : c}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* CSV Columns Included */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-2">
          <Text className="font-medium text-base text-light-on-surface">
            CSV columns included (PapaParse)
          </Text>
          <View className="bg-light-surface-container-low p-3 rounded-md border border-light-outline-variant">
            <Text className="font-mono text-xs text-light-on-surface-variant leading-5">
              {CSV_COLUMNS.join(', ')}
            </Text>
          </View>
        </View>

        {/* Export Actions */}
        <View className="gap-2.5">
          <Pressable
            onPress={handleExportCsv}
            disabled={isExporting}
            className="w-full flex-row items-center justify-center gap-2 bg-light-primary py-3.5 rounded-md active:opacity-90"
          >
            <MaterialIcons name="table-view" size={20} color="#FFFFFF" />
            <Text className="font-medium text-sm text-light-on-primary">
              {isExporting
                ? 'Generating CSV...'
                : `Export CSV (${targetParcels.length.toLocaleString()} rows)`}
            </Text>
          </Pressable>

          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-4 py-3 flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <MaterialIcons name="folder-zip" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">
                Organized label archive size
              </Text>
            </View>
            <Text className="font-mono text-xs text-light-on-surface-variant">
              {formatBytes(totalBytes)}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
