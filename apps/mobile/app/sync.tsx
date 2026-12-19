import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { formatTimeHms } from '@scantrack/shared';
import { useSyncStore } from '../src/store/useSyncStore';
import { useScannerStore } from '../src/store/useScannerStore';
import { useNotificationStore } from '../src/store/useNotificationStore';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { ImageActionIcon } from '../src/components/ImageActionIcon';

export default function OfflineSyncStatusScreen() {
  const isOnline = useSyncStore((s) => s.isOnline);
  const connectionType = useSyncStore((s) => s.connectionType);
  const queueItems = useSyncStore((s) => s.queueItems);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const isSyncing = useSyncStore((s) => s.isSyncing);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const triggerSyncNow = useSyncStore((s) => s.triggerSyncNow);
  const refreshData = useScannerStore((s) => s.refreshData);

  const handleSyncNow = async () => {
    const result = await triggerSyncNow();
    await refreshData();
    if (result.syncedCount === 0 && result.failedCount === 0) {
      useNotificationStore.getState().notify({
        type: 'info',
        title: isOnline ? 'Up to Date' : 'Offline Mode',
        subtitle: `${result.remainingCount} text record${result.remainingCount === 1 ? '' : 's'} in SQLite queue`,
        badge: 'SYNC',
      });
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader title="Sync Status" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Connection & Queue Summary */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <View
                className={`w-3 h-3 rounded-full ${isOnline ? 'bg-emerald' : 'bg-warning'}`}
              />
              <Text className="font-medium text-base text-light-on-surface">
                {isOnline ? `Online · ${connectionType}` : 'Offline · Queuing locally'}
              </Text>
            </View>
            <Text className="font-sans text-xs text-light-on-surface-variant">
              Last sync {lastSyncedAt ? formatTimeHms(lastSyncedAt).slice(0, 5) : '--:--'}
            </Text>
          </View>

          <View className="bg-light-surface-container-low rounded-md p-3.5 border border-light-outline-variant flex-row items-center justify-between">
            <View className="gap-0.5">
              <Text className="font-medium text-xs text-light-on-surface">
                {pendingCount} parcel {pendingCount === 1 ? 'record' : 'records'} pending
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                Barcode/QR text records queued in SQLite · Photos stay local on device
              </Text>
            </View>
            <MaterialIcons
              name={pendingCount > 0 ? 'cloud-upload' : 'cloud-done'}
              size={24}
              color={pendingCount > 0 ? '#F59E0B' : '#10B981'}
            />
          </View>

          <Pressable
            onPress={handleSyncNow}
            disabled={isSyncing || pendingCount === 0}
            className={`w-full flex-row items-center justify-center gap-2 py-3.5 rounded-md ${
              pendingCount === 0 ? 'bg-light-surface-container' : 'bg-light-primary'
            }`}
          >
            {isSyncing ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <MaterialIcons
                name="sync"
                size={20}
                color={pendingCount === 0 ? '#475569' : '#FFFFFF'}
              />
            )}
            <Text
              className={`font-medium text-sm ${
                pendingCount === 0 ? 'text-light-on-surface-variant' : 'text-light-on-primary'
              }`}
            >
              {isSyncing
                ? 'Syncing to Supabase...'
                : pendingCount === 0
                ? 'All records synced'
                : 'Sync pending records now'}
            </Text>
          </Pressable>
        </View>

        {/* Queued Items */}
        <View className="gap-2">
          <Text className="font-medium text-xs text-light-on-surface-variant">UPLOAD QUEUE</Text>
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
            {queueItems.length === 0 ? (
              <View className="p-6 items-center gap-1.5">
                <MaterialIcons name="check-circle" size={28} color="#10B981" />
                <Text className="font-medium text-sm text-light-on-surface">
                  SQLite sync queue is empty
                </Text>
              </View>
            ) : (
              queueItems.map((item, idx) => (
                <View
                  key={item.id}
                  className={`px-4 py-3 flex-row items-center justify-between gap-3 ${
                    idx < queueItems.length - 1 ? 'border-b border-light-outline-variant' : ''
                  }`}
                >
                  <View className="flex-row items-center gap-3 flex-1 min-w-0">
                    <ImageActionIcon parcelId={item.parcelId} size="sm" />
                    <View className="flex-1 min-w-0">
                      <Text className="font-mono text-xs text-light-on-surface" numberOfLines={1}>
                        {item.trackingNumber}
                      </Text>
                      <Text className="font-sans text-xs text-light-on-surface-variant">
                        Barcode/QR text record (local photo only)
                      </Text>
                    </View>
                  </View>

                  <Text
                    className={`font-medium text-xs capitalize ${
                      item.status === 'uploading'
                        ? 'text-light-primary'
                        : item.status === 'failed'
                        ? 'text-light-error'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {item.status}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
