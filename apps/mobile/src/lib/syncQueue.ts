import { Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type { BatchRecord, ParcelRecord } from '@scantrack/shared';
import {
  getBatchById,
  getParcelById,
  listSyncQueue,
  markBatchSynced,
  removeSyncQueueItem,
  updateParcelSyncState,
  updateSyncQueueItemStatus,
} from './sqlite';
import { isSupabaseConfigured, supabase } from './supabase';

export interface SyncRunResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
}

async function upsertBatchToSupabase(batch: BatchRecord): Promise<void> {
  if (!supabase) return;

  const { error } = await supabase.from('batches').upsert(
    {
      id: batch.id,
      code: batch.code,
      name: batch.name,
      status: batch.status,
      started_at: batch.startedAt,
      closed_at: batch.closedAt,
      staff_id: null,
      staff_name: batch.staffName,
      hub_name: batch.hubName,
      parcel_count: batch.parcelCount,
      duplicate_count: batch.duplicateCount,
      image_count: batch.imageCount,
    },
    { onConflict: 'id' }
  );

  if (error) {
    throw new Error(`Batch upsert failed: ${error.message}`);
  }

  await markBatchSynced(batch.id, true);
}

async function upsertParcelToSupabase(parcel: ParcelRecord): Promise<void> {
  if (!supabase) return;

  const batch = await getBatchById(parcel.batchId);
  if (batch) {
    await upsertBatchToSupabase(batch);
  }

  const { error } = await supabase.from('parcels').upsert(
    {
      id: parcel.id,
      tracking_number: parcel.trackingNumber,
      courier: parcel.courier,
      service_level: parcel.serviceLevel ?? null,
      barcode_format: parcel.barcodeFormat,
      status: parcel.status,
      batch_id: parcel.batchId,
      batch_code: parcel.batchCode,
      staff_id: null,
      staff_name: parcel.staffName,
      staff_code: parcel.staffCode,
      scanned_at: parcel.scannedAt,
      image_path: null,
      image_url: null,
      image_filename: parcel.imageFilename,
      image_size_bytes: 0,
      image_width: 0,
      image_height: 0,
      duplicate_of_id: parcel.duplicateOfId ?? null,
    },
    { onConflict: 'id' }
  );

  if (error) {
    throw new Error(`PostgreSQL upsert failed: ${error.message}`);
  }
}

export async function processSyncQueue(): Promise<SyncRunResult> {
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  const queue = await listSyncQueue();
  if (!isOnline || queue.length === 0) {
    return { syncedCount: 0, failedCount: 0, remainingCount: queue.length };
  }

  let syncedCount = 0;
  let failedCount = 0;

  for (const item of queue) {
    const isParcelMutation = item.operation === 'upsert_parcel' || item.operation === 'upload_image';
    try {
      await updateSyncQueueItemStatus(item.id, 'uploading');

      if (item.operation === 'upsert_batch') {
        const batch = await getBatchById(item.parcelId);
        if (!batch) {
          await removeSyncQueueItem(item.id);
          continue;
        }

        if (isSupabaseConfigured && supabase) {
          await upsertBatchToSupabase(batch);
        } else {
          await markBatchSynced(batch.id, true);
        }
      } else if (item.operation === 'delete_parcel') {
        if (isSupabaseConfigured && supabase) {
          const { error: deleteError } = await supabase
            .from('parcels')
            .delete()
            .eq('id', item.parcelId);
          if (deleteError) {
            throw new Error(`PostgreSQL delete failed: ${deleteError.message}`);
          }
        }
      } else {
        await updateParcelSyncState(item.parcelId, 'uploading');

        const parcel = await getParcelById(item.parcelId);
        if (!parcel) {
          await removeSyncQueueItem(item.id);
          continue;
        }

        if (isSupabaseConfigured && supabase) {
          await upsertParcelToSupabase(parcel);
          await updateParcelSyncState(parcel.id, 'synced', null);
        } else {
          // Offline-first local simulation when Supabase keys are not yet configured
          await updateParcelSyncState(parcel.id, 'synced');
        }
      }

      await removeSyncQueueItem(item.id);
      syncedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown sync error';
      await updateSyncQueueItemStatus(item.id, 'failed', msg);
      if (isParcelMutation) {
        await updateParcelSyncState(item.parcelId, 'failed');
      }
      failedCount += 1;
    }
  }

  if (isSupabaseConfigured && supabase && (syncedCount > 0 || failedCount > 0)) {
    try {
      await supabase.from('sync_logs').insert({
        device_id: `mobile-${Platform.OS}`,
        staff_id: null,
        synced_count: syncedCount,
        failed_count: failedCount,
      });
    } catch {
      // Never fail sync due to audit log insertion issues
    }
  }

  const remaining = await listSyncQueue();
  return {
    syncedCount,
    failedCount,
    remainingCount: remaining.length,
  };
}
