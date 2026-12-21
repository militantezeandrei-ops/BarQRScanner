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
  formatDateHeading,
  formatDateTime,
  getChildFolders,
  getDescendantFolderIds,
  getFolderBreadcrumb,
  getFolderPathString,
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
const ROW_HEIGHT = 24;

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

const FolderGridCard = React.memo(function FolderGridCard({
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
  const accentColor = isRefundList ? '#DC2626' : '#047857';
  const accentBg = isRefundList ? '#FEF2F2' : '#ECFDF5';
  const accentBorder = isRefundList ? '#FECACA' : '#A7F3D0';

  const summaryParts: string[] = [];
  if (subfolderCount > 0) {
    summaryParts.push(`${subfolderCount} folder${subfolderCount === 1 ? '' : 's'}`);
  }
  summaryParts.push(`${totalCount} item${totalCount === 1 ? '' : 's'}`);

  return (
    <Pressable
      onPress={() => onOpen(folder.id)}
      onLongPress={() => onManage(folder)}
      accessibilityRole="button"
      accessibilityLabel={`Open folder ${folder.name}`}
      style={[
        styles.folderCard,
        {
          borderColor: accentBorder,
        },
      ]}
    >
      <View style={styles.folderCardTopRow}>
        <View style={[styles.folderIconBox, { backgroundColor: accentBg }]}>
          <MaterialIcons name="folder" size={24} color={accentColor} />
        </View>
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
      </View>

      <Text style={styles.folderCardName} numberOfLines={2}>
        {folder.name}
      </Text>

      <View style={styles.folderCardMetaRow}>
        <Text style={styles.folderCardMeta} numberOfLines={1}>
          {summaryParts.join(' · ')}
        </Text>
      </View>

      {folder.anyCourier ? (
        <View style={[styles.folderTag, { backgroundColor: accentBg }]}>
          <Text style={[styles.folderTagText, { color: accentColor }]}>Any Courier</Text>
        </View>
      ) : null}
    </Pressable>
  );
});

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
  return (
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
  folderPathLabel,
  hasImage,
  onEdit,
  onOpenDetails,
  onOpenOrganize,
  onCopySingle,
  onPhotoPress,
  onDeleteSingle,
}: {
  parcel: ParcelRecord;
  folderPathLabel: string;
  hasImage: boolean;
  onEdit: (id: string) => void;
  onOpenDetails: (id: string) => void;
  onOpenOrganize: (parcel: ParcelRecord) => void;
  onCopySingle: (trackingNumber: string) => void;
  onPhotoPress: (id: string, hasImage: boolean) => void;
  onDeleteSingle: (parcel: ParcelRecord) => void;
}) {
  const expandOpacity = useRef(new Animated.Value(0)).current;
  const expandTranslateY = useRef(new Animated.Value(-5)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(expandOpacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(expandTranslateY, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start();
  }, [expandOpacity, expandTranslateY]);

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
      <View style={styles.expandedGrid}>
        <View style={styles.expandedFieldFull}>
          <Text style={styles.expandedLabel}>TRACKING NUMBER</Text>
          <Text style={styles.expandedValueMono} selectable>
            {parcel.trackingNumber}
          </Text>
        </View>
        <View style={styles.expandedFieldHalf}>
          <Text style={styles.expandedLabel}>SKU (OPTIONAL)</Text>
          <Text style={styles.expandedValueMono}>
            {parcel.sku || '—'}
          </Text>
        </View>
        <View style={styles.expandedFieldHalf}>
          <Text style={styles.expandedLabel}>FORMAT</Text>
          <Text style={styles.expandedValueMono}>
            {parcel.barcodeFormat === 'QR_CODE' ? 'QR' : parcel.barcodeFormat}
          </Text>
        </View>
        <View style={styles.expandedFieldHalf}>
          <Text style={styles.expandedLabel}>SCANNED</Text>
          <Text style={styles.expandedValue}>
            {formatDateTime(parcel.scannedAt)}
          </Text>
        </View>
        <View style={styles.expandedFieldHalf}>
          <Text style={styles.expandedLabel}>FOLDER</Text>
          <Text style={styles.expandedValue} numberOfLines={1}>
            {folderPathLabel || 'Unfiled'}
          </Text>
        </View>
      </View>

      <View style={styles.expandedActionsRow}>
        <Pressable onPress={() => onEdit(parcel.id)} style={styles.expandedActionPrimary}>
          <MaterialIcons name="edit" size={14} color="#002113" />
          <Text style={styles.expandedActionPrimaryText}>Edit</Text>
        </Pressable>
        <Pressable onPress={() => onOpenOrganize(parcel)} style={styles.expandedActionBtn}>
          <MaterialIcons name="drive-file-move" size={14} color="#047857" />
          <Text style={styles.expandedActionText}>Organize</Text>
        </Pressable>
        <Pressable onPress={() => onOpenDetails(parcel.id)} style={styles.expandedActionBtn}>
          <MaterialIcons name="open-in-new" size={14} color="#334155" />
          <Text style={styles.expandedActionText}>Details</Text>
        </Pressable>
        <Pressable onPress={() => onCopySingle(parcel.trackingNumber)} style={styles.expandedActionBtn}>
          <MaterialIcons name="content-copy" size={14} color="#334155" />
          <Text style={styles.expandedActionText}>Copy</Text>
        </Pressable>
        <Pressable onPress={() => onPhotoPress(parcel.id, hasImage)} style={styles.expandedActionBtn}>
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
  folderPathLabel,
  timeHms,
  hasImage,
  selectionMode,
  isSelected,
  isExpanded,
  onPressRow,
  onLongPressRow,
  onPhotoPress,
  onEdit,
  onOpenDetails,
  onOpenOrganize,
  onCopySingle,
  onDeleteSingle,
}: {
  rowNumber: number;
  parcel: ParcelRecord;
  folderPathLabel: string;
  timeHms: string;
  hasImage: boolean;
  selectionMode: boolean;
  isSelected: boolean;
  isExpanded: boolean;
  onPressRow: (id: string) => void;
  onLongPressRow: (id: string) => void;
  onPhotoPress: (id: string, hasImage: boolean) => void;
  onEdit: (id: string) => void;
  onOpenDetails: (id: string) => void;
  onOpenOrganize: (parcel: ParcelRecord) => void;
  onCopySingle: (trackingNumber: string) => void;
  onDeleteSingle: (parcel: ParcelRecord) => void;
}) {
  const brand = COURIER_COLORS[parcel.courier];
  const dotColor = syncDotColor(parcel.syncStatus);

  return (
    <View>
      <Pressable
        onPress={() => onPressRow(parcel.id)}
        onLongPress={() => onLongPressRow(parcel.id)}
        delayLongPress={280}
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
              size={16}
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
              { backgroundColor: brand.tintBg, borderColor: brand.tintBorder },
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
          folderPathLabel={folderPathLabel}
          hasImage={hasImage}
          onEdit={onEdit}
          onOpenDetails={onOpenDetails}
          onOpenOrganize={onOpenOrganize}
          onCopySingle={onCopySingle}
          onPhotoPress={onPhotoPress}
          onDeleteSingle={onDeleteSingle}
        />
      ) : null}
    </View>
  );
});

