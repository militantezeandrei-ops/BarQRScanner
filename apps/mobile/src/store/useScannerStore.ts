import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BarcodeFormat,
  BatchRecord,
  buildOrganizedImagePath,
  CourierCode,
  detectCourierFromTracking,
  ParcelRecord,
  ScannerSettings,
} from '@scantrack/shared';
import {
  closeBatchById,
  createBatch,
  deleteParcelById,
  enqueueSyncItem,
  findDuplicateTracking,
  getActiveBatch,
  insertParcel,
  listBatches,
  listParcels,
  updateParcelOrganization,
} from '../lib/sqlite';
import { playDuplicateAlert, playSuccessBell } from '../lib/sound';
import { saveOrganizedParcelPhoto } from '../lib/imageStorage';
import { useAuthStore } from './useAuthStore';
import { useNotificationStore } from './useNotificationStore';
import { useSyncStore } from './useSyncStore';

export interface LastScanFeedback {
  type: 'success' | 'duplicate';
  parcel: ParcelRecord;
  originalParcel?: ParcelRecord | null;
  timestamp: number;
}

interface ScannerState {
  parcels: ParcelRecord[];
  batches: BatchRecord[];
  activeBatch: BatchRecord | null;
  selectedParcelIds: string[];
  isPaused: boolean;
  torchEnabled: boolean;
  zoomLevel: number;
  cameraPosition: 'back' | 'front';
  settings: ScannerSettings;
  lastFeedback: LastScanFeedback | null;
  isHydrated: boolean;

  hydrate: () => Promise<void>;
  refreshData: () => Promise<void>;
  togglePause: () => void;
  toggleTorch: () => void;
  cycleZoom: () => void;
  flipCamera: () => void;
  updateSetting: <K extends keyof ScannerSettings>(key: K, value: ScannerSettings[K]) => void;
  toggleSelectParcel: (id: string) => void;
  selectAllParcels: () => void;
  clearSelection: () => void;
  clearLastFeedback: () => void;

  processScan: (params: {
    trackingNumber: string;
    barcodeFormat: BarcodeFormat;
    capturedPhotoPath?: string | null;
    imageWidth?: number;
    imageHeight?: number;
  }) => Promise<LastScanFeedback>;

  createNewBatch: (name: string) => Promise<BatchRecord>;
  closeActiveBatch: () => Promise<void>;
  removeParcel: (id: string) => Promise<void>;
  organizeParcel: (
    id: string,
    updates: { courier: CourierCode; batchCode: string; trackingNumber: string }
  ) => Promise<void>;
}

const SETTINGS_STORAGE_KEY = 'scantrack_scanner_settings_v1';

const DEFAULT_SETTINGS: ScannerSettings = {
  continuousAutoScan: true,
  autoCapturePhoto: true,
  blockDuplicates: true,
  successBellEnabled: true,
  duplicateSoundEnabled: true,
  autoTorchLowLight: false,
};

