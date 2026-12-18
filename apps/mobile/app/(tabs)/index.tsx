import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatBytes, formatTimeHms } from '@scantrack/shared';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useScannerStore } from '../../src/store/useScannerStore';
import { useSyncStore } from '../../src/store/useSyncStore';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';
import { StatusBadge } from '../../src/components/StatusBadge';

export default function HomeDashboardScreen() {
  const router = useRouter();
  const profile = useAuthStore((s) => s.profile);
  const parcels = useScannerStore((s) => s.parcels);
  const batches = useScannerStore((s) => s.batches);
  const activeBatch = useScannerStore((s) => s.activeBatch);
  const settings = useScannerStore((s) => s.settings);
  const isOnline = useSyncStore((s) => s.isOnline);
  const pendingCount = useSyncStore((s) => s.pendingCount);

  const verifiedParcels = parcels.filter((p) => p.status === 'verified');
  const duplicateParcels = parcels.filter((p) => p.status === 'duplicate');
  const totalImageBytes = parcels.reduce((acc, p) => acc + (p.imageSizeBytes || 0), 0);
  const activeCouriers = Array.from(new Set(parcels.map((p) => p.courier)));
  const recentScans = parcels.slice(0, 4);
  const dupRate =
    parcels.length > 0 ? ((duplicateParcels.length / parcels.length) * 100).toFixed(1) : '0.0';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      {/* Top App Bar */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-4 py-3 flex-row items-center justify-between">
        <View className="flex-row items-center gap-2.5">
          <View className="w-9 h-9 rounded-md bg-emerald items-center justify-center">
            <MaterialIcons name="qr-code-scanner" size={20} color="#002113" />
          </View>
          <View>
            <Text className="font-medium text-base text-light-on-surface">ScanTrack</Text>
            <Text className="font-sans text-xs text-light-on-surface-variant">
              {profile?.bayName ?? 'Bay 4'} · {profile?.fullName ?? 'M. Vance'}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => router.push('/sync')}
          className={`flex-row items-center gap-1.5 px-2.5 py-1 rounded-full ${
            isOnline ? 'bg-emerald-tint' : 'bg-warning-tint'
          }`}
        >
          <View
            className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald' : 'bg-warning'}`}
          />
          <Text
            className={`font-medium text-xs ${
              isOnline ? 'text-on-emerald-tint' : 'text-on-warning-tint'
            }`}
          >
            {isOnline ? 'Online' : 'Offline'} · {pendingCount} pending
          </Text>
        </Pressable>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Active Batch & Scanner Launch Card */}
        <View className="bg-dark-surface rounded-lg p-4 gap-3">
          <View className="flex-row items-center justify-between">
            <View className="px-2.5 py-1 rounded-full bg-dark-surface-container">
              <Text className="font-medium text-xs text-emerald">ACTIVE BATCH</Text>
            </View>
            <Text className="font-mono text-xs text-dark-on-surface-variant">
              {activeBatch?.code ?? '#B-402'} · TODAY
            </Text>
          </View>

          <View className="gap-1">
            <Text className="font-medium text-xl text-dark-on-surface">
              {activeBatch?.name ?? 'Morning Inbound Sort'}
            </Text>
            <Text className="font-sans text-xs text-dark-on-surface-variant">
              {activeBatch?.parcelCount ?? verifiedParcels.length} parcels scanned · Auto-capture{' '}
              {settings.autoCapturePhoto ? 'ON' : 'OFF'}
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/(tabs)/scanner')}
            className="w-full flex-row items-center justify-center gap-2 bg-emerald px-4 py-3 rounded-md active:opacity-90"
          >
            <MaterialIcons name="qr-code-scanner" size={20} color="#002113" />
            <Text className="font-medium text-sm text-on-emerald">
              Open Continuous Scanner
            </Text>
          </Pressable>
        </View>

        {/* 2x2 KPI Grid */}
        <View className="gap-3">
          <View className="flex-row gap-3">
            <View className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-1">
              <View className="flex-row items-center justify-between">
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  Today&apos;s scans
                </Text>
                <MaterialIcons name="inventory-2" size={18} color="#006C49" />
              </View>
              <Text className="font-bold text-2xl text-light-on-surface">
                {verifiedParcels.length.toLocaleString()}
              </Text>
              <Text className="font-sans text-xs text-light-primary">
                Live SQLite index
              </Text>
            </View>

            <View className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-1">
              <View className="flex-row items-center justify-between">
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  Duplicates blocked
                </Text>
                <MaterialIcons name="warning" size={18} color="#DC2626" />
              </View>
              <Text className="font-bold text-2xl text-light-on-surface">
                {duplicateParcels.length}
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                {dupRate}% duplicate rate
              </Text>
            </View>
          </View>

          <View className="flex-row gap-3">
            <View className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-1">
              <View className="flex-row items-center justify-between">
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  Label images
                </Text>
                <MaterialIcons name="photo-camera" size={18} color="#006C49" />
              </View>
              <Text className="font-bold text-2xl text-light-on-surface">
                {parcels.length}
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                {formatBytes(totalImageBytes)} organized
              </Text>
            </View>

            <View className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-1">
              <View className="flex-row items-center justify-between">
                <Text className="font-medium text-xs text-light-on-surface-variant">
                  Couriers active
                </Text>
                <MaterialIcons name="local-shipping" size={18} color="#006C49" />
              </View>
              <Text className="font-bold text-2xl text-light-on-surface">
                {activeCouriers.length}
              </Text>
              <Text
                className="font-sans text-xs text-light-on-surface-variant"
                numberOfLines={1}
              >
                {activeCouriers.join(', ') || 'None yet'}
              </Text>
            </View>
          </View>
        </View>

        {/* Quick Actions */}
        <View className="gap-2">
          <Text className="font-medium text-base text-light-on-surface">Operations</Text>
          <View className="flex-row gap-3">
            <Pressable
              onPress={() => router.push('/export')}
              className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 flex-row items-center gap-2.5 active:bg-light-surface-container-low"
            >
              <View className="w-9 h-9 rounded-md bg-emerald-tint items-center justify-center">
                <MaterialIcons name="download" size={18} color="#065F46" />
              </View>
              <View>
                <Text className="font-medium text-xs text-light-on-surface">Export CSV</Text>
                <Text className="font-sans text-xs text-light-on-surface-variant">
                  PapaParse Share
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => router.push('/batches')}
              className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 flex-row items-center gap-2.5 active:bg-light-surface-container-low"
            >
              <View className="w-9 h-9 rounded-md bg-light-surface-container-low items-center justify-center">
                <MaterialIcons name="layers" size={18} color="#0F172A" />
              </View>
              <View>
                <Text className="font-medium text-xs text-light-on-surface">Batches</Text>
                <Text className="font-sans text-xs text-light-on-surface-variant">
                  {batches.length} today
                </Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* Recent Scans — NO inline images; click ImageActionIcon to view image */}
        <View className="gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="font-medium text-base text-light-on-surface">Recent scans</Text>
            <Pressable onPress={() => router.push('/(tabs)/parcels')}>
              <Text className="font-medium text-xs text-light-primary">View all</Text>
            </Pressable>
          </View>

          <View className="gap-2">
            {recentScans.map((parcel) => (
              <View
                key={parcel.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 flex-row items-center justify-between gap-3"
              >
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  {/* Clickable Image Icon — NEVER renders thumbnail inline */}
                  <ImageActionIcon
                    parcelId={parcel.id}
                    hasImage={Boolean(parcel.localImageUri || parcel.remoteImagePath)}
                    size="sm"
                  />
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/parcel/[id]', params: { id: parcel.id } })
                    }
                    className="flex-1 min-w-0"
                  >
                    <Text
                      className="font-mono text-sm text-light-on-surface"
                      numberOfLines={1}
                    >
                      {parcel.trackingNumber}
                    </Text>
                    <Text className="font-sans text-xs text-light-on-surface-variant">
                      {parcel.courier} · {formatTimeHms(parcel.scannedAt)}
                    </Text>
                  </Pressable>
                </View>

                <StatusBadge status={parcel.status} />
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
