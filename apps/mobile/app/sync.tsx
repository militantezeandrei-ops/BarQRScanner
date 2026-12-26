import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { formatTime12h, ParcelListType } from '@scantrack/shared';
import { useSyncStore } from '../src/store/useSyncStore';
import { useScannerStore } from '../src/store/useScannerStore';
import { useNotificationStore } from '../src/store/useNotificationStore';
import { isSupabaseConfigured, supabaseUrlHost } from '../src/lib/supabase';
import {
  buildCourierMatrixTsv,
  buildTrackingSkuTsv,
  classifySheetUrl,
  DEFAULT_SHEET_SYNC_CONFIG,
  DEFAULT_SHEET_TARGET,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  inspectSheetTarget,
  loadSheetSyncConfig,
  saveSheetSyncConfig,
  SheetInspectResult,
  SheetSyncConfig,
  SheetSyncFormatMode,
  SheetTargetConfig,
  syncParcelsToSheet,
} from '../src/lib/sheetSync';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { ToggleSwitch } from '../src/components/ToggleSwitch';

const FORMAT_MODES: Array<{ value: SheetSyncFormatMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'courier_columns', label: '9-Col Couriers' },
  { value: 'tracking_sku', label: 'Track + SKU' },
];

function evaluateInspectDisplay(res: SheetInspectResult): { ok: boolean; text: string } {
  if (!res.ok) return { ok: false, text: res.error ?? 'Failed to detect sheet format.' };
  const tab = res.sheetName ? `Tab "${res.sheetName}"` : 'Sheet';
  if (res.detectedMode === 'empty') {
    return {
      ok: true,
      text: `Connected · ${tab} is empty (headers will auto-create on first sync)`,
    };
  }
  if (res.detectedMode === 'courier_columns') {
    const matched = res.matchedCouriers?.length ?? 0;
    if (matched === 0) {
      return {
        ok: false,
        text: `${tab}: No courier headers found in rows 1–100. Move headers to Row 1 or check tab name.`,
      };
    }
    return {
      ok: true,
      text: `Connected · ${tab} · 9-Col Matrix (${matched}/9 couriers, Row ${res.headerRow ?? 1})`,
    };
  }
  const tCol = res.matchedColumns?.trackingCol ?? 0;
  const sCol = res.matchedColumns?.skuCol ?? 0;
  if (tCol === 0) {
    return {
      ok: false,
      text: `${tab}: No matching headers found in rows 1–100 (expected 9 couriers or Tracking Number + SKU).`,
    };
  }
  return {
    ok: true,
    text: `Connected · ${tab} · Track + SKU (Track col ${tCol}, SKU col ${sCol || 'none'}, Row ${res.headerRow ?? 1})`,
  };
}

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
  const normalCount = useScannerStore((s) => s.normalCount);
  const refundCount = useScannerStore((s) => s.refundCount);
  const refreshData = useScannerStore((s) => s.refreshData);

  const [sheetConfig, setSheetConfig] = useState<SheetSyncConfig>(DEFAULT_SHEET_SYNC_CONFIG);
  const [endpointDraft, setEndpointDraft] = useState('');
  const [scansDraft, setScansDraft] = useState<SheetTargetConfig>({ ...DEFAULT_SHEET_TARGET });
  const [refundDraft, setRefundDraft] = useState<SheetTargetConfig>({ ...DEFAULT_SHEET_TARGET });
  const [guideOpen, setGuideOpen] = useState(false);

  const [testingEndpoint, setTestingEndpoint] = useState(false);
  const [endpointStatus, setEndpointStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingList, setTestingList] = useState<ParcelListType | null>(null);
  const [listInspectStatus, setListInspectStatus] = useState<
    Partial<Record<ParcelListType, { ok: boolean; text: string }>>
  >({});
  const [syncingList, setSyncingList] = useState<ParcelListType | null>(null);

  const refreshSheetConfig = useCallback(async () => {
    const cfg = await loadSheetSyncConfig();
    setSheetConfig(cfg);
    setEndpointDraft(cfg.endpointUrl);
    setScansDraft(cfg.scansTarget);
    setRefundDraft(cfg.refundTarget);
  }, []);

  useEffect(() => {
    void refreshQueue(50);
    void refreshSheetConfig();
  }, [refreshQueue, refreshSheetConfig]);

  const hasValidEndpoint = classifySheetUrl(sheetConfig.endpointUrl) === 'webhook';

  const handleSaveEndpoint = async () => {
    const trimmed = endpointDraft.trim();
    if (!trimmed) {
      const next: SheetSyncConfig = {
        ...sheetConfig,
        endpointUrl: '',
        lastError: null,
      };
      await saveSheetSyncConfig(next);
      setSheetConfig(next);
      setEndpointStatus(null);
      return;
    }
    if (classifySheetUrl(trimmed) !== 'webhook') {
      Alert.alert(
        'Invalid Endpoint URL',
        'Paste your deployed Google Apps Script Web App URL ending in /exec (starts with https://script.google.com/macros/).'
      );
      return;
    }
    const next: SheetSyncConfig = {
      ...sheetConfig,
      endpointUrl: trimmed,
      lastError: null,
    };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
    setEndpointStatus(null);
    useNotificationStore.getState().notify({
      type: 'success',
      title: 'Master Endpoint Saved',
      subtitle: 'Tap Test Endpoint to verify access',
      badge: 'SYNC',
    });
  };

  const handleClearEndpoint = async () => {
    const next: SheetSyncConfig = {
      ...sheetConfig,
      endpointUrl: '',
      lastError: null,
    };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
    setEndpointDraft('');
    setEndpointStatus(null);
  };

  const handleTestEndpoint = async () => {
    const targetUrl = endpointDraft.trim() || sheetConfig.endpointUrl.trim();
    if (classifySheetUrl(targetUrl) !== 'webhook') {
      Alert.alert(
        'Endpoint needed',
        'Paste and save your Apps Script Web App URL (/exec) first.'
      );
      return;
    }
    setTestingEndpoint(true);
    try {
      const res = await inspectSheetTarget(targetUrl);
      setEndpointStatus({
        ok: res.ok,
        text: res.ok
          ? `Connected · ${res.service ?? 'ZDM Adaptive Sheet Sync'}`
          : res.error ?? 'Connection failed.',
      });
    } finally {
      setTestingEndpoint(false);
    }
  };

  const handleToggleAutoSync = async (enabled: boolean) => {
    const next: SheetSyncConfig = { ...sheetConfig, autoSync: enabled };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
  };

  const handleCopyAppsScript = async () => {
    await Clipboard.setStringAsync(GOOGLE_APPS_SCRIPT_TEMPLATE);
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Universal Script Copied',
      subtitle: 'Paste at script.google.com & deploy once',
      badge: 'CODE',
    });
  };

  const handleSaveListTarget = async (listType: ParcelListType) => {
    const draft = listType === 'refund' ? refundDraft : scansDraft;
    const cleaned: SheetTargetConfig = {
      spreadsheetUrl: draft.spreadsheetUrl.trim(),
      sheetName: draft.sheetName.trim(),
      formatMode: draft.formatMode,
    };
    if (cleaned.spreadsheetUrl && !/^https?:\/\//i.test(cleaned.spreadsheetUrl)) {
      Alert.alert('Invalid Sheet URL', 'Paste a full Google Sheet link starting with https://');
      return;
    }
    const next: SheetSyncConfig = {
      ...sheetConfig,
      scansTarget: listType === 'normal' ? cleaned : sheetConfig.scansTarget,
      refundTarget: listType === 'refund' ? cleaned : sheetConfig.refundTarget,
    };
    await saveSheetSyncConfig(next);
    setSheetConfig(next);
    if (listType === 'refund') setRefundDraft(cleaned);
    else setScansDraft(cleaned);
    useNotificationStore.getState().notify({
      type: 'success',
      title: listType === 'refund' ? 'Refund Sheet Saved' : 'Scans Sheet Saved',
      subtitle: cleaned.sheetName ? `Tab: ${cleaned.sheetName}` : cleaned.spreadsheetUrl ? 'Custom Sheet linked' : 'Using script default sheet',
      badge: 'LINK',
    });
  };

  const handleTestListTarget = async (listType: ParcelListType) => {
    const endpoint = endpointDraft.trim() || sheetConfig.endpointUrl.trim();
    const draft = listType === 'refund' ? refundDraft : scansDraft;
    if (classifySheetUrl(endpoint) !== 'webhook') {
      Alert.alert('Master Endpoint needed', 'Save your Apps Script /exec URL above first.');
      return;
    }
    setTestingList(listType);
    try {
      const res = await inspectSheetTarget(endpoint, draft);
      setListInspectStatus((prev) => ({
        ...prev,
        [listType]: evaluateInspectDisplay(res),
      }));
    } finally {
      setTestingList(null);
    }
  };

  const handleSyncList = async (listType: ParcelListType) => {
    const endpoint = endpointDraft.trim() || sheetConfig.endpointUrl.trim();
    if (classifySheetUrl(endpoint) !== 'webhook') {
      Alert.alert('Master Endpoint needed', 'Save your Apps Script /exec URL above first.');
      return;
    }
    if (syncingList) return;

    const draft = listType === 'refund' ? refundDraft : scansDraft;
    const listParcels = parcels.filter((p) => (p.listType ?? 'normal') === listType);
    if (listParcels.length === 0) {
      Alert.alert(
        'Nothing to sync',
        `No ${listType === 'refund' ? 'Refund/Cancel' : 'Scans'} records yet.`
      );
      return;
    }

    setSyncingList(listType);
    try {
      // Save draft target seamlessly so subsequent auto-sync matches
      const cleaned: SheetTargetConfig = {
        spreadsheetUrl: draft.spreadsheetUrl.trim(),
        sheetName: draft.sheetName.trim(),
        formatMode: draft.formatMode,
      };
      const updatedCfg: SheetSyncConfig = {
        ...sheetConfig,
        endpointUrl: endpoint,
        scansTarget: listType === 'normal' ? cleaned : sheetConfig.scansTarget,
        refundTarget: listType === 'refund' ? cleaned : sheetConfig.refundTarget,
      };
      await saveSheetSyncConfig(updatedCfg);
      setSheetConfig(updatedCfg);

      const res = await syncParcelsToSheet(endpoint, listParcels, cleaned);
      await refreshSheetConfig();
      if (res.ok) {
        const parts: string[] = [];
        if ((res.added ?? 0) > 0) parts.push(`+${res.added} added`);
        if ((res.skuFilled ?? 0) > 0) parts.push(`${res.skuFilled} SKU filled`);
        if ((res.skipped ?? 0) > 0) parts.push(`${res.skipped} skipped`);
        if ((res.unmatched ?? 0) > 0) parts.push(`${res.unmatched} unmatched`);
        useNotificationStore.getState().notify({
          type: 'sync',
          title: `Synced ${res.sheetName ?? (listType === 'refund' ? 'Refund Sheet' : 'Scans Sheet')}`,
          subtitle: parts.length > 0 ? parts.join(' · ') : 'Already up to date',
          badge: 'SHEET',
        });
      } else {
        Alert.alert('Sheet Sync Failed', res.error ?? 'Check your Apps Script URL and Sheet access.');
      }
    } finally {
      setSyncingList(null);
    }
  };

  const handleCopyCourierMatrixTsv = async () => {
    if (parcels.length === 0) {
      Alert.alert('Nothing to copy', 'Scan some parcels first.');
      return;
    }
    await Clipboard.setStringAsync(buildCourierMatrixTsv(parcels));
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Copied 9-Col Matrix',
      subtitle: 'Paste directly into your courier columns',
      badge: 'TSV',
    });
  };

  const handleCopyTrackingSkuTsv = async () => {
    if (parcels.length === 0) {
      Alert.alert('Nothing to copy', 'Scan some parcels first.');
      return;
    }
    await Clipboard.setStringAsync(buildTrackingSkuTsv(parcels));
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Copied Tracking + SKU',
      subtitle: '2-column paste for Return Waybill sheets',
      badge: 'TSV',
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

  const renderTargetSection = (listType: ParcelListType) => {
    const isRefund = listType === 'refund';
    const draft = isRefund ? refundDraft : scansDraft;
    const setDraft = isRefund ? setRefundDraft : setScansDraft;
    const count = isRefund ? refundCount : normalCount;
    const status = listInspectStatus[listType];
    const isTesting = testingList === listType;
    const isSyncingThis = syncingList === listType;
    const accentHex = isRefund ? '#1D4ED8' : '#006C49';
    const borderHex = isRefund ? '#BFDBFE' : '#CBD5E1';
    const tintBg = isRefund ? '#EFF6FF' : '#F8FAFC';

    return (
      <View
        style={{
          backgroundColor: tintBg,
          borderColor: borderHex,
          borderWidth: 1,
          borderRadius: 12,
          padding: 12,
          gap: 10,
        }}
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
            <MaterialIcons
              name={isRefund ? 'assignment-return' : 'folder'}
              size={16}
              color={accentHex}
            />
            <Text
              style={{ color: isRefund ? '#0F294D' : '#0F172A' }}
              className="font-bold text-xs"
              numberOfLines={1}
            >
              {isRefund ? 'Refund / Return Default Sheet' : 'Scans Default Sheet'}
            </Text>
          </View>
          <Text className="font-mono text-[11px] text-light-on-surface-variant">
            {count} row{count === 1 ? '' : 's'}
          </Text>
        </View>

        <TextInput
          value={draft.spreadsheetUrl}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, spreadsheetUrl: text }))}
          placeholder="Google Sheet URL (#gid=...) — blank = script's sheet"
          placeholderTextColor="#64748B"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          className="bg-white border border-light-outline-variant rounded-md px-3 py-2 text-[11.5px] font-mono text-light-on-surface"
        />

        <TextInput
          value={draft.sheetName}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, sheetName: text }))}
          placeholder="Tab name (optional, e.g. Dec 26)"
          placeholderTextColor="#64748B"
          autoCorrect={false}
          className="bg-white border border-light-outline-variant rounded-md px-3 py-2 text-[11.5px] font-mono text-light-on-surface"
        />

        <View className="flex-row items-center gap-1.5">
          {FORMAT_MODES.map((opt) => {
            const active = draft.formatMode === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => setDraft((prev) => ({ ...prev, formatMode: opt.value }))}
                style={{
                  flex: 1,
                  paddingVertical: 7,
                  paddingHorizontal: 6,
                  borderRadius: 999,
                  borderWidth: 1,
                  backgroundColor: active ? accentHex : '#FFFFFF',
                  borderColor: active ? accentHex : '#CBD5E1',
                  alignItems: 'center',
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{ color: active ? '#FFFFFF' : '#334155', fontSize: 10.5 }}
                  className="font-semibold"
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => void handleSaveListTarget(listType)}
            className="px-3 py-2 rounded-md bg-white border border-light-outline-variant items-center justify-center active:opacity-80"
          >
            <Text className="font-semibold text-[11.5px] text-light-on-surface">Save</Text>
          </Pressable>

          <Pressable
            onPress={() => void handleTestListTarget(listType)}
            disabled={isTesting}
            className="flex-1 flex-row items-center justify-center gap-1 py-2 rounded-md bg-white border border-light-outline-variant active:opacity-80"
          >
            {isTesting ? (
              <ActivityIndicator size="small" color={accentHex} />
            ) : (
              <MaterialIcons name="fact-check" size={14} color={accentHex} />
            )}
            <Text style={{ color: accentHex }} className="font-semibold text-[11.5px]">
              Test &amp; Detect
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleSyncList(listType)}
            disabled={isSyncingThis}
            style={{ backgroundColor: accentHex }}
            className="flex-1 flex-row items-center justify-center gap-1 py-2 rounded-md active:opacity-85"
          >
            {isSyncingThis ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <MaterialIcons name="cloud-upload" size={14} color="#FFFFFF" />
            )}
            <Text className="font-semibold text-[11.5px] text-white">
              Sync ({count})
            </Text>
          </Pressable>
        </View>

        {status ? (
          <View
            style={{
              backgroundColor: status.ok ? '#ECFDF5' : '#FEF2F2',
              borderColor: status.ok ? '#A7F3D0' : '#FECACA',
              borderWidth: 1,
              borderRadius: 8,
              paddingHorizontal: 9,
              paddingVertical: 6,
            }}
          >
            <Text
              style={{ color: status.ok ? '#065F46' : '#991B1B', fontSize: 11 }}
              className="font-mono"
            >
              {status.ok ? '✓ ' : '✕ '}
              {status.text}
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader title="Google Sheets & Sync" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      >
        {/* Master Apps Script Endpoint Card */}
        <View
          style={{ borderWidth: 1.5, borderColor: '#CBD5E1' }}
          className="bg-light-surface-container-lowest rounded-lg p-4 gap-3"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <MaterialIcons name="bolt" size={20} color="#006C49" />
              <Text className="font-bold text-sm text-light-on-surface" numberOfLines={1}>
                Master Apps Script Endpoint
              </Text>
            </View>
            <View
              className={`px-2 py-0.5 rounded-full ${
                hasValidEndpoint ? 'bg-emerald-tint' : 'bg-light-surface-container-low'
              }`}
            >
              <Text
                className={`font-medium text-[11px] ${
                  hasValidEndpoint ? 'text-on-emerald-tint' : 'text-light-on-surface-variant'
                }`}
              >
                {hasValidEndpoint ? 'Append-Only' : 'Not Linked'}
              </Text>
            </View>
          </View>

          <Text className="font-sans text-xs text-light-on-surface-variant leading-4">
            Deploy the universal script once at script.google.com — it never overwrites existing data and works with new daily sheets or tabs automatically.
          </Text>

          <TextInput
            value={endpointDraft}
            onChangeText={setEndpointDraft}
            placeholder="https://script.google.com/macros/s/.../exec"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2.5 text-xs font-mono text-light-on-surface"
          />

          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => void handleSaveEndpoint()}
              className="flex-1 bg-light-primary py-2.5 rounded-md items-center justify-center active:opacity-85"
            >
              <Text className="font-medium text-xs text-light-on-primary">Save Endpoint</Text>
            </Pressable>
            {sheetConfig.endpointUrl ? (
              <Pressable
                onPress={() => void handleClearEndpoint()}
                className="px-4 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant items-center justify-center active:opacity-80"
              >
                <Text className="font-medium text-xs text-light-on-surface-variant">Clear</Text>
              </Pressable>
            ) : null}
          </View>

          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => void handleTestEndpoint()}
              disabled={testingEndpoint}
              className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant active:opacity-80"
            >
              {testingEndpoint ? (
                <ActivityIndicator size="small" color="#006C49" />
              ) : (
                <MaterialIcons name="wifi-tethering" size={15} color="#006C49" />
              )}
              <Text className="font-semibold text-xs text-light-on-surface">
                Test Endpoint
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleCopyAppsScript()}
              className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-emerald-tint border border-emerald/40 active:opacity-80"
            >
              <MaterialIcons name="code" size={15} color="#065F46" />
              <Text className="font-semibold text-xs text-on-emerald-tint">
                Copy Universal Script
              </Text>
            </Pressable>
          </View>

          {endpointStatus ? (
            <View
              style={{
                backgroundColor: endpointStatus.ok ? '#ECFDF5' : '#FEF2F2',
                borderColor: endpointStatus.ok ? '#A7F3D0' : '#FECACA',
                borderWidth: 1,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 7,
              }}
            >
              <Text
                style={{ color: endpointStatus.ok ? '#065F46' : '#991B1B', fontSize: 11 }}
                className="font-mono"
              >
                {endpointStatus.ok ? '✓ ' : '✕ '}
                {endpointStatus.text}
              </Text>
            </View>
          ) : null}

          <View className="flex-row items-center justify-between gap-3 pt-2 border-t border-light-outline-variant">
            <View className="flex-1 min-w-0">
              <Text className="font-medium text-xs text-light-on-surface">
                Auto-sync on scan &amp; SKU edit
              </Text>
              <Text className="font-mono text-[11px] text-light-on-surface-variant">
                {sheetConfig.lastSyncedAt
                  ? `Last synced ${formatTime12h(sheetConfig.lastSyncedAt)}`
                  : 'Batches rapid scans automatically'}
              </Text>
            </View>
            <ToggleSwitch
              value={sheetConfig.autoSync}
              onValueChange={(v) => void handleToggleAutoSync(v)}
              accessibilityLabel="Auto-sync scans and SKU edits to Google Sheets"
            />
          </View>

          {sheetConfig.lastError ? (
            <Text className="font-mono text-[11px] text-light-error">
              {sheetConfig.lastError}
            </Text>
          ) : null}

          <Pressable
            onPress={() => setGuideOpen((prev) => !prev)}
            className="flex-row items-center justify-between pt-2 border-t border-light-outline-variant"
          >
            <Text className="font-semibold text-[11.5px] text-light-primary">
              One-Time Setup Guide (No redeploy for new sheets)
            </Text>
            <MaterialIcons
              name={guideOpen ? 'expand-less' : 'expand-more'}
              size={18}
              color="#006C49"
            />
          </Pressable>

          {guideOpen ? (
            <View className="bg-light-surface-container-low rounded-md p-3 border border-light-outline-variant gap-1">
              <Text className="font-sans text-[11.5px] text-light-on-surface leading-5">
                1. Open script.google.com → New project → paste Universal Script &amp; Save.{'\n'}
                2. Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).{'\n'}
                3. Copy the /exec URL and save it once above.{'\n'}
                4. Paste any daily Google Sheet link (#gid=...) below or inside any folder&apos;s ⋮ Manage menu (shared as &quot;Anyone with link can edit&quot;).
              </Text>
            </View>
          ) : null}
        </View>

        {/* Default Destinations Card (Scans & Refund/Return) */}
        <View
          style={{ borderWidth: 1.5, borderColor: '#CBD5E1' }}
          className="bg-light-surface-container-lowest rounded-lg p-4 gap-3"
        >
          <View className="flex-row items-center gap-2">
            <MaterialIcons name="table-chart" size={20} color="#006C49" />
            <Text className="font-bold text-sm text-light-on-surface">
              Default Sheet Destinations
            </Text>
          </View>

          {renderTargetSection('normal')}
          {renderTargetSection('refund')}

          <Text className="font-sans text-[11px] text-light-on-surface-variant leading-4">
            Tip: You can link a separate Google Sheet per folder (e.g. Return Tracker 9-col vs. Return Waybills Track+SKU) via any folder&apos;s ⋮ Manage menu.
          </Text>

          <View className="flex-row gap-2 pt-2 border-t border-light-outline-variant">
            <Pressable
              onPress={() => void handleCopyCourierMatrixTsv()}
              className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant active:opacity-80"
            >
              <MaterialIcons name="view-column" size={14} color="#0F172A" />
              <Text className="font-semibold text-[11.5px] text-light-on-surface">
                Copy 9-Col Matrix
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleCopyTrackingSkuTsv()}
              className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant active:opacity-80"
            >
              <MaterialIcons name="content-copy" size={14} color="#0F172A" />
              <Text className="font-semibold text-[11.5px] text-light-on-surface">
                Copy Track + SKU
              </Text>
            </Pressable>
          </View>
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
                Use the Google Sheets &amp; AppSheet Sync above without rebuilding, or set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env and rebuild.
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