export const useScannerStore = create<ScannerState>((set, get) => ({
  parcels: [],
  batches: [],
  activeBatch: null,
  selectedParcelIds: [],
  isPaused: false,
  torchEnabled: false,
  zoomLevel: 1.0,
  cameraPosition: 'back',
  settings: DEFAULT_SETTINGS,
  lastFeedback: null,
  isHydrated: false,

  hydrate: async () => {
    try {
      const saved = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ScannerSettings>;
        set({ settings: { ...DEFAULT_SETTINGS, ...parsed } });
      }
    } catch {
      // Ignore corrupt or unreadable stored settings
    }
    await get().refreshData();
    await useSyncStore.getState().refreshQueue();
    set({ isHydrated: true });
  },

  refreshData: async () => {
    const [parcels, batches, activeBatch] = await Promise.all([
      listParcels(),
      listBatches(),
      getActiveBatch(),
    ]);
    set({ parcels, batches, activeBatch });
  },

  togglePause: () => set((s) => ({ isPaused: !s.isPaused })),
  toggleTorch: () => set((s) => ({ torchEnabled: !s.torchEnabled })),
  cycleZoom: () =>
    set((s) => ({
      zoomLevel: s.zoomLevel === 1.0 ? 1.5 : s.zoomLevel === 1.5 ? 2.0 : 1.0,
    })),
  flipCamera: () =>
    set((s) => ({ cameraPosition: s.cameraPosition === 'back' ? 'front' : 'back' })),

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

  processScan: async ({
    trackingNumber,
    barcodeFormat,
    capturedPhotoPath,
    imageWidth = 1600,
    imageHeight = 1200,
  }) => {
    const cleanTracking = trackingNumber.trim();
    const { settings, activeBatch } = get();
    const profile = useAuthStore.getState().profile ?? {
      id: 'personal-device',
      staffCode: 'PERSONAL',
      fullName: 'Personal Scanner',
      hubName: 'Personal Hub',
    };

    const nowIso = new Date().toISOString();
    const { courier, serviceLevel } = detectCourierFromTracking(cleanTracking);
    const batchId = activeBatch?.id ?? 'batch-402';
    const batchCode = activeBatch?.code ?? '#B-402';

    // Fast SQLite duplicate index lookup
    const existing = settings.blockDuplicates ? await findDuplicateTracking(cleanTracking) : null;

    if (existing) {
      await playDuplicateAlert(settings.duplicateSoundEnabled);

      const dupRecord: ParcelRecord = {
        id: `dup-${Date.now()}`,
        trackingNumber: cleanTracking,
        courier,
        serviceLevel,
        barcodeFormat,
        status: 'duplicate',
        batchId,
        batchCode,
        staffId: profile.id,
        staffName: profile.fullName,
        staffCode: profile.staffCode,
        scannedAt: nowIso,
        localImageUri: existing.localImageUri,
        remoteImagePath: existing.remoteImagePath,
        remoteImageUrl: existing.remoteImageUrl,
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
        title: 'Duplicate Blocked',
        subtitle: cleanTracking,
        badge: 'DUP',
        actionRoute: '/scan-feedback',
      });
      return feedback;
    }

    // New verified parcel! Organize photo if captured
    const { filename, fullRelativePath } = buildOrganizedImagePath(cleanTracking, courier, nowIso);
    let localImageUri: string | null = null;
    let imageSizeBytes = 0;

    if (capturedPhotoPath && settings.autoCapturePhoto) {
      try {
        const saved = await saveOrganizedParcelPhoto(
          capturedPhotoPath,
          cleanTracking,
          courier,
          nowIso
        );
        localImageUri = saved.localUri;
        imageSizeBytes = saved.sizeBytes;
      } catch {
        // Proceed saving record even if camera photo move fails
      }
    }

    const parcelId = `pcl-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newParcel: ParcelRecord = {
      id: parcelId,
      trackingNumber: cleanTracking,
      courier,
      serviceLevel,
      barcodeFormat,
      status: 'verified',
      batchId,
      batchCode,
      staffId: profile.id,
      staffName: profile.fullName,
      staffCode: profile.staffCode,
      scannedAt: nowIso,
      localImageUri,
      remoteImagePath: fullRelativePath,
      remoteImageUrl: null,
      imageFilename: filename,
      imageSizeBytes,
      imageWidth,
      imageHeight,
      syncStatus: 'pending',
    };

    await insertParcel(newParcel);
    await enqueueSyncItem({
      id: `sq-${parcelId}`,
      parcelId,
      trackingNumber: cleanTracking,
      operation: 'upsert_parcel',
      payloadJson: JSON.stringify({ parcelId, trackingNumber: cleanTracking }),
      status: 'queued',
      retryCount: 0,
      lastError: null,
      sizeBytes: 256,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await playSuccessBell(settings.successBellEnabled);
    await get().refreshData();
    await useSyncStore.getState().refreshQueue();

    const feedback: LastScanFeedback = {
      type: 'success',
      parcel: newParcel,
      timestamp: Date.now(),
    };
    set({ lastFeedback: feedback });
    useNotificationStore.getState().notify({
      type: 'success',
      title: `${courier} Scanned`,
      subtitle: cleanTracking,
      badge: barcodeFormat,
      actionRoute: `/parcel/${parcelId}`,
    });
    return feedback;
  },

  createNewBatch: async (name: string) => {
    const profile = useAuthStore.getState().profile;
    const nextNum = 403 + get().batches.length;
    const nowIso = new Date().toISOString();
    const batch: BatchRecord = {
      id: `batch-${Date.now()}`,
      code: `#B-${nextNum}`,
      name: name.trim() || `Warehouse Sort ${nextNum}`,
      status: 'active',
      startedAt: nowIso,
      closedAt: null,
      staffId: profile?.id ?? 'personal-device',
      staffName: profile?.fullName ?? 'Personal Scanner',
      hubName: profile?.hubName ?? 'Personal Hub',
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
      sizeBytes: 512,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await get().refreshData();
    await useSyncStore.getState().refreshQueue();
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Batch Started',
      subtitle: `${batch.code} · ${batch.name}`,
      badge: 'BATCH',
    });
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
      sizeBytes: 512,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await get().refreshData();
    await useSyncStore.getState().refreshQueue();
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Batch Closed',
      subtitle: active.code,
      badge: 'DONE',
    });
  },

  removeParcel: async (id: string) => {
    const target = get().parcels.find((p) => p.id === id);
    await deleteParcelById(id);
    if (target && target.syncStatus === 'synced') {
      const nowIso = new Date().toISOString();
      await enqueueSyncItem({
        id: `sq-del-${id}`,
        parcelId: id,
        trackingNumber: target.trackingNumber,
        operation: 'delete_parcel',
        payloadJson: JSON.stringify({ parcelId: id, remoteImagePath: target.remoteImagePath }),
        status: 'queued',
        retryCount: 0,
        lastError: null,
        sizeBytes: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    await get().refreshData();
    await useSyncStore.getState().refreshQueue();
    if (target) {
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Record Deleted',
        subtitle: target.trackingNumber,
      });
    }
  },

  organizeParcel: async (id, updates) => {
    const parcel = get().parcels.find((p) => p.id === id);
    const scannedAt = parcel?.scannedAt ?? new Date().toISOString();
    const { filename, fullRelativePath } = buildOrganizedImagePath(
      updates.trackingNumber,
      updates.courier,
      scannedAt
    );

    await updateParcelOrganization(id, {
      courier: updates.courier,
      batchCode: updates.batchCode,
      trackingNumber: updates.trackingNumber,
      imageFilename: filename,
      remoteImagePath: fullRelativePath,
    });
    const nowIso = new Date().toISOString();
    await enqueueSyncItem({
      id: `sq-${id}`,
      parcelId: id,
      trackingNumber: updates.trackingNumber,
      operation: 'upsert_parcel',
      payloadJson: JSON.stringify({ parcelId: id, trackingNumber: updates.trackingNumber }),
      status: 'queued',
      retryCount: 0,
      lastError: null,
      sizeBytes: 256,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await get().refreshData();
    await useSyncStore.getState().refreshQueue();
  },
}));
