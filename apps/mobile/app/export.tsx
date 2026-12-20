import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import {
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  CSV_COLUMNS,
  formatDateFolder,
  ParcelListType,
} from '@scantrack/shared';
import { useScannerStore } from '../src/store/useScannerStore';
import { exportParcelsToCsvAndShare } from '../src/lib/exportService';
import { ScreenHeader } from '../src/components/ScreenHeader';

const COURIER_OPTIONS: Array<CourierCode | 'ALL'> = ['ALL', ...COURIERS];
const LIST_OPTIONS: Array<{ key: ParcelListType | 'ALL'; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'normal', label: 'Scans' },
  { key: 'refund', label: 'Refund/Cancel' },
];

export default function ExportCenterScreen() {
  const parcels = useScannerStore((s) => s.parcels);
  const activeListType = useScannerStore((s) => s.activeListType);

  const [listFilter, setListFilter] = useState<ParcelListType | 'ALL'>(activeListType);
  const [courier, setCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [isExporting, setIsExporting] = useState(false);

  const listScopedParcels = useMemo(() => {
    if (listFilter === 'ALL') return parcels;
    return parcels.filter((p) => (p.listType ?? 'normal') === listFilter);
  }, [parcels, listFilter]);

  const availableDates = useMemo(() => {
    const dates = new Set<string>();
    for (const p of listScopedParcels) {
      dates.add(formatDateFolder(p.scannedAt));
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [listScopedParcels]);

  const targetParcels = useMemo(() => {
    return listScopedParcels.filter((p) => {
      if (selectedDate !== 'ALL' && formatDateFolder(p.scannedAt) !== selectedDate) return false;
      if (courier !== 'ALL' && p.courier !== courier) return false;
      return true;
    });
  }, [listScopedParcels, selectedDate, courier]);

  const handleExportCsv = async () => {
    if (targetParcels.length === 0) {
      Alert.alert('Nothing to export', 'No scans match the selected filters.');
      return;
    }
    setIsExporting(true);
    try {
      const listSlug = listFilter === 'ALL' ? 'all_lists' : listFilter;
      const courierSlug =
        courier === 'ALL' ? 'all' : courier.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
      const { rowCount } = await exportParcelsToCsvAndShare(
        targetParcels,
        `scantrack_${listSlug}_${selectedDate === 'ALL' ? 'all_dates' : selectedDate}_${courierSlug}`
      );
      Alert.alert('CSV Ready', `Exported ${rowCount} rows.`);
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader title="Export CSV" backLabel="Table" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* List Filter */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
          <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
            List
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {LIST_OPTIONS.map((opt) => {
              const active = listFilter === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    setListFilter(opt.key);
                    setSelectedDate('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-full ${
                    active
                      ? opt.key === 'refund'
                        ? 'bg-duplicate'
                        : 'bg-emerald'
                      : 'bg-light-surface-container-low border border-light-outline-variant'
                  }`}
                >
                  <Text
                    className={`font-medium text-xs ${
                      active
                        ? opt.key === 'refund'
                          ? 'text-white'
                          : 'text-on-emerald'
                        : 'text-light-on-surface'
                    }`}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Filter by Date */}
        {availableDates.length > 0 ? (
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
            <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
              Date
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Pressable
                onPress={() => setSelectedDate('ALL')}
                className={`px-3 py-1.5 rounded-full ${
                  selectedDate === 'ALL'
                    ? 'bg-emerald'
                    : 'bg-light-surface-container-low border border-light-outline-variant'
                }`}
              >
                <Text
                  className={`font-medium text-xs ${
                    selectedDate === 'ALL' ? 'text-on-emerald' : 'text-light-on-surface'
                  }`}
                >
                  All dates
                </Text>
              </Pressable>
              {availableDates.map((dateKey) => {
                const active = selectedDate === dateKey;
                return (
                  <Pressable
                    key={dateKey}
                    onPress={() => setSelectedDate(dateKey)}
                    className={`px-3 py-1.5 rounded-full ${
                      active
                        ? 'bg-emerald'
                        : 'bg-light-surface-container-low border border-light-outline-variant'
                    }`}
                  >
                    <Text
                      className={`font-mono text-xs ${
                        active ? 'text-on-emerald' : 'text-light-on-surface'
                      }`}
                    >
                      {dateKey}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Courier Filter */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
          <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
            Courier
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {COURIER_OPTIONS.map((c) => {
              const active = courier === c;
              if (c === 'ALL') {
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
                      All couriers
                    </Text>
                  </Pressable>
                );
              }
              const brand = COURIER_COLORS[c];
              return (
                <Pressable
                  key={c}
                  onPress={() => setCourier(c)}
                  style={{
                    backgroundColor: active ? brand.bg : brand.tintBg,
                    borderColor: active ? brand.bg : brand.tintBorder,
                    borderWidth: 1,
                  }}
                  className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full active:opacity-80"
                >
                  {!active ? (
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 3.5,
                        backgroundColor: brand.bg,
                      }}
                    />
                  ) : null}
                  <Text
                    style={{ color: active ? brand.text : brand.tintText }}
                    className="font-medium text-xs"
                  >
                    {c}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Columns */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-2">
          <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
            Columns
          </Text>
          <Text className="font-mono text-xs text-light-on-surface-variant leading-5">
            {CSV_COLUMNS.join(', ')}
          </Text>
        </View>

        {/* Export Button */}
        <Pressable
          onPress={() => void handleExportCsv()}
          disabled={isExporting || targetParcels.length === 0}
          className={`w-full flex-row items-center justify-center gap-2 py-3.5 rounded-md ${
            targetParcels.length === 0 ? 'bg-light-surface-container' : 'bg-light-primary'
          }`}
        >
          <MaterialIcons
            name="table-view"
            size={20}
            color={targetParcels.length === 0 ? '#64748B' : '#FFFFFF'}
          />
          <Text
            className={`font-medium text-sm ${
              targetParcels.length === 0 ? 'text-light-on-surface-variant' : 'text-light-on-primary'
            }`}
          >
            {isExporting
              ? 'Generating CSV...'
              : `Export CSV (${targetParcels.length})`}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
