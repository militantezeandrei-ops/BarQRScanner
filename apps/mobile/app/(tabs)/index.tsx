import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  FolderRecord,
  formatDateHeading,
  formatDateTime,
  ParcelRecord,
  SyncStatus,
} from '@scantrack/shared';
import {
  getParcelDisplayMeta,
  useScannerStore,
} from '../../src/store/useScannerStore';
import { useSyncStore } from '../../src/store/useSyncStore';
import { useNotificationStore } from '../../src/store/useNotificationStore';
import { isSupabaseConfigured } from '../../src/lib/supabase';
import { FolderModal } from '../../src/components/FolderModal';
import { FolderPickerPopup } from '../../src/components/FolderPickerPopup';

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', ...COURIERS];
const HEADER_HEIGHT = 32;
const ROW_HEIGHT = 21;

type TableListItem =
  | {
      kind: 'header';
      id: string;
      dateKey: string;
      heading: string;
      count: number;
      expanded: boolean;
      isRefundList: boolean;
    }
  | {
      kind: 'row';
      id: string;
      rowNumber: number;
      parcel: ParcelRecord;
      timeHms: string;
      hasImage: boolean;
    };

interface ItemLayoutEntry {
  length: number;
  offset: number;
}

function syncDotColor(status: SyncStatus): string {
  if (!isSupabaseConfigured) {
    return '#94A3B8';
  }
  switch (status) {
    case 'synced':
      return '#10B981';
    case 'failed':
      return '#EF4444';
    default:
      return '#F59E0B';
  }
}

