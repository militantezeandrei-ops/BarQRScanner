import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BarcodeFormat,
  BatchRecord,
  buildOrganizedImagePath,
  canMoveFolder,
  CourierCode,
  COURIERS,
  FolderRecord,
  formatDateFolder,
  formatTime12h,
  getDescendantFolderIds,
  getFolderDepth,
  MAX_FOLDER_DEPTH,
  normalizeFolderName,
  normalizeSku,
  ParcelListType,
  ParcelRecord,
  ScannerSettings,
  validateScanForAnyCourier,
  validateScanForSelectedCourier,
} from '@scantrack/shared';
import {
  assignParcelsFolderBulk as assignParcelsFolderBulkDb,
  clearAllLocalData,
  clearParcelLocalPhoto,
  closeBatchById,
  createBatch,
  deleteFoldersSubtree,
  deleteParcelById,
  deleteParcelsByIds,
  enqueueSyncItem,
  findDuplicateTracking,
  getActiveBatch,
  getDatabase,
  insertFolder,
  insertParcelWithSync,
  listBatches,
  listFolders,
  listParcels,
  listParcelsByFolder,
  moveFolderById,
  renameFolderById,
  updateFolderAnyCourierById,
  updateParcelFolder,
  updateParcelListType,
  updateParcelLocalPhoto,
  updateParcelOrganization,
  updateParcelSku as updateParcelSkuDb,
} from '../lib/sqlite';
import { playDuplicateAlert, playSuccessBell } from '../lib/sound';
import {
  clearAllLocalPhotos,
  deleteLocalParcelPhoto,
  getImageExtensionFromUri,
  moveOrganizedParcelPhoto,
  saveOrganizedParcelPhoto,
} from '../lib/imageStorage';
import { isSupabaseConfigured } from '../lib/supabase';
import { autoSyncParcelToSheetIfEnabled } from '../lib/sheetSync';
import { useAuthStore } from './useAuthStore';
import { useNotificationStore } from './useNotificationStore';
import { registerSyncCompleteListener, useSyncStore } from './useSyncStore';

export interface ParcelDisplayMeta {
  dateKey: string;
  timeHms: string;
  trackingLower: string;
  courierLower: string;
  folderLower: string;
  skuLower: string;
}

export interface LastScanFeedback {
  type: 'success' | 'duplicate';
  parcel: ParcelRecord;
  originalParcel?: ParcelRecord | null;
  timestamp: number;
}

export interface FolderParcelMeta {
  latestIso: string | null;
  courierCounts: Partial<Record<CourierCode, number>>;
}

export interface ListRootStats {
  todayKey: string;
  todayCount: number;
  latestIso: string | null;
  todayCourierCounts: Partial<Record<CourierCode, number>>;
  allCourierCounts: Partial<Record<CourierCode, number>>;
}

function createEmptyListRootStats(todayKey: string = formatDateFolder(new Date().toISOString())): ListRootStats {
  return {
    todayKey,
    todayCount: 0,
    latestIso: null,
    todayCourierCounts: {},
    allCourierCounts: {},
  };
}

interface ParcelCounts {
  totalCount: number;
  normalCount: number;
  refundCount: number;
  verifiedNormalCount: number;
  verifiedRefundCount: number;
  normalCourierCounts: Record<CourierCode, number>;
  refundCourierCounts: Record<CourierCode, number>;
  folderCounts: Record<string, number>;
  parcelsByFolderKey: Record<string, ParcelRecord[]>;
  folderMetaById: Record<string, FolderParcelMeta>;
  listRootStats: Record<ParcelListType, ListRootStats>;
}

function createEmptyCourierCounts(): Record<CourierCode, number> {
  const counts = {} as Record<CourierCode, number>;
  for (const courier of COURIERS) {
    counts[courier] = 0;
  }
  return counts;
}

// O(1) module-level indexes shared across Scans and Refund/Cancel tables
const trackingIndex = new Map<string, ParcelRecord>();
const parcelByIdIndex = new Map<string, ParcelRecord>();
const parcelDisplayCache = new WeakMap<ParcelRecord, ParcelDisplayMeta>();

export function getParcelDisplayMeta(parcel: ParcelRecord): ParcelDisplayMeta {
  const cached = parcelDisplayCache.get(parcel);
  if (cached) return cached;
  const meta: ParcelDisplayMeta = {
    dateKey: formatDateFolder(parcel.scannedAt),
    timeHms: formatTime12h(parcel.scannedAt),
    trackingLower: parcel.trackingNumber.toLowerCase(),
    courierLower: parcel.courier.toLowerCase(),
    folderLower: (parcel.folderName ?? '').toLowerCase(),
    skuLower: (parcel.sku ?? '').toLowerCase(),
  };
  parcelDisplayCache.set(parcel, meta);
  return meta;
}

function rebuildIndexes(parcels: ParcelRecord[]): ParcelCounts {
  trackingIndex.clear();
  parcelByIdIndex.clear();

  const todayKey = formatDateFolder(new Date().toISOString());
  let normalCount = 0;
  let refundCount = 0;
  let verifiedNormalCount = 0;
  let verifiedRefundCount = 0;
  const normalCourierCounts = createEmptyCourierCounts();
  const refundCourierCounts = createEmptyCourierCounts();
  const folderCounts: Record<string, number> = {};
  const parcelsByFolderKey: Record<string, ParcelRecord[]> = {};
  const folderMetaById: Record<string, FolderParcelMeta> = {};
  const listRootStats: Record<ParcelListType, ListRootStats> = {
    normal: createEmptyListRootStats(todayKey),
    refund: createEmptyListRootStats(todayKey),
  };

  for (const parcel of parcels) {
    parcelByIdIndex.set(parcel.id, parcel);
    const listType: ParcelListType = (parcel.listType ?? 'normal') === 'refund' ? 'refund' : 'normal';
    const isRefund = listType === 'refund';
    const meta = getParcelDisplayMeta(parcel);
    const bucketKey = parseFolderKey(listType, parcel.folderId ?? null);

    let bucket = parcelsByFolderKey[bucketKey];
    if (!bucket) {
      bucket = [];
      parcelsByFolderKey[bucketKey] = bucket;
    }
    bucket.push(parcel);

    const listStat = listRootStats[listType];
    if (!listStat.latestIso || parcel.scannedAt > listStat.latestIso) {
      listStat.latestIso = parcel.scannedAt;
    }
    listStat.allCourierCounts[parcel.courier] =
      (listStat.allCourierCounts[parcel.courier] ?? 0) + 1;
    if (meta.dateKey === todayKey) {
      listStat.todayCount += 1;
      listStat.todayCourierCounts[parcel.courier] =
        (listStat.todayCourierCounts[parcel.courier] ?? 0) + 1;
    }

    if (isRefund) {
      refundCount += 1;
    } else {
      normalCount += 1;
    }
    if (parcel.folderId) {
      folderCounts[parcel.folderId] = (folderCounts[parcel.folderId] ?? 0) + 1;
      let fMeta = folderMetaById[parcel.folderId];
      if (!fMeta) {
        fMeta = { latestIso: null, courierCounts: {} };
        folderMetaById[parcel.folderId] = fMeta;
      }
      if (!fMeta.latestIso || parcel.scannedAt > fMeta.latestIso) {
        fMeta.latestIso = parcel.scannedAt;
      }
      fMeta.courierCounts[parcel.courier] = (fMeta.courierCounts[parcel.courier] ?? 0) + 1;
    }

    if (parcel.status === 'verified') {
      if (isRefund) {
        verifiedRefundCount += 1;
        refundCourierCounts[parcel.courier] = (refundCourierCounts[parcel.courier] ?? 0) + 1;
      } else {
        verifiedNormalCount += 1;
        normalCourierCounts[parcel.courier] = (normalCourierCounts[parcel.courier] ?? 0) + 1;
      }
      const key = parcel.trackingNumber.trim();
      const existing = trackingIndex.get(key);
      // Keep the earliest scanned verified record per tracking code
      if (!existing || parcel.scannedAt < existing.scannedAt) {
        trackingIndex.set(key, parcel);
      }
    }
  }

  return {
    totalCount: parcels.length,
    normalCount,
    refundCount,
    verifiedNormalCount,
    verifiedRefundCount,
    normalCourierCounts,
    refundCourierCounts,
    folderCounts,
    parcelsByFolderKey,
    folderMetaById,
    listRootStats,
  };
}

function findEarliestVerifiedForTracking(
  parcels: ParcelRecord[],
  trackingKey: string
): ParcelRecord | null {
  let earliest: ParcelRecord | null = null;
  for (const p of parcels) {
    if (p.status === 'verified' && p.trackingNumber.trim() === trackingKey) {
      if (!earliest || p.scannedAt < earliest.scannedAt) {
        earliest = p;
      }
    }
  }
  return earliest;
}