export default function FileExplorerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();

  const activeListType = useScannerStore((s) => s.activeListType);
  const folders = useScannerStore((s) => s.folders);
  const folderCounts = useScannerStore((s) => s.folderCounts);
  const folderParcels = useScannerStore((s) => s.folderParcels);
  const unfiledNormalCount = useScannerStore((s) => s.unfiledNormalCount);
  const unfiledRefundCount = useScannerStore((s) => s.unfiledRefundCount);
  const activeNormalFolderId = useScannerStore((s) => s.activeNormalFolderId);
  const activeRefundFolderId = useScannerStore((s) => s.activeRefundFolderId);
  const setActiveFolder = useScannerStore((s) => s.setActiveFolder);
  const loadFolderParcels = useScannerStore((s) => s.loadFolderParcels);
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

  const [viewingUnfiled, setViewingUnfiled] = useState(false);
  const isInsideDirectory = activeFolder !== null || viewingUnfiled;

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});

  // Folder modals
  const [folderModalMode, setFolderModalMode] = useState<'create' | 'manage' | null>(null);
  const [managedFolder, setManagedFolder] = useState<FolderRecord | null>(null);
  const [movingFolder, setMovingFolder] = useState<FolderRecord | null>(null);

  // Organize / Bulk Move popup
  const [organizeTarget, setOrganizeTarget] = useState<ParcelRecord | null>(null);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);

  // Hold-and-hover drag-to-select state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isDragSelecting, setIsDragSelecting] = useState(false);
  const isDragSelectingRef = useRef(false);
  const toggledInGestureRef = useRef<Set<string>>(new Set());
  const listContainerRef = useRef<View>(null);
  const listContainerTopRef = useRef<number>(0);
  const scrollOffsetRef = useRef<number>(0);
  const itemLayoutsRef = useRef<ItemLayoutEntry[]>([]);
  const listRef = useRef<FlatList<TableListItem>>(null);
  const fabScale = useRef(new Animated.Value(1)).current;

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setIsDragSelecting(false);
    isDragSelectingRef.current = false;
    toggledInGestureRef.current.clear();
  }, []);

  // Load ONLY the opened folder's parcels (never load/render all rows at root!)
  useEffect(() => {
    if (!isFocused) return;
    if (activeFolder) {
      void loadFolderParcels(activeListType, activeFolder.id);
    } else if (viewingUnfiled) {
      void loadFolderParcels(activeListType, null);
    }
  }, [isFocused, activeListType, activeFolder, viewingUnfiled, loadFolderParcels]);

  // Reset transient states when switching listType or folder
  useEffect(() => {
    setSelectedCourier('ALL');
    setSearch('');
    setSearchOpen(false);
    setExpandedRowIds({});
    exitSelectionMode();
    scrollOffsetRef.current = 0;
  }, [activeListType, activeFolderId, viewingUnfiled, exitSelectionMode]);

  useEffect(() => {
    if (activeFolder !== null && viewingUnfiled) {
      setViewingUnfiled(false);
    }
  }, [activeFolder, viewingUnfiled]);

  useEffect(() => {
    setViewingUnfiled(false);
  }, [activeListType]);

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
  }, [isFocused, selectionMode, exitSelectionMode, viewingUnfiled, activeFolder, activeListType, setActiveFolder]);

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

  // Build table rows ONLY when inside a folder or viewing Unfiled
  const { courierCounts, filteredParcels, flatItems, itemLayouts } = useMemo(() => {
    if (!isInsideDirectory) {
      return {
        courierCounts: new Map<CourierCode, number>(),
        filteredParcels: [] as ParcelRecord[],
        flatItems: [] as TableListItem[],
        itemLayouts: [] as ItemLayoutEntry[],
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
    let offset = 0;
    let dateIdx = 0;

    for (const [dateKey, bucket] of groups.entries()) {
      const expandKey = `${activeListType}:${activeFolder?.id ?? 'unfiled'}:${dateKey}`;
      const isExpanded = q.length > 0 ? true : expandKey in expandedDates ? expandedDates[expandKey] : dateIdx === 0;
      const hdrItem: TableListItem = {
        kind: 'header',
        id: `hdr-${expandKey}`,
        dateKey,
        heading: formatDateHeading(dateKey),
        count: bucket.length,
        expanded: isExpanded,
        isRefundList,
      };
      items.push(hdrItem);
      layouts.push({ length: HEADER_HEIGHT, offset, item: hdrItem });
      offset += HEADER_HEIGHT;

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

    return { courierCounts: counts, filteredParcels: filtered, flatItems: items, itemLayouts: layouts };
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
  const hasAnyExpandedRow = useMemo(
    () => Object.values(expandedRowIds).some(Boolean),
    [expandedRowIds]
  );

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
      if (selectionMode) {
        toggleParcelSelection(id);
        return;
      }
      setExpandedRowIds((prev) => ({ ...prev, [id]: !prev[id] }));
    },
    [selectionMode, toggleParcelSelection]
  );

  const handleLongPressRow = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    listContainerRef.current?.measureInWindow((_x, y) => {
      listContainerTopRef.current = y;
    });
    setExpandedRowIds({});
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

  const handleListTouchMove = useCallback((e: GestureResponderEvent) => {
    if (!isDragSelectingRef.current) return;
    const pageY = e.nativeEvent.pageY;
    const contentY = pageY - listContainerTopRef.current + scrollOffsetRef.current;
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
    if (isDragSelectingRef.current) {
      isDragSelectingRef.current = false;
      setIsDragSelecting(false);
      toggledInGestureRef.current.clear();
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

  const handleCopyFolderAll = useCallback(async () => {
    if (filteredParcels.length === 0) return;
    await Clipboard.setStringAsync(filteredParcels.map((p) => p.trackingNumber).join('\n'));
    useNotificationStore.getState().notify({
      type: 'info',
      title: `Copied ${filteredParcels.length} code${filteredParcels.length === 1 ? '' : 's'}`,
      subtitle: activeFolder?.name ?? 'Unfiled',
      badge: 'COPY',
    });
  }, [filteredParcels, activeFolder]);

  const handleCopySelected = useCallback(async () => {
    const chosen = filteredParcels.filter((p) => selectedIds.has(p.id));
    if (chosen.length === 0) return;
    await Clipboard.setStringAsync(chosen.map((p) => p.trackingNumber).join('\n'));
    useNotificationStore.getState().notify({
      type: 'info',
      title: `Copied ${chosen.length} selected`,
      subtitle: 'Tracking codes copied',
      badge: 'COPY',
    });
  }, [filteredParcels, selectedIds]);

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

  const handleDeleteSingle = useCallback(
    (parcel: ParcelRecord) => {
      Alert.alert('Delete Item', `Remove ${parcel.trackingNumber}?`, [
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
      ]);
    },
    [removeParcel]
  );

  const handleToggleSelectAll = useCallback(() => {
    const allIds = filteredParcels.map((p) => p.id);
    if (allIds.length === 0) return;
    setSelectedIds((prev) => (prev.size === allIds.length ? new Set() : new Set(allIds)));
  }, [filteredParcels]);

  const handleEdit = useCallback(
    (id: string) => router.push({ pathname: '/organizer/[id]', params: { id } }),
    [router]
  );
  const handleOpenDetails = useCallback(
    (id: string) => router.push({ pathname: '/parcel/[id]', params: { id } }),
    [router]
  );
  const handlePhotoPress = useCallback(
    (id: string, hasImage: boolean) => {
      if (hasImage) router.push({ pathname: '/viewer/[id]', params: { id } });
      else router.push({ pathname: '/(tabs)/scanner', params: { captureForId: id } });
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
            onToggleDate={handleToggleDate}
          />
        );
      }
      return (
        <ParcelTableRow
          rowNumber={item.rowNumber}
          parcel={item.parcel}
          folderPathLabel={currentPathString}
          timeHms={item.timeHms}
          hasImage={item.hasImage}
          selectionMode={selectionMode}
          isSelected={selectedIds.has(item.parcel.id)}
          isExpanded={Boolean(expandedRowIds[item.parcel.id])}
          onPressRow={handlePressRow}
          onLongPressRow={handleLongPressRow}
          onPhotoPress={handlePhotoPress}
          onEdit={handleEdit}
          onOpenDetails={handleOpenDetails}
          onOpenOrganize={setOrganizeTarget}
          onCopySingle={handleCopySingle}
          onDeleteSingle={handleDeleteSingle}
        />
      );
    },
    [
      handleToggleDate,
      currentPathString,
      selectionMode,
      selectedIds,
      expandedRowIds,
      handlePressRow,
      handleLongPressRow,
      handlePhotoPress,
      handleEdit,
      handleOpenDetails,
      handleCopySingle,
      handleDeleteSingle,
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
  const accentColor = isRefundList ? '#EF4444' : '#10B981';
  const accentText = isRefundList ? '#FFFFFF' : '#002113';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      {/* Sticky Top Header */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-3 pt-2 pb-2 gap-2">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 min-w-0 flex-row items-center gap-2">
            <MaterialIcons
              name={isInsideDirectory ? 'folder-open' : 'folder'}
              size={20}
              color={isRefundList ? '#DC2626' : '#047857'}
            />
            <Text
              numberOfLines={1}
              className={`font-bold text-base ${
                isRefundList ? 'text-duplicate' : 'text-light-on-surface'
              }`}
            >
              {isRefundList ? 'Refund/Cancel' : 'Scans'}
            </Text>
          </View>

          <View className="flex-row items-center gap-1.5 shrink-0">
            {isInsideDirectory && filteredParcels.length > 0 ? (
              <Pressable
                onPress={() => void handleCopyFolderAll()}
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-light-secondary active:opacity-85"
              >
                <MaterialIcons name="content-copy" size={13} color="#FFFFFF" />
                <Text className="font-medium text-xs text-white">
                  Copy ({filteredParcels.length})
                </Text>
              </Pressable>
            ) : null}

            {isInsideDirectory ? (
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
            ) : null}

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
              className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-light-primary active:opacity-90"
            >
              <MaterialIcons name="download" size={14} color="#FFFFFF" />
              <Text className="font-medium text-xs text-light-on-primary">CSV</Text>
            </Pressable>
          </View>
        </View>

        {/* Sticky Breadcrumb Navigation Path */}
        {isInsideDirectory ? (
          <View className="flex-row items-center justify-between gap-2">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="flex-1 -mx-1"
              contentContainerStyle={styles.breadcrumbScroll}
            >
              <Pressable
                onPress={() => handleNavigateFolder(null)}
                style={styles.breadcrumbChip}
              >
                <MaterialIcons name="home" size={14} color="#334155" />
                <Text style={styles.breadcrumbText}>Home</Text>
              </Pressable>

              {viewingUnfiled ? (
                <>
                  <MaterialIcons name="chevron-right" size={16} color="#94A3B8" />
                  <View style={[styles.breadcrumbChip, styles.breadcrumbChipActive]}>
                    <Text style={styles.breadcrumbActiveText}>Unfiled</Text>
                  </View>
                </>
              ) : (
                breadcrumb.map((node, idx) => {
                  const isLast = idx === breadcrumb.length - 1;
                  return (
                    <React.Fragment key={node.id}>
                      <MaterialIcons name="chevron-right" size={16} color="#94A3B8" />
                      <Pressable
                        onPress={() => {
                          if (!isLast) handleNavigateFolder(node.id);
                        }}
                        style={[
                          styles.breadcrumbChip,
                          isLast && {
                            backgroundColor: isRefundList ? '#FEF2F2' : '#ECFDF5',
                            borderColor: isRefundList ? '#FECACA' : '#A7F3D0',
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.breadcrumbText,
                            isLast && {
                              color: isRefundList ? '#991B1B' : '#065F46',
                              fontFamily: 'Inter_700Bold',
                            },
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

            <View className="flex-row items-center gap-1 shrink-0">
              {activeFolder ? (
                <>
                  <Pressable
                    onPress={() => router.push('/(tabs)/scanner')}
                    style={{ backgroundColor: accentColor }}
                    className="flex-row items-center gap-1 px-2.5 py-1 rounded-full active:opacity-85"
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
                </>
              ) : null}
            </View>
          </View>
        ) : (
          <View className="flex-row items-center gap-1.5">
            <MaterialIcons name="home" size={14} color="#64748B" />
            <Text style={styles.rootHintText}>
              Main Directory · {childFolders.length} folder{childFolders.length === 1 ? '' : 's'}
            </Text>
          </View>
        )}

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

      {/* MAIN DIRECTORY VIEW: Folders ONLY (NO parcel records table at root!) */}
      {!isInsideDirectory ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={styles.rootGridContent}
        >
          {childFolders.length === 0 && unfiledCount === 0 ? (
            <View style={styles.emptyExplorer}>
              <View
                style={[
                  styles.emptyIconCircle,
                  {
                    backgroundColor: isRefundList ? '#FEF2F2' : '#ECFDF5',
                    borderColor: isRefundList ? '#FECACA' : '#A7F3D0',
                  },
                ]}
              >
                <MaterialIcons
                  name="create-new-folder"
                  size={34}
                  color={isRefundList ? '#DC2626' : '#047857'}
                />
              </View>
              <Text style={styles.emptyTitle}>No folders yet</Text>
              <Text style={styles.emptySubtitle}>
                Tap the floating + button to create a folder. Open any folder to scan and view its records.
              </Text>
            </View>
          ) : (
            <View style={styles.folderGrid}>
              {childFolders.map((folder) => (
                <FolderGridCard
                  key={folder.id}
                  folder={folder}
                  subfolderCount={treeStats.subfolderCounts[folder.id] ?? 0}
                  totalCount={treeStats.totalCounts[folder.id] ?? 0}
                  isRefundList={isRefundList}
                  onOpen={handleNavigateFolder}
                  onManage={(target) => {
                    setManagedFolder(target);
                    setFolderModalMode('manage');
                  }}
                />
              ))}

              {unfiledCount > 0 ? (
                <Pressable
                  onPress={() => setViewingUnfiled(true)}
                  style={[styles.folderCard, styles.unfiledCard]}
                >
                  <View style={styles.folderCardTopRow}>
                    <View style={[styles.folderIconBox, { backgroundColor: '#F1F5F9' }]}>
                      <MaterialIcons name="inbox" size={24} color="#475569" />
                    </View>
                  </View>
                  <Text style={styles.folderCardName}>Unfiled</Text>
                  <Text style={styles.folderCardMeta}>
                    {unfiledCount} item{unfiledCount === 1 ? '' : 's'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </ScrollView>
      ) : (
        /* INSIDE A FOLDER: Subfolders Grid + Folder-Scoped Parcel Records Table */
        <View
          ref={listContainerRef}
          onLayout={() => {
            listContainerRef.current?.measureInWindow((_x, y) => {
              listContainerTopRef.current = y;
            });
          }}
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
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Table Column Header */}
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

          <FlatList
            ref={listRef}
            data={flatItems}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            scrollEnabled={!isDragSelecting}
            getItemLayout={hasAnyExpandedRow ? undefined : getItemLayout}
            onScroll={(e) => {
              scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
            }}
            scrollEventThrottle={16}
            initialNumToRender={34}
            maxToRenderPerBatch={18}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android' && !hasAnyExpandedRow && !isDragSelecting}
            contentContainerStyle={
              flatItems.length === 0 ? styles.emptyContainer : styles.listContent
            }
            ListHeaderComponent={
              !viewingUnfiled && childFolders.length > 0 ? (
                <View style={styles.subfolderSection}>
                  <Text style={styles.subfolderSectionTitle}>
                    SUBFOLDERS ({childFolders.length})
                  </Text>
                  <View style={styles.folderGrid}>
                    {childFolders.map((sub) => (
                      <FolderGridCard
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
                    onPress={() => router.push('/(tabs)/scanner')}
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
      )}

      {/* Floating Circular (+) Button — Creates Root Folder at Home or Subfolder inside current Folder */}
      {!selectionMode && !viewingUnfiled ? (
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
          router.push('/(tabs)/scanner');
          return created;
        }}
        onRename={renameFolder}
        onToggleAnyCourier={toggleFolderAnyCourier}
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

      {/* Single-Item Organize Popup */}
      <FolderPickerPopup
        visible={organizeTarget !== null}
        title="Organize to Folder"
        subtitle={organizeTarget?.trackingNumber}
        listType={organizeTarget?.listType ?? activeListType}
        folders={folders}
        selectedFolderId={organizeTarget?.folderId ?? null}
        folderCounts={folderCounts}
        createParentId={activeFolder?.id ?? null}
        rootLabel="Unfiled (No Folder)"
        rootSubtitle="Keep outside any folder"
        onClose={() => setOrganizeTarget(null)}
        onSelect={async (folderId) => {
          if (organizeTarget) {
            await assignParcelFolder(organizeTarget.id, folderId);
          }
        }}
        onCreateFolder={async (name, anyCourier, parentId) => {
          return createFolder(name, organizeTarget?.listType ?? activeListType, {
            parentId: parentId ?? null,
            anyCourier,
            setActive: false,
          });
        }}
      />

      {/* Bulk Move Selected Records Popup */}
      <FolderPickerPopup
        visible={bulkMoveOpen}
        title={`Move ${selectedIds.size} Selected`}
        subtitle="Choose destination folder"
        listType={activeListType}
        folders={folders}
        selectedFolderId={activeFolder?.id ?? null}
        folderCounts={folderCounts}
        createParentId={activeFolder?.id ?? null}
        rootLabel="Unfiled (No Folder)"
        rootSubtitle="Move outside any folder"
        onClose={() => setBulkMoveOpen(false)}
        onSelect={async (folderId) => {
          const ids = Array.from(selectedIds);
          if (ids.length > 0) {
            await assignParcelsFolderBulk(ids, folderId);
            exitSelectionMode();
          }
        }}
        onCreateFolder={async (name, anyCourier, parentId) => {
          return createFolder(name, activeListType, {
            parentId: parentId ?? null,
            anyCourier,
            setActive: false,
          });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  breadcrumbScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  breadcrumbChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  breadcrumbChipActive: {
    backgroundColor: '#E2E8F0',
    borderColor: '#CBD5E1',
  },
  breadcrumbText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    color: '#334155',
    maxWidth: 140,
  },
  breadcrumbActiveText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11.5,
    color: '#0F172A',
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
  rootHintText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    color: '#64748B',
  },
  rootGridContent: {
    padding: 12,
    paddingBottom: 152,
    flexGrow: 1,
  },
  folderGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  folderCard: {
    width: '48.4%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  unfiledCard: {
    borderColor: '#CBD5E1',
  },
  folderCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  folderIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderMoreBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderCardName: {
    fontFamily: 'Inter_700Bold',
    fontSize: 13.5,
    lineHeight: 17,
    color: '#0F172A',
  },
  folderCardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  folderCardMeta: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: '#64748B',
  },
  folderTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  folderTagText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 9.5,
  },
  subfolderSection: {
    padding: 10,
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  subfolderSectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    letterSpacing: 0.5,
    color: '#64748B',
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
  colHeaderNum: { width: 26, textAlign: 'center' },
  colHeaderImg: { width: 22, textAlign: 'center' },
  colHeaderCode: { flex: 1, paddingLeft: 4 },
  colHeaderSku: { width: 58, paddingHorizontal: 3 },
  colHeaderCourier: { width: 66, textAlign: 'center' },
  colHeaderTime: { width: 50, textAlign: 'right' },
  listContent: { paddingBottom: 152 },
  emptyContainer: { paddingBottom: 152, flexGrow: 1 },
  sectionHeader: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  sectionHeaderNormal: { backgroundColor: '#E2E8F0' },
  sectionHeaderRefund: { backgroundColor: '#FEF2F2' },
  sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  sectionHeaderTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 11.5, flex: 1 },
  sectionCountBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  sectionCountBadgeNormal: { backgroundColor: 'rgba(255,255,255,0.75)' },
  sectionCountBadgeRefund: { backgroundColor: '#FEE2E2' },
  sectionHeaderCount: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 10.5 },
  sectionHeaderTextNormal: { color: '#0F172A' },
  sectionHeaderCountNormal: { color: '#334155' },
  sectionHeaderTextRefund: { color: '#991B1B' },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 8,
  },
  rowSelected: { backgroundColor: '#ECFDF5' },
  rowExpanded: { backgroundColor: '#F8FAFC' },
  checkboxCol: { width: 26, alignItems: 'center', justifyContent: 'center' },
  numText: {
    width: 26,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 9.5,
    color: '#64748B',
    textAlign: 'center',
  },
  imgCol: { width: 22, alignItems: 'center', justifyContent: 'center' },
  photoBtn: {
    width: 17,
    height: 17,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  photoBtnSaved: { backgroundColor: '#ECFDF5', borderColor: 'rgba(16, 185, 129, 0.35)' },
  photoBtnEmpty: { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
  codeCol: { flex: 1, minWidth: 0, paddingLeft: 4, paddingRight: 3 },
  trackingText: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 9.8, color: '#0F172A' },
  skuCol: { width: 58, paddingHorizontal: 3 },
  skuText: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 9, color: '#0F172A' },
  skuEmptyText: { fontFamily: 'Inter_400Regular', fontSize: 9, color: '#94A3B8' },
  courierCol: { width: 66, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  courierBadge: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, borderWidth: 1, maxWidth: '100%' },
  courierText: { fontFamily: 'Inter_600SemiBold', fontSize: 8.5 },
  timeCol: { width: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  timeText: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 9, color: '#475569' },
  syncDot: { width: 5, height: 5, borderRadius: 2.5 },
  expandedCard: {
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  expandedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  expandedFieldFull: { width: '100%', gap: 1 },
  expandedFieldHalf: { width: '48%', gap: 1 },
  expandedLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 9.5, letterSpacing: 0.4, color: '#64748B' },
  expandedValue: { fontFamily: 'Inter_500Medium', fontSize: 11.5, color: '#0F172A' },
  expandedValueMono: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 11.5, color: '#0F172A' },
  expandedActionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  expandedActionPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#10B981',
  },
  expandedActionPrimaryText: { fontFamily: 'Inter_700Bold', fontSize: 11, color: '#002113' },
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
  expandedActionDelete: { borderColor: '#FECACA', backgroundColor: '#FEF2F2', paddingHorizontal: 8 },
  expandedActionText: { fontFamily: 'Inter_600SemiBold', fontSize: 10.5, color: '#334155' },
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
});
