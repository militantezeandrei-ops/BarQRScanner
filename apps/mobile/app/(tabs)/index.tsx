import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  FlatList,
  GestureResponderEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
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
  computeFolderTreeStats,
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  FolderRecord,
  formatDateFolder,
  formatDateHeading,
  formatTime12h,
  getChildFolders,
  getDescendantFolderIds,
  getFolderBreadcrumb,
  getFolderPathString,
  ParcelListType,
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
import {
  classifySheetUrl,
  DEFAULT_SHEET_SYNC_CONFIG,
  inspectSheetTarget,
  loadSheetSyncConfig,
  resolveSheetTarget,
  setFolderSheetTarget,
  SheetSyncConfig,
  SheetTargetConfig,
  syncParcelsToSheet,
} from '../../src/lib/sheetSync';
import { FolderModal } from '../../src/components/FolderModal';
import { FolderPickerPopup } from '../../src/components/FolderPickerPopup';
import {
  RootFolderSummary,
  RootHomeView,
} from '../../src/components/RootHomeView';

const EMPTY_PARCELS: ParcelRecord[] = [];
const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', ...COURIERS];
const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const HEADER_HEIGHT = 28;
const COL_HEADER_HEIGHT = 20;
const EXPANDED_HEADER_HEIGHT = HEADER_HEIGHT + COL_HEADER_HEIGHT;
const ROW_HEIGHT = 22;

const COURIER_SHORT_LABELS: Record<CourierCode, string> = {
  'LEX/Lazada': 'LEX',
  'SPX/Shopee': 'SPX',
  'Flash Express': 'Flash',
  'J&T Express': 'J&T',
  XDE: 'XDE',
  'YTO Express': 'YTO',
  'J&T Cargo': 'Cargo',
  'Ninja Van': 'Ninja',
  'Drop Off': 'Drop',
};

function formatTodayLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey.toUpperCase();
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return dateKey.toUpperCase();
  return `${MONTH_SHORT[monthIdx]} ${day}`;
}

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
  item?: TableListItem;
}

function syncDotColor(status: SyncStatus): string {
  if (!isSupabaseConfigured) return '#94A3B8';
  switch (status) {
    case 'synced':
      return '#10B981';
    case 'failed':
      return '#EF4444';
    default:
      return '#F59E0B';
  }
}

const FolderListRow = React.memo(function FolderListRow({
  folder,
  subfolderCount,
  totalCount,
  isRefundList,
  onOpen,
  onManage,
}: {
  folder: FolderRecord;
  subfolderCount: number;
  totalCount: number;
  isRefundList: boolean;
  onOpen: (folderId: string) => void;
  onManage: (folder: FolderRecord) => void;
}) {
  const accentColor = isRefundList ? '#1E3A8A' : '#006C49';
  const summaryParts: string[] = [];
  if (subfolderCount > 0) {
    summaryParts.push(`${subfolderCount} folder${subfolderCount === 1 ? '' : 's'}`);
  }
  summaryParts.push(`${totalCount}`);

  return (
    <Pressable
      onPress={() => onOpen(folder.id)}
      onLongPress={() => onManage(folder)}
      accessibilityRole="button"
      accessibilityLabel={`Open folder ${folder.name}`}
      style={styles.folderListRow}
    >
      <MaterialIcons name="folder" size={22} color="#F5C542" />
      <View style={styles.folderListMain}>
        <Text style={styles.folderListName} numberOfLines={1}>
          {folder.name}
        </Text>
      </View>
      {folder.anyCourier ? (
        <View style={[styles.folderListAnyDot, { backgroundColor: accentColor }]} />
      ) : null}
      <Text style={styles.folderListCount} numberOfLines={1}>
        {summaryParts.join(' · ')}
      </Text>
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onManage(folder);
        }}
        hitSlop={8}
        accessibilityLabel={`Manage folder ${folder.name}`}
        style={styles.folderMoreBtn}
      >
        <MaterialIcons name="more-vert" size={18} color="#64748B" />
      </Pressable>
    </Pressable>
  );
});

const DateSectionHeader = React.memo(function DateSectionHeader({
  dateKey,
  heading,
  count,
  expanded,
  isRefundList,
  selectionMode,
  courierWidth,
  timeWidth,
  onToggleDate,
}: {
  dateKey: string;
  heading: string;
  count: number;
  expanded: boolean;
  isRefundList: boolean;
  selectionMode: boolean;
  courierWidth: number;
  timeWidth: number;
  onToggleDate: (dateKey: string, currentlyExpanded: boolean) => void;
}) {
  return (
    <View style={styles.stickySectionWrap}>
      <Pressable
        onPress={() => onToggleDate(dateKey, expanded)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={[
          styles.sectionHeader,
          isRefundList ? styles.sectionHeaderRefund : styles.sectionHeaderNormal,
        ]}
      >
        <View style={styles.sectionHeaderLeft}>
          <MaterialIcons
            name={expanded ? 'expand-more' : 'chevron-right'}
            size={16}
            color={isRefundList ? '#0F294D' : '#334155'}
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

      {expanded ? (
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
          <Text
            allowFontScaling={false}
            style={[styles.colHeaderText, styles.colHeaderCourier, { width: courierWidth }]}
          >
            COURIER
          </Text>
          <Text
            allowFontScaling={false}
            style={[styles.colHeaderText, styles.colHeaderTime, { width: timeWidth }]}
          >
            TIME
          </Text>
        </View>
      ) : null}
    </View>
  );
});

const ParcelTableRow = React.memo(function ParcelTableRow({
  rowNumber,
  parcel,
  timeHms,
  hasImage,
  selectionMode,
  isSelected,
  courierWidth,
  timeWidth,
  onPressRow,
  onLongPressRow,
  onStartDragFromCheckbox,
  onPhotoPress,
}: {
  rowNumber: number;
  parcel: ParcelRecord;
  timeHms: string;
  hasImage: boolean;
  selectionMode: boolean;
  isSelected: boolean;
  courierWidth: number;
  timeWidth: number;
  onPressRow: (id: string) => void;
  onLongPressRow: (id: string) => void;
  onStartDragFromCheckbox: (id: string) => void;
  onPhotoPress: (id: string, hasImage: boolean) => void;
}) {
  const brand = COURIER_COLORS[parcel.courier];
  const dotColor = syncDotColor(parcel.syncStatus);
  const skuLabel = parcel.sku?.trim() || '—';

  return (
    <Pressable
      onPress={() => onPressRow(parcel.id)}
      onLongPress={() => onLongPressRow(parcel.id)}
      delayLongPress={280}
      accessibilityRole="button"
      accessibilityState={{
        selected: selectionMode ? isSelected : undefined,
      }}
      style={[
        styles.row,
        isSelected && styles.rowSelected,
      ]}
    >
      {selectionMode ? (
        <Pressable
          onPressIn={(e) => {
            e.stopPropagation();
            onStartDragFromCheckbox(parcel.id);
          }}
          hitSlop={6}
          style={styles.checkboxCol}
        >
          <MaterialIcons
            name={isSelected ? 'check-box' : 'check-box-outline-blank'}
            size={15}
            color={isSelected ? '#047857' : '#94A3B8'}
          />
        </Pressable>
      ) : (
        <Text allowFontScaling={false} numberOfLines={1} style={styles.numText}>
          {rowNumber}
        </Text>
      )}

      <View style={styles.imgCol}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            if (selectionMode) onPressRow(parcel.id);
            else onPhotoPress(parcel.id, hasImage);
          }}
          hitSlop={6}
          style={[styles.photoBtn, hasImage ? styles.photoBtnSaved : styles.photoBtnEmpty]}
        >
          <MaterialIcons
            name={hasImage ? 'image' : 'add-a-photo'}
            size={10}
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
          style={[styles.skuText, !parcel.sku?.trim() && styles.skuTextEmpty]}
        >
          {skuLabel}
        </Text>
      </View>

      <View style={[styles.courierCol, { width: courierWidth }]}>
        <View
          style={[
            styles.courierBadge,
            { backgroundColor: brand.tintBg, borderColor: brand.tintBorder },
          ]}
        >
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.courierText, { color: brand.tintText }]}
          >
            {COURIER_SHORT_LABELS[parcel.courier]}
          </Text>
        </View>
      </View>

      <View style={[styles.timeCol, { width: timeWidth }]}>
        <Text allowFontScaling={false} style={styles.timeText}>
          {timeHms}
        </Text>
        <View style={[styles.syncDot, { backgroundColor: dotColor }]} />
      </View>
    </Pressable>
  );
});