interface ScannerState {
  parcels: ParcelRecord[];
  parcelsByFolderKey: Record<string, ParcelRecord[]>;
  folderMetaById: Record<string, FolderParcelMeta>;
  listRootStats: Record<ParcelListType, ListRootStats>;
  folderParcels: ParcelRecord[];
  loadedFolderKey: string | null;
  batches: BatchRecord[];
  activeBatch: BatchRecord | null;
  folders: FolderRecord[];
  activeNormalFolderId: string | null;
  activeRefundFolderId: string | null;
  folderCounts: Record<string, number>;
  unfiledNormalCount: number;
  unfiledRefundCount: number;
  totalCount: number;
  normalCount: number;
  refundCount: number;
  verifiedNormalCount: number;
  verifiedRefundCount: number;
  normalCourierCounts: Record<CourierCode, number>;
  refundCourierCounts: Record<CourierCode, number>;
  selectedParcelIds: string[];
  isPaused: boolean;
  selectedScannerCourier: CourierCode;
  activeListType: ParcelListType;
  torchEnabled: boolean;
  zoomLevel: number;
  settings: ScannerSettings;
  lastFeedback: LastScanFeedback | null;
  isHydrated: boolean;

  getParcelById: (id: string) => ParcelRecord | null;
  getActiveFolder: (listType?: ParcelListType) => FolderRecord | null;
  setActiveFolder: (listType: ParcelListType, folderId: string | null) => void;
  createFolder: (
    name: string,
    listType: ParcelListType,
    options?: { parentId?: string | null; anyCourier?: boolean; setActive?: boolean }
  ) => Promise<FolderRecord>;
  renameFolder: (id: string, nextName: string) => Promise<void>;
  moveFolder: (id: string, targetParentId: string | null) => Promise<void>;
  toggleFolderAnyCourier: (id: string) => Promise<void>;
  deleteFolder: (id: string, options?: { deleteContents?: boolean }) => Promise<void>;
  assignParcelFolder: (
    parcelId: string,
    folderId: string | null,
    targetListType?: ParcelListType
  ) => Promise<void>;
  assignParcelsFolderBulk: (
    parcelIds: string[],
    folderId: string | null,
    targetListType?: ParcelListType
  ) => Promise<void>;
  loadFolderParcels: (listType: ParcelListType, folderId: string | null) => Promise<void>;
  updateParcelSku: (parcelId: string, rawSku: string | null) => Promise<void>;
  hydrate: () => Promise<void>;
  refreshData: () => Promise<void>;
  togglePause: () => void;
  setSelectedScannerCourier: (courier: CourierCode) => void;
  setActiveListType: (listType: ParcelListType) => void;
  toggleRefundMode: () => void;
  toggleTorch: () => void;
  cycleZoom: () => void;
  updateSetting: <K extends keyof ScannerSettings>(key: K, value: ScannerSettings[K]) => void;
  toggleSelectParcel: (id: string) => void;
  selectAllParcels: () => void;
  clearSelection: () => void;
  clearLastFeedback: () => void;

  processScan: (params: {
    trackingNumber: string;
    barcodeFormat: BarcodeFormat;
    courierOverride?: CourierCode;
    anyCourierMode?: boolean;
  }) => Promise<LastScanFeedback | null>;

  attachLocalPhoto: (
    parcelId: string,
    capturedPhotoPath: string,
    imageWidth?: number,
    imageHeight?: number
  ) => Promise<ParcelRecord | null>;

  removeParcelPhoto: (parcelId: string) => Promise<ParcelRecord | null>;

  moveParcelListType: (id: string, listType: ParcelListType) => Promise<void>;
  clearAllData: () => Promise<void>;
  createNewBatch: (name: string) => Promise<BatchRecord>;
  closeActiveBatch: () => Promise<void>;
  removeParcel: (id: string) => Promise<void>;
  removeParcelsBulk: (ids: string[]) => Promise<number>;
  organizeParcel: (
    id: string,
    updates: {
      courier: CourierCode;
      batchCode: string;
      trackingNumber: string;
      sku?: string | null;
      folderId?: string | null;
      listType?: ParcelListType;
    }
  ) => Promise<void>;
}

const SETTINGS_STORAGE_KEY = 'scantrack_scanner_settings_v2';
const SELECTED_COURIER_STORAGE_KEY = 'scantrack_selected_courier_v1';
const ACTIVE_FOLDERS_STORAGE_KEY = 'scantrack_active_folders_v1';

function persistActiveFolders(
  activeNormalFolderId: string | null,
  activeRefundFolderId: string | null
): void {
  AsyncStorage.setItem(
    ACTIVE_FOLDERS_STORAGE_KEY,
    JSON.stringify({
      normal: activeNormalFolderId,
      refund: activeRefundFolderId,
    })
  ).catch(() => {});
}

const DEFAULT_SETTINGS: ScannerSettings = {
  continuousAutoScan: true,
  blockDuplicates: true,
  successBellEnabled: true,
  duplicateSoundEnabled: true,
  autoTorchLowLight: false,
};

let syncListenerRegistered = false;

function triggerBackgroundSync(): void {
  if (isSupabaseConfigured && useSyncStore.getState().isOnline) {
    void useSyncStore.getState().triggerSyncNow();
  }
}

function computeUnfiledCounts(parcels: ParcelRecord[]): {
  unfiledNormalCount: number;
  unfiledRefundCount: number;
} {
  let unfiledNormalCount = 0;
  let unfiledRefundCount = 0;
  for (const p of parcels) {
    if (!p.folderId) {
      if ((p.listType ?? 'normal') === 'refund') unfiledRefundCount += 1;
      else unfiledNormalCount += 1;
    }
  }
  return { unfiledNormalCount, unfiledRefundCount };
}

function parseFolderKey(listType: ParcelListType, folderId: string | null): string {
  return `${listType}::${folderId ?? '__unfiled__'}`;
}

