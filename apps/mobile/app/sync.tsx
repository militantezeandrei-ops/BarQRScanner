import React, { useEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { formatTimeHms } from '@scantrack/shared';
import { useSyncStore } from '../src/store/useSyncStore';
import { useScannerStore } from '../src/store/useScannerStore';
import { useNotificationStore } from '../src/store/useNotificationStore';
import { isSupabaseConfigured, supabaseUrlHost } from '../src/lib/supabase';
import { ScreenHeader } from '../src/components/ScreenHeader';

export default function OfflineSyncStatusScreen() {
  const isOnline = useSyncStore((s) => s.isOnline);
  const connectionType = useSyncStore((s) => s.connectionType);
  const dbStatus = useSyncStore((s) => s.dbStatus);
  const dbMessage = useSyncStore((s) => s.dbMessage);
  const dbLatencyMs = useSyncStore((s) => s.dbLatencyMs);
  const checkDatabaseConnection = useSyncStore((s) => s.checkDatabaseConnection);
  const queueItems = useSyncStore((s) => s.queueItems);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const isSyncing = useSyncStore((s) => s.isSyncing);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const refreshQueue = useSyncStore((s) => s.refreshQueue);
  const triggerSyncNow = useSyncStore((s) => s.triggerSyncNow);
  const refreshData = useScannerStore((s) => s.refreshData);

  useEffect(() => {
    void refreshQueue(50);
  }, [refreshQueue]);

  const handleSyncNow = async () => {
    if (!isSupabaseConfigured) return;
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

  const dbDotClass =
    dbStatus === 'connected'
      ? 'bg-emerald'
      : dbStatus === 'error'
      ? 'bg-duplicate'
      : 'bg-warning';

  const dbLabel =
    dbStatus === 'connected'
      ? 'Connected to Supabase'
      : dbStatus === 'checking'
      ? 'Checking database...'
      : dbStatus === 'error'
      ? 'Database error'
      : 'Not configured · Local only';

  const syncDisabled = !isSupabaseConfigured || isSyncing || pendingCount === 0;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader title="Sync Status" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Database Status */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <View className={`w-3 h-3 rounded-full ${dbDotClass}`} />
              <Text className="font-medium text-sm text-light-on-surface" numberOfLines={1}>
                {dbLabel}
              </Text>
            </View>
            {isSupabaseConfigured ? (
              <Pressable
                onPress={() => void checkDatabaseConnection()}
                disabled={dbStatus === 'checking'}
                className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant active:opacity-80"
              >
                {dbStatus === 'checking' ? (
                  <ActivityIndicator size="small" color="#006C49" />
                ) : (
                  <MaterialIcons name="refresh" size={14} color="#006C49" />
                )}
                <Text className="font-medium text-xs text-light-primary">Test DB</Text>
              </Pressable>
            ) : null}
          </View>

          {isSupabaseConfigured ? (
            <View className="bg-light-surface-container-low rounded-md p-3 border border-light-outline-variant gap-1">
              {supabaseUrlHost ? (
                <Text className="font-mono text-xs text-light-on-surface" numberOfLines={1}>
                  {supabaseUrlHost}
                </Text>
              ) : null}
              <Text className="font-sans text-xs text-light-on-surface-variant">
                {dbStatus === 'connected' && dbLatencyMs !== null
                  ? `Reachable · ${dbLatencyMs} ms`
                  : dbMessage}
              </Text>
            </View>
          ) : (
            <View className="bg-warning-tint rounded-md p-3 border border-warning/30 gap-1.5">
              <Text className="font-medium text-xs text-on-warning-tint">
                Data stays on this phone only
              </Text>
              <Text className="font-sans text-xs text-on-warning-tint leading-4">
                Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your EAS preview environment and rebuild to enable cloud text sync.
              </Text>
            </View>
          )}
        </View>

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
            <View className="gap-0.5 flex-1 pr-2">
              <Text className="font-medium text-xs text-light-on-surface">
                {isSupabaseConfigured
                  ? `${pendingCount} pending`
                  : `${pendingCount} stored locally (not synced)`}
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant">
                Text &amp; date/time only · Photos stay local
              </Text>
            </View>
            <MaterialIcons
              name={
                !isSupabaseConfigured
                  ? 'cloud-off'
                  : pendingCount > 0
                  ? 'cloud-upload'
                  : 'cloud-done'
              }
              size={24}
              color={!isSupabaseConfigured ? '#F59E0B' : pendingCount > 0 ? '#F59E0B' : '#10B981'}
            />
          </View>

          <Pressable
            onPress={() => void handleSyncNow()}
            disabled={syncDisabled}
            className={`w-full flex-row items-center justify-center gap-2 py-3.5 rounded-md ${
              syncDisabled ? 'bg-light-surface-container' : 'bg-light-primary'
            }`}
          >
            {isSyncing ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <MaterialIcons
                name={!isSupabaseConfigured ? 'cloud-off' : 'sync'}
                size={20}
                color={syncDisabled ? '#475569' : '#FFFFFF'}
              />
            )}
            <Text
              className={`font-medium text-sm ${
                syncDisabled ? 'text-light-on-surface-variant' : 'text-light-on-primary'
              }`}
            >
              {!isSupabaseConfigured
                ? 'Database not configured'
                : isSyncing
                ? 'Syncing...'
                : pendingCount === 0
                ? 'Up to date'
                : 'Sync now'}
            </Text>
          </Pressable>
        </View>

        {/* Queued Items */}
        <View className="gap-2">
          <Text className="font-medium text-xs text-light-on-surface-variant">QUEUE</Text>
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
            {queueItems.length === 0 ? (
              <View className="p-6 items-center gap-1.5">
                <MaterialIcons name="check-circle" size={28} color="#10B981" />
                <Text className="font-medium text-sm text-light-on-surface">
                  Queue is empty
                </Text>
              </View>
            ) : (
              <>
                {queueItems.map((item, idx) => (
                  <View
                    key={item.id}
                    className={`px-4 py-3 flex-row items-center justify-between gap-3 ${
                      idx < queueItems.length - 1 || pendingCount > queueItems.length
                        ? 'border-b border-light-outline-variant'
                        : ''
                    }`}
                  >
                    <Text
                      className="font-mono text-xs text-light-on-surface flex-1"
                      numberOfLines={1}
                    >
                      {item.trackingNumber}
                    </Text>

                    <Text
                      className={`font-medium text-xs capitalize ${
                        item.status === 'uploading'
                          ? 'text-light-primary'
                          : item.status === 'failed'
                          ? 'text-light-error'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {!isSupabaseConfigured ? 'local' : item.status}
                    </Text>
                  </View>
                ))}
                {pendingCount > queueItems.length ? (
                  <View className="px-4 py-2.5 bg-light-surface-container-low items-center">
                    <Text className="font-mono text-xs text-light-on-surface-variant">
                      +{pendingCount - queueItems.length} more queued
                    </Text>
                  </View>
                ) : null}
              </>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
