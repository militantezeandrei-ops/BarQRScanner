import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CourierCode, formatTimeHms } from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';
import { StatusBadge } from '../../src/components/StatusBadge';

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', 'UPS', 'FedEx', 'DHL', 'USPS', 'Other'];

export default function ScannedParcelListScreen() {
  const router = useRouter();
  const parcels = useScannerStore((s) => s.parcels);

  const [search, setSearch] = useState('');
  const [selectedCourier, setSelectedCourier] = useState<CourierCode | 'ALL'>('ALL');

  const filteredParcels = useMemo(() => {
    return parcels.filter((p) => {
      if (selectedCourier !== 'ALL' && p.courier !== selectedCourier) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.trackingNumber.toLowerCase().includes(q) ||
          p.batchCode.toLowerCase().includes(q) ||
          p.courier.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [parcels, selectedCourier, search]);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      {/* Sticky Header */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-4 pt-3 pb-3 gap-3">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-baseline gap-2">
            <Text className="font-bold text-2xl text-light-on-surface">Parcels</Text>
            <Text className="font-medium text-xs text-light-on-surface-variant">
              {filteredParcels.length.toLocaleString()} total
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/export')}
            className="flex-row items-center gap-1 px-3 py-1.5 rounded-full bg-light-primary"
          >
            <MaterialIcons name="download" size={16} color="#FFFFFF" />
            <Text className="font-medium text-xs text-light-on-primary">Export CSV</Text>
          </Pressable>
        </View>

        {/* Search Input */}
        <View className="flex-row items-center bg-light-surface-container-low border border-light-outline-variant rounded-md px-3">
          <MaterialIcons name="search" size={20} color="#475569" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search tracking number or batch..."
            placeholderTextColor="#64748B"
            className="flex-1 py-2.5 pl-2 text-sm text-light-on-surface font-sans"
          />
          {search ? (
            <Pressable onPress={() => setSearch('')}>
              <MaterialIcons name="close" size={18} color="#64748B" />
            </Pressable>
          ) : null}
        </View>

        {/* Courier Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
          <View className="flex-row items-center gap-2 px-1">
            {FILTER_COURIERS.map((courier) => {
              const active = selectedCourier === courier;
              const label = courier === 'ALL' ? `All (${parcels.length})` : courier;
              return (
                <Pressable
                  key={courier}
                  onPress={() => setSelectedCourier(courier)}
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
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Parcel List — NO inline images; click ImageActionIcon to view image */}
      <FlatList
        data={filteredParcels}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 110 }}
        ListEmptyComponent={
          <View className="items-center justify-center py-12 gap-2">
            <MaterialIcons name="inventory-2" size={36} color="#94A3B8" />
            <Text className="font-medium text-sm text-light-on-surface-variant">
              No parcel records match your filter
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 flex-row items-center justify-between gap-3">
            <View className="flex-row items-center gap-3 flex-1 min-w-0">
              {/* Clickable Image Icon opens Full-Screen Viewer */}
              <ImageActionIcon
                parcelId={item.id}
                hasImage={Boolean(item.localImageUri || item.remoteImagePath)}
                size="md"
              />
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/parcel/[id]', params: { id: item.id } })
                }
                className="flex-1 min-w-0 gap-0.5"
              >
                <Text
                  className="font-mono text-sm text-light-on-surface"
                  numberOfLines={1}
                >
                  {item.trackingNumber}
                </Text>
                <Text
                  className="font-sans text-xs text-light-on-surface-variant"
                  numberOfLines={1}
                >
                  {item.courier} · {formatTimeHms(item.scannedAt)} · {item.staffName}
                </Text>
              </Pressable>
            </View>

            <StatusBadge status={item.status} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}