export const useScannerStore = create<ScannerState>((set, get) => {
  const ensureActiveBatch = async (nowIso: string): Promise<BatchRecord> => {
    const today = formatDateFolder(nowIso);
    const existing = get().activeBatch;
    if (
      existing &&
      !(existing.id.startsWith('batch-daily-') && formatDateFolder(existing.startedAt) !== today)
    ) {
      return existing;
    }

    const profile = useAuthStore.getState().profile;
    const batch: BatchRecord = {
      id: `batch-daily-${today}-${Date.now().toString(36)}`,
      code: `#${today}`,
      name: today,
      status: 'active',
      startedAt: nowIso,
      closedAt: null,
      staffId: profile?.id ?? 'personal-device',
      staffName: profile?.fullName ?? 'Personal',
      hubName: profile?.hubName ?? 'Device',
      parcelCount: 0,
      duplicateCount: 0,
      imageCount: 0,
      synced: false,
    };

    await createBatch(batch);
    await enqueueSyncItem({
      id: `sq-${batch.id}`,
      parcelId: batch.id,
      trackingNumber: batch.code,
      operation: 'upsert_batch',
      payloadJson: JSON.stringify({ batchId: batch.id }),
      status: 'queued',
      retryCount: 0,
      lastError: null,
      sizeBytes: 256,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    set((s) => ({
      activeBatch: batch,
      batches: [
        batch,
        ...s.batches.map((b) =>
          b.status === 'active'
            ? { ...b, status: 'closed' as const, closedAt: nowIso }
            : b
        ),
      ],
    }));
    useSyncStore.getState().recordEnqueuedItem(256);
    return batch;
  };

  return {
    parcels: [],
    parcelsByFolderKey: {},
    folderMetaById: {},
    listRootStats: {
      normal: createEmptyListRootStats(),
      refund: createEmptyListRootStats(),
    },
    folderParcels: [],
    loadedFolderKey: null,
    batches: [],
    activeBatch: null,
    folders: [],
    activeNormalFolderId: null,
    activeRefundFolderId: null,
    folderCounts: {},
    unfiledNormalCount: 0,
    unfiledRefundCount: 0,
    totalCount: 0,
    normalCount: 0,
    refundCount: 0,
    verifiedNormalCount: 0,
    verifiedRefundCount: 0,
    normalCourierCounts: createEmptyCourierCounts(),
    refundCourierCounts: createEmptyCourierCounts(),
    selectedParcelIds: [],
    isPaused: false,
    selectedScannerCourier: 'LEX/Lazada',
    activeListType: 'normal',
    torchEnabled: false,
    zoomLevel: 1.0,
    settings: DEFAULT_SETTINGS,
    lastFeedback: null,
    isHydrated: false,

    getParcelById: (id) => parcelByIdIndex.get(id) ?? null,

    getActiveFolder: (listType) => {
      const targetList = listType ?? get().activeListType;
      const id =
        targetList === 'refund'
          ? get().activeRefundFolderId
          : get().activeNormalFolderId;
      if (!id) return null;
      return get().folders.find((f) => f.id === id && f.listType === targetList) ?? null;
    },

    setActiveFolder: (listType, folderId) => {
      const { activeNormalFolderId, activeRefundFolderId, folders } = get();
      const validId =
        folderId && folders.some((f) => f.id === folderId && f.listType === listType)
          ? folderId
          : null;
      const nextNormal = listType === 'normal' ? validId : activeNormalFolderId;
      const nextRefund = listType === 'refund' ? validId : activeRefundFolderId;
      set({
        activeNormalFolderId: nextNormal,
        activeRefundFolderId: nextRefund,
      });
      persistActiveFolders(nextNormal, nextRefund);
    },

    createFolder: async (name, listType, options) => {
      const normalized = normalizeFolderName(name);
      if (!normalized) {
        throw new Error('Enter a folder name.');
      }
      const parentId = options?.parentId ?? null;
      if (parentId) {
        const parentDepth = getFolderDepth(get().folders, parentId);
        if (parentDepth >= MAX_FOLDER_DEPTH) {
          throw new Error(`Maximum folder depth (${MAX_FOLDER_DEPTH}) reached.`);
        }
      }
      const existing = get().folders.find(
        (f) =>
          f.listType === listType &&
          (f.parentId ?? null) === parentId &&
          f.name.toLowerCase() === normalized.toLowerCase()
      );
      const shouldSetActive = options?.setActive ?? false;
      if (existing) {
        if (shouldSetActive) {
          get().setActiveFolder(listType, existing.id);
        }
        return existing;
      }

      const folder: FolderRecord = {
        id: `fld-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name: normalized,
        parentId,
        listType,
        anyCourier: options?.anyCourier ?? true,
        createdAt: new Date().toISOString(),
      };
      await insertFolder(folder);

      const { activeNormalFolderId, activeRefundFolderId, folders, folderCounts } = get();
      const nextNormal =
        listType === 'normal' && shouldSetActive ? folder.id : activeNormalFolderId;
      const nextRefund =
        listType === 'refund' && shouldSetActive ? folder.id : activeRefundFolderId;
      set({
        folders: [folder, ...folders],
        folderCounts: { ...folderCounts, [folder.id]: 0 },
        activeNormalFolderId: nextNormal,
        activeRefundFolderId: nextRefund,
      });
      if (shouldSetActive) {
        persistActiveFolders(nextNormal, nextRefund);
      }

      useNotificationStore.getState().notify({
        type: 'success',
        title: parentId ? 'Subfolder Created' : 'Folder Created',
        subtitle: `${folder.name}${listType === 'refund' ? ' · Refund/Cancel' : ' · Scans'}`,
        badge: 'DIR',
      });
      return folder;
    },

    moveFolder: async (id, targetParentId) => {
      const check = canMoveFolder(get().folders, id, targetParentId);
      if (!check.allowed) {
        throw new Error(check.reason ?? 'Cannot move folder there.');
      }
      const normalizedTarget = targetParentId ?? null;
      const target = get().folders.find((f) => f.id === id);
      if (!target || (target.parentId ?? null) === normalizedTarget) return;

      await moveFolderById(id, normalizedTarget);
      set((s) => ({
        folders: s.folders.map((f) =>
          f.id === id ? { ...f, parentId: normalizedTarget } : f
        ),
      }));
      const destName = normalizedTarget
        ? get().folders.find((f) => f.id === normalizedTarget)?.name ?? 'Folder'
        : 'Home';
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Folder Moved',
        subtitle: `${target.name} → ${destName}`,
        badge: 'DIR',
      });
    },

    renameFolder: async (id, nextName) => {
      const normalized = normalizeFolderName(nextName);
      if (!normalized) {
        throw new Error('Enter a folder name.');
      }
      const target = get().folders.find((f) => f.id === id);
      if (!target || target.name === normalized) return;

      await renameFolderById(id, normalized);

      const nextFolders = get().folders.map((f) =>
        f.id === id ? { ...f, name: normalized } : f
      );
      const nextParcels = get().parcels.map((p) => {
        if (p.folderId !== id) return p;
        const updated = { ...p, folderName: normalized };
        parcelByIdIndex.set(updated.id, updated);
        const trackingKey = updated.trackingNumber.trim();
        if (trackingIndex.get(trackingKey)?.id === updated.id) {
          trackingIndex.set(trackingKey, updated);
        }
        return updated;
      });
      const renamedKey = parseFolderKey(target.listType, id);
      const prevBucket = get().parcelsByFolderKey[renamedKey];
      set((s) => ({
        folders: nextFolders,
        parcels: nextParcels,
        parcelsByFolderKey: prevBucket
          ? {
              ...s.parcelsByFolderKey,
              [renamedKey]: prevBucket.map((p) =>
                p.folderId === id ? { ...p, folderName: normalized } : p
              ),
            }
          : s.parcelsByFolderKey,
      }));
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Folder Renamed',
        subtitle: normalized,
        badge: 'DIR',
      });
    },

    toggleFolderAnyCourier: async (id) => {
      const target = get().folders.find((f) => f.id === id);
      if (!target) return;
      const nextVal = !target.anyCourier;
      await updateFolderAnyCourierById(id, nextVal);
      set((s) => ({
        folders: s.folders.map((f) => (f.id === id ? { ...f, anyCourier: nextVal } : f)),
      }));
      useNotificationStore.getState().notify({
        type: 'info',
        title: nextVal ? 'Any Courier Enabled' : 'Courier Lock Enabled',
        subtitle: target.name,
        badge: nextVal ? 'ANY' : 'LOCK',
      });
    },

    deleteFolder: async (id, options) => {
      const {
        folders,
        parcels,
        activeNormalFolderId,
        activeRefundFolderId,
      } = get();
      const target = folders.find((f) => f.id === id);
      if (!target) return;

      const deleteContents = Boolean(options?.deleteContents);
      const descendants = getDescendantFolderIds(folders, id);
      const removedFolderIds = new Set<string>([id, ...descendants]);
      const removedList = Array.from(removedFolderIds);

      const parentFolder = target.parentId
        ? folders.find((f) => f.id === target.parentId) ?? null
        : null;
      const reassignToFolderId = deleteContents ? null : parentFolder?.id ?? null;
      const reassignToFolderName = deleteContents ? null : parentFolder?.name ?? null;

      if (deleteContents) {
        const affected = parcels.filter((p) => p.folderId && removedFolderIds.has(p.folderId));
        await Promise.all(affected.map((p) => deleteLocalParcelPhoto(p.localImageUri)));
        await deleteFoldersSubtree(removedList, { deleteContents: true });

        const nowIso = new Date().toISOString();
        let enqueued = false;
        for (const p of affected) {
          if (p.syncStatus === 'synced') {
            enqueued = true;
            await enqueueSyncItem({
              id: `sq-del-${p.id}`,
              parcelId: p.id,
              trackingNumber: p.trackingNumber,
              operation: 'delete_parcel',
              payloadJson: JSON.stringify({ parcelId: p.id }),
              status: 'queued',
              retryCount: 0,
              lastError: null,
              sizeBytes: 0,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
        const nextParcels = parcels.filter(
          (p) => !p.folderId || !removedFolderIds.has(p.folderId)
        );
        const counts = rebuildIndexes(nextParcels);
        const unfiled = computeUnfiledCounts(nextParcels);
        const nextNormal =
          activeNormalFolderId && removedFolderIds.has(activeNormalFolderId)
            ? parentFolder?.listType === 'normal'
              ? parentFolder.id
              : null
            : activeNormalFolderId;
        const nextRefund =
          activeRefundFolderId && removedFolderIds.has(activeRefundFolderId)
            ? parentFolder?.listType === 'refund'
              ? parentFolder.id
              : null
            : activeRefundFolderId;
        set({
          folders: folders.filter((f) => !removedFolderIds.has(f.id)),
          parcels: nextParcels,
          folderParcels: [],
          loadedFolderKey: null,
          activeNormalFolderId: nextNormal,
          activeRefundFolderId: nextRefund,
          ...counts,
          ...unfiled,
        });
        persistActiveFolders(nextNormal, nextRefund);
        await useSyncStore.getState().refreshQueueStats();
        if (enqueued) triggerBackgroundSync();
        useNotificationStore.getState().notify({
          type: 'info',
          title: 'Folder & Contents Deleted',
          subtitle: target.name,
          badge: 'DIR',
        });
        return;
      }

      await deleteFoldersSubtree(removedList, {
        reassignToFolderId,
        reassignToFolderName,
        deleteContents: false,
      });

      const nextParcels = parcels.map((p) => {
        if (!p.folderId || !removedFolderIds.has(p.folderId)) return p;
        const updated: ParcelRecord = {
          ...p,
          folderId: reassignToFolderId,
          folderName: reassignToFolderName,
          syncStatus: 'pending',
        };
        parcelByIdIndex.set(updated.id, updated);
        const trackingKey = updated.trackingNumber.trim();
        if (trackingIndex.get(trackingKey)?.id === updated.id) {
          trackingIndex.set(trackingKey, updated);
        }
        return updated;
      });
      const counts = rebuildIndexes(nextParcels);
      const unfiled = computeUnfiledCounts(nextParcels);
      const nextNormal =
        activeNormalFolderId && removedFolderIds.has(activeNormalFolderId)
          ? parentFolder?.listType === 'normal'
            ? parentFolder.id
            : null
          : activeNormalFolderId;
      const nextRefund =
        activeRefundFolderId && removedFolderIds.has(activeRefundFolderId)
          ? parentFolder?.listType === 'refund'
            ? parentFolder.id
            : null
          : activeRefundFolderId;
      set({
        folders: folders.filter((f) => !removedFolderIds.has(f.id)),
        parcels: nextParcels,
        folderParcels: [],
        loadedFolderKey: null,
        activeNormalFolderId: nextNormal,
        activeRefundFolderId: nextRefund,
        ...counts,
        ...unfiled,
      });
      persistActiveFolders(nextNormal, nextRefund);
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Folder Deleted',
        subtitle: reassignToFolderName
          ? `${target.name} · Records moved to ${reassignToFolderName}`
          : `${target.name} · Records moved to Unfiled`,
        badge: 'DIR',
      });
    },

    assignParcelFolder: async (parcelId, folderId, targetListType) => {
      await get().assignParcelsFolderBulk([parcelId], folderId, targetListType);
    },

    assignParcelsFolderBulk: async (parcelIds, folderId, targetListType) => {
      const uniqueIds = Array.from(new Set(parcelIds));
      if (uniqueIds.length === 0) return;

      const targets = uniqueIds
        .map((id) => parcelByIdIndex.get(id) ?? get().parcels.find((p) => p.id === id))
        .filter((p): p is ParcelRecord => Boolean(p));
      if (targets.length === 0) return;

      const targetFolder = folderId
        ? get().folders.find((f) => f.id === folderId) ?? null
        : null;
      const nextFolderId = targetFolder?.id ?? null;
      const nextFolderName = targetFolder?.name ?? null;
      const nextListType: ParcelListType | null = targetFolder
        ? targetFolder.listType
        : targetListType ?? null;

      const moving = targets.filter(
        (p) =>
          (p.folderId ?? null) !== nextFolderId ||
          (nextListType !== null && (p.listType ?? 'normal') !== nextListType)
      );
      if (moving.length === 0) return;

      const movingIds = moving.map((p) => p.id);
      const movingSet = new Set(movingIds);
      await assignParcelsFolderBulkDb(
        movingIds,
        nextFolderId,
        nextFolderName,
        nextListType ?? undefined
      );

      const nowIso = new Date().toISOString();
      for (const p of moving) {
        const resolvedList: ParcelListType = nextListType ?? p.listType ?? 'normal';
        await enqueueSyncItem({
          id: `sq-${p.id}`,
          parcelId: p.id,
          trackingNumber: p.trackingNumber,
          operation: 'upsert_parcel',
          payloadJson: JSON.stringify({
            parcelId: p.id,
            trackingNumber: p.trackingNumber,
            listType: resolvedList,
            folderId: nextFolderId,
            folderName: nextFolderName,
          }),
          status: 'queued',
          retryCount: 0,
          lastError: null,
          sizeBytes: 256,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const nextParcels = get().parcels.map((p) => {
        if (!movingSet.has(p.id)) return p;
        const resolvedList: ParcelListType = nextListType ?? p.listType ?? 'normal';
        const updated: ParcelRecord = {
          ...p,
          listType: resolvedList,
          folderId: nextFolderId,
          folderName: nextFolderName,
          syncStatus: 'pending',
        };
        parcelByIdIndex.set(updated.id, updated);
        const trackingKey = updated.trackingNumber.trim();
        if (trackingIndex.get(trackingKey)?.id === updated.id) {
          trackingIndex.set(trackingKey, updated);
        }
        return updated;
      });
      const counts = rebuildIndexes(nextParcels);
      const unfiled = computeUnfiledCounts(nextParcels);

      const loadedKey = get().loadedFolderKey;
      const nextFolderParcels = loadedKey
        ? nextParcels.filter(
            (p) => parseFolderKey(p.listType ?? 'normal', p.folderId ?? null) === loadedKey
          )
        : [];

      set((s) => ({
        parcels: nextParcels,
        folderParcels: nextFolderParcels,
        ...counts,
        ...unfiled,
        lastFeedback:
          s.lastFeedback && movingSet.has(s.lastFeedback.parcel.id)
            ? {
                ...s.lastFeedback,
                parcel:
                  parcelByIdIndex.get(s.lastFeedback.parcel.id) ?? s.lastFeedback.parcel,
              }
            : s.lastFeedback &&
              s.lastFeedback.originalParcel &&
              movingSet.has(s.lastFeedback.originalParcel.id)
            ? {
                ...s.lastFeedback,
                originalParcel:
                  parcelByIdIndex.get(s.lastFeedback.originalParcel.id) ??
                  s.lastFeedback.originalParcel,
              }
            : s.lastFeedback,
      }));
      await useSyncStore.getState().refreshQueueStats();
      triggerBackgroundSync();

      const listBadge = nextListType === 'refund' ? 'Refund' : nextListType === 'normal' ? 'Scans' : '';
      const destLabel = nextFolderName
        ? listBadge
          ? `${listBadge} · ${nextFolderName}`
          : nextFolderName
        : listBadge
        ? `${listBadge} (Unfiled)`
        : 'Unfiled';
      useNotificationStore.getState().notify({
        type: 'info',
        title: `Moved ${moving.length} item${moving.length === 1 ? '' : 's'} to ${destLabel}`,
        subtitle: moving.length === 1 ? moving[0].trackingNumber : 'Destination updated',
        badge: nextListType === 'refund' ? 'REF' : 'DIR',
      });
    },

    loadFolderParcels: async (listType, folderId) => {
      const key = parseFolderKey(listType, folderId);
      const rows = await listParcelsByFolder(listType, folderId);
      set({ folderParcels: rows, loadedFolderKey: key });
    },

    updateParcelSku: async (parcelId, rawSku) => {
      const parcel = parcelByIdIndex.get(parcelId) ?? get().parcels.find((p) => p.id === parcelId);
      if (!parcel) return;
      const nextSku = normalizeSku(rawSku);
      if ((parcel.sku ?? null) === nextSku) return;

      await updateParcelSkuDb(parcelId, nextSku);
      const nowIso = new Date().toISOString();
      await enqueueSyncItem({
        id: `sq-${parcelId}`,
        parcelId,
        trackingNumber: parcel.trackingNumber,
        operation: 'upsert_parcel',
        payloadJson: JSON.stringify({
          parcelId,
          trackingNumber: parcel.trackingNumber,
          sku: nextSku,
        }),
        status: 'queued',
        retryCount: 0,
        lastError: null,
        sizeBytes: 256,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const updated: ParcelRecord = {
        ...parcel,
        sku: nextSku,
        syncStatus: 'pending',
      };
      parcelByIdIndex.set(parcelId, updated);
      const trackingKey = updated.trackingNumber.trim();
      if (trackingIndex.get(trackingKey)?.id === parcelId) {
        trackingIndex.set(trackingKey, updated);
      }

      const skuBucketKey = parseFolderKey(updated.listType ?? 'normal', updated.folderId ?? null);
      set((s) => {
        const existingBucket = s.parcelsByFolderKey[skuBucketKey];
        return {
          parcels: s.parcels.map((p) => (p.id === parcelId ? updated : p)),
          folderParcels: s.folderParcels.map((p) => (p.id === parcelId ? updated : p)),
          parcelsByFolderKey: existingBucket
            ? {
                ...s.parcelsByFolderKey,
                [skuBucketKey]: existingBucket.map((p) => (p.id === parcelId ? updated : p)),
              }
            : s.parcelsByFolderKey,
          lastFeedback:
            s.lastFeedback && s.lastFeedback.parcel.id === parcelId
              ? { ...s.lastFeedback, parcel: updated }
              : s.lastFeedback && s.lastFeedback.originalParcel?.id === parcelId
              ? { ...s.lastFeedback, originalParcel: updated }
              : s.lastFeedback,
        };
      });
      useSyncStore.getState().recordEnqueuedItem(256);
      triggerBackgroundSync();
      autoSyncParcelToSheetIfEnabled(updated);

      useNotificationStore.getState().notify({
        type: 'success',
        title: nextSku ? 'SKU Saved' : 'SKU Cleared',
        subtitle: nextSku ? `${parcel.trackingNumber} · ${nextSku}` : parcel.trackingNumber,
        badge: 'SKU',
      });
    },

    hydrate: async () => {
      if (!syncListenerRegistered) {
        syncListenerRegistered = true;
        registerSyncCompleteListener(() => {
          void get().refreshData().catch(() => {});
        });
      }

      try {
        try {
          const [saved, savedCourier, savedFolders] = await Promise.all([
            AsyncStorage.getItem(SETTINGS_STORAGE_KEY),
            AsyncStorage.getItem(SELECTED_COURIER_STORAGE_KEY),
            AsyncStorage.getItem(ACTIVE_FOLDERS_STORAGE_KEY),
          ]);
          if (saved) {
            const parsed = JSON.parse(saved) as Partial<ScannerSettings>;
            set({ settings: { ...DEFAULT_SETTINGS, ...parsed } });
          }
          if (savedCourier && (COURIERS as string[]).includes(savedCourier)) {
            set({ selectedScannerCourier: savedCourier as CourierCode });
          }
          if (savedFolders) {
            const parsedFolders = JSON.parse(savedFolders) as {
              normal?: string | null;
              refund?: string | null;
            };
            set({
              activeNormalFolderId: parsedFolders.normal ?? null,
              activeRefundFolderId: parsedFolders.refund ?? null,
            });
          }
        } catch {
          // Ignore corrupt or unreadable stored settings
        }
        await get().refreshData();
        await useSyncStore.getState().refreshQueueStats();
      } catch (err) {
        console.warn('[ScanTrack] Hydration error:', err);
      } finally {
        set({ isHydrated: true });
      }

      if (useSyncStore.getState().pendingCount > 0) {
        triggerBackgroundSync();
      }
    },

    refreshData: async () => {
      await getDatabase();
      const [parcels, batches, activeBatch, folders] = await Promise.all([
        listParcels(),
        listBatches(),
        getActiveBatch(),
        listFolders(),
      ]);
      const counts = rebuildIndexes(parcels);
      const unfiled = computeUnfiledCounts(parcels);
      const { activeNormalFolderId, activeRefundFolderId, loadedFolderKey } = get();
      const nextNormal =
        activeNormalFolderId &&
        folders.some((f) => f.id === activeNormalFolderId && f.listType === 'normal')
          ? activeNormalFolderId
          : null;
      const nextRefund =
        activeRefundFolderId &&
        folders.some((f) => f.id === activeRefundFolderId && f.listType === 'refund')
          ? activeRefundFolderId
          : null;
      if (nextNormal !== activeNormalFolderId || nextRefund !== activeRefundFolderId) {
        persistActiveFolders(nextNormal, nextRefund);
      }
      const nextFolderParcels = loadedFolderKey
        ? parcels.filter(
            (p) => parseFolderKey(p.listType ?? 'normal', p.folderId ?? null) === loadedFolderKey
          )
        : [];
      set({
        parcels,
        folderParcels: nextFolderParcels,
        batches,
        activeBatch,
        folders,
        activeNormalFolderId: nextNormal,
        activeRefundFolderId: nextRefund,
        ...counts,
        ...unfiled,
      });
    },

    togglePause: () => set((s) => ({ isPaused: !s.isPaused })),
    setSelectedScannerCourier: (courier) => {
      set({ selectedScannerCourier: courier });
      AsyncStorage.setItem(SELECTED_COURIER_STORAGE_KEY, courier).catch(() => {});
    },
    setActiveListType: (listType) => set({ activeListType: listType }),
    toggleRefundMode: () =>
      set((s) => ({
        activeListType: s.activeListType === 'refund' ? 'normal' : 'refund',
      })),
    toggleTorch: () => set((s) => ({ torchEnabled: !s.torchEnabled })),
    cycleZoom: () =>
      set((s) => ({
        zoomLevel: s.zoomLevel === 1.0 ? 1.5 : s.zoomLevel === 1.5 ? 2.0 : 1.0,
      })),

    updateSetting: (key, value) => {
      const nextSettings = { ...get().settings, [key]: value };
      set({ settings: nextSettings });
      AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings)).catch(() => {});
    },

    toggleSelectParcel: (id) =>
      set((s) => ({
        selectedParcelIds: s.selectedParcelIds.includes(id)
          ? s.selectedParcelIds.filter((x) => x !== id)
          : [...s.selectedParcelIds, id],
      })),

    selectAllParcels: () =>
      set((s) => ({
        selectedParcelIds: s.parcels.map((p) => p.id),
      })),

    clearSelection: () => set({ selectedParcelIds: [] }),
    clearLastFeedback: () => set({ lastFeedback: null }),

    processScan: async ({ trackingNumber, barcodeFormat, courierOverride, anyCourierMode }) => {
      const { settings, selectedScannerCourier, activeListType } = get();
      const activeFolder = get().getActiveFolder(activeListType);
      const useAnyCourier = Boolean(anyCourierMode ?? activeFolder?.anyCourier);
      const targetCourier = courierOverride ?? selectedScannerCourier;
      const match = useAnyCourier
        ? validateScanForAnyCourier(trackingNumber, targetCourier)
        : validateScanForSelectedCourier(trackingNumber, targetCourier);
      if (!match.valid || !match.courier) {
        return null;
      }

      const resolvedCourier = match.courier;
      const cleanTracking = match.normalizedCode;
      const profile = useAuthStore.getState().profile ?? {
        id: 'personal-device',
        staffCode: 'DEVICE',
        fullName: 'Personal',
        hubName: 'Device',
      };

      const nowIso = new Date().toISOString();
      const batch = await ensureActiveBatch(nowIso);
      const batchId = batch.id;
      const batchCode = batch.code;

      // Shared cross-table duplicate check across BOTH Scans and Refund/Cancel
      const existing = settings.blockDuplicates
        ? get().isHydrated
          ? trackingIndex.get(cleanTracking) ?? null
          : await findDuplicateTracking(cleanTracking)
        : null;

      if (existing) {
        // Fire non-blocking for zero scan latency
        void playDuplicateAlert(settings.duplicateSoundEnabled);

        const existingList = existing.listType ?? 'normal';
        const existingInOtherList = existingList !== activeListType;
        const existingListLabel = existingList === 'refund' ? 'Refund/Cancel' : 'Scans';

        const dupRecord: ParcelRecord = {
          id: `dup-${Date.now()}`,
          trackingNumber: cleanTracking,
          courier: existing.courier,
          serviceLevel: existing.serviceLevel ?? existing.courier,
          barcodeFormat,
          status: 'duplicate',
          listType: activeListType,
          batchId,
          batchCode,
          staffId: profile.id,
          staffName: profile.fullName,
          staffCode: profile.staffCode,
          scannedAt: nowIso,
          localImageUri: existing.localImageUri,
          remoteImagePath: existing.remoteImagePath,
          remoteImageUrl: null,
          imageFilename: existing.imageFilename,
          imageSizeBytes: existing.imageSizeBytes,
          imageWidth: existing.imageWidth,
          imageHeight: existing.imageHeight,
          syncStatus: 'synced',
          duplicateOfId: existing.id,
          duplicateOriginalTime: existing.scannedAt,
          duplicateOriginalStaff: existing.staffName,
        };

        const feedback: LastScanFeedback = {
          type: 'duplicate',
          parcel: dupRecord,
          originalParcel: existing,
          timestamp: Date.now(),
        };
        set({ lastFeedback: feedback });
        useNotificationStore.getState().notify({
          type: 'duplicate',
          title: existingInOtherList
            ? `Duplicate (in ${existingListLabel})`
            : 'Duplicate Skipped',
          subtitle: cleanTracking,
          badge: existingInOtherList && existingList === 'refund' ? 'REF DUP' : 'DUP',
          actionRoute: '/scan-feedback',
        });
        return feedback;
      }

      // Text-only automatic scan — photos are ONLY saved when user manually taps Capture
      const { filename, fullRelativePath } = buildOrganizedImagePath(
        cleanTracking,
        resolvedCourier,
        nowIso,
        activeFolder?.name
      );

      const parcelId = `pcl-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const newParcel: ParcelRecord = {
        id: parcelId,
        trackingNumber: cleanTracking,
        courier: resolvedCourier,
        serviceLevel: resolvedCourier,
        barcodeFormat,
        status: 'verified',
        listType: activeListType,
        folderId: activeFolder?.id ?? null,
        folderName: activeFolder?.name ?? null,
        batchId,
        batchCode,
        staffId: profile.id,
        staffName: profile.fullName,
        staffCode: profile.staffCode,
        scannedAt: nowIso,
        localImageUri: null,
        remoteImagePath: fullRelativePath,
        remoteImageUrl: null,
        imageFilename: filename,
        imageSizeBytes: 0,
        imageWidth: 0,
        imageHeight: 0,
        syncStatus: 'pending',
      };

      const syncItem = {
        id: `sq-${parcelId}`,
        parcelId,
        trackingNumber: cleanTracking,
        operation: 'upsert_parcel' as const,
        payloadJson: JSON.stringify({
          parcelId,
          trackingNumber: cleanTracking,
          listType: activeListType,
          folderId: activeFolder?.id ?? null,
          folderName: activeFolder?.name ?? null,
        }),
        status: 'queued' as const,
        retryCount: 0,
        lastError: null,
        sizeBytes: 256,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // Single atomic WAL commit (parcel + batch counter + sync_queue)
      await insertParcelWithSync(newParcel, syncItem);
      // Fire immediately and non-blocking right after persistence for fast-paced scanning
      void playSuccessBell(settings.successBellEnabled);

      // Update O(1) in-memory indexes & store incrementally (zero full table reload)
      parcelByIdIndex.set(parcelId, newParcel);
      if (!trackingIndex.has(cleanTracking)) {
        trackingIndex.set(cleanTracking, newParcel);
      }

      const feedback: LastScanFeedback = {
        type: 'success',
        parcel: newParcel,
        timestamp: Date.now(),
      };
      const isRefund = activeListType === 'refund';
      const scanBucketKey = parseFolderKey(activeListType, activeFolder?.id ?? null);
      const scanDateKey = formatDateFolder(newParcel.scannedAt);
      set((s) => {
        const prevBucket = s.parcelsByFolderKey[scanBucketKey] ?? [];
        const prevListStat = s.listRootStats[activeListType];
        const sameDay = prevListStat.todayKey === scanDateKey;
        const nextListStat: ListRootStats = {
          todayKey: prevListStat.todayKey === scanDateKey ? prevListStat.todayKey : formatDateFolder(new Date().toISOString()),
          todayCount: sameDay
            ? prevListStat.todayCount + 1
            : scanDateKey === formatDateFolder(new Date().toISOString())
            ? 1
            : prevListStat.todayCount,
          latestIso:
            !prevListStat.latestIso || newParcel.scannedAt > prevListStat.latestIso
              ? newParcel.scannedAt
              : prevListStat.latestIso,
          todayCourierCounts: sameDay
            ? {
                ...prevListStat.todayCourierCounts,
                [resolvedCourier]: (prevListStat.todayCourierCounts[resolvedCourier] ?? 0) + 1,
              }
            : scanDateKey === formatDateFolder(new Date().toISOString())
            ? { [resolvedCourier]: 1 }
            : prevListStat.todayCourierCounts,
          allCourierCounts: {
            ...prevListStat.allCourierCounts,
            [resolvedCourier]: (prevListStat.allCourierCounts[resolvedCourier] ?? 0) + 1,
          },
        };
        const prevFolderMeta = activeFolder ? s.folderMetaById[activeFolder.id] : undefined;
        const nextFolderMetaById = activeFolder
          ? {
              ...s.folderMetaById,
              [activeFolder.id]: {
                latestIso:
                  !prevFolderMeta?.latestIso || newParcel.scannedAt > prevFolderMeta.latestIso
                    ? newParcel.scannedAt
                    : prevFolderMeta.latestIso,
                courierCounts: {
                  ...(prevFolderMeta?.courierCounts ?? {}),
                  [resolvedCourier]: (prevFolderMeta?.courierCounts?.[resolvedCourier] ?? 0) + 1,
                },
              },
            }
          : s.folderMetaById;
        return {
          parcels: [newParcel, ...s.parcels],
          parcelsByFolderKey: {
            ...s.parcelsByFolderKey,
            [scanBucketKey]: [newParcel, ...prevBucket],
          },
          folderMetaById: nextFolderMetaById,
          listRootStats: {
            ...s.listRootStats,
            [activeListType]: nextListStat,
          },
          folderParcels:
            s.loadedFolderKey === scanBucketKey
              ? [newParcel, ...s.folderParcels]
              : s.folderParcels,
          totalCount: s.totalCount + 1,
          unfiledNormalCount:
            !activeFolder && !isRefund ? s.unfiledNormalCount + 1 : s.unfiledNormalCount,
          unfiledRefundCount:
            !activeFolder && isRefund ? s.unfiledRefundCount + 1 : s.unfiledRefundCount,
          normalCount: s.normalCount + (isRefund ? 0 : 1),
          refundCount: s.refundCount + (isRefund ? 1 : 0),
          verifiedNormalCount: s.verifiedNormalCount + (isRefund ? 0 : 1),
          verifiedRefundCount: s.verifiedRefundCount + (isRefund ? 1 : 0),
          normalCourierCounts: isRefund
            ? s.normalCourierCounts
            : {
                ...s.normalCourierCounts,
                [resolvedCourier]: (s.normalCourierCounts[resolvedCourier] ?? 0) + 1,
              },
          refundCourierCounts: isRefund
            ? {
                ...s.refundCourierCounts,
                [resolvedCourier]: (s.refundCourierCounts[resolvedCourier] ?? 0) + 1,
              }
            : s.refundCourierCounts,
          folderCounts: activeFolder
            ? {
                ...s.folderCounts,
                [activeFolder.id]: (s.folderCounts[activeFolder.id] ?? 0) + 1,
              }
            : s.folderCounts,
          activeBatch:
            s.activeBatch && s.activeBatch.id === batchId
              ? { ...s.activeBatch, parcelCount: s.activeBatch.parcelCount + 1 }
              : s.activeBatch,
          batches: s.batches.map((b) =>
            b.id === batchId ? { ...b, parcelCount: b.parcelCount + 1 } : b
          ),
          lastFeedback: feedback,
        };
      });
      useSyncStore.getState().recordEnqueuedItem(syncItem.sizeBytes);
      triggerBackgroundSync();
      autoSyncParcelToSheetIfEnabled(feedback.parcel);

      useNotificationStore.getState().notify({
        type: 'success',
        title: activeFolder
          ? `${activeFolder.name} · ${resolvedCourier}`
          : isRefund
          ? `Refund · ${resolvedCourier}`
          : resolvedCourier,
        subtitle: cleanTracking,
        badge: isRefund ? 'REF' : barcodeFormat === 'QR_CODE' ? 'QR' : 'BAR',
        actionRoute: `/parcel/${parcelId}`,
      });
      return feedback;
    },

    attachLocalPhoto: async (parcelId, capturedPhotoPath, imageWidth = 1024, imageHeight = 1024) => {
      const target = parcelByIdIndex.get(parcelId) ?? get().parcels.find((p) => p.id === parcelId);
      if (!target) return null;

      const previousLocalUri = target.localImageUri;

      const saved = await saveOrganizedParcelPhoto(
        capturedPhotoPath,
        target.trackingNumber,
        target.courier,
        target.scannedAt,
        target.folderName,
        imageWidth,
        imageHeight
      );
      const savedWidth = saved.width > 0 ? saved.width : imageWidth;
      const savedHeight = saved.height > 0 ? saved.height : imageHeight;
      const formatTag = saved.format.toUpperCase();

      await updateParcelLocalPhoto(parcelId, {
        localImageUri: saved.localUri,
        imageSizeBytes: saved.sizeBytes,
        imageWidth: savedWidth,
        imageHeight: savedHeight,
        imageFilename: saved.filename,
        remoteImagePath: saved.relativePath,
      });

      if (previousLocalUri && previousLocalUri !== saved.localUri) {
        await deleteLocalParcelPhoto(previousLocalUri);
      }

      const updated: ParcelRecord = {
        ...target,
        localImageUri: saved.localUri,
        imageSizeBytes: saved.sizeBytes,
        imageWidth: savedWidth,
        imageHeight: savedHeight,
        imageFilename: saved.filename,
        remoteImagePath: saved.relativePath,
      };
      parcelByIdIndex.set(parcelId, updated);
      const trackingKey = updated.trackingNumber.trim();
      if (trackingIndex.get(trackingKey)?.id === parcelId) {
        trackingIndex.set(trackingKey, updated);
      }

      const photoBucketKey = parseFolderKey(updated.listType ?? 'normal', updated.folderId ?? null);
      set((s) => {
        const currentFeedback = s.lastFeedback;
        const nextFeedback =
          currentFeedback && currentFeedback.parcel.id === parcelId
            ? {
                ...currentFeedback,
                parcel: updated,
                timestamp: Date.now(),
              }
            : currentFeedback && currentFeedback.originalParcel?.id === parcelId
            ? {
                ...currentFeedback,
                originalParcel: updated,
              }
            : currentFeedback;
        const existingBucket = s.parcelsByFolderKey[photoBucketKey];
        return {
          parcels: s.parcels.map((p) => (p.id === parcelId ? updated : p)),
          parcelsByFolderKey: existingBucket
            ? {
                ...s.parcelsByFolderKey,
                [photoBucketKey]: existingBucket.map((p) => (p.id === parcelId ? updated : p)),
              }
            : s.parcelsByFolderKey,
          folderParcels: s.folderParcels.map((p) => (p.id === parcelId ? updated : p)),
          activeBatch:
            !previousLocalUri && s.activeBatch && s.activeBatch.id === target.batchId
              ? { ...s.activeBatch, imageCount: s.activeBatch.imageCount + 1 }
              : s.activeBatch,
          batches: !previousLocalUri
            ? s.batches.map((b) =>
                b.id === target.batchId ? { ...b, imageCount: b.imageCount + 1 } : b
              )
            : s.batches,
          lastFeedback: nextFeedback,
        };
      });

      useNotificationStore.getState().notify({
        type: saved.savedToGallery ? 'success' : 'info',
        title: saved.savedToGallery ? 'Saved to Gallery' : 'Saved Locally',
        subtitle: saved.savedToGallery
          ? `${target.trackingNumber} · ${formatTag}`
          : `Allow Photos access · ${formatTag}`,
        badge: saved.savedToGallery ? 'GAL' : formatTag,
        actionRoute: `/viewer/${parcelId}`,
      });

      return updated;
    },

    removeParcelPhoto: async (parcelId) => {
      const target = parcelByIdIndex.get(parcelId) ?? get().parcels.find((p) => p.id === parcelId);
      if (!target) return null;

      const prevUri = target.localImageUri;
      if (prevUri) {
        await deleteLocalParcelPhoto(prevUri);
      }
      await clearParcelLocalPhoto(parcelId);

      const updated: ParcelRecord = {
        ...target,
        localImageUri: null,
        imageSizeBytes: 0,
        imageWidth: 0,
        imageHeight: 0,
      };
      parcelByIdIndex.set(parcelId, updated);
      const trackingKey = updated.trackingNumber.trim();
      if (trackingIndex.get(trackingKey)?.id === parcelId) {
        trackingIndex.set(trackingKey, updated);
      }

      const rmBucketKey = parseFolderKey(updated.listType ?? 'normal', updated.folderId ?? null);
      set((s) => {
        const currentFeedback = s.lastFeedback;
        const nextFeedback =
          currentFeedback && currentFeedback.parcel.id === parcelId
            ? {
                ...currentFeedback,
                parcel: updated,
              }
            : currentFeedback && currentFeedback.originalParcel?.id === parcelId
            ? {
                ...currentFeedback,
                originalParcel: updated,
              }
            : currentFeedback;
        const existingBucket = s.parcelsByFolderKey[rmBucketKey];
        return {
          parcels: s.parcels.map((p) => (p.id === parcelId ? updated : p)),
          parcelsByFolderKey: existingBucket
            ? {
                ...s.parcelsByFolderKey,
                [rmBucketKey]: existingBucket.map((p) => (p.id === parcelId ? updated : p)),
              }
            : s.parcelsByFolderKey,
          folderParcels: s.folderParcels.map((p) => (p.id === parcelId ? updated : p)),
          activeBatch:
            prevUri && s.activeBatch && s.activeBatch.id === target.batchId
              ? { ...s.activeBatch, imageCount: Math.max(0, s.activeBatch.imageCount - 1) }
              : s.activeBatch,
          batches: prevUri
            ? s.batches.map((b) =>
                b.id === target.batchId
                  ? { ...b, imageCount: Math.max(0, b.imageCount - 1) }
                  : b
              )
            : s.batches,
          lastFeedback: nextFeedback,
        };
      });

      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Photo Deleted',
        subtitle: `${target.trackingNumber} kept`,
        badge: 'IMG',
      });

      return updated;
    },

    moveParcelListType: async (id, listType) => {
      const parcel = parcelByIdIndex.get(id) ?? get().parcels.find((p) => p.id === id);
      if (!parcel || (parcel.listType ?? 'normal') === listType) return;

      await updateParcelListType(id, listType);
      const nowIso = new Date().toISOString();
      await enqueueSyncItem({
        id: `sq-${id}`,
        parcelId: id,
        trackingNumber: parcel.trackingNumber,
        operation: 'upsert_parcel',
        payloadJson: JSON.stringify({
          parcelId: id,
          trackingNumber: parcel.trackingNumber,
          listType,
        }),
        status: 'queued',
        retryCount: 0,
        lastError: null,
        sizeBytes: 256,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const updated: ParcelRecord = {
        ...parcel,
        listType,
        folderId: null,
        folderName: null,
        syncStatus: 'pending',
      };
      const nextParcels = get().parcels.map((p) => (p.id === id ? updated : p));
      const counts = rebuildIndexes(nextParcels);
      const unfiled = computeUnfiledCounts(nextParcels);
      set((s) => ({
        parcels: nextParcels,
        folderParcels: s.loadedFolderKey
          ? counts.parcelsByFolderKey[s.loadedFolderKey] ?? []
          : [],
        ...counts,
        ...unfiled,
      }));
      useSyncStore.getState().recordEnqueuedItem(256);
      triggerBackgroundSync();

      useNotificationStore.getState().notify({
        type: 'info',
        title: listType === 'refund' ? 'Moved to Refund/Cancel' : 'Moved to Scans',
        subtitle: parcel.trackingNumber,
        badge: listType === 'refund' ? 'REF' : 'LIST',
      });
    },

    clearAllData: async () => {
      await clearAllLocalPhotos();
      await clearAllLocalData();
      trackingIndex.clear();
      parcelByIdIndex.clear();
      persistActiveFolders(null, null);
      set({
        parcels: [],
        parcelsByFolderKey: {},
        folderMetaById: {},
        listRootStats: {
          normal: createEmptyListRootStats(),
          refund: createEmptyListRootStats(),
        },
        folderParcels: [],
        loadedFolderKey: null,
        batches: [],
        activeBatch: null,
        folders: [],
        activeNormalFolderId: null,
        activeRefundFolderId: null,
        folderCounts: {},
        unfiledNormalCount: 0,
        unfiledRefundCount: 0,
        totalCount: 0,
        normalCount: 0,
        refundCount: 0,
        verifiedNormalCount: 0,
        verifiedRefundCount: 0,
        normalCourierCounts: createEmptyCourierCounts(),
        refundCourierCounts: createEmptyCourierCounts(),
        selectedParcelIds: [],
        lastFeedback: null,
      });
      await useSyncStore.getState().refreshQueueStats();
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'App Data Cleared',
        subtitle: 'Fresh scan table ready',
        badge: 'RESET',
      });
    },

    createNewBatch: async (name: string) => {
      const profile = useAuthStore.getState().profile;
      const nowIso = new Date().toISOString();
      const today = formatDateFolder(nowIso);
      const batch: BatchRecord = {
        id: `batch-${Date.now()}`,
        code: `#${today}`,
        name: name.trim() || today,
        status: 'active',
        startedAt: nowIso,
        closedAt: null,
        staffId: profile?.id ?? 'personal-device',
        staffName: profile?.fullName ?? 'Personal',
        hubName: profile?.hubName ?? 'Device',
        parcelCount: 0,
        duplicateCount: 0,
        imageCount: 0,
        synced: false,
      };
      await createBatch(batch);
      await enqueueSyncItem({
        id: `sq-${batch.id}`,
        parcelId: batch.id,
        trackingNumber: batch.code,
        operation: 'upsert_batch',
        payloadJson: JSON.stringify({ batchId: batch.id }),
        status: 'queued',
        retryCount: 0,
        lastError: null,
        sizeBytes: 256,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      await get().refreshData();
      await useSyncStore.getState().refreshQueueStats();
      triggerBackgroundSync();
      return batch;
    },

    closeActiveBatch: async () => {
      const active = get().activeBatch;
      if (!active) return;
      await closeBatchById(active.id);
      const nowIso = new Date().toISOString();
      await enqueueSyncItem({
        id: `sq-close-${active.id}`,
        parcelId: active.id,
        trackingNumber: active.code,
        operation: 'upsert_batch',
        payloadJson: JSON.stringify({ batchId: active.id }),
        status: 'queued',
        retryCount: 0,
        lastError: null,
        sizeBytes: 256,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      await get().refreshData();
      await useSyncStore.getState().refreshQueueStats();
      triggerBackgroundSync();
    },

    removeParcel: async (id: string) => {
      const target = parcelByIdIndex.get(id) ?? get().parcels.find((p) => p.id === id);
      await deleteLocalParcelPhoto(target?.localImageUri);
      await deleteParcelById(id);
      if (target && target.syncStatus === 'synced') {
        const nowIso = new Date().toISOString();
        await enqueueSyncItem({
          id: `sq-del-${id}`,
          parcelId: id,
          trackingNumber: target.trackingNumber,
          operation: 'delete_parcel',
          payloadJson: JSON.stringify({ parcelId: id }),
          status: 'queued',
          retryCount: 0,
          lastError: null,
          sizeBytes: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const nextParcels = get().parcels.filter((p) => p.id !== id);
      const counts = rebuildIndexes(nextParcels);
      const unfiled = computeUnfiledCounts(nextParcels);
      const isDuplicate = target?.status === 'duplicate';
      set((s) => ({
        parcels: nextParcels,
        folderParcels: s.folderParcels.filter((p) => p.id !== id),
        ...counts,
        ...unfiled,
        activeBatch:
          target && s.activeBatch && s.activeBatch.id === target.batchId
            ? {
                ...s.activeBatch,
                parcelCount: isDuplicate
                  ? s.activeBatch.parcelCount
                  : Math.max(0, s.activeBatch.parcelCount - 1),
                duplicateCount: isDuplicate
                  ? Math.max(0, s.activeBatch.duplicateCount - 1)
                  : s.activeBatch.duplicateCount,
              }
            : s.activeBatch,
        batches: target
          ? s.batches.map((b) =>
              b.id === target.batchId
                ? {
                    ...b,
                    parcelCount: isDuplicate
                      ? b.parcelCount
                      : Math.max(0, b.parcelCount - 1),
                    duplicateCount: isDuplicate
                      ? Math.max(0, b.duplicateCount - 1)
                      : b.duplicateCount,
                  }
                : b
            )
          : s.batches,
        selectedParcelIds: s.selectedParcelIds.includes(id)
          ? s.selectedParcelIds.filter((x) => x !== id)
          : s.selectedParcelIds,
        lastFeedback: s.lastFeedback?.parcel.id === id ? null : s.lastFeedback,
      }));
      await useSyncStore.getState().refreshQueueStats();
      if (target && target.syncStatus === 'synced') {
        triggerBackgroundSync();
      }
      if (target) {
        useNotificationStore.getState().notify({
          type: 'info',
          title: 'Deleted',
          subtitle: target.trackingNumber,
        });
      }
    },

    removeParcelsBulk: async (ids) => {
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return 0;

      const targets: ParcelRecord[] = [];
      for (const id of uniqueIds) {
        const found = parcelByIdIndex.get(id) ?? get().parcels.find((p) => p.id === id);
        if (found) targets.push(found);
      }
      if (targets.length === 0) return 0;

      const idSet = new Set(targets.map((t) => t.id));
      await Promise.all(targets.map((t) => deleteLocalParcelPhoto(t.localImageUri)));
      await deleteParcelsByIds(Array.from(idSet));

      const nowIso = new Date().toISOString();
      let enqueuedDeletes = false;
      for (const target of targets) {
        if (target.syncStatus === 'synced') {
          enqueuedDeletes = true;
          await enqueueSyncItem({
            id: `sq-del-${target.id}`,
            parcelId: target.id,
            trackingNumber: target.trackingNumber,
            operation: 'delete_parcel',
            payloadJson: JSON.stringify({ parcelId: target.id }),
            status: 'queued',
            retryCount: 0,
            lastError: null,
            sizeBytes: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      const nextParcels = get().parcels.filter((p) => !idSet.has(p.id));
      const counts = rebuildIndexes(nextParcels);
      const unfiled = computeUnfiledCounts(nextParcels);
      const batchDeltas = new Map<string, { parcel: number; dup: number }>();
      for (const t of targets) {
        const entry = batchDeltas.get(t.batchId) ?? { parcel: 0, dup: 0 };
        if (t.status === 'duplicate') {
          entry.dup += 1;
        } else {
          entry.parcel += 1;
        }
        batchDeltas.set(t.batchId, entry);
      }

      set((s) => ({
        parcels: nextParcels,
        folderParcels: s.folderParcels.filter((p) => !idSet.has(p.id)),
        ...counts,
        ...unfiled,
        activeBatch:
          s.activeBatch && batchDeltas.has(s.activeBatch.id)
            ? {
                ...s.activeBatch,
                parcelCount: Math.max(
                  0,
                  s.activeBatch.parcelCount - (batchDeltas.get(s.activeBatch.id)?.parcel ?? 0)
                ),
                duplicateCount: Math.max(
                  0,
                  s.activeBatch.duplicateCount - (batchDeltas.get(s.activeBatch.id)?.dup ?? 0)
                ),
              }
            : s.activeBatch,
        batches: s.batches.map((b) => {
          const delta = batchDeltas.get(b.id);
          if (!delta) return b;
          return {
            ...b,
            parcelCount: Math.max(0, b.parcelCount - delta.parcel),
            duplicateCount: Math.max(0, b.duplicateCount - delta.dup),
          };
        }),
        selectedParcelIds: s.selectedParcelIds.filter((x) => !idSet.has(x)),
        lastFeedback:
          s.lastFeedback && idSet.has(s.lastFeedback.parcel.id) ? null : s.lastFeedback,
      }));

      await useSyncStore.getState().refreshQueueStats();
      if (enqueuedDeletes) {
        triggerBackgroundSync();
      }
      useNotificationStore.getState().notify({
        type: 'info',
        title: `Deleted ${targets.length} item${targets.length === 1 ? '' : 's'}`,
        subtitle: targets.length === 1 ? targets[0].trackingNumber : 'Bulk delete complete',
        badge: 'DEL',
      });
      return targets.length;
    },

    organizeParcel: async (id, updates) => {
      const parcel = parcelByIdIndex.get(id) ?? get().parcels.find((p) => p.id === id);
      const scannedAt = parcel?.scannedAt ?? new Date().toISOString();
      const hasSkuUpdate = Object.prototype.hasOwnProperty.call(updates, 'sku');
      const nextSku = hasSkuUpdate ? normalizeSku(updates.sku) : parcel?.sku ?? null;
      const hasFolderUpdate = Object.prototype.hasOwnProperty.call(updates, 'folderId');
      const hasListTypeUpdate = Object.prototype.hasOwnProperty.call(updates, 'listType');
      const prevListType: ParcelListType = parcel?.listType ?? 'normal';
      const resolvedFolder = hasFolderUpdate
        ? updates.folderId
          ? get().folders.find((f) => f.id === updates.folderId) ?? null
          : null
        : null;
      const nextListType: ParcelListType = resolvedFolder
        ? resolvedFolder.listType
        : hasListTypeUpdate && updates.listType
        ? updates.listType
        : prevListType;
      const listTypeChanged = nextListType !== prevListType;
      const nextFolderId = hasFolderUpdate ? resolvedFolder?.id ?? null : parcel?.folderId ?? null;
      const nextFolderName = hasFolderUpdate
        ? resolvedFolder?.name ?? null
        : parcel?.folderName ?? null;
      const existingExt = parcel?.localImageUri
        ? getImageExtensionFromUri(parcel.localImageUri)
        : 'heic';

      const { filename, fullRelativePath } = buildOrganizedImagePath(
        updates.trackingNumber,
        updates.courier,
        scannedAt,
        nextFolderName,
        existingExt
      );

      let nextLocalImageUri: string | null | undefined = undefined;
      if (parcel?.localImageUri) {
        try {
          const moved = await moveOrganizedParcelPhoto(
            parcel.localImageUri,
            updates.trackingNumber,
            updates.courier,
            scannedAt,
            nextFolderName
          );
          nextLocalImageUri = moved.localUri;
        } catch {
          // Keep existing local URI if file move fails
        }
      }

      await updateParcelOrganization(id, {
        courier: updates.courier,
        batchCode: updates.batchCode,
        trackingNumber: updates.trackingNumber,
        imageFilename: filename,
        remoteImagePath: fullRelativePath,
        localImageUri: nextLocalImageUri,
        sku: nextSku,
        hasSkuUpdate,
        folderId: nextFolderId,
        folderName: nextFolderName,
        hasFolderUpdate,
        listType: nextListType,
        hasListTypeUpdate: listTypeChanged || hasListTypeUpdate,
      });
      const nowIso = new Date().toISOString();
      await enqueueSyncItem({
        id: `sq-${id}`,
        parcelId: id,
        trackingNumber: updates.trackingNumber,
        operation: 'upsert_parcel',
        payloadJson: JSON.stringify({
          parcelId: id,
          trackingNumber: updates.trackingNumber,
          sku: nextSku,
          listType: nextListType,
          folderId: nextFolderId,
          folderName: nextFolderName,
        }),
        status: 'queued',
        retryCount: 0,
        lastError: null,
        sizeBytes: 256,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (parcel) {
        const updated: ParcelRecord = {
          ...parcel,
          courier: updates.courier,
          batchCode: updates.batchCode,
          trackingNumber: updates.trackingNumber,
          sku: nextSku,
          listType: nextListType,
          folderId: nextFolderId,
          folderName: nextFolderName,
          imageFilename: filename,
          remoteImagePath: fullRelativePath,
          localImageUri: nextLocalImageUri ?? parcel.localImageUri,
          syncStatus: 'pending',
        };
        const nextParcels = get().parcels.map((p) => (p.id === id ? updated : p));
        const counts = rebuildIndexes(nextParcels);
        const unfiled = computeUnfiledCounts(nextParcels);

        set((s) => ({
          parcels: nextParcels,
          folderParcels: s.loadedFolderKey
            ? nextParcels.filter(
                (p) =>
                  parseFolderKey(p.listType ?? 'normal', p.folderId ?? null) ===
                  s.loadedFolderKey
              )
            : [],
          ...counts,
          ...unfiled,
          lastFeedback:
            s.lastFeedback && s.lastFeedback.parcel.id === id
              ? { ...s.lastFeedback, parcel: updated }
              : s.lastFeedback && s.lastFeedback.originalParcel?.id === id
              ? { ...s.lastFeedback, originalParcel: updated }
              : s.lastFeedback,
        }));
      } else {
        await get().refreshData();
      }
      useSyncStore.getState().recordEnqueuedItem(256);
      triggerBackgroundSync();
    },
  };
});
