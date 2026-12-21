'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Cloud, Download, X } from 'lucide-react';
import type {
  BatchRecord,
  CourierCode,
  FolderRecord,
  ParcelListType,
  ParcelRecord,
} from '@scantrack/shared';
import {
  canMoveFolder,
  getDescendantFolderIds,
  getFolderDepth,
  MAX_FOLDER_DEPTH,
  normalizeFolderName,
  normalizeSku,
} from '@scantrack/shared';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { DEMO_BATCHES, DEMO_PARCELS } from '@/lib/mockData';
import { downloadParcelsCsv } from '@/lib/csvExport';
import {
  DynamicIslandBar,
  WebIslandNotification,
  WebIslandNotificationType,
} from '@/components/DynamicIslandBar';
import { KpiCards } from '@/components/KpiCards';
import { ParcelTable } from '@/components/ParcelTable';
import { BatchPanel } from '@/components/BatchPanel';
import { ImageViewerModal } from '@/components/ImageViewerModal';

type DashboardTab = 'parcels' | 'batches';

const WEB_FOLDERS_STORAGE_KEY = 'scantrack_web_folders_v1';

export default function PersonalDashboardPage() {
  const [activeTab, setActiveTab] = useState<DashboardTab>('parcels');
  const [parcels, setParcels] = useState<ParcelRecord[]>(
    isSupabaseConfigured ? [] : DEMO_PARCELS
  );
  const [batches, setBatches] = useState<BatchRecord[]>(
    isSupabaseConfigured ? [] : DEMO_BATCHES
  );
  const [customFolders, setCustomFolders] = useState<FolderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [viewerParcel, setViewerParcel] = useState<ParcelRecord | null>(null);
  const [notification, setNotification] = useState<WebIslandNotification | null>(null);
  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(WEB_FOLDERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as FolderRecord[];
        if (Array.isArray(parsed)) {
          setCustomFolders(parsed);
        }
      }
    } catch {
      // Ignore storage read failures
    }
  }, []);

  const persistFolders = useCallback((next: FolderRecord[]) => {
    setCustomFolders(next);
    try {
      window.localStorage.setItem(WEB_FOLDERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const dismissNotification = useCallback(() => {
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    setNotification(null);
  }, []);

  const pushNotification = useCallback(
    (type: WebIslandNotificationType, title: string, subtitle?: string) => {
      if (notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
      }
      setNotification({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        title,
        subtitle,
      });
      notifTimerRef.current = setTimeout(() => {
        setNotification(null);
        notifTimerRef.current = null;
      }, 3200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
      }
    };
  }, []);

  const fetchDashboardData = useCallback(
    async (isManual = false) => {
      if (!isSupabaseConfigured || !supabase) {
        if (isManual) {
          pushNotification('sync', 'Database Refreshed', `${DEMO_PARCELS.length} barcode text records`);
        }
        return;
      }

      setLoading(true);
      try {
        setFetchError(null);

        const [
          { data: parcelRows, error: parcelError },
          { data: batchRows, error: batchError },
        ] = await Promise.all([
          supabase
            .from('parcels')
            .select('*')
            .order('scanned_at', { ascending: false })
            .limit(500),
          supabase
            .from('batches')
            .select('*')
            .order('started_at', { ascending: false })
            .limit(50),
        ]);

        const errors: string[] = [];
        if (parcelError) errors.push(`Parcels: ${parcelError.message}`);
        if (batchError) errors.push(`Batches: ${batchError.message}`);
        if (errors.length > 0) {
          const message = errors.join(' · ');
          setFetchError(`Failed to load dashboard data (${message})`);
          pushNotification('error', 'Database Error', message);
        }

        let parcelCount = 0;
        if (!parcelError) {
          const mappedParcels: ParcelRecord[] = (parcelRows ?? []).map((r) => ({
            id: String(r.id),
            trackingNumber: String(r.tracking_number),
            sku: r.sku ? String(r.sku) : null,
            courier: r.courier,
            serviceLevel: r.service_level ?? undefined,
            barcodeFormat: r.barcode_format ?? 'CODE-128',
            status: r.status,
            listType: r.list_type === 'refund' ? 'refund' : 'normal',
            folderId: r.folder_id ? String(r.folder_id) : null,
            folderName: r.folder_name ? String(r.folder_name) : null,
            batchId: String(r.batch_id ?? ''),
            batchCode: String(r.batch_code ?? ''),
            staffId: String(r.staff_id ?? ''),
            staffName: String(r.staff_name ?? 'Personal'),
            staffCode: String(r.staff_code ?? 'DEVICE'),
            scannedAt: String(r.scanned_at),
            localImageUri: null,
            remoteImagePath: r.image_path ?? null,
            remoteImageUrl: r.image_url ?? null,
            imageFilename: String(r.image_filename ?? `${r.tracking_number}.jpg`),
            imageSizeBytes: Number(r.image_size_bytes ?? 0),
            imageWidth: Number(r.image_width ?? 0),
            imageHeight: Number(r.image_height ?? 0),
            syncStatus: 'synced',
          }));
          parcelCount = mappedParcels.length;
          setParcels(mappedParcels);
        }

        if (!batchError) {
          setBatches(
            (batchRows ?? []).map((b) => ({
              id: String(b.id),
              code: String(b.code),
              name: String(b.name),
              status: b.status,
              startedAt: String(b.started_at),
              closedAt: b.closed_at ? String(b.closed_at) : null,
              staffId: String(b.staff_id ?? ''),
              staffName: String(b.staff_name ?? 'Personal'),
              hubName: String(b.hub_name ?? 'Personal Device'),
              parcelCount: Number(b.parcel_count ?? 0),
              duplicateCount: Number(b.duplicate_count ?? 0),
              imageCount: Number(b.image_count ?? 0),
              synced: true,
            }))
          );
        }

        if (isManual && errors.length === 0) {
          pushNotification('sync', 'Database Refreshed', `${parcelCount} barcode text records`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unexpected error while loading data';
        setFetchError(`Failed to load dashboard data (${message})`);
        pushNotification('error', 'Database Error', message);
      } finally {
        setLoading(false);
      }
    },
    [pushNotification]
  );

  useEffect(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const client = supabase;
    const channel = client
      .channel('scantrack-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'parcels' },
        () => {
          pushNotification('sync', 'Live Scan Synced', 'New barcode/QR text received');
          fetchDashboardData(false);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'batches' },
        () => {
          pushNotification('sync', 'Live Scan Synced', 'New barcode/QR text received');
          fetchDashboardData(false);
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [fetchDashboardData, pushNotification]);

  const handleUpdateBatchStatus = useCallback(
    async (batchId: string, status: 'closed' | 'exported') => {
      const closedAt = status === 'closed' ? new Date().toISOString() : undefined;
      const payload: { status: 'closed' | 'exported'; closed_at?: string } = closedAt
        ? { status, closed_at: closedAt }
        : { status };

      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('batches')
          .update(payload)
          .eq('id', batchId);
        if (error) {
          setFetchError(`Failed to update batch status: ${error.message}`);
          pushNotification('error', 'Database Error', error.message);
          return;
        }
      }

      setBatches((prev) =>
        prev.map((b) =>
          b.id === batchId
            ? {
                ...b,
                status,
                closedAt: closedAt ?? b.closedAt,
              }
            : b
        )
      );
      pushNotification('info', 'Batch Updated', `Status changed to ${status}`);
    },
    [pushNotification]
  );

  const handleExportAll = useCallback(() => {
    downloadParcelsCsv(parcels, 'scantrack_all_records');
    pushNotification('success', 'CSV Exported', `${parcels.length} barcode records`);
  }, [parcels, pushNotification]);

  const handleCreateFolder = useCallback(
    (rawName: string, listType: ParcelListType, parentId: string | null = null): FolderRecord | null => {
      const name = normalizeFolderName(rawName);
      if (!name) return null;
      if (parentId && getFolderDepth(customFolders, parentId) >= MAX_FOLDER_DEPTH) {
        pushNotification('error', 'Max Depth Reached', `Maximum ${MAX_FOLDER_DEPTH} nested levels`);
        return null;
      }
      const existing = customFolders.find(
        (f) =>
          f.listType === listType &&
          (f.parentId ?? null) === parentId &&
          f.name.toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        pushNotification('info', 'Folder Already Exists', existing.name);
        return existing;
      }
      const created: FolderRecord = {
        id: `fld-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name,
        parentId,
        listType,
        anyCourier: true,
        createdAt: new Date().toISOString(),
      };
      persistFolders([created, ...customFolders]);
      if (isSupabaseConfigured && supabase) {
        void supabase
          .from('folders')
          .insert({
            id: created.id,
            name: created.name,
            parent_id: created.parentId ?? null,
            list_type: created.listType,
            any_courier: created.anyCourier,
            created_at: created.createdAt,
          })
          .then(({ error }) => {
            if (error && !error.message.toLowerCase().includes('folders')) {
              pushNotification('error', 'Folder Sync Failed', error.message);
            }
          });
      }
      pushNotification(
        'success',
        parentId ? 'Subfolder Created' : 'Folder Created',
        `${created.name} · ${listType === 'refund' ? 'Refund/Cancel' : 'Scans'}`
      );
      return created;
    },
    [customFolders, persistFolders, pushNotification]
  );

  const handleRenameFolder = useCallback(
    async (folderId: string, rawName: string) => {
      const nextName = normalizeFolderName(rawName);
      if (!nextName) return;
      persistFolders(
        customFolders.map((f) => (f.id === folderId ? { ...f, name: nextName } : f))
      );
      setParcels((prev) =>
        prev.map((p) => (p.folderId === folderId ? { ...p, folderName: nextName } : p))
      );
      if (isSupabaseConfigured && supabase) {
        await supabase.from('folders').update({ name: nextName }).eq('id', folderId);
        await supabase.from('parcels').update({ folder_name: nextName }).eq('folder_id', folderId);
      }
      pushNotification('info', 'Folder Renamed', nextName);
    },
    [customFolders, persistFolders, pushNotification]
  );

  const handleMoveFolder = useCallback(
    async (folderId: string, targetParentId: string | null) => {
      const check = canMoveFolder(customFolders, folderId, targetParentId);
      if (!check.allowed) {
        pushNotification('error', 'Cannot Move Folder', check.reason);
        return;
      }
      persistFolders(
        customFolders.map((f) =>
          f.id === folderId ? { ...f, parentId: targetParentId } : f
        )
      );
      if (isSupabaseConfigured && supabase) {
        await supabase.from('folders').update({ parent_id: targetParentId }).eq('id', folderId);
      }
      pushNotification('info', 'Folder Moved', 'Directory structure updated');
    },
    [customFolders, persistFolders, pushNotification]
  );

  const handleDeleteFolder = useCallback(
    async (folderId: string, deleteContents: boolean) => {
      const target = customFolders.find((f) => f.id === folderId);
      if (!target) return;
      const descendants = getDescendantFolderIds(customFolders, folderId);
      const removedIds = new Set<string>([folderId, ...descendants]);
      const removedArr = Array.from(removedIds);
      const parentFolder = target.parentId
        ? customFolders.find((f) => f.id === target.parentId) ?? null
        : null;

      persistFolders(customFolders.filter((f) => !removedIds.has(f.id)));
      if (deleteContents) {
        const affectedParcelIds = parcels
          .filter((p) => p.folderId && removedIds.has(p.folderId))
          .map((p) => p.id);
        setParcels((prev) => prev.filter((p) => !p.folderId || !removedIds.has(p.folderId)));
        if (isSupabaseConfigured && supabase && affectedParcelIds.length > 0) {
          await supabase.from('parcels').delete().in('id', affectedParcelIds);
        }
      } else {
        setParcels((prev) =>
          prev.map((p) =>
            p.folderId && removedIds.has(p.folderId)
              ? {
                  ...p,
                  folderId: parentFolder?.id ?? null,
                  folderName: parentFolder?.name ?? null,
                }
              : p
          )
        );
        if (isSupabaseConfigured && supabase) {
          await supabase
            .from('parcels')
            .update({
              folder_id: parentFolder?.id ?? null,
              folder_name: parentFolder?.name ?? null,
            })
            .in('folder_id', removedArr);
        }
      }
      if (isSupabaseConfigured && supabase) {
        await supabase.from('folders').delete().in('id', removedArr);
      }
      pushNotification(
        'info',
        deleteContents ? 'Folder & Records Deleted' : 'Folder Deleted',
        target.name
      );
    },
    [customFolders, parcels, persistFolders, pushNotification]
  );

  const handleEditParcel = useCallback(
    async (
      parcelId: string,
      updates: {
        trackingNumber: string;
        sku: string | null;
        courier: CourierCode;
        folderId: string | null;
        folderName: string | null;
      }
    ) => {
      const nextSku = normalizeSku(updates.sku);
      const nextTracking = updates.trackingNumber.trim();
      setParcels((prev) =>
        prev.map((p) =>
          p.id === parcelId
            ? {
                ...p,
                trackingNumber: nextTracking || p.trackingNumber,
                sku: nextSku,
                courier: updates.courier,
                folderId: updates.folderId,
                folderName: updates.folderName,
              }
            : p
        )
      );
      if (isSupabaseConfigured && supabase) {
        await supabase
          .from('parcels')
          .update({
            tracking_number: nextTracking,
            sku: nextSku,
            courier: updates.courier,
            folder_id: updates.folderId,
            folder_name: updates.folderName,
          })
          .eq('id', parcelId);
      }
      pushNotification('success', 'Record Updated', nextTracking);
    },
    [pushNotification]
  );

  const handleAssignFoldersBulk = useCallback(
    async (parcelIds: string[], folderId: string | null, folderName: string | null) => {
      if (parcelIds.length === 0) return;
      const idSet = new Set(parcelIds);
      setParcels((prev) =>
        prev.map((p) => (idSet.has(p.id) ? { ...p, folderId, folderName } : p))
      );
      if (isSupabaseConfigured && supabase) {
        await supabase
          .from('parcels')
          .update({ folder_id: folderId, folder_name: folderName })
          .in('id', parcelIds);
      }
      pushNotification(
        'info',
        folderName ? `Moved ${parcelIds.length} item${parcelIds.length === 1 ? '' : 's'} to ${folderName}` : `Unfiled ${parcelIds.length} item${parcelIds.length === 1 ? '' : 's'}`,
        'Folder updated'
      );
    },
    [pushNotification]
  );

  const handleUpdateSku = useCallback(
    async (parcelId: string, rawSku: string | null) => {
      const nextSku = normalizeSku(rawSku);
      setParcels((prev) =>
        prev.map((p) => (p.id === parcelId ? { ...p, sku: nextSku } : p))
      );
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('parcels')
          .update({ sku: nextSku })
          .eq('id', parcelId);
        if (error && !error.message.toLowerCase().includes('sku')) {
          pushNotification('error', 'SKU Sync Failed', error.message);
          return;
        }
      }
      pushNotification('success', nextSku ? 'SKU Saved' : 'SKU Cleared', nextSku ?? 'Optional SKU removed');
    },
    [pushNotification]
  );

  const handleAssignFolder = useCallback(
    async (parcelId: string, folderId: string | null, folderName: string | null) => {
      setParcels((prev) =>
        prev.map((p) => (p.id === parcelId ? { ...p, folderId, folderName } : p))
      );
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('parcels')
          .update({ folder_id: folderId, folder_name: folderName })
          .eq('id', parcelId);
        if (
          error &&
          !error.message.toLowerCase().includes('folder_id') &&
          !error.message.toLowerCase().includes('folder_name')
        ) {
          pushNotification('error', 'Organize Sync Failed', error.message);
          return;
        }
      }
      pushNotification(
        'info',
        folderName ? `Moved to ${folderName}` : 'Removed from Folder',
        'Item organization updated'
      );
    },
    [pushNotification]
  );

  const handleDeleteParcels = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      setParcels((prev) => prev.filter((p) => !idSet.has(p.id)));
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('parcels').delete().in('id', ids);
        if (error) {
          pushNotification('error', 'Delete Sync Failed', error.message);
          await fetchDashboardData(false);
          return;
        }
      }
      pushNotification('info', `Deleted ${ids.length} item${ids.length === 1 ? '' : 's'}`, 'Removed from table');
    },
    [fetchDashboardData, pushNotification]
  );

  return (
    <div className="min-h-screen flex flex-col bg-light-surface pt-3">
      {/* Floating Dynamic Island Navigation + Live Notification Center */}
      <DynamicIslandBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        parcelCount={parcels.length}
        batchCount={batches.length}
        isSupabaseConfigured={isSupabaseConfigured}
        loading={loading}
        onRefresh={() => fetchDashboardData(true)}
        onExportAll={handleExportAll}
        notification={notification}
        onDismissNotification={dismissNotification}
      />

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-6 flex flex-col gap-6">
        {fetchError ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-md border border-light-error/30 bg-duplicate-tint px-4 py-3 text-sm text-light-error"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => setFetchError(null)}
              aria-label="Dismiss error"
              className="p-0.5 rounded hover:bg-light-error/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}

        {/* Minimal Header Banner */}
        <section className="bg-dark-surface text-dark-on-surface rounded-lg px-6 py-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-dark-surface-container text-emerald text-xs font-semibold">
                <Cloud className="w-3.5 h-3.5" />
                {isSupabaseConfigured ? 'Synced' : 'Offline Preview'}
              </span>
            </div>
            <h1 className="text-xl font-semibold">ScanTrack</h1>
          </div>

          <button
            type="button"
            onClick={handleExportAll}
            className="inline-flex items-center justify-center gap-2 bg-emerald text-on-emerald px-4 py-2 rounded-md text-sm font-semibold hover:opacity-95 shrink-0"
          >
            <Download className="w-4 h-4" />
            Export CSV ({parcels.length})
          </button>
        </section>

        {/* KPI Cards */}
        <KpiCards parcels={parcels} />

        {/* Active View */}
        {activeTab === 'parcels' ? (
          <ParcelTable
            parcels={parcels}
            folders={customFolders}
            onViewImage={(p) => setViewerParcel(p)}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onMoveFolder={handleMoveFolder}
            onDeleteFolder={handleDeleteFolder}
            onEditParcel={handleEditParcel}
            onAssignFolder={handleAssignFolder}
            onAssignFoldersBulk={handleAssignFoldersBulk}
            onDeleteParcels={handleDeleteParcels}
          />
        ) : (
          <BatchPanel
            batches={batches}
            parcels={parcels}
            onUpdateBatchStatus={handleUpdateBatchStatus}
          />
        )}
      </main>

      {/* Dedicated Label Viewer Modal — opened ONLY when clicking a parcel's photo icon */}
      <ImageViewerModal parcel={viewerParcel} onClose={() => setViewerParcel(null)} />
    </div>
  );
}