const DateSectionHeader = React.memo(function DateSectionHeader({
  dateKey,
  heading,
  count,
  expanded,
  isRefundList,
  onToggleDate,
}: {
  dateKey: string;
  heading: string;
  count: number;
  expanded: boolean;
  isRefundList: boolean;
  onToggleDate: (dateKey: string, currentlyExpanded: boolean) => void;
}) {
  const handlePress = useCallback(() => {
    onToggleDate(dateKey, expanded);
  }, [onToggleDate, dateKey, expanded]);

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${heading}, ${count} item${count === 1 ? '' : 's'}, tap to ${
        expanded ? 'collapse' : 'expand'
      }`}
      style={[
        styles.sectionHeader,
        isRefundList ? styles.sectionHeaderRefund : styles.sectionHeaderNormal,
      ]}
    >
      <View style={styles.sectionHeaderLeft}>
        <MaterialIcons
          name={expanded ? 'expand-more' : 'chevron-right'}
          size={18}
          color={isRefundList ? '#991B1B' : '#334155'}
        />
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[
            styles.sectionHeaderTitle,
            isRefundList ? styles.sectionHeaderTextRefund : styles.sectionHeaderTextNormal,
          ]}
        >
          {heading}
        </Text>
      </View>

      <View
        style={[
          styles.sectionCountBadge,
          isRefundList ? styles.sectionCountBadgeRefund : styles.sectionCountBadgeNormal,
        ]}
      >
        <Text
          allowFontScaling={false}
          style={[
            styles.sectionHeaderCount,
            isRefundList ? styles.sectionHeaderTextRefund : styles.sectionHeaderCountNormal,
          ]}
        >
          {count}
        </Text>
      </View>
    </Pressable>
  );
});

const ExpandedParcelDetail = React.memo(function ExpandedParcelDetail({
  parcel,
  hasImage,
  onSaveSku,
  onOpenOrganize,
  onOpenDetails,
  onCopySingle,
  onPhotoPress,
  onDeleteSingle,
}: {
  parcel: ParcelRecord;
  hasImage: boolean;
  onSaveSku: (id: string, sku: string) => Promise<void>;
  onOpenOrganize: (parcel: ParcelRecord) => void;
  onOpenDetails: (id: string) => void;
  onCopySingle: (trackingNumber: string) => void;
  onPhotoPress: (id: string, hasImage: boolean) => void;
  onDeleteSingle: (parcel: ParcelRecord) => void;
}) {
  const [skuDraft, setSkuDraft] = useState(parcel.sku ?? '');
  const [savingSku, setSavingSku] = useState(false);
  const expandOpacity = useRef(new Animated.Value(0)).current;
  const expandTranslateY = useRef(new Animated.Value(-6)).current;

  useEffect(() => {
    setSkuDraft(parcel.sku ?? '');
  }, [parcel.sku]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(expandOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(expandTranslateY, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
  }, [expandOpacity, expandTranslateY]);

  const handleSave = async () => {
    if (savingSku) return;
    setSavingSku(true);
    try {
      await onSaveSku(parcel.id, skuDraft);
    } finally {
      setSavingSku(false);
    }
  };

  const skuChanged = skuDraft.trim() !== (parcel.sku ?? '');

  return (
    <Animated.View
      style={[
        styles.expandedCard,
        {
          opacity: expandOpacity,
          transform: [{ translateY: expandTranslateY }],
        },
      ]}
    >
      <View style={styles.expandedMetaRow}>
        <View style={styles.expandedMetaLeft}>
          <Text style={styles.expandedCode} selectable>
            {parcel.trackingNumber}
          </Text>
          <Text style={styles.expandedSub}>
            {parcel.barcodeFormat === 'QR_CODE' ? 'QR' : parcel.barcodeFormat} ·{' '}
            {formatDateTime(parcel.scannedAt)}
            {parcel.folderName ? ` · 📁 ${parcel.folderName}` : ''}
          </Text>
        </View>
        <View style={styles.expandedStatusPill}>
          <Text style={styles.expandedStatusText}>
            {parcel.status === 'duplicate' ? 'DUP' : 'VERIFIED'}
          </Text>
        </View>
      </View>

      {/* Inline Optional SKU Editor */}
      <View style={styles.skuEditRow}>
        <Text style={styles.skuEditLabel}>SKU</Text>
        <TextInput
          value={skuDraft}
          onChangeText={setSkuDraft}
          placeholder="Optional SKU..."
          placeholderTextColor="#94A3B8"
          maxLength={64}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={() => void handleSave()}
          style={styles.skuInput}
        />
        <Pressable
          onPress={() => void handleSave()}
          disabled={savingSku}
          style={[
            styles.skuSaveBtn,
            skuChanged ? styles.skuSaveBtnActive : styles.skuSaveBtnIdle,
          ]}
        >
          <Text
            style={[
              styles.skuSaveText,
              skuChanged ? styles.skuSaveTextActive : styles.skuSaveTextIdle,
            ]}
          >
            {savingSku ? '...' : 'Save'}
          </Text>
        </Pressable>
      </View>

      {/* Quick Row Actions */}
      <View style={styles.expandedActionsRow}>
        <Pressable
          onPress={() => onOpenOrganize(parcel)}
          style={styles.expandedActionBtn}
        >
          <MaterialIcons name="drive-file-move" size={14} color="#047857" />
          <Text style={styles.expandedActionText}>Organize</Text>
        </Pressable>
        <Pressable
          onPress={() => onOpenDetails(parcel.id)}
          style={styles.expandedActionBtn}
        >
          <MaterialIcons name="open-in-new" size={14} color="#334155" />
          <Text style={styles.expandedActionText}>Details</Text>
        </Pressable>
        <Pressable
          onPress={() => onCopySingle(parcel.trackingNumber)}
          style={styles.expandedActionBtn}
        >
          <MaterialIcons name="content-copy" size={14} color="#334155" />
          <Text style={styles.expandedActionText}>Copy</Text>
        </Pressable>
        <Pressable
          onPress={() => onPhotoPress(parcel.id, hasImage)}
          style={styles.expandedActionBtn}
        >
          <MaterialIcons
            name={hasImage ? 'image' : 'add-a-photo'}
            size={14}
            color={hasImage ? '#047857' : '#334155'}
          />
          <Text style={styles.expandedActionText}>{hasImage ? 'Photo' : 'Add'}</Text>
        </Pressable>
        <Pressable
          onPress={() => onDeleteSingle(parcel)}
          style={[styles.expandedActionBtn, styles.expandedActionDelete]}
        >
          <MaterialIcons name="delete-outline" size={14} color="#DC2626" />
        </Pressable>
      </View>
    </Animated.View>
  );
});

const ParcelTableRow = React.memo(function ParcelTableRow({
  rowNumber,
  parcel,
  timeHms,
  hasImage,
  selectionMode,
  isSelected,
  isExpanded,
  onPressRow,
  onLongPressRow,
  onPhotoPress,
  onSaveSku,
  onOpenOrganize,
  onOpenDetails,
  onCopySingle,
  onDeleteSingle,
}: {
  rowNumber: number;
  parcel: ParcelRecord;
  timeHms: string;
  hasImage: boolean;
  selectionMode: boolean;
  isSelected: boolean;
  isExpanded: boolean;
  onPressRow: (id: string) => void;
  onLongPressRow: (id: string) => void;
  onPhotoPress: (id: string, hasImage: boolean) => void;
  onSaveSku: (id: string, sku: string) => Promise<void>;
  onOpenOrganize: (parcel: ParcelRecord) => void;
  onOpenDetails: (id: string) => void;
  onCopySingle: (trackingNumber: string) => void;
  onDeleteSingle: (parcel: ParcelRecord) => void;
}) {
  const handlePress = useCallback(() => {
    onPressRow(parcel.id);
  }, [onPressRow, parcel.id]);

  const handleLongPress = useCallback(() => {
    onLongPressRow(parcel.id);
  }, [onLongPressRow, parcel.id]);

  const handlePressPhoto = useCallback(() => {
    if (selectionMode) {
      onPressRow(parcel.id);
    } else {
      onPhotoPress(parcel.id, hasImage);
    }
  }, [selectionMode, onPressRow, onPhotoPress, parcel.id, hasImage]);

  const dotColor = syncDotColor(parcel.syncStatus);
  const brand = COURIER_COLORS[parcel.courier];

  return (
    <View>
      <Pressable
        onPress={handlePress}
        onLongPress={handleLongPress}
        delayLongPress={320}
        accessibilityRole="button"
        accessibilityState={{
          selected: selectionMode ? isSelected : undefined,
          expanded: !selectionMode ? isExpanded : undefined,
        }}
        style={[
          styles.row,
          isSelected && styles.rowSelected,
          isExpanded && !selectionMode && styles.rowExpanded,
        ]}
      >
        {selectionMode ? (
          <View style={styles.checkboxCol}>
            <MaterialIcons
              name={isSelected ? 'check-box' : 'check-box-outline-blank'}
              size={15}
              color={isSelected ? '#047857' : '#94A3B8'}
            />
          </View>
        ) : (
          <Text allowFontScaling={false} numberOfLines={1} style={styles.numText}>
            {rowNumber}
          </Text>
        )}

        <View style={styles.imgCol}>
          <Pressable
            onPress={handlePressPhoto}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={
              hasImage
                ? `View photo for ${parcel.trackingNumber}`
                : `Add photo for ${parcel.trackingNumber}`
            }
            style={[
              styles.photoBtn,
              hasImage ? styles.photoBtnSaved : styles.photoBtnEmpty,
            ]}
          >
            <MaterialIcons
              name={hasImage ? 'image' : 'add-a-photo'}
              size={11}
              color={hasImage ? '#006C49' : '#64748B'}
            />
          </Pressable>
        </View>

        <View style={styles.codeCol}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            ellipsizeMode="middle"
            style={styles.trackingText}
          >
            {parcel.trackingNumber}
          </Text>
        </View>

        <View style={styles.skuCol}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            ellipsizeMode="tail"
            style={parcel.sku ? styles.skuText : styles.skuEmptyText}
          >
            {parcel.sku || '—'}
          </Text>
        </View>

        <View style={styles.courierCol}>
          <View
            style={[
              styles.courierBadge,
              {
                backgroundColor: brand.tintBg,
                borderColor: brand.tintBorder,
              },
            ]}
          >
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.courierText, { color: brand.tintText }]}
            >
              {parcel.courier}
            </Text>
          </View>
        </View>

        <View style={styles.timeCol}>
          <Text allowFontScaling={false} style={styles.timeText}>
            {timeHms}
          </Text>
          <View style={[styles.syncDot, { backgroundColor: dotColor }]} />
        </View>
      </Pressable>

      {isExpanded && !selectionMode ? (
        <ExpandedParcelDetail
          parcel={parcel}
          hasImage={hasImage}
          onSaveSku={onSaveSku}
          onOpenOrganize={onOpenOrganize}
          onOpenDetails={onOpenDetails}
          onCopySingle={onCopySingle}
          onPhotoPress={onPhotoPress}
          onDeleteSingle={onDeleteSingle}
        />
      ) : null}
    </View>
  );
});

export default function ScansTableScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const activeListType = useScannerStore((s) => s.activeListType);
  const folders = useScannerStore((s) => s.folders);
  const folderCounts = useScannerStore((s) => s.folderCounts);
  const activeNormalFolderId = useScannerStore((s) => s.activeNormalFolderId);
  const activeRefundFolderId = useScannerStore((s) => s.activeRefundFolderId);
  const setActiveFolder = useScannerStore((s) => s.setActiveFolder);
  const createFolder = useScannerStore((s) => s.createFolder);
  const renameFolder = useScannerStore((s) => s.renameFolder);
  const toggleFolderAnyCourier = useScannerStore((s) => s.toggleFolderAnyCourier);
  const deleteFolder = useScannerStore((s) => s.deleteFolder);
  const assignParcelFolder = useScannerStore((s) => s.assignParcelFolder);
  const updateParcelSku = useScannerStore((s) => s.updateParcelSku);
  const removeParcel = useScannerStore((s) => s.removeParcel);
  const removeParcelsBulk = useScannerStore((s) => s.removeParcelsBulk);
  const pendingCount = useSyncStore((s) => s.pendingCount);

  const listFolders = useMemo(
    () => folders.filter((f) => f.listType === activeListType),
    [folders, activeListType]
  );
  const activeFolderId =
    activeListType === 'refund' ? activeRefundFolderId : activeNormalFolderId;
  const activeFolder = useMemo(
    () => listFolders.find((f) => f.id === activeFolderId) ?? null,
    [listFolders, activeFolderId]
  );

  const [folderModalMode, setFolderModalMode] = useState<'create' | 'manage' | null>(null);
  const [managedFolder, setManagedFolder] = useState<FolderRecord | null>(null);
  const [organizeTarget, setOrganizeTarget] = useState<ParcelRecord | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const fabScale = useRef(new Animated.Value(1)).current;

  // Focus-gated subscription: zero table re-renders while scanning on camera tab
  const lastParcelsRef = useRef<ParcelRecord[]>(useScannerStore.getState().parcels);
  const [, bumpParcels] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!isFocused) return;
    if (useScannerStore.getState().parcels !== lastParcelsRef.current) {
      bumpParcels();
    }
    return useScannerStore.subscribe((state, prev) => {
      if (state.parcels !== prev.parcels) {
        bumpParcels();
      }
    });
  }, [isFocused]);

  const parcels = isFocused ? useScannerStore.getState().parcels : lastParcelsRef.current;
  lastParcelsRef.current = parcels;

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [justCopied, setJustCopied] = useState(false);

  const listRef = useRef<FlatList<TableListItem>>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemLayoutsRef = useRef<ItemLayoutEntry[]>([]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const prevListTypeRef = useRef(activeListType);
  const isSwitchingList = prevListTypeRef.current !== activeListType;
  const effectiveCourier: CourierCode | 'ALL' = isSwitchingList ? 'ALL' : selectedCourier;
  const effectiveDate = isSwitchingList ? 'ALL' : selectedDate;
  const effectiveSearch = isSwitchingList ? '' : deferredSearch;
  const hasActiveFilter =
    effectiveCourier !== 'ALL' || effectiveDate !== 'ALL' || effectiveSearch.trim().length > 0;

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  useEffect(() => {
    if (!selectionMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      exitSelectionMode();
      return true;
    });
    return () => sub.remove();
  }, [selectionMode, exitSelectionMode]);

  useEffect(() => {
    if (prevListTypeRef.current !== activeListType) {
      prevListTypeRef.current = activeListType;
      setSelectedCourier('ALL');
      setSelectedDate('ALL');
      setSearch('');
      setSearchOpen(false);
      exitSelectionMode();
      setExpandedRowIds({});
    }
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeListType, exitSelectionMode]);

  useEffect(() => {
    exitSelectionMode();
    setExpandedRowIds({});
  }, [activeFolderId, exitSelectionMode]);

  // Single-pass extraction using cached display metadata (zero per-row Date parsing)
  const { listTotalCount, listParcels, availableDates } = useMemo(() => {
    const list: ParcelRecord[] = [];
    const dateSet = new Set<string>();
    let totalInList = 0;
    for (const p of parcels) {
      if ((p.listType ?? 'normal') !== activeListType) continue;
      totalInList += 1;
      if (activeFolder && p.folderId !== activeFolder.id) continue;
      list.push(p);
      dateSet.add(getParcelDisplayMeta(p).dateKey);
    }
    // parcels are maintained DESC by scanned_at; keep order if unsorted edge case occurs
    const dates = Array.from(dateSet);
    for (let i = 1; i < dates.length; i += 1) {
      if (dates[i] > dates[i - 1]) {
        dates.sort((a, b) => b.localeCompare(a));
        break;
      }
    }
    return { listTotalCount: totalInList, listParcels: list, availableDates: dates };
  }, [parcels, activeListType, activeFolder]);

  useEffect(() => {
    if (selectedDate !== 'ALL' && !availableDates.includes(selectedDate)) {
      setSelectedDate('ALL');
    }
  }, [availableDates, selectedDate]);

  const isRefundList = activeListType === 'refund';

  // Single linear pass for courier counts, filtered list, expandable date headers, and layouts
  const { dateScopedTotal, courierCounts, filteredParcels, flatItems, itemLayouts } = useMemo(() => {
    const counts = new Map<CourierCode, number>();
    const filtered: ParcelRecord[] = [];
    const groups = new Map<string, ParcelRecord[]>();
    const q = effectiveSearch.trim().toLowerCase();
    let scopedTotal = 0;

    for (const p of listParcels) {
      const meta = getParcelDisplayMeta(p);
      if (effectiveDate !== 'ALL' && meta.dateKey !== effectiveDate) continue;

      scopedTotal += 1;
      counts.set(p.courier, (counts.get(p.courier) ?? 0) + 1);

      if (effectiveCourier !== 'ALL' && p.courier !== effectiveCourier) continue;
      if (
        q &&
        !meta.trackingLower.includes(q) &&
        !meta.courierLower.includes(q) &&
        !meta.folderLower.includes(q) &&
        !meta.skuLower.includes(q)
      ) {
        continue;
      }

      filtered.push(p);
      let bucket = groups.get(meta.dateKey);
      if (!bucket) {
        bucket = [];
        groups.set(meta.dateKey, bucket);
      }
      bucket.push(p);
    }

    const items: TableListItem[] = [];
    const layouts: ItemLayoutEntry[] = [];
    const forceExpand = q.length > 0 || effectiveDate !== 'ALL';
    let offset = 0;
    let dateIndex = 0;

    for (const [dateKey, bucket] of groups.entries()) {
      const dateHeading = formatDateHeading(dateKey);
      const expandKey = `${activeListType}:${dateKey}`;
      const isExpanded = forceExpand
        ? true
        : expandKey in expandedDates
        ? expandedDates[expandKey]
        : dateIndex === 0;

      const heading = activeFolder
        ? `📁 ${activeFolder.name} · ${dateHeading}`
        : isRefundList
        ? `Refund/Cancel · ${dateHeading}`
        : dateHeading;

      items.push({
        kind: 'header',
        id: `hdr-${activeListType}-${activeFolder?.id ?? 'all'}-${dateKey}`,
        dateKey,
        heading,
        count: bucket.length,
        expanded: isExpanded,
        isRefundList,
      });
      layouts.push({ length: HEADER_HEIGHT, offset });
      offset += HEADER_HEIGHT;

      if (isExpanded) {
        let idx = 1;
        for (const parcel of bucket) {
          items.push({
            kind: 'row',
            id: parcel.id,
            rowNumber: idx,
            parcel,
            timeHms: getParcelDisplayMeta(parcel).timeHms,
            hasImage: Boolean(parcel.localImageUri),
          });
          layouts.push({ length: ROW_HEIGHT, offset });
          offset += ROW_HEIGHT;
          idx += 1;
        }
      }

      dateIndex += 1;
    }

    return {
      dateScopedTotal: scopedTotal,
      courierCounts: counts,
      filteredParcels: filtered,
      flatItems: items,
      itemLayouts: layouts,
    };
  }, [
    listParcels,
    effectiveDate,
    effectiveCourier,
    effectiveSearch,
    activeListType,
    activeFolder,
    isRefundList,
    expandedDates,
  ]);

  itemLayoutsRef.current = itemLayouts;

  const getItemLayout = useCallback(
    (_data: ArrayLike<TableListItem> | null | undefined, index: number) => {
      const entry = itemLayoutsRef.current[index];
      if (entry) {
        return { length: entry.length, offset: entry.offset, index };
      }
      return { length: ROW_HEIGHT, offset: index * ROW_HEIGHT, index };
    },
    []
  );

  const keyExtractor = useCallback((item: TableListItem) => item.id, []);

  const hasAnyExpandedRow = useMemo(
    () => Object.values(expandedRowIds).some(Boolean),
    [expandedRowIds]
  );

  // Prune any selectedIds no longer in filteredParcels
  useEffect(() => {
    if (!selectionMode) return;
    const valid = new Set(filteredParcels.map((p) => p.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      if (next.size === 0) {
        setSelectionMode(false);
      }
      return changed ? next : prev;
    });
  }, [filteredParcels, selectionMode]);

  const handlePressRow = useCallback(
    (id: string) => {
      if (selectionMode) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) {
            next.delete(id);
          } else {
            next.add(id);
          }
          if (next.size === 0) {
            setSelectionMode(false);
          }
          return next;
        });
        return;
      }
      setExpandedRowIds((prev) => ({ ...prev, [id]: !prev[id] }));
    },
    [selectionMode]
  );

  const handleLongPressRow = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setExpandedRowIds({});
    setSelectionMode(true);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    const allIds = filteredParcels.map((p) => p.id);
    if (allIds.length === 0) return;
    setSelectedIds((prev) => {
      if (prev.size === allIds.length) {
        return new Set();
      }
      return new Set(allIds);
    });
  }, [filteredParcels]);

  const handleCopySelected = useCallback(async () => {
    const chosen = filteredParcels.filter((p) => selectedIds.has(p.id));
    if (chosen.length === 0) return;
    await Clipboard.setStringAsync(chosen.map((p) => p.trackingNumber).join('\n'));
    useNotificationStore.getState().notify({
      type: 'info',
      title: `Copied ${chosen.length} selected`,
      subtitle: 'Tracking codes copied to clipboard',
      badge: 'COPY',
    });
  }, [filteredParcels, selectedIds]);

  const handleDeleteSelected = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    Alert.alert(
      'Delete Selected Items',
      `Permanently delete ${ids.length} selected item${ids.length === 1 ? '' : 's'} and any attached local photos?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void removeParcelsBulk(ids).then(() => {
              exitSelectionMode();
            });
          },
        },
      ]
    );
  }, [selectedIds, removeParcelsBulk, exitSelectionMode]);

  const handleDeleteSingle = useCallback(
    (parcel: ParcelRecord) => {
      Alert.alert(
        'Delete Item',
        `Permanently remove ${parcel.trackingNumber}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void removeParcel(parcel.id).then(() => {
                setExpandedRowIds((prev) => {
                  const next = { ...prev };
                  delete next[parcel.id];
                  return next;
                });
              });
            },
          },
        ]
      );
    },
    [removeParcel]
  );

  const handleSaveSku = useCallback(
    async (id: string, sku: string) => {
      await updateParcelSku(id, sku);
    },
    [updateParcelSku]
  );

  const handleOpenOrganize = useCallback((parcel: ParcelRecord) => {
    setOrganizeTarget(parcel);
  }, []);

  const handleToggleDate = useCallback(
    (dateKey: string, currentlyExpanded: boolean) => {
      setExpandedDates((prev) => ({
        ...prev,
        [`${activeListType}:${dateKey}`]: !currentlyExpanded,
      }));
    },
    [activeListType]
  );

  const handleOpenDetails = useCallback(
    (id: string) => {
      router.push({ pathname: '/parcel/[id]', params: { id } });
    },
    [router]
  );

  const handlePhotoPress = useCallback(
    (id: string, hasImage: boolean) => {
      if (hasImage) {
        router.push({ pathname: '/viewer/[id]', params: { id } });
      } else {
        router.push({ pathname: '/(tabs)/scanner', params: { captureForId: id } });
      }
    },
    [router]
  );

  const handleCopySingle = useCallback(async (trackingNumber: string) => {
    await Clipboard.setStringAsync(trackingNumber);
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Copied',
      subtitle: trackingNumber,
      badge: 'COPY',
    });
  }, []);

  const handleCopyCourierList = useCallback(async () => {
    if ((effectiveCourier === 'ALL' && !activeFolder) || filteredParcels.length === 0) return;
    const text = filteredParcels.map((p) => p.trackingNumber).join('\n');
    await Clipboard.setStringAsync(text);
    setJustCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setJustCopied(false);
      copyTimerRef.current = null;
    }, 1800);
    const scopeLabel = activeFolder
      ? effectiveCourier !== 'ALL'
        ? `${activeFolder.name} · ${effectiveCourier}`
        : activeFolder.name
      : `${effectiveCourier}${activeListType === 'refund' ? ' · Refund/Cancel' : ''}`;
    useNotificationStore.getState().notify({
      type: 'info',
      title: `Copied ${filteredParcels.length} code${filteredParcels.length === 1 ? '' : 's'}`,
      subtitle: scopeLabel,
      badge: 'COPY',
    });
  }, [effectiveCourier, activeFolder, filteredParcels, activeListType]);

  const handleResetFilters = useCallback(() => {
    setSelectedCourier('ALL');
    setSelectedDate('ALL');
    setSearch('');
    setSearchOpen(false);
  }, []);

  const handleToggleSearch = () => {
    if (searchOpen || search.length > 0) {
      setSearch('');
      setSearchOpen(false);
    } else {
      setSearchOpen(true);
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: TableListItem }) => {
      if (item.kind === 'header') {
        return (
          <DateSectionHeader
            dateKey={item.dateKey}
            heading={item.heading}
            count={item.count}
            expanded={item.expanded}
            isRefundList={item.isRefundList}
            onToggleDate={handleToggleDate}
          />
        );
      }
      return (
        <ParcelTableRow
          rowNumber={item.rowNumber}
          parcel={item.parcel}
          timeHms={item.timeHms}
          hasImage={item.hasImage}
          selectionMode={selectionMode}
          isSelected={selectedIds.has(item.parcel.id)}
          isExpanded={Boolean(expandedRowIds[item.parcel.id])}
          onPressRow={handlePressRow}
          onLongPressRow={handleLongPressRow}
          onPhotoPress={handlePhotoPress}
          onSaveSku={handleSaveSku}
          onOpenOrganize={handleOpenOrganize}
          onOpenDetails={handleOpenDetails}
          onCopySingle={handleCopySingle}
          onDeleteSingle={handleDeleteSingle}
        />
      );
    },
    [
      handleToggleDate,
      selectionMode,
      selectedIds,
      expandedRowIds,
      handlePressRow,
      handleLongPressRow,
      handlePhotoPress,
      handleSaveSku,
      handleOpenOrganize,
      handleOpenDetails,
      handleCopySingle,
      handleDeleteSingle,
    ]
  );

  const showPendingDot = isSupabaseConfigured && pendingCount > 0;
  const selectedCourierBrand =
    effectiveCourier !== 'ALL' ? COURIER_COLORS[effectiveCourier] : null;
  const canCopyFiltered = effectiveCourier !== 'ALL' || activeFolder !== null;
  const copyButtonBg =
    filteredParcels.length === 0
      ? '#E2E8F0'
      : justCopied
      ? '#10B981'
      : selectedCourierBrand
      ? selectedCourierBrand.bg
      : isRefundList
      ? '#EF4444'
      : '#0F172A';
  const copyButtonTextColor =
    filteredParcels.length === 0
      ? '#475569'
      : justCopied
      ? '#002113'
      : selectedCourierBrand
      ? selectedCourierBrand.text
      : '#FFFFFF';
  const copyButtonIconColor =
    filteredParcels.length === 0
      ? '#64748B'
      : justCopied
      ? '#002113'
      : selectedCourierBrand
      ? selectedCourierBrand.text
      : '#FFFFFF';
  const headerCountLabel = hasActiveFilter
    ? `${filteredParcels.length}/${listParcels.length}`
    : String(listParcels.length);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      {/* Header & Brand-Colored Filter Buttons */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-2.5 pt-1.5 pb-2 gap-1.5">
        <View className="flex-row items-center justify-between gap-2">
          {/* Active Table Title (switched from bottom 3-button Dynamic Island nav) */}
          <View className="flex-1 min-w-0 flex-row items-center gap-1.5">
            <Text
              numberOfLines={1}
              className={`font-bold text-base ${
                isRefundList ? 'text-duplicate' : 'text-light-on-surface'
              }`}
            >
              {isRefundList ? 'Refund/Cancel' : 'Scans'}
            </Text>
            <View
              style={[
                styles.headerCountBadge,
                isRefundList ? styles.headerCountBadgeRefund : styles.headerCountBadgeNormal,
              ]}
            >
              <Text
                allowFontScaling={false}
                style={[
                  styles.headerCountText,
                  isRefundList ? styles.headerCountTextRefund : styles.headerCountTextNormal,
                ]}
              >
                {headerCountLabel}
              </Text>
            </View>
          </View>

          {/* Right Actions: Per-Courier or Folder Copy, Search, Settings, CSV */}
          <View className="flex-row items-center gap-1.5 shrink-0">
            {canCopyFiltered ? (
              <Pressable
                onPress={() => void handleCopyCourierList()}
                disabled={filteredParcels.length === 0}
                accessibilityLabel={
                  activeFolder && effectiveCourier === 'ALL'
                    ? `Copy ${activeFolder.name} tracking codes`
                    : `Copy ${effectiveCourier} tracking codes`
                }
                style={{ backgroundColor: copyButtonBg }}
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full active:opacity-85"
              >
                <MaterialIcons
                  name={justCopied ? 'check' : 'content-copy'}
                  size={14}
                  color={copyButtonIconColor}
                />
                <Text
                  style={{ color: copyButtonTextColor }}
                  className="font-medium text-xs"
                >
                  {justCopied ? 'Copied!' : `Copy (${filteredParcels.length})`}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={handleToggleSearch}
              accessibilityLabel={searchOpen || search ? 'Close search' : 'Search tracking codes'}
              hitSlop={4}
              className="w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant items-center justify-center"
            >
              <MaterialIcons
                name={searchOpen || search ? 'close' : 'search'}
                size={18}
                color="#475569"
              />
            </Pressable>

            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityLabel="Settings"
              hitSlop={4}
              className="w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant items-center justify-center relative"
            >
              <MaterialIcons name="settings" size={18} color="#475569" />
              {showPendingDot ? <View style={styles.pendingDot} /> : null}
            </Pressable>

            <Pressable
              onPress={() => router.push('/export')}
              accessibilityLabel="Export CSV"
              className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-light-primary active:opacity-90"
            >
              <MaterialIcons name="download" size={14} color="#FFFFFF" />
              <Text className="font-medium text-xs text-light-on-primary">CSV</Text>
            </Pressable>
          </View>
        </View>

        {/* Sticky Top Folder Navigation (placed BEFORE filters & items, uncluttered) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
          <View className="flex-row items-center gap-1.5 px-1">
            <Pressable
              onPress={() => setActiveFolder(activeListType, null)}
              style={{
                backgroundColor: activeFolder === null ? '#0F172A' : '#F1F5F9',
                borderColor: activeFolder === null ? '#0F172A' : '#CBD5E1',
                borderWidth: 1,
              }}
              className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full active:opacity-85"
            >
              <Text
                style={{ color: activeFolder === null ? '#FFFFFF' : '#334155' }}
                className="font-semibold text-[12px] leading-[15px]"
              >
                {listTotalCount > 0 ? `All ${listTotalCount}` : 'All'}
              </Text>
            </Pressable>

            {listFolders.map((folder) => {
              const isSelected = activeFolder?.id === folder.id;
              const count = folderCounts[folder.id] ?? 0;
              return (
                <Pressable
                  key={folder.id}
                  onPress={() => setActiveFolder(activeListType, folder.id)}
                  onLongPress={() => {
                    setManagedFolder(folder);
                    setFolderModalMode('manage');
                  }}
                  style={{
                    backgroundColor: isSelected
                      ? isRefundList
                        ? '#B91C1C'
                        : '#047857'
                      : isRefundList
                      ? '#FEF2F2'
                      : '#ECFDF5',
                    borderColor: isSelected
                      ? isRefundList
                        ? '#B91C1C'
                        : '#047857'
                      : isRefundList
                      ? '#FECACA'
                      : '#A7F3D0',
                    borderWidth: 1,
                  }}
                  className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full active:opacity-85"
                >
                  <MaterialIcons
                    name={isSelected ? 'folder-open' : 'folder'}
                    size={13}
                    color={isSelected ? '#FFFFFF' : isRefundList ? '#B91C1C' : '#047857'}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: isSelected
                        ? '#FFFFFF'
                        : isRefundList
                        ? '#991B1B'
                        : '#065F46',
                    }}
                    className="font-semibold text-[12px] leading-[15px]"
                  >
                    {count > 0 ? `${folder.name} ${count}` : folder.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        {/* Active Folder Action Bar */}
        {activeFolder ? (
          <View
            style={{
              backgroundColor: isRefundList ? '#FEF2F2' : '#ECFDF5',
              borderColor: isRefundList ? '#FECACA' : '#A7F3D0',
            }}
            className="flex-row items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
          >
            <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
              <MaterialIcons
                name="folder-open"
                size={15}
                color={isRefundList ? '#B91C1C' : '#047857'}
              />
              <Text
                numberOfLines={1}
                style={{ color: isRefundList ? '#991B1B' : '#065F46' }}
                className="font-semibold text-xs flex-1"
              >
                {activeFolder.name}
              </Text>
              <View
                style={{
                  backgroundColor: activeFolder.anyCourier
                    ? isRefundList
                      ? '#EF4444'
                      : '#10B981'
                    : '#CBD5E1',
                }}
                className="px-2 py-0.5 rounded-full"
              >
                <Text
                  style={{
                    color: activeFolder.anyCourier
                      ? isRefundList
                        ? '#FFFFFF'
                        : '#002113'
                      : '#334155',
                  }}
                  className="font-semibold text-[10px]"
                >
                  {activeFolder.anyCourier ? 'Any Courier' : 'Courier Lock'}
                </Text>
              </View>
            </View>
            <View className="flex-row items-center gap-1.5 shrink-0">
              <Pressable
                onPress={() => router.push('/(tabs)/scanner')}
                style={{
                  backgroundColor: isRefundList ? '#EF4444' : '#10B981',
                }}
                className="flex-row items-center gap-1 px-2.5 py-1 rounded-full active:opacity-85"
              >
                <MaterialIcons
                  name="qr-code-scanner"
                  size={13}
                  color={isRefundList ? '#FFFFFF' : '#002113'}
                />
                <Text
                  style={{ color: isRefundList ? '#FFFFFF' : '#002113' }}
                  className="font-semibold text-[11px]"
                >
                  Scan
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setManagedFolder(activeFolder);
                  setFolderModalMode('manage');
                }}
                hitSlop={6}
                accessibilityLabel={`Manage folder ${activeFolder.name}`}
                className="w-7 h-7 rounded-full bg-white/80 border border-slate-300 items-center justify-center"
              >
                <MaterialIcons name="edit" size={14} color="#334155" />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Collapsible Search Input */}
        {searchOpen || search.length > 0 ? (
          <View className="flex-row items-center bg-light-surface-container-low border border-light-outline-variant rounded-md px-2.5">
            <MaterialIcons name="search" size={16} color="#64748B" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search tracking code or SKU..."
              placeholderTextColor="#64748B"
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus={searchOpen && search.length === 0}
              className="flex-1 py-1.5 pl-1.5 text-sm text-light-on-surface font-mono"
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <MaterialIcons name="close" size={16} color="#64748B" />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Date Filter Chips (only when more than 1 date exists) */}
        {availableDates.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
            <View className="flex-row items-center gap-1.5 px-1">
              <Pressable
                onPress={() => setSelectedDate('ALL')}
                className={`px-3 py-1.5 rounded-full ${
                  effectiveDate === 'ALL'
                    ? 'bg-emerald'
                    : 'bg-light-surface-container-low border border-light-outline-variant'
                }`}
              >
                <Text
                  className={`font-medium text-[13px] leading-[16px] ${
                    effectiveDate === 'ALL' ? 'text-on-emerald' : 'text-light-on-surface'
                  }`}
                >
                  All dates
                </Text>
              </Pressable>
              {availableDates.map((dateKey) => {
                const active = effectiveDate === dateKey;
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
                      className={`font-mono text-[13px] leading-[16px] ${
                        active ? 'text-on-emerald' : 'text-light-on-surface'
                      }`}
                    >
                      {dateKey}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        ) : null}

        {/* PH Courier Filter Chips (designated real company brand colors) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
          <View className="flex-row items-center gap-1.5 px-1">
            {FILTER_COURIERS.map((courier) => {
              const active = effectiveCourier === courier;
              if (courier === 'ALL') {
                return (
                  <Pressable
                    key={courier}
                    onPress={() => setSelectedCourier(courier)}
                    style={{
                      backgroundColor: active ? '#1E293B' : '#F1F5F9',
                      borderColor: active ? '#1E293B' : '#CBD5E1',
                      borderWidth: 1,
                    }}
                    className="px-3 py-1.5 rounded-full"
                  >
                    <Text
                      style={{ color: active ? '#FFFFFF' : '#0F172A' }}
                      className="font-medium text-[13px] leading-[16px]"
                    >
                      {dateScopedTotal > 0 ? `All ${dateScopedTotal}` : 'All'}
                    </Text>
                  </Pressable>
                );
              }

              const count = courierCounts.get(courier) ?? 0;
              const brand = COURIER_COLORS[courier];
              return (
                <Pressable
                  key={courier}
                  onPress={() => setSelectedCourier(courier)}
                  style={{
                    backgroundColor: active ? brand.bg : brand.tintBg,
                    borderColor: active ? brand.bg : brand.tintBorder,
                    borderWidth: 1,
                  }}
                  className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full active:opacity-85"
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
                    className="font-medium text-[13px] leading-[16px]"
                  >
                    {count > 0 ? `${courier} ${count}` : courier}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Hold-to-Select Bulk Action Bar */}
      {selectionMode ? (
        <View style={styles.bulkBar}>
          <View style={styles.bulkLeft}>
            <Pressable
              onPress={exitSelectionMode}
              hitSlop={8}
              accessibilityLabel="Cancel selection"
              style={styles.bulkIconBtn}
            >
              <MaterialIcons name="close" size={16} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.bulkCountText}>
              {selectedIds.size} selected
            </Text>
          </View>
          <View style={styles.bulkActions}>
            <Pressable
              onPress={handleToggleSelectAll}
              style={styles.bulkPillBtn}
            >
              <Text style={styles.bulkPillText}>
                {selectedIds.size === filteredParcels.length && filteredParcels.length > 0
                  ? 'Clear'
                  : 'All'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleCopySelected()}
              disabled={selectedIds.size === 0}
              style={[styles.bulkPillBtn, selectedIds.size === 0 && styles.bulkDisabled]}
            >
              <MaterialIcons name="content-copy" size={13} color="#FFFFFF" />
              <Text style={styles.bulkPillText}>Copy</Text>
            </Pressable>
            <Pressable
              onPress={handleDeleteSelected}
              disabled={selectedIds.size === 0}
              style={[
                styles.bulkPillBtn,
                styles.bulkDeleteBtn,
                selectedIds.size === 0 && styles.bulkDisabled,
              ]}
            >
              <MaterialIcons name="delete" size={13} color="#FFFFFF" />
              <Text style={styles.bulkPillText}>Delete</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Compact Table Column Header: # | IMG | TRACKING | SKU | COURIER | TIME */}
      <View style={styles.tableHeader}>
        <Text allowFontScaling={false} style={[styles.colHeaderText, styles.colHeaderNum]}>
          {selectionMode ? '✓' : '#'}
        </Text>
        <Text allowFontScaling={false} style={[styles.colHeaderText, styles.colHeaderImg]}>
          IMG
        </Text>
        <Text allowFontScaling={false} style={[styles.colHeaderText, styles.colHeaderCode]}>
          TRACKING
        </Text>
        <Text allowFontScaling={false} style={[styles.colHeaderText, styles.colHeaderSku]}>
          SKU
        </Text>
        <Text allowFontScaling={false} style={[styles.colHeaderText, styles.colHeaderCourier]}>
          COURIER
        </Text>
        <Text allowFontScaling={false} style={[styles.colHeaderText, styles.colHeaderTime]}>
          TIME
        </Text>
      </View>

      {/* High-Speed Flattened Virtualized Table with Expandable Dates & Rows */}
      <FlatList
        ref={listRef}
        data={flatItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        getItemLayout={hasAnyExpandedRow ? undefined : getItemLayout}
        initialNumToRender={34}
        maxToRenderPerBatch={18}
        updateCellsBatchingPeriod={25}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews={Platform.OS === 'android' && !hasAnyExpandedRow}
        contentContainerStyle={
          flatItems.length === 0 ? styles.emptyContainer : styles.listContent
        }
        ListEmptyComponent={
          listParcels.length > 0 && hasActiveFilter ? (
            <View className="flex-1 items-center justify-center px-6 py-14 gap-3">
              <View className="w-12 h-12 rounded-full items-center justify-center border bg-light-surface-container-low border-light-outline-variant">
                <MaterialIcons name="filter-list-off" size={24} color="#64748B" />
              </View>
              <Text className="font-medium text-sm text-light-on-surface">
                No matching scans
              </Text>
              <Pressable
                onPress={handleResetFilters}
                className="flex-row items-center gap-1.5 px-4 py-2 rounded-full bg-light-secondary active:opacity-90"
              >
                <MaterialIcons name="refresh" size={16} color="#FFFFFF" />
                <Text className="font-medium text-xs text-light-on-secondary">
                  Reset filters
                </Text>
              </Pressable>
            </View>
          ) : (
            <View className="flex-1 items-center justify-center px-6 py-14 gap-3">
              <View
                className={`w-12 h-12 rounded-full items-center justify-center border ${
                  isRefundList
                    ? 'bg-duplicate-tint border-duplicate/30'
                    : 'bg-light-surface-container-low border-light-outline-variant'
                }`}
              >
                <MaterialIcons
                  name={isRefundList ? 'assignment-return' : 'qr-code-scanner'}
                  size={24}
                  color={isRefundList ? '#DC2626' : '#64748B'}
                />
              </View>
              <Text className="font-medium text-sm text-light-on-surface text-center">
                {activeFolder
                  ? `Folder "${activeFolder.name}" is empty`
                  : isRefundList
                  ? 'No refund/cancel scans yet'
                  : 'No scans yet'}
              </Text>
              <Pressable
                onPress={() => router.push('/(tabs)/scanner')}
                className={`flex-row items-center gap-1.5 px-4 py-2 rounded-full active:opacity-90 ${
                  isRefundList ? 'bg-duplicate' : 'bg-emerald'
                }`}
              >
                <MaterialIcons
                  name="qr-code-scanner"
                  size={16}
                  color={isRefundList ? '#FFFFFF' : '#002113'}
                />
                <Text
                  className={`font-medium text-xs ${
                    isRefundList ? 'text-white' : 'text-on-emerald'
                  }`}
                >
                  {activeFolder ? 'Start Rapid Scanning' : 'Open Scanner'}
                </Text>
              </Pressable>
            </View>
          )
        }
      />

      {/* Floating Circular (+) Button for Creating New Folders */}
      {!selectionMode ? (
        <Animated.View
          style={[
            styles.fabWrap,
            {
              bottom: Math.max(insets.bottom, 12) + 74,
              transform: [{ scale: fabScale }],
            },
          ]}
        >
          <Pressable
            onPress={() => {
              setManagedFolder(null);
              setFolderModalMode('create');
            }}
            onPressIn={() => {
              Animated.spring(fabScale, {
                toValue: 0.9,
                stiffness: 420,
                damping: 20,
                useNativeDriver: true,
              }).start();
            }}
            onPressOut={() => {
              Animated.spring(fabScale, {
                toValue: 1,
                stiffness: 340,
                damping: 18,
                useNativeDriver: true,
              }).start();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Create new ${isRefundList ? 'Refund/Cancel' : 'Scans'} folder`}
            style={[
              styles.fabButton,
              {
                backgroundColor: isRefundList ? '#EF4444' : '#10B981',
              },
            ]}
          >
            <MaterialIcons
              name="add"
              size={28}
              color={isRefundList ? '#FFFFFF' : '#002113'}
            />
          </Pressable>
        </Animated.View>
      ) : null}

      <FolderModal
        visible={folderModalMode !== null}
        mode={folderModalMode ?? 'create'}
        listType={activeListType}
        folder={managedFolder}
        folderCounts={folderCounts}
        onClose={() => {
          setFolderModalMode(null);
          setManagedFolder(null);
        }}
        onCreate={async (name, anyCourier) => {
          return createFolder(name, activeListType, { anyCourier, setActive: true });
        }}
        onCreateAndScan={async (name, anyCourier) => {
          const created = await createFolder(name, activeListType, {
            anyCourier,
            setActive: true,
          });
          router.push('/(tabs)/scanner');
          return created;
        }}
        onRename={renameFolder}
        onToggleAnyCourier={toggleFolderAnyCourier}
        onDelete={deleteFolder}
      />

      <FolderPickerPopup
        visible={organizeTarget !== null}
        title="Organize to Folder"
        subtitle={organizeTarget?.trackingNumber}
        listType={(organizeTarget?.listType ?? activeListType)}
        folders={folders.filter(
          (f) => f.listType === (organizeTarget?.listType ?? activeListType)
        )}
        selectedFolderId={organizeTarget?.folderId ?? null}
        folderCounts={folderCounts}
        onClose={() => setOrganizeTarget(null)}
        onSelect={async (folderId) => {
          if (organizeTarget) {
            await assignParcelFolder(organizeTarget.id, folderId);
          }
        }}
        onCreateFolder={async (name, anyCourier) => {
          return createFolder(name, organizeTarget?.listType ?? activeListType, {
            anyCourier,
            setActive: false,
          });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerCountBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    flexShrink: 0,
  },
  headerCountBadgeNormal: {
    backgroundColor: '#ECFDF5',
  },
  headerCountBadgeRefund: {
    backgroundColor: '#EF4444',
  },
  headerCountText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    lineHeight: 16,
  },
  headerCountTextNormal: {
    color: '#065F46',
  },
  headerCountTextRefund: {
    color: '#FFFFFF',
  },
  pendingDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#F59E0B',
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  colHeaderText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 9,
    letterSpacing: 0.4,
    color: '#475569',
  },
  colHeaderNum: {
    width: 26,
    textAlign: 'center',
  },
  colHeaderImg: {
    width: 22,
    textAlign: 'center',
  },
  colHeaderCode: {
    flex: 1,
    paddingLeft: 4,
  },
  colHeaderSku: {
    width: 60,
    paddingHorizontal: 3,
  },
  colHeaderCourier: {
    width: 66,
    textAlign: 'center',
  },
  colHeaderTime: {
    width: 50,
    textAlign: 'right',
  },
  listContent: {
    paddingBottom: 152,
  },
  emptyContainer: {
    paddingBottom: 152,
    flexGrow: 1,
  },
  bulkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  bulkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bulkIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkCountText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#FFFFFF',
  },
  bulkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bulkPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  bulkDeleteBtn: {
    backgroundColor: '#DC2626',
  },
  bulkDisabled: {
    opacity: 0.45,
  },
  bulkPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: '#FFFFFF',
  },
  sectionHeader: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  sectionHeaderNormal: {
    backgroundColor: '#E2E8F0',
  },
  sectionHeaderRefund: {
    backgroundColor: '#FEF2F2',
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  sectionHeaderTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    lineHeight: 14,
    flex: 1,
  },
  sectionCountBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sectionCountBadgeNormal: {
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  sectionCountBadgeRefund: {
    backgroundColor: '#FEE2E2',
  },
  sectionHeaderCount: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 10.5,
    lineHeight: 13,
  },
  sectionHeaderTextNormal: {
    color: '#0F172A',
  },
  sectionHeaderCountNormal: {
    color: '#334155',
  },
  sectionHeaderTextRefund: {
    color: '#991B1B',
  },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 8,
  },
  rowSelected: {
    backgroundColor: '#ECFDF5',
  },
  rowExpanded: {
    backgroundColor: '#F8FAFC',
  },
  checkboxCol: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: {
    width: 26,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 9.5,
    lineHeight: 12,
    color: '#64748B',
    textAlign: 'center',
  },
  imgCol: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoBtn: {
    width: 17,
    height: 17,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  photoBtnSaved: {
    backgroundColor: '#ECFDF5',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  photoBtnEmpty: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  codeCol: {
    flex: 1,
    minWidth: 0,
    paddingLeft: 4,
    paddingRight: 3,
    justifyContent: 'center',
  },
  skuCol: {
    width: 60,
    paddingHorizontal: 3,
    justifyContent: 'center',
  },
  skuText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 9,
    lineHeight: 11,
    color: '#0F172A',
  },
  skuEmptyText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 9,
    lineHeight: 11,
    color: '#94A3B8',
  },
  trackingText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 9.8,
    lineHeight: 12,
    color: '#0F172A',
  },
  courierCol: {
    width: 66,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  courierBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    maxWidth: '100%',
  },
  courierText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 8.5,
    lineHeight: 10.5,
  },
  timeCol: {
    width: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
  },
  timeText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 9,
    lineHeight: 11,
    color: '#475569',
  },
  syncDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  expandedCard: {
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  expandedMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  expandedMetaLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  expandedCode: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    color: '#0F172A',
  },
  expandedSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10.5,
    color: '#475569',
  },
  expandedStatusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
  },
  expandedStatusText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 9.5,
    color: '#334155',
  },
  skuEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  skuEditLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    color: '#475569',
    width: 26,
  },
  skuInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11.5,
    color: '#0F172A',
  },
  skuSaveBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  skuSaveBtnActive: {
    backgroundColor: '#10B981',
  },
  skuSaveBtnIdle: {
    backgroundColor: '#E2E8F0',
  },
  skuSaveText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
  },
  skuSaveTextActive: {
    color: '#002113',
  },
  skuSaveTextIdle: {
    color: '#475569',
  },
  expandedActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  expandedActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  expandedActionDelete: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
  },
  expandedActionText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    color: '#334155',
  },
  fabWrap: {
    position: 'absolute',
    right: 16,
    zIndex: 45,
  },
  fabButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 10,
  },
});