export default function FileExplorerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = screenWidth < 380;
  const courierWidth = isCompact ? 44 : 48;
  const timeWidth = isCompact ? 52 : 56;
  const isFocused = useIsFocused();

  const activeListType = useScannerStore((s) => s.activeListType);
  const selectedScannerCourier = useScannerStore((s) => s.selectedScannerCourier);
  const folders = useScannerStore((s) => s.folders);
  const folderCounts = useScannerStore((s) => s.folderCounts);
  const folderMetaById = useScannerStore((s) => s.folderMetaById);
  const listStats = useScannerStore((s) => s.listRootStats[s.activeListType]);
  const unfiledNormalCount = useScannerStore((s) => s.unfiledNormalCount);
  const unfiledRefundCount = useScannerStore((s) => s.unfiledRefundCount);
  const activeNormalFolderId = useScannerStore((s) => s.activeNormalFolderId);
  const activeRefundFolderId = useScannerStore((s) => s.activeRefundFolderId);
  const setActiveFolder = useScannerStore((s) => s.setActiveFolder);
  const createFolder = useScannerStore((s) => s.createFolder);
  const renameFolder = useScannerStore((s) => s.renameFolder);
  const moveFolder = useScannerStore((s) => s.moveFolder);
  const toggleFolderAnyCourier = useScannerStore((s) => s.toggleFolderAnyCourier);
  const deleteFolder = useScannerStore((s) => s.deleteFolder);
  const assignParcelFolder = useScannerStore((s) => s.assignParcelFolder);
  const assignParcelsFolderBulk = useScannerStore((s) => s.assignParcelsFolderBulk);
  const removeParcel = useScannerStore((s) => s.removeParcel);
  const removeParcelsBulk = useScannerStore((s) => s.removeParcelsBulk);
  const pendingCount = useSyncStore((s) => s.pendingCount);

  const isRefundList = activeListType === 'refund';
  const activeFolderId = isRefundList ? activeRefundFolderId : activeNormalFolderId;
  const activeFolder = useMemo(
    () =>
      activeFolderId
        ? folders.find((f) => f.id === activeFolderId && f.listType === activeListType) ?? null
        : null,
    [folders, activeFolderId, activeListType]
  );

  const [viewingUnfiledByList, setViewingUnfiledByList] = useState<
    Record<ParcelListType, boolean>
  >({
    normal: false,
    refund: false,
  });
  const viewingUnfiled = viewingUnfiledByList[activeListType];
  const setViewingUnfiled = useCallback(
    (next: boolean) => {
      setViewingUnfiledByList((prev) =>
        prev[activeListType] === next ? prev : { ...prev, [activeListType]: next }
      );
    },
    [activeListType]
  );
  const isInsideDirectory = activeFolder !== null || viewingUnfiled;

  const currentFolderKey = `${activeListType}::${activeFolder ? activeFolder.id : '__unfiled__'}`;
  const folderParcels = useScannerStore((s) =>
    isInsideDirectory ? s.parcelsByFolderKey[currentFolderKey] ?? EMPTY_PARCELS : EMPTY_PARCELS
  );

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [copyMenuTarget, setCopyMenuTarget] = useState<'folder' | 'selected' | null>(null);
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});

  const isRootSearching = !isInsideDirectory && deferredSearch.trim().length > 0;
  const rootSearchParcels = useScannerStore((s) =>
    isRootSearching ? s.parcels : EMPTY_PARCELS
  );

  // Google Sheets / AppSheet sync state
  const [sheetSyncConfig, setSheetSyncConfig] = useState<SheetSyncConfig>(
    DEFAULT_SHEET_SYNC_CONFIG
  );
  const [folderSyncing, setFolderSyncing] = useState(false);

  // Native-driver smooth fade when switching Scans <-> Refund
  const tabFadeOpacity = useRef(new Animated.Value(1)).current;
  const didMountTabFadeRef = useRef(false);

  // Folder modals
  const [folderModalMode, setFolderModalMode] = useState<'create' | 'manage' | null>(null);
  const [managedFolder, setManagedFolder] = useState<FolderRecord | null>(null);
  const [movingFolder, setMovingFolder] = useState<FolderRecord | null>(null);

  // Bulk Move popup
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);

  // Hold-and-hover drag-to-select + strict swipe/scroll guards
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isDragSelecting, setIsDragSelecting] = useState(false);
  const isDragSelectingRef = useRef(false);
  const isScrollingRef = useRef(false);
  const didSwipeRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const scrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggledInGestureRef = useRef<Set<string>>(new Set());
  const listContainerRef = useRef<View>(null);
  const flatListWrapRef = useRef<View>(null);
  const listContainerTopRef = useRef<number>(0);
  const listHeaderHeightRef = useRef<number>(0);
  const scrollOffsetRef = useRef<number>(0);
  const itemLayoutsRef = useRef<ItemLayoutEntry[]>([]);
  const listRef = useRef<FlatList<TableListItem>>(null);
  const fabScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    return () => {
      if (scrollSettleTimerRef.current) {
        clearTimeout(scrollSettleTimerRef.current);
      }
    };
  }, []);

  const markScrollEndedSoon = useCallback(() => {
    if (scrollSettleTimerRef.current) {
      clearTimeout(scrollSettleTimerRef.current);
    }
    scrollSettleTimerRef.current = setTimeout(() => {
      isScrollingRef.current = false;
      scrollSettleTimerRef.current = null;
    }, 160);
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setIsDragSelecting(false);
    isDragSelectingRef.current = false;
    toggledInGestureRef.current.clear();
  }, []);

  // Reload saved Sheet sync config when tab gains focus
  useEffect(() => {
    if (!isFocused) return;
    void loadSheetSyncConfig().then((cfg) => {
      setSheetSyncConfig(cfg);
    });
  }, [isFocused]);

  // Smooth 110ms native-driver cross-fade on Scans <-> Refund switch
  useEffect(() => {
    if (!didMountTabFadeRef.current) {
      didMountTabFadeRef.current = true;
      return;
    }
    tabFadeOpacity.setValue(0.86);
    Animated.timing(tabFadeOpacity, {
      toValue: 1,
      duration: 110,
      useNativeDriver: true,
    }).start();
  }, [activeListType, tabFadeOpacity]);

  // Single batched reset when switching listType or folder (no cascading post-switch effects)
  useEffect(() => {
    setSelectedCourier('ALL');
    setCopyMenuTarget(null);
    setSearch('');
    setSearchOpen(false);
    exitSelectionMode();
    scrollOffsetRef.current = 0;
  }, [activeListType, activeFolderId, viewingUnfiled, exitSelectionMode]);

  useEffect(() => {
    if (activeFolder !== null && viewingUnfiled) {
      setViewingUnfiled(false);
    }
  }, [activeFolder, viewingUnfiled, setViewingUnfiled]);

  // Hardware back: exit selection mode first, else go up one directory level
  useEffect(() => {
    if (!isFocused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectionMode) {
        exitSelectionMode();
        return true;
      }
      if (viewingUnfiled) {
        setViewingUnfiled(false);
        return true;
      }
      if (activeFolder) {
        setActiveFolder(activeListType, activeFolder.parentId ?? null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    isFocused,
    selectionMode,
    exitSelectionMode,
    viewingUnfiled,
    setViewingUnfiled,
    activeFolder,
    activeListType,
    setActiveFolder,
  ]);

  const listFolders = useMemo(
    () => folders.filter((f) => f.listType === activeListType),
    [folders, activeListType]
  );

  const treeStats = useMemo(
    () => computeFolderTreeStats(listFolders, folderCounts),
    [listFolders, folderCounts]
  );

  const childFolders = useMemo(
    () => getChildFolders(listFolders, activeFolder?.id ?? null, activeListType),
    [listFolders, activeFolder, activeListType]
  );

  const breadcrumb = useMemo(
    () => (activeFolder ? getFolderBreadcrumb(listFolders, activeFolder.id) : []),
    [listFolders, activeFolder]
  );

  const currentPathString = useMemo(
    () => (activeFolder ? getFolderPathString(listFolders, activeFolder.id) : ''),
    [listFolders, activeFolder]
  );

  const unfiledCount = isRefundList ? unfiledRefundCount : unfiledNormalCount;
  const totalListCount = useScannerStore((s) =>
    s.activeListType === 'refund' ? s.refundCount : s.normalCount
  );

  // O(folders) root summary using pre-indexed store maps; only scans parcels during active root search.
  const rootSummary = useMemo(() => {
    const todayKey = listStats.todayKey;
    const todayLabel = formatTodayLabel(todayKey);
    const q = deferredSearch.trim().toLowerCase();
    const hasSearch = q.length > 0;

    const searchMatchedParcels: ParcelRecord[] = [];
    const matchedFolderScopeIds = new Set<string>();
    if (!isInsideDirectory && hasSearch) {
      for (const p of rootSearchParcels) {
        if ((p.listType ?? 'normal') !== activeListType) continue;
        const meta = getParcelDisplayMeta(p);
        const matchesQuery =
          meta.trackingLower.includes(q) ||
          meta.skuLower.includes(q) ||
          meta.courierLower.includes(q) ||
          meta.folderLower.includes(q);
        if (matchesQuery) {
          searchMatchedParcels.push(p);
          if (p.folderId) matchedFolderScopeIds.add(p.folderId);
        }
      }
    }

    const isTodayMix = listStats.todayCount > 0;
    const mixSource = isTodayMix ? listStats.todayCourierCounts : listStats.allCourierCounts;
    const courierMix = (Object.entries(mixSource) as Array<[CourierCode, number | undefined]>)
      .filter((entry): entry is [CourierCode, number] => (entry[1] ?? 0) > 0)
      .map(([courier, count]) => ({ courier, count }))
      .sort((a, b) => b.count - a.count);

    const rootCandidates = isInsideDirectory ? [] : childFolders;
    const allRootSummaries: Array<
      RootFolderSummary & {
        latestIso: string | null;
        scopeIds: Set<string>;
      }
    > = [];

    for (const folder of rootCandidates) {
      const descendants = getDescendantFolderIds(listFolders, folder.id);
      const scopeIds = new Set<string>([folder.id, ...descendants]);
      let latestIso: string | null = null;
      const courierMap = new Map<CourierCode, number>();

      for (const fid of scopeIds) {
        const fMeta = folderMetaById[fid];
        if (!fMeta) continue;
        if (fMeta.latestIso && (!latestIso || fMeta.latestIso > latestIso)) {
          latestIso = fMeta.latestIso;
        }
        for (const [c, cnt] of Object.entries(fMeta.courierCounts) as Array<
          [CourierCode, number | undefined]
        >) {
          if (cnt && cnt > 0) {
            courierMap.set(c, (courierMap.get(c) ?? 0) + cnt);
          }
        }
      }

      const courierSummary = Array.from(courierMap.entries())
        .map(([courier, count]) => ({ courier, count }))
        .sort((a, b) => b.count - a.count);

      allRootSummaries.push({
        folder,
        totalCount: treeStats.totalCounts[folder.id] ?? 0,
        subfolderCount: descendants.size,
        lastScanTime: latestIso ? formatTime12h(latestIso) : null,
        dominantCourier: courierSummary[0]?.courier ?? null,
        courierSummary,
        latestIso,
        scopeIds,
      });
    }

    let activeBatchEntry: (typeof allRootSummaries)[number] | null = null;
    for (const entry of allRootSummaries) {
      if (!entry.latestIso) continue;
      if (!activeBatchEntry || !activeBatchEntry.latestIso || entry.latestIso > activeBatchEntry.latestIso) {
        activeBatchEntry = entry;
      }
    }
    const activeBatchFolder = activeBatchEntry?.folder ?? rootCandidates[0] ?? null;
    const activeBatchName = activeBatchFolder ? activeBatchFolder.name : selectedScannerCourier;

    const visibleFolders: RootFolderSummary[] = allRootSummaries
      .filter((entry) => {
        if (!hasSearch) return true;
        if (entry.folder.name.toLowerCase().includes(q)) return true;
        for (const fid of entry.scopeIds) {
          if (matchedFolderScopeIds.has(fid)) return true;
        }
        return false;
      })
      .map(({ folder, totalCount, subfolderCount, lastScanTime, dominantCourier, courierSummary }) => ({
        folder,
        totalCount,
        subfolderCount,
        lastScanTime,
        dominantCourier,
        courierSummary,
      }));

    return {
      todayLabel,
      todayCount: listStats.todayCount,
      totalListCount,
      lastScanTime: listStats.latestIso ? formatTime12h(listStats.latestIso) : null,
      activeBatchFolder,
      activeBatchName,
      courierMix,
      isTodayMix,
      rootFolders: visibleFolders,
      searchMatchedParcels,
    };
  }, [
    listStats,
    totalListCount,
    folderMetaById,
    rootSearchParcels,
    activeListType,
    deferredSearch,
    isInsideDirectory,
    childFolders,
    listFolders,
    treeStats,
    selectedScannerCourier,
  ]);

  const handleOpenParcel = useCallback(
    (id: string) => {
      router.push({ pathname: '/parcel/[id]', params: { id } });
    },
    [router]
  );

  const handleQuickScanFolder = useCallback(
    (folderId: string) => {
      setViewingUnfiled(false);
      setActiveFolder(activeListType, folderId);
      router.navigate('/(tabs)/scanner');
    },
    [activeListType, setActiveFolder, router]
  );

  const handleResumeScan = useCallback(() => {
    if (rootSummary.activeBatchFolder) {
      setViewingUnfiled(false);
      setActiveFolder(activeListType, rootSummary.activeBatchFolder.id);
    }
    router.navigate('/(tabs)/scanner');
  }, [rootSummary.activeBatchFolder, activeListType, setActiveFolder, router]);

  // Build table rows ONLY when inside a folder or viewing Unfiled
  const { courierCounts, filteredParcels, flatItems, itemLayouts, expandedHeaderIndices } = useMemo(() => {
    if (!isInsideDirectory) {
      return {
        courierCounts: new Map<CourierCode, number>(),
        filteredParcels: [] as ParcelRecord[],
        flatItems: [] as TableListItem[],
        itemLayouts: [] as ItemLayoutEntry[],
        expandedHeaderIndices: [] as number[],
      };
    }

    const counts = new Map<CourierCode, number>();
    const filtered: ParcelRecord[] = [];
    const groups = new Map<string, ParcelRecord[]>();
    const q = deferredSearch.trim().toLowerCase();

    for (const p of folderParcels) {
      if ((p.listType ?? 'normal') !== activeListType) continue;
      if (viewingUnfiled ? p.folderId != null : p.folderId !== activeFolder?.id) continue;

      const meta = getParcelDisplayMeta(p);
      counts.set(p.courier, (counts.get(p.courier) ?? 0) + 1);

      if (selectedCourier !== 'ALL' && p.courier !== selectedCourier) continue;
      if (
        q &&
        !meta.trackingLower.includes(q) &&
        !meta.skuLower.includes(q) &&
        !meta.courierLower.includes(q)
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
    const expandedIndices: number[] = [];
    let offset = 0;
    let dateIdx = 0;

    for (const [dateKey, bucket] of groups.entries()) {
      const expandKey = `${activeListType}:${activeFolder?.id ?? 'unfiled'}:${dateKey}`;
      const isExpanded = q.length > 0 ? true : expandKey in expandedDates ? expandedDates[expandKey] : dateIdx === 0;
      const hdrHeight = isExpanded ? EXPANDED_HEADER_HEIGHT : HEADER_HEIGHT;
      const hdrItem: TableListItem = {
        kind: 'header',
        id: `hdr-${expandKey}`,
        dateKey,
        heading: formatDateHeading(dateKey),
        count: bucket.length,
        expanded: isExpanded,
        isRefundList,
      };
      if (isExpanded) {
        expandedIndices.push(items.length);
      }
      items.push(hdrItem);
      layouts.push({ length: hdrHeight, offset, item: hdrItem });
      offset += hdrHeight;

      if (isExpanded) {
        let rowNum = 1;
        for (const parcel of bucket) {
          const rowItem: TableListItem = {
            kind: 'row',
            id: parcel.id,
            rowNumber: rowNum,
            parcel,
            timeHms: getParcelDisplayMeta(parcel).timeHms,
            hasImage: Boolean(parcel.localImageUri),
          };
          items.push(rowItem);
          layouts.push({ length: ROW_HEIGHT, offset, item: rowItem });
          offset += ROW_HEIGHT;
          rowNum += 1;
        }
      }
      dateIdx += 1;
    }

    return {
      courierCounts: counts,
      filteredParcels: filtered,
      flatItems: items,
      itemLayouts: layouts,
      expandedHeaderIndices: expandedIndices,
    };
  }, [
    isInsideDirectory,
    folderParcels,
    activeListType,
    viewingUnfiled,
    activeFolder,
    deferredSearch,
    selectedCourier,
    expandedDates,
    isRefundList,
  ]);

  itemLayoutsRef.current = itemLayouts;

  const toggleParcelSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size === 0 && !isDragSelectingRef.current) {
        setSelectionMode(false);
      }
      return next;
    });
  }, []);

  const handlePressRow = useCallback(
    (id: string) => {
      // Strictly ignore taps triggered during or right after a swipe/scroll
      if (isScrollingRef.current || didSwipeRef.current || isDragSelectingRef.current) {
        return;
      }
      if (selectionMode) {
        toggleParcelSelection(id);
        return;
      }
      router.push({ pathname: '/parcel/[id]', params: { id } });
    },
    [selectionMode, toggleParcelSelection, router]
  );

  const handleLongPressRow = useCallback((id: string) => {
    // Strictly ignore long-press fired while swiping/scrolling
    if (isScrollingRef.current || didSwipeRef.current) {
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    flatListWrapRef.current?.measureInWindow((_x, y) => {
      listContainerTopRef.current = y;
    });
    setSelectionMode(true);
    setIsDragSelecting(true);
    isDragSelectingRef.current = true;
    toggledInGestureRef.current = new Set([id]);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleStartDragFromCheckbox = useCallback((id: string) => {
    flatListWrapRef.current?.measureInWindow((_x, y) => {
      listContainerTopRef.current = y;
    });
    setIsDragSelecting(true);
    isDragSelectingRef.current = true;
    toggledInGestureRef.current = new Set([id]);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleListTouchStart = useCallback((e: GestureResponderEvent) => {
    touchStartRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    didSwipeRef.current = false;
  }, []);

  const handleListTouchMove = useCallback((e: GestureResponderEvent) => {
    const pageX = e.nativeEvent.pageX;
    const pageY = e.nativeEvent.pageY;

    if (!isDragSelectingRef.current) {
      const start = touchStartRef.current;
      if (start && (Math.abs(pageX - start.x) > 10 || Math.abs(pageY - start.y) > 10)) {
        didSwipeRef.current = true;
      }
      return;
    }

    const contentY =
      pageY - listContainerTopRef.current + scrollOffsetRef.current - listHeaderHeightRef.current;
    if (contentY < 0) return;

    const layouts = itemLayoutsRef.current;
    for (let i = 0; i < layouts.length; i += 1) {
      const entry = layouts[i];
      if (contentY >= entry.offset && contentY < entry.offset + entry.length) {
        const item = entry.item;
        if (item && item.kind === 'row' && !toggledInGestureRef.current.has(item.id)) {
          toggledInGestureRef.current.add(item.id);
          Haptics.selectionAsync().catch(() => {});
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(item.id)) next.delete(item.id);
            else next.add(item.id);
            return next;
          });
        }
        break;
      }
    }
  }, []);

  const handleListTouchEnd = useCallback(() => {
    touchStartRef.current = null;
    if (isDragSelectingRef.current) {
      isDragSelectingRef.current = false;
      setIsDragSelecting(false);
      toggledInGestureRef.current.clear();
    }
    if (didSwipeRef.current) {
      setTimeout(() => {
        didSwipeRef.current = false;
      }, 120);
    }
  }, []);

  const handleNavigateFolder = useCallback(
    (folderId: string | null) => {
      setViewingUnfiled(false);
      setActiveFolder(activeListType, folderId);
    },
    [activeListType, setActiveFolder]
  );

  const handleConfirmDeleteFolder = useCallback(
    (folderId: string) => {
      const target = folders.find((f) => f.id === folderId);
      if (!target) return;
      const totalItems = treeStats.totalCounts[folderId] ?? 0;
      const subCount = getDescendantFolderIds(folders, folderId).size;

      if (totalItems === 0 && subCount === 0) {
        Alert.alert('Delete Folder', `Delete empty folder "${target.name}"?`, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void deleteFolder(folderId, { deleteContents: false });
            },
          },
        ]);
        return;
      }

      const detail = [
        subCount > 0 ? `${subCount} subfolder${subCount === 1 ? '' : 's'}` : null,
        totalItems > 0 ? `${totalItems} item${totalItems === 1 ? '' : 's'}` : null,
      ]
        .filter(Boolean)
        .join(' and ');

      Alert.alert(
        `Delete "${target.name}"?`,
        `Contains ${detail}. Choose whether to keep records (moved to parent/Unfiled) or delete everything permanently.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Keep Records',
            onPress: () => {
              void deleteFolder(folderId, { deleteContents: false });
            },
          },
          {
            text: 'Delete All',
            style: 'destructive',
            onPress: () => {
              void deleteFolder(folderId, { deleteContents: true });
            },
          },
        ]
      );
    },
    [folders, treeStats, deleteFolder]
  );

  const handleToggleDate = useCallback(
    (dateKey: string, currentlyExpanded: boolean) => {
      const key = `${activeListType}:${activeFolder?.id ?? 'unfiled'}:${dateKey}`;
      setExpandedDates((prev) => ({ ...prev, [key]: !currentlyExpanded }));
    },
    [activeListType, activeFolder]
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

  const handleCopyFolderAll = useCallback(() => {
    if (filteredParcels.length === 0) return;
    setCopyMenuTarget('folder');
  }, [filteredParcels]);

  const handleCopySelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    setCopyMenuTarget('selected');
  }, [selectedIds]);

  const executeBatchCopy = useCallback(
    async (mode: 'tracking' | 'sku' | 'tsv') => {
      const target = copyMenuTarget;
      setCopyMenuTarget(null);
      if (!target) return;
      const items =
        target === 'selected'
          ? filteredParcels.filter((p) => selectedIds.has(p.id))
          : filteredParcels;
      if (items.length === 0) return;

      let text = '';
      let title = '';
      let subtitle = target === 'selected' ? `${items.length} selected` : activeFolder?.name ?? 'Unfiled';

      if (mode === 'tracking') {
        text = items.map((p) => p.trackingNumber).join('\n');
        title = `Copied ${items.length} tracking code${items.length === 1 ? '' : 's'}`;
      } else if (mode === 'sku') {
        const skus = items
          .map((p) => (p.sku ?? '').trim())
          .filter((s) => s.length > 0);
        if (skus.length === 0) return;
        text = skus.join('\n');
        title = `Copied ${skus.length} SKU${skus.length === 1 ? '' : 's'}`;
        subtitle = 'Blank SKUs skipped';
      } else {
        text = items
          .map((p) => `${p.trackingNumber}\t${(p.sku ?? '').trim()}`)
          .join('\n');
        title = `Copied ${items.length} row${items.length === 1 ? '' : 's'} (TSV)`;
        subtitle = 'Tracking + SKU ready for Sheets';
      }

      await Clipboard.setStringAsync(text);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      useNotificationStore.getState().notify({
        type: 'info',
        title,
        subtitle,
        badge: mode === 'sku' ? 'SKU' : 'COPY',
      });
    },
    [copyMenuTarget, filteredParcels, selectedIds, activeFolder]
  );

  const handleDeleteSelected = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    Alert.alert(
      'Delete Selected Items',
      `Permanently delete ${ids.length} selected item${ids.length === 1 ? '' : 's'}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void removeParcelsBulk(ids).then(() => exitSelectionMode());
          },
        },
      ]
    );
  }, [selectedIds, removeParcelsBulk, exitSelectionMode]);

  const handleToggleSelectAll = useCallback(() => {
    const allIds = filteredParcels.map((p) => p.id);
    if (allIds.length === 0) return;
    setSelectedIds((prev) => (prev.size === allIds.length ? new Set() : new Set(allIds)));
  }, [filteredParcels]);

  const handlePhotoPress = useCallback(
    (id: string, hasImage: boolean) => {
      if (hasImage) router.push({ pathname: '/viewer/[id]', params: { id } });
      else router.navigate({ pathname: '/(tabs)/scanner', params: { captureForId: id } });
    },
    [router]
  );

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
            selectionMode={selectionMode}
            courierWidth={courierWidth}
            timeWidth={timeWidth}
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
          courierWidth={courierWidth}
          timeWidth={timeWidth}
          onPressRow={handlePressRow}
          onLongPressRow={handleLongPressRow}
          onStartDragFromCheckbox={handleStartDragFromCheckbox}
          onPhotoPress={handlePhotoPress}
        />
      );
    },
    [
      handleToggleDate,
      selectionMode,
      selectedIds,
      courierWidth,
      timeWidth,
      handlePressRow,
      handleLongPressRow,
      handleStartDragFromCheckbox,
      handlePhotoPress,
    ]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<TableListItem> | null | undefined, index: number) => {
      const entry = itemLayoutsRef.current[index];
      if (entry) return { length: entry.length, offset: entry.offset, index };
      return { length: ROW_HEIGHT, offset: index * ROW_HEIGHT, index };
    },
    []
  );

  const moveExcludeIds = useMemo(() => {
    if (!movingFolder) return undefined;
    return new Set<string>([movingFolder.id, ...getDescendantFolderIds(folders, movingFolder.id)]);
  }, [movingFolder, folders]);

  const showPendingDot = isSupabaseConfigured && pendingCount > 0;
  const accentColor = isRefundList ? '#1D4ED8' : '#10B981';
  const accentText = isRefundList ? '#FFFFFF' : '#002113';
  const activeCrumbFill = isRefundList ? '#1E3A8A' : '#006C49';
  const csvBtnBg = isRefundList ? '#1E3A8A' : '#006C49';
  const rootHeaderSubtitle = isRefundList
    ? 'ZDM · Return Mode'
    : !isSupabaseConfigured
    ? 'ZDM · Offline Ready'
    : pendingCount > 0
    ? `ZDM · ${pendingCount} pending`
    : 'ZDM · Synced';
  const hasSubfoldersHeader = isInsideDirectory && !viewingUnfiled && childFolders.length > 0;
  if (!hasSubfoldersHeader) {
    listHeaderHeightRef.current = 0;
  }
  const stickyHeaderIndices = useMemo(() => {
    const offset = hasSubfoldersHeader ? 1 : 0;
    return expandedHeaderIndices.map((idx) => idx + offset);
  }, [expandedHeaderIndices, hasSubfoldersHeader]);

  const copyMenuItems =
    copyMenuTarget === 'selected'
      ? filteredParcels.filter((p) => selectedIds.has(p.id))
      : copyMenuTarget === 'folder'
      ? filteredParcels
      : [];
  const copyMenuSkuCount = copyMenuItems.reduce(
    (acc, p) => (p.sku && p.sku.trim().length > 0 ? acc + 1 : acc),
    0
  );

  const hasMasterEndpoint = classifySheetUrl(sheetSyncConfig.endpointUrl) === 'webhook';
  const activeFolderResolvedTarget = useMemo(
    () =>
      activeFolder
        ? resolveSheetTarget(sheetSyncConfig, activeListType, activeFolder.id)
        : null,
    [sheetSyncConfig, activeListType, activeFolder]
  );
  const canSyncActiveFolder = Boolean(
    activeFolder &&
      activeFolderResolvedTarget &&
      classifySheetUrl(activeFolderResolvedTarget.endpointUrl) === 'webhook' &&
      filteredParcels.length > 0
  );

  const handleSaveFolderSheetTarget = useCallback(
    async (folderId: string, target: SheetTargetConfig | null) => {
      const nextCfg = await setFolderSheetTarget(folderId, target);
      setSheetSyncConfig(nextCfg);
    },
    []
  );

  const handleTestFolderSheetTarget = useCallback(
    async (target: SheetTargetConfig) => {
      const latestCfg = await loadSheetSyncConfig();
      const tempFolderId = '__inspect_draft__';
      const effectiveCfg: SheetSyncConfig = {
        ...latestCfg,
        folderTargets: {
          ...latestCfg.folderTargets,
          [tempFolderId]: target,
        },
      };
      const resolved = resolveSheetTarget(
        effectiveCfg,
        managedFolder?.listType ?? activeListType,
        tempFolderId
      );
      return inspectSheetTarget(resolved.endpointUrl, resolved.target);
    },
    [managedFolder, activeListType]
  );

  const handleSyncFolderParcels = useCallback(
    async (folderId: string, targetOverride?: SheetTargetConfig) => {
      if (folderSyncing) return;
      const folderObj = folders.find((f) => f.id === folderId) ?? null;
      if (!folderObj) return;

      const latestCfg = await loadSheetSyncConfig();
      const effectiveCfg: SheetSyncConfig = targetOverride
        ? {
            ...latestCfg,
            folderTargets: {
              ...latestCfg.folderTargets,
              [folderId]: targetOverride,
            },
          }
        : latestCfg;
      const resolved = resolveSheetTarget(effectiveCfg, folderObj.listType, folderId);
      if (classifySheetUrl(resolved.endpointUrl) !== 'webhook') {
        Alert.alert(
          'Master Endpoint needed',
          'Set your deployed Apps Script /exec URL in Settings → Google Sheets & Sync first.'
        );
        return;
      }

      const folderKey = `${folderObj.listType}::${folderId}`;
      const items = useScannerStore.getState().parcelsByFolderKey[folderKey] ?? EMPTY_PARCELS;
      if (items.length === 0) {
        Alert.alert('Nothing to sync', `"${folderObj.name}" has no scans yet.`);
        return;
      }

      setFolderSyncing(true);
      try {
        const res = await syncParcelsToSheet(resolved.endpointUrl, items, resolved.target);
        setSheetSyncConfig(await loadSheetSyncConfig());
        if (res.ok) {
          const parts: string[] = [];
          if ((res.added ?? 0) > 0) parts.push(`+${res.added} added`);
          if ((res.skuFilled ?? 0) > 0) parts.push(`${res.skuFilled} SKU filled`);
          if ((res.skipped ?? 0) > 0) parts.push(`${res.skipped} skipped`);
          if ((res.unmatched ?? 0) > 0) parts.push(`${res.unmatched} unmatched`);
          useNotificationStore.getState().notify({
            type: 'sync',
            title: `Synced ${res.sheetName ?? folderObj.name}`,
            subtitle: parts.length > 0 ? parts.join(' · ') : 'Already up to date',
            badge: 'SHEET',
          });
        } else {
          Alert.alert('Sheet Sync Failed', res.error ?? 'Check your Apps Script URL and Sheet access.');
        }
      } finally {
        setFolderSyncing(false);
      }
    },
    [folderSyncing, folders]
  );

  return (
    <SafeAreaView
      edges={['top']}
      style={{ flex: 1, backgroundColor: isRefundList ? '#EFF6FF' : '#F8FAFC' }}
    >
      <StatusBar style="dark" />
      <Animated.View style={{ flex: 1, opacity: tabFadeOpacity }}>

      {/* Sticky Top Header */}
      {!isInsideDirectory ? (
        <View
          style={[
            styles.rootHeader,
            { paddingHorizontal: isCompact ? 12 : 16 },
            isRefundList ? styles.rootHeaderRefund : styles.rootHeaderScans,
          ]}
        >
          <View style={styles.rootHeaderRow}>
            <View style={styles.rootHeaderBrand}>
              <View
                style={[
                  styles.rootHeaderIconBox,
                  isRefundList
                    ? styles.rootHeaderIconBoxRefund
                    : styles.rootHeaderIconBoxScans,
                ]}
              >
                <MaterialIcons
                  name={isRefundList ? 'assignment-return' : 'folder'}
                  size={20}
                  color={isRefundList ? '#FFFFFF' : '#065F46'}
                />
              </View>
              <View style={styles.rootHeaderTitleCol}>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.15}
                  style={[
                    styles.rootHeaderTitle,
                    {
                      color: isRefundList ? '#0F294D' : '#0F172A',
                      fontSize: isCompact ? 16.5 : 18,
                    },
                  ]}
                >
                  {isRefundList ? 'Refund/Cancel' : 'Scans'}
                </Text>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.1}
                  style={[
                    styles.rootHeaderSubtitle,
                    {
                      color: isRefundList ? '#1E3A8A' : '#475569',
                      fontSize: isCompact ? 10.5 : 11.5,
                    },
                  ]}
                >
                  {rootHeaderSubtitle}
                </Text>
              </View>
            </View>

            <View style={[styles.rootHeaderActions, { gap: isCompact ? 5 : 8 }]}>
              <Pressable
                onPress={() => {
                  if (searchOpen || search) {
                    setSearch('');
                    setSearchOpen(false);
                  } else {
                    setSearchOpen(true);
                  }
                }}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={isRefundList ? 'Search refunds' : 'Search parcels'}
                style={[
                  styles.rootIconBtn,
                  isCompact && { width: 34, height: 34, borderRadius: 17 },
                ]}
              >
                <MaterialIcons
                  name={searchOpen || search ? 'close' : 'search'}
                  size={18}
                  color="#0F172A"
                />
              </Pressable>

              <Pressable
                onPress={() => router.push('/settings')}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel="Open Settings"
                style={[
                  styles.rootIconBtn,
                  isCompact && { width: 34, height: 34, borderRadius: 17 },
                ]}
              >
                <MaterialIcons name="settings" size={18} color="#0F172A" />
                {showPendingDot ? <View style={styles.pendingDot} /> : null}
              </Pressable>

              <Pressable
                onPress={() => router.push('/export')}
                accessibilityRole="button"
                accessibilityLabel="Export CSV"
                style={[
                  styles.rootCsvBtn,
                  {
                    backgroundColor: csvBtnBg,
                    paddingHorizontal: isCompact ? 10 : 12,
                  },
                ]}
              >
                <MaterialIcons name="download" size={15} color="#FFFFFF" />
                <Text allowFontScaling={false} style={styles.rootCsvText}>
                  CSV
                </Text>
              </Pressable>
            </View>
          </View>

          {searchOpen || search.length > 0 ? (
            <View style={styles.rootSearchBox}>
              <MaterialIcons name="search" size={16} color="#475569" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search folders, tracking codes, or SKU..."
                placeholderTextColor="#64748B"
                autoCapitalize="characters"
                autoCorrect={false}
                autoFocus={searchOpen && search.length === 0}
                style={styles.rootSearchInput}
              />
              {search ? (
                <Pressable onPress={() => setSearch('')} hitSlop={8}>
                  <MaterialIcons name="close" size={16} color="#475569" />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View
          style={{
            backgroundColor: isRefundList ? '#EFF6FF' : '#FFFFFF',
          }}
          className="border-b border-light-outline-variant px-3 pt-2 pb-2 gap-2"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 min-w-0 flex-row items-center gap-2">
              <Pressable
                onPress={() => {
                  if (viewingUnfiled) {
                    setViewingUnfiled(false);
                  } else if (activeFolder) {
                    setActiveFolder(activeListType, activeFolder.parentId ?? null);
                  }
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Back to parent folder"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: isRefundList ? '#BFDBFE' : '#E2E8F0',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MaterialIcons
                  name="arrow-back"
                  size={18}
                  color={isRefundList ? '#0F294D' : '#0F172A'}
                />
              </Pressable>
              <MaterialIcons
                name="folder-open"
                size={20}
                color={isRefundList ? '#1E3A8A' : '#006C49'}
              />
              <Text
                numberOfLines={1}
                style={{ color: isRefundList ? '#0F294D' : '#0F172A' }}
                className="font-bold text-base"
              >
                {isRefundList ? 'Refund/Cancel' : 'Scans'}
              </Text>
            </View>

            <View className="flex-row items-center gap-1.5 shrink-0">
              {filteredParcels.length > 0 ? (
                <Pressable
                  onPress={handleCopyFolderAll}
                  className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-light-secondary active:opacity-85"
                >
                  <MaterialIcons name="content-copy" size={13} color="#FFFFFF" />
                  <Text className="font-medium text-xs text-white">
                    Copy ({filteredParcels.length})
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => {
                  if (searchOpen || search) {
                    setSearch('');
                    setSearchOpen(false);
                  } else {
                    setSearchOpen(true);
                  }
                }}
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
                hitSlop={4}
                className="w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant items-center justify-center relative"
              >
                <MaterialIcons name="settings" size={18} color="#475569" />
                {showPendingDot ? <View style={styles.pendingDot} /> : null}
              </Pressable>

              <Pressable
                onPress={() => router.push('/export')}
                style={{ backgroundColor: csvBtnBg }}
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full active:opacity-90"
              >
                <MaterialIcons name="download" size={14} color="#FFFFFF" />
                <Text allowFontScaling={false} className="font-medium text-xs text-white">
                  CSV
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Sticky Windows Explorer–Style File Path Bar (Distinct Filled Active Segment) */}
          <View style={styles.pathBarRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pathBarBox}
            contentContainerStyle={styles.pathBarContent}
          >
            <MaterialIcons
              name="folder"
              size={16}
              color={isRefundList ? '#1D4ED8' : '#006C49'}
            />
            <MaterialIcons name="chevron-right" size={14} color="#94A3B8" />
            <Pressable
              onPress={() => handleNavigateFolder(null)}
              hitSlop={4}
              style={[
                styles.pathSegmentBtn,
                !isInsideDirectory && {
                  backgroundColor: activeCrumbFill,
                  borderRadius: 999,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                },
              ]}
            >
              <Text
                style={[
                  styles.pathSegmentText,
                  !isInsideDirectory && styles.pathSegmentActiveText,
                ]}
              >
                {isRefundList ? 'Refund/Cancel' : 'Scans'}
              </Text>
            </Pressable>

            {viewingUnfiled ? (
              <>
                <MaterialIcons name="chevron-right" size={14} color="#94A3B8" />
                <View
                  style={[
                    styles.pathSegmentActivePill,
                    { backgroundColor: activeCrumbFill },
                  ]}
                >
                  <Text style={styles.pathSegmentActiveText}>
                    Unfiled
                  </Text>
                </View>
              </>
            ) : (
              breadcrumb.map((node, idx) => {
                const isLast = idx === breadcrumb.length - 1;
                return (
                  <React.Fragment key={node.id}>
                    <MaterialIcons name="chevron-right" size={14} color="#94A3B8" />
                    <Pressable
                      onPress={() => {
                        if (!isLast) handleNavigateFolder(node.id);
                      }}
                      hitSlop={4}
                      style={[
                        styles.pathSegmentBtn,
                        isLast && [
                          styles.pathSegmentActivePill,
                          { backgroundColor: activeCrumbFill },
                        ],
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.pathSegmentText,
                          isLast && styles.pathSegmentActiveText,
                        ]}
                      >
                        {node.name}
                      </Text>
                    </Pressable>
                  </React.Fragment>
                );
              })
            )}
          </ScrollView>

          {activeFolder ? (
            <View className="flex-row items-center gap-1 shrink-0">
              {canSyncActiveFolder ? (
                <Pressable
                  onPress={() => void handleSyncFolderParcels(activeFolder.id)}
                  disabled={folderSyncing}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderColor: isRefundList ? '#93C5FD' : '#6EE7B7',
                    borderWidth: 1,
                  }}
                  className="flex-row items-center gap-1 px-2 py-1 rounded-full active:opacity-80"
                >
                  <MaterialIcons
                    name="cloud-upload"
                    size={13}
                    color={isRefundList ? '#1D4ED8' : '#006C49'}
                  />
                  <Text
                    style={{ color: isRefundList ? '#1D4ED8' : '#006C49' }}
                    className="font-semibold text-[11px]"
                  >
                    {folderSyncing ? '...' : 'Sync'}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => router.navigate('/(tabs)/scanner')}
                style={{ backgroundColor: accentColor }}
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full active:opacity-85"
              >
                <MaterialIcons name="qr-code-scanner" size={13} color={accentText} />
                <Text style={{ color: accentText }} className="font-semibold text-[11px]">
                  Scan
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setManagedFolder(activeFolder);
                  setFolderModalMode('manage');
                }}
                hitSlop={6}
                style={styles.headerMiniIconBtn}
              >
                <MaterialIcons name="more-vert" size={16} color="#334155" />
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Search & Courier Filter (only inside a folder) */}
        {isInsideDirectory && (searchOpen || search.length > 0) ? (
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

        {isInsideDirectory && folderParcels.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
            <View className="flex-row items-center gap-1.5 px-1">
              {FILTER_COURIERS.map((courier) => {
                const active = selectedCourier === courier;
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
                      className="px-2.5 py-1 rounded-full"
                    >
                      <Text
                        style={{ color: active ? '#FFFFFF' : '#0F172A' }}
                        className="font-medium text-[11.5px]"
                      >
                        All {folderParcels.length}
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
                    className="flex-row items-center gap-1 px-2.5 py-1 rounded-full"
                  >
                    {!active ? (
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: brand.bg,
                        }}
                      />
                    ) : null}
                    <Text
                      style={{ color: active ? brand.text : brand.tintText }}
                      className="font-medium text-[11.5px]"
                    >
                      {count > 0 ? `${courier} ${count}` : courier}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        ) : null}
      </View>
      )}

      {/* MAIN DIRECTORY VIEW: Universal Outlined Containers & 2-Col Gradient Folder Cards */}
      {!isInsideDirectory ? (
        <RootHomeView
          isRefundList={isRefundList}
          todayLabel={rootSummary.todayLabel}
          todayCount={rootSummary.todayCount}
          totalListCount={rootSummary.totalListCount}
          lastScanTime={rootSummary.lastScanTime}
          activeBatchName={rootSummary.activeBatchName}
          activeBatchFolderId={rootSummary.activeBatchFolder?.id ?? null}
          courierMix={rootSummary.courierMix}
          isTodayMix={rootSummary.isTodayMix}
          rootSearch={search}
          searchMatchedParcels={rootSummary.searchMatchedParcels}
          onOpenParcel={handleOpenParcel}
          folders={rootSummary.rootFolders}
          unfiledCount={unfiledCount}
          onResumeScan={handleResumeScan}
          onCreateFolder={() => {
            setManagedFolder(null);
            setFolderModalMode('create');
          }}
          onOpenFolder={handleNavigateFolder}
          onQuickScanFolder={handleQuickScanFolder}
          onManageFolder={(target) => {
            setManagedFolder(target);
            setFolderModalMode('manage');
          }}
          onOpenUnfiled={() => setViewingUnfiled(true)}
        />
      ) : (
        /* INSIDE A FOLDER: Subfolders Grid + Folder-Scoped Parcel Records Table */
        <View
          ref={listContainerRef}
          onLayout={() => {
            listContainerRef.current?.measureInWindow((_x, y) => {
              listContainerTopRef.current = y;
            });
          }}
          onTouchStart={handleListTouchStart}
          onTouchMove={handleListTouchMove}
          onTouchEnd={handleListTouchEnd}
          onTouchCancel={handleListTouchEnd}
          className="flex-1"
        >
          {/* Bulk Action Bar */}
          {selectionMode ? (
            <View style={styles.bulkBar}>
              <View style={styles.bulkLeft}>
                <Pressable onPress={exitSelectionMode} hitSlop={8} style={styles.bulkIconBtn}>
                  <MaterialIcons name="close" size={16} color="#FFFFFF" />
                </Pressable>
                <Text style={styles.bulkCountText}>{selectedIds.size} selected</Text>
              </View>
              <View style={styles.bulkActions}>
                <Pressable onPress={handleToggleSelectAll} style={styles.bulkPillBtn}>
                  <Text style={styles.bulkPillText}>
                    {selectedIds.size === filteredParcels.length && filteredParcels.length > 0
                      ? 'Clear'
                      : 'All'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setBulkMoveOpen(true)}
                  disabled={selectedIds.size === 0}
                  style={[styles.bulkPillBtn, selectedIds.size === 0 && styles.bulkDisabled]}
                >
                  <MaterialIcons name="drive-file-move" size={13} color="#FFFFFF" />
                  <Text style={styles.bulkPillText}>Move</Text>
                </Pressable>
                <Pressable
                  onPress={handleCopySelected}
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
                </Pressable>
              </View>
            </View>
          ) : null}

          <View
            ref={flatListWrapRef}
            onLayout={() => {
              flatListWrapRef.current?.measureInWindow((_x, y) => {
                listContainerTopRef.current = y;
              });
            }}
            className="flex-1"
          >
            <FlatList
              ref={listRef}
              data={flatItems}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              scrollEnabled={!isDragSelecting}
              getItemLayout={getItemLayout}
              stickyHeaderIndices={stickyHeaderIndices}
              onScrollBeginDrag={() => {
                if (scrollSettleTimerRef.current) {
                  clearTimeout(scrollSettleTimerRef.current);
                  scrollSettleTimerRef.current = null;
                }
                isScrollingRef.current = true;
              }}
              onScrollEndDrag={markScrollEndedSoon}
              onMomentumScrollBegin={() => {
                if (scrollSettleTimerRef.current) {
                  clearTimeout(scrollSettleTimerRef.current);
                  scrollSettleTimerRef.current = null;
                }
                isScrollingRef.current = true;
              }}
              onMomentumScrollEnd={markScrollEndedSoon}
              onScroll={(e) => {
                scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              initialNumToRender={16}
              maxToRenderPerBatch={10}
              updateCellsBatchingPeriod={24}
              windowSize={5}
              removeClippedSubviews={false}
              contentContainerStyle={
                flatItems.length === 0 ? styles.emptyContainer : styles.listContent
              }
              ListHeaderComponent={
                hasSubfoldersHeader ? (
                  <View
                    style={styles.subfolderSection}
                    onLayout={(e) => {
                      listHeaderHeightRef.current = e.nativeEvent.layout.height;
                    }}
                  >
                    {childFolders.map((sub) => (
                      <FolderListRow
                        key={sub.id}
                        folder={sub}
                        subfolderCount={treeStats.subfolderCounts[sub.id] ?? 0}
                        totalCount={treeStats.totalCounts[sub.id] ?? 0}
                        isRefundList={isRefundList}
                        onOpen={handleNavigateFolder}
                        onManage={(target) => {
                          setManagedFolder(target);
                          setFolderModalMode('manage');
                        }}
                      />
                    ))}
                  </View>
                ) : null
              }
            ListEmptyComponent={
              <View style={styles.emptyFolderBody}>
                <MaterialIcons name="qr-code-scanner" size={28} color="#94A3B8" />
                <Text style={styles.emptyTitle}>
                  {search || selectedCourier !== 'ALL'
                    ? 'No matching records'
                    : 'No records in this folder'}
                </Text>
                <Text style={styles.emptySubtitle}>
                  {activeFolder
                    ? `Scans taken from Live Camera will save directly inside "${activeFolder.name}".`
                    : 'Move records into folders to organize them.'}
                </Text>
                {activeFolder ? (
                  <Pressable
                    onPress={() => router.navigate('/(tabs)/scanner')}
                    style={[styles.emptyScanBtn, { backgroundColor: accentColor }]}
                  >
                    <MaterialIcons name="qr-code-scanner" size={16} color={accentText} />
                    <Text style={[styles.emptyScanBtnText, { color: accentText }]}>
                      Scan into {activeFolder.name}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            }
          />
          </View>
        </View>
      )}
      </Animated.View>

      {/* Floating Circular (+) Button — Creates Subfolder inside current Folder */}
      {isInsideDirectory && !selectionMode && !viewingUnfiled ? (
        <Animated.View
          style={[
            styles.fabWrap,
            { bottom: Math.max(insets.bottom, 12) + 74, transform: [{ scale: fabScale }] },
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
            accessibilityLabel={
              activeFolder ? `Create subfolder inside ${activeFolder.name}` : 'Create new folder'
            }
            style={[styles.fabButton, { backgroundColor: accentColor }]}
          >
            <MaterialIcons name="add" size={28} color={accentText} />
          </Pressable>
        </Animated.View>
      ) : null}

      {/* Create / Manage Folder Modal */}
      <FolderModal
        visible={folderModalMode !== null}
        mode={folderModalMode ?? 'create'}
        listType={activeListType}
        folder={managedFolder}
        parentPath={currentPathString}
        folderCounts={treeStats.totalCounts}
        sheetTarget={
          managedFolder ? sheetSyncConfig.folderTargets[managedFolder.id] ?? null : null
        }
        hasMasterEndpoint={hasMasterEndpoint}
        onClose={() => {
          setFolderModalMode(null);
          setManagedFolder(null);
        }}
        onCreate={async (name, anyCourier) => {
          return createFolder(name, activeListType, {
            parentId: activeFolder?.id ?? null,
            anyCourier,
            setActive: false,
          });
        }}
        onCreateAndScan={async (name, anyCourier) => {
          const created = await createFolder(name, activeListType, {
            parentId: activeFolder?.id ?? null,
            anyCourier,
            setActive: true,
          });
          router.navigate('/(tabs)/scanner');
          return created;
        }}
        onRename={renameFolder}
        onToggleAnyCourier={toggleFolderAnyCourier}
        onSaveSheetTarget={handleSaveFolderSheetTarget}
        onTestSheetTarget={handleTestFolderSheetTarget}
        onSyncFolderNow={handleSyncFolderParcels}
        onRequestMove={(folder) => setMovingFolder(folder)}
        onDelete={(id) => {
          setFolderModalMode(null);
          setManagedFolder(null);
          handleConfirmDeleteFolder(id);
        }}
      />

      {/* Move Folder Hierarchical Popup */}
      <FolderPickerPopup
        visible={movingFolder !== null}
        title={`Move "${movingFolder?.name ?? ''}"`}
        subtitle="Select a destination directory"
        listType={movingFolder?.listType ?? activeListType}
        folders={folders}
        selectedFolderId={movingFolder?.parentId ?? null}
        folderCounts={folderCounts}
        excludeFolderIds={moveExcludeIds}
        rootLabel="Home (Main Directory)"
        rootSubtitle="Top-level directory"
        onClose={() => setMovingFolder(null)}
        onSelect={async (targetParentId) => {
          if (!movingFolder) return;
          try {
            await moveFolder(movingFolder.id, targetParentId);
          } catch (err) {
            Alert.alert('Cannot move folder', err instanceof Error ? err.message : 'Invalid destination.');
          }
        }}
      />

      {/* Bulk Move Selected Records Popup */}
      <FolderPickerPopup
        visible={bulkMoveOpen}
        title={`Move ${selectedIds.size} Selected`}
        subtitle="Choose destination folder"
        listType={activeListType}
        allowCrossList={true}
        folders={folders}
        selectedFolderId={activeFolder?.id ?? null}
        folderCounts={folderCounts}
        createParentId={activeFolder?.id ?? null}
        rootLabel="Unfiled (No Folder)"
        rootSubtitle="Move outside any folder"
        onClose={() => setBulkMoveOpen(false)}
        onSelect={async (folderId, targetListType) => {
          const ids = Array.from(selectedIds);
          if (ids.length > 0) {
            await assignParcelsFolderBulk(ids, folderId, targetListType);
            exitSelectionMode();
          }
        }}
        onCreateFolder={async (name, anyCourier, parentId, targetListType) => {
          return createFolder(name, targetListType ?? activeListType, {
            parentId: parentId ?? null,
            anyCourier,
            setActive: false,
          });
        }}
      />

      {/* Batch Copy Overlay Menu (Tracking Codes / SKUs Only / Tracking + SKU TSV) */}
      {copyMenuTarget !== null ? (
        <View style={styles.copyOverlayBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCopyMenuTarget(null)}
            accessibilityLabel="Close copy menu"
          />
          <View style={styles.copyMenuCard}>
            <View style={styles.copyMenuHeader}>
              <View style={styles.copyMenuTitleCol}>
                <Text style={styles.copyMenuTitle}>Batch Copy</Text>
                <Text style={styles.copyMenuSubtitle}>
                  {copyMenuTarget === 'selected'
                    ? `${copyMenuItems.length} selected item${copyMenuItems.length === 1 ? '' : 's'}`
                    : `${copyMenuItems.length} item${copyMenuItems.length === 1 ? '' : 's'} in ${activeFolder?.name ?? 'Unfiled'}`}
                </Text>
              </View>
              <Pressable
                onPress={() => setCopyMenuTarget(null)}
                hitSlop={8}
                style={styles.copyCloseBtn}
                accessibilityLabel="Cancel copy"
              >
                <MaterialIcons name="close" size={18} color="#475569" />
              </Pressable>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => void executeBatchCopy('tracking')}
              style={styles.copyOptionBtn}
            >
              <View style={[styles.copyOptionIcon, { backgroundColor: '#ECFDF5' }]}>
                <MaterialIcons name="qr-code-2" size={18} color="#006C49" />
              </View>
              <View style={styles.copyOptionTextCol}>
                <Text style={styles.copyOptionTitle}>
                  Tracking Codes ({copyMenuItems.length})
                </Text>
                <Text style={styles.copyOptionDesc}>One tracking number per line</Text>
              </View>
              <MaterialIcons name="chevron-right" size={18} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => void executeBatchCopy('sku')}
              disabled={copyMenuSkuCount === 0}
              style={[
                styles.copyOptionBtn,
                copyMenuSkuCount === 0 && styles.copyOptionDisabled,
              ]}
            >
              <View style={[styles.copyOptionIcon, { backgroundColor: '#EFF6FF' }]}>
                <MaterialIcons name="inventory-2" size={18} color="#1E3A8A" />
              </View>
              <View style={styles.copyOptionTextCol}>
                <Text style={styles.copyOptionTitle}>
                  SKUs Only ({copyMenuSkuCount} with SKU)
                </Text>
                <Text style={styles.copyOptionDesc}>
                  {copyMenuSkuCount === 0
                    ? 'No SKUs saved in these records yet'
                    : 'Non-empty SKUs, one per line'}
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={18} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => void executeBatchCopy('tsv')}
              style={styles.copyOptionBtn}
            >
              <View style={[styles.copyOptionIcon, { backgroundColor: '#F1F5F9' }]}>
                <MaterialIcons name="table-rows" size={18} color="#0F172A" />
              </View>
              <View style={styles.copyOptionTextCol}>
                <Text style={styles.copyOptionTitle}>
                  Tracking + SKU (Sheet TSV)
                </Text>
                <Text style={styles.copyOptionDesc}>
                  Tab-separated for 2-column Sheets/Excel paste
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={18} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rootHeader: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  rootHeaderScans: {
    backgroundColor: '#F8FAFC',
  },
  rootHeaderRefund: {
    backgroundColor: '#EFF6FF',
    borderBottomColor: '#BFDBFE',
  },
  rootHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rootHeaderBrand: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rootHeaderIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rootHeaderIconBoxScans: {
    backgroundColor: '#ECFDF5',
  },
  rootHeaderIconBoxRefund: {
    backgroundColor: '#1E3A8A',
  },
  rootHeaderTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  rootHeaderTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  rootHeaderSubtitle: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    lineHeight: 16,
  },
  rootHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  rootIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  rootCsvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: '#006C49',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  rootCsvText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: '#FFFFFF',
  },
  rootSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 8 : 2,
  },
  rootSearchInput: {
    flex: 1,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 13,
    color: '#0F172A',
    paddingVertical: 4,
  },
  pendingDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  pathBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pathBarBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
  },
  pathBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 3,
  },
  pathSegmentBtn: {
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 4,
  },
  pathSegmentText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    color: '#475569',
    maxWidth: 160,
  },
  pathSegmentCurrent: {
    fontFamily: 'Inter_700Bold',
    color: '#0F172A',
  },
  pathSegmentActivePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pathSegmentActiveText: {
    fontFamily: 'Inter_700Bold',
    color: '#FFFFFF',
    fontSize: 12,
  },
  headerMiniIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rootGridContent: {
    paddingBottom: 152,
    flexGrow: 1,
  },
  folderListWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  folderListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  folderListMain: {
    flex: 1,
    minWidth: 0,
  },
  folderListName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: '#0F172A',
  },
  folderListAnyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  folderListCount: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11,
    color: '#64748B',
    marginRight: 2,
  },
  folderMoreBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subfolderSection: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  emptyExplorer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 64,
    gap: 10,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 18,
    color: '#64748B',
    textAlign: 'center',
  },
  emptyFolderBody: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 42,
    gap: 8,
  },
  emptyScanBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  emptyScanBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
  },
  bulkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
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
    gap: 5,
  },
  bulkPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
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
  stickySectionWrap: {
    backgroundColor: '#FFFFFF',
    zIndex: 2,
    elevation: 2,
  },
  tableHeader: {
    height: COL_HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    paddingHorizontal: 6,
  },
  colHeaderText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 7.5,
    letterSpacing: 0.25,
    color: '#475569',
  },
  colHeaderNum: { width: 22, textAlign: 'center' },
  colHeaderImg: { width: 20, textAlign: 'center' },
  colHeaderCode: { flex: 1.6, paddingLeft: 4 },
  colHeaderSku: { flex: 1, paddingLeft: 4 },
  colHeaderCourier: { width: 48, textAlign: 'center' },
  colHeaderTime: { width: 56, textAlign: 'right' },
  listContent: { paddingBottom: 152 },
  emptyContainer: { paddingBottom: 152, flexGrow: 1 },
  sectionHeader: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  sectionHeaderNormal: { backgroundColor: '#E2E8F0' },
  sectionHeaderRefund: { backgroundColor: '#EFF6FF' },
  sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  sectionHeaderTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 10.5, flex: 1 },
  sectionCountBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  sectionCountBadgeNormal: { backgroundColor: 'rgba(255,255,255,0.75)' },
  sectionCountBadgeRefund: { backgroundColor: '#DBEAFE' },
  sectionHeaderCount: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 9.5, fontVariant: ['tabular-nums'] },
  sectionHeaderTextNormal: { color: '#0F172A' },
  sectionHeaderCountNormal: { color: '#334155' },
  sectionHeaderTextRefund: { color: '#0F294D' },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 6,
  },
  rowSelected: { backgroundColor: '#ECFDF5' },
  checkboxCol: { width: 22, alignItems: 'center', justifyContent: 'center' },
  numText: {
    width: 22,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 8,
    color: '#64748B',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  imgCol: { width: 20, alignItems: 'center', justifyContent: 'center' },
  photoBtn: {
    width: 16,
    height: 16,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  photoBtnSaved: { backgroundColor: '#ECFDF5', borderColor: 'rgba(16, 185, 129, 0.35)' },
  photoBtnEmpty: { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
  codeCol: { flex: 1.6, minWidth: 0, paddingLeft: 4, paddingRight: 3 },
  trackingText: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 8.5, color: '#0F172A' },
  skuCol: { flex: 1, minWidth: 0, paddingLeft: 4, paddingRight: 3 },
  skuText: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 8, color: '#334155' },
  skuTextEmpty: { color: '#94A3B8' },
  courierCol: { width: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 1 },
  courierBadge: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, borderWidth: 1, maxWidth: '100%' },
  courierText: { fontFamily: 'Inter_600SemiBold', fontSize: 7.5 },
  timeCol: { width: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  timeText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 8,
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  syncDot: { width: 4, height: 4, borderRadius: 2 },
  fabWrap: { position: 'absolute', right: 16, zIndex: 45 },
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
  copyOverlayBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11, 15, 20, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 80,
  },
  copyMenuCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    padding: 16,
    gap: 10,
  },
  copyMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  copyMenuTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  copyMenuTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
    color: '#0F172A',
  },
  copyMenuSubtitle: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11.5,
    color: '#475569',
  },
  copyCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  copyOptionDisabled: {
    opacity: 0.45,
  },
  copyOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyOptionTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  copyOptionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    color: '#0F172A',
  },
  copyOptionDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
    color: '#475569',
  },
});
