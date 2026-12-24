import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { formatTime12h } from '@scantrack/shared';
import { useSyncStore } from '../src/store/useSyncStore';
import { useScannerStore } from '../src/store/useScannerStore';
import { useNotificationStore } from '../src/store/useNotificationStore';
import { isSupabaseConfigured, supabaseUrlHost } from '../src/lib/supabase';
import {
  buildSheetTsv,
  classifySheetUrl,
  DEFAULT_SHEET_SYNC_CONFIG,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  loadSheetSyncConfig,
  saveSheetSyncConfig,
  SheetSyncConfig,
  syncParcelsToWebhook,
} from '../src/lib/sheetSync';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { ToggleSwitch } from '../src/components/ToggleSwitch';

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
  const parcels = useScannerStore((s) => s.parcels);
  const refreshData = useScannerStore((s) => s.refreshData);

  const [sheetConfig, setSheetConfig] = useState<SheetSyncConfig>(DEFAULT_SHEET_SYNC_CONFIG);
  const [urlDraft, setUrlDraft] = useState('');
  const [sheetSyncing, setSheetSyncing] = useState(false);

  const refreshSheetConfig = useCallback(async () => {
    const cfg = await loadSheetSyncConfig();
    setSheetConfig(cfg);
    setUrlDraft(cfg.sheetUrl);
  }, []);

  useEffect(() => {
    void refreshQueue(50);
    void refreshSheetConfig();
  }, [refreshQueue, refreshSheetConfig]);

  const savedUrlKind = classifySheetUrl(sheetConfig.sheetUrl);

  const handleSaveSheetLink = async () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      await handleClearSheetLink();
      return;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      Alert.alert(
        'Invalid URL',
        'Paste a full link starting with https:// (Google Sheet, AppSheet, or Apps Script Web App URL).'
      );
      return;
    }
    const next: SheetSyncConfig = {
      ...sheetConfig,
      sheetUrl: trimmed,
      lastError: null,
    };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
    const kind = classifySheetUrl(trimmed);
    useNotificationStore.getState().notify({
      type: 'success',
      title: kind === 'webhook' ? 'Live Sheet Sync Linked' : 'Sheet Link Saved',
      subtitle:
        kind === 'webhook'
          ? 'Ready to push rows automatically'
          : 'Use Copy TSV + Open Link, or add Apps Script',
      badge: 'LINK',
    });
  };

  const handleClearSheetLink = async () => {
    const next: SheetSyncConfig = { ...DEFAULT_SHEET_SYNC_CONFIG };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
    setUrlDraft('');
  };

  const handleToggleAutoSync = async (enabled: boolean) => {
    const next: SheetSyncConfig = { ...sheetConfig, autoSync: enabled };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
  };

  const handleSyncAllToSheet = async () => {
    if (savedUrlKind !== 'webhook' || sheetSyncing) return;
    if (parcels.length === 0) {
      Alert.alert('Nothing to sync', 'Scan some parcels first before syncing.');
      return;
    }
    setSheetSyncing(true);
    try {
      const result = await syncParcelsToWebhook(sheetConfig.sheetUrl, parcels);
      await refreshSheetConfig();
      if (result.ok) {
        useNotificationStore.getState().notify({
          type: 'sync',
          title: 'Synced to Sheet',
          subtitle: `${result.syncedCount} record${result.syncedCount === 1 ? '' : 's'} pushed`,
          badge: 'SHEET',
        });
      } else {
        Alert.alert('Sheet Sync Failed', result.error ?? 'Check your Apps Script / webhook URL.');
      }
    } finally {
      setSheetSyncing(false);
    }
  };

  const handleCopyAllTsv = async () => {
    if (parcels.length === 0) {
      Alert.alert('Nothing to copy', 'Scan some parcels first.');
      return;
    }
    const tsv = buildSheetTsv(parcels);
    await Clipboard.setStringAsync(tsv);
    useNotificationStore.getState().notify({
      type: 'info',
      title: `Copied ${parcels.length} rows`,
      subtitle: 'Paste straight into Google Sheets',
      badge: 'TSV',
    });
  };

  const handleOpenSheetUrl = async () => {
    if (!sheetConfig.sheetUrl) return;
    try {
      await Linking.openURL(sheetConfig.sheetUrl);
    } catch {
      Alert.alert('Cannot open link', 'Make sure the URL is valid and a browser or AppSheet is installed.');
    }
  };

  const handleCopyAppsScript = async () => {
    await Clipboard.setStringAsync(GOOGLE_APPS_SCRIPT_TEMPLATE);
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Apps Script Copied',
      subtitle: 'Paste in Extensions → Apps Script',
      badge: 'CODE',
    });
  };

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
      <ScreenHeader title="Google Sheets & Sync" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      >
        {/* Google Sheets / AppSheet Direct Link Card */}
        <View
          style={{ borderWidth: 1.5, borderColor: '#CBD5E1' }}
          className="bg-light-surface-container-lowest rounded-lg p-4 gap-3.5"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <MaterialIcons name="table-chart" size={20} color="#006C49" />
              <Text className="font-bold text-sm text-light-on-surface" numberOfLines={1}>
                Google Sheets / AppSheet Link
              </Text>
            </View>
            {savedUrlKind !== 'none' ? (
              <View
                className={`px-2 py-0.5 rounded-full ${
                  savedUrlKind === 'webhook' ? 'bg-emerald-tint' : 'bg-light-surface-container-low'
                }`}
              >
                <Text
                  className={`font-medium text-[11px] ${
                    savedUrlKind === 'webhook' ? 'text-on-emerald-tint' : 'text-light-on-surface-variant'
                  }`}
                >
                  {savedUrlKind === 'webhook' ? 'Live Sync' : 'Open Link'}
                </Text>
              </View>
            ) : null}
          </View>

          <Text className="font-sans text-xs text-light-on-surface-variant leading-4">
            Paste your Google Sheet / AppSheet URL (for 1-tap copy &amp; open) or a deployed Google Apps Script Web App URL (ends in /exec) for automatic live sync.
          </Text>

          <TextInput
            value={urlDraft}
            onChangeText={setUrlDraft}
            placeholder="https://docs.google.com/spreadsheets/... or https://script.google.com/..."
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2.5 text-xs font-mono text-light-on-surface"
          />

          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => void handleSaveSheetLink()}
              className="flex-1 bg-light-primary py-2.5 rounded-md items-center justify-center active:opacity-85"
            >
              <Text className="font-medium text-xs text-light-on-primary">Save Link</Text>
            </Pressable>
            {sheetConfig.sheetUrl ? (
              <Pressable
                onPress={() => void handleClearSheetLink()}
                className="px-4 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant items-center justify-center active:opacity-80"
              >
                <Text className="font-medium text-xs text-light-on-surface-variant">Clear</Text>
              </Pressable>
            ) : null}
          </View>

          {savedUrlKind === 'webhook' ? (
            <View className="gap-3 pt-2 border-t border-light-outline-variant">
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1 min-w-0">
                  <Text className="font-medium text-xs text-light-on-surface">
                    Auto-sync on scan
                  </Text>
                  <Text className="font-mono text-[11px] text-light-on-surface-variant">
                    {sheetConfig.lastSyncedAt
                      ? `Last synced ${formatTime12h(sheetConfig.lastSyncedAt)}`
                      : 'Not synced yet'}
                  </Text>
                </View>
                <ToggleSwitch
                  value={sheetConfig.autoSync}
                  onValueChange={(v) => void handleToggleAutoSync(v)}
                  accessibilityLabel="Auto-sync scans to Google Sheet"
                />
              </View>

              {sheetConfig.lastError ? (
                <Text className="font-mono text-[11px] text-light-error">
                  {sheetConfig.lastError}
                </Text>
              ) : null}

              <Pressable
                onPress={() => void handleSyncAllToSheet()}
                disabled={sheetSyncing}
                className={`w-full flex-row items-center justify-center gap-2 py-3 rounded-md ${
                  sheetSyncing ? 'bg-light-surface-container' : 'bg-emerald'
                }`}
              >
                {sheetSyncing ? (
                  <ActivityIndicator size="small" color="#002113" />
                ) : (
                  <MaterialIcons name="cloud-upload" size={18} color="#002113" />
                )}
                <Text className="font-medium text-xs text-on-emerald">
                  {sheetSyncing
                    ? 'Syncing to Sheet...'
                    : `Sync All to Sheet (${parcels.length})`}
                </Text>
              </Pressable>
            </View>
          ) : savedUrlKind === 'open_sheet' ? (
            <View className="gap-2.5 pt-2 border-t border-light-outline-variant">
              <View className="bg-warning-tint border border-warning/30 rounded-md p-3 gap-1">
                <Text className="font-medium text-xs text-on-warning-tint">
                  Open link saved (Paste or Upgrade to Live Sync)
                </Text>
                <Text className="font-sans text-[11.5px] text-on-warning-tint leading-4">
                  Google blocks apps from writing directly to raw /edit links without an Apps Script endpoint. Copy TSV rows and paste into your Sheet, or add the 60-second Apps Script below for live auto-sync.
                </Text>
              </View>

              <View className="flex-row gap-2">
                <Pressable
                  onPress={() => void handleCopyAllTsv()}
                  className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-secondary active:opacity-85"
                >
                  <MaterialIcons name="content-copy" size={15} color="#FFFFFF" />
                  <Text className="font-medium text-xs text-white">
                    Copy TSV ({parcels.length})
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleOpenSheetUrl()}
                  className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-primary active:opacity-85"
                >
                  <MaterialIcons name="open-in-new" size={15} color="#FFFFFF" />
                  <Text className="font-medium text-xs text-light-on-primary">
                    Open Link
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => void handleCopyAppsScript()}
                className="flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-emerald-tint border border-emerald/40 active:opacity-80"
              >
                <MaterialIcons name="code" size={16} color="#065F46" />
                <Text className="font-medium text-xs text-on-emerald-tint">
                  Copy Apps Script (Code.gs)
                </Text>
              </Pressable>

              <Text className="font-sans text-[11px] text-light-on-surface-variant leading-4">
                1. Open your Google Sheet → Extensions → Apps Script{'\n'}
                2. Paste Code.gs &amp; Save{'\n'}
                3. Deploy → New deployment → Web app (Anyone){'\n'}
                4. Paste the /exec URL above — AppSheet updates live!
              </Text>
            </View>
          ) : (
            <View className="flex-row gap-2 pt-1">
              <Pressable
                onPress={() => void handleCopyAllTsv()}
                className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-md bg-light-surface-container-low border border-light-outline-variant active:opacity-80"
              >
                <MaterialIcons name="content-copy" size={14} color="#0F172A" />
                <Text className="font-medium text-xs text-light-on-surface">
                  Copy TSV ({parcels.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleCopyAppsScript()}
                className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-md bg-emerald-tint border border-emerald/30 active:opacity-80"
              >
                <MaterialIcons name="code" size={14} color="#065F46" />
                <Text className="font-medium text-xs text-on-emerald-tint">
                  Copy Apps Script
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Database Status (Supabase Optional) */}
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
            <View className="bg-light-surface-container-low rounded-md p-3 border border-light-outline-variant gap-1">
              <Text className="font-medium text-xs text-light-on-surface">
                Supabase not configured in this build
              </Text>
              <Text className="font-sans text-xs text-light-on-surface-variant leading-4">
                Use the Google Sheets / AppSheet Link above without rebuilding, or set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env and rebuild.
              </Text>
            </View>
          )}
        </View>

        {/* Connection & Queue Summary */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <View
                className={`w-3 h-3 rounded-full ${isOnline ? 'bg-emerald' : 'bg-warning'}`}
              />
              <Text className="font-medium text-sm text-light-on-surface" numberOfLines={1}>
                {isOnline ? `Online · ${connectionType}` : 'Offline · Queuing locally'}
              </Text>
            </View>
            <Text className="font-mono text-[11px] text-light-on-surface-variant">
              Last {lastSyncedAt ? formatTime12h(lastSyncedAt) : '--:--'}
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
