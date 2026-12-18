import * as FileSystem from 'expo-file-system';
import NetInfo from '@react-native-community/netinfo';
import type { ParcelRecord } from '@scantrack/shared';
import {
  getParcelById,
  listSyncQueue,
  removeSyncQueueItem,
  updateParcelSyncState,
  updateSyncQueueItemStatus,
} from './sqlite';
import { isSupabaseConfigured, PARCEL_IMAGES_BUCKET, supabase } from './supabase';

export interface SyncRunResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function uploadParcelPhotoToSupabase(parcel: ParcelRecord): Promise<string | null> {
  if (!supabase || !parcel.localImageUri || !parcel.remoteImagePath) return null;

  const info = await FileSystem.getInfoAsync(parcel.localImageUri);
  if (!info.exists) return null;

  const base64 = await FileSystem.readAsStringAsync(parcel.localImageUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const bytes = base64ToUint8Array(base64);

  const { error } = await supabase.storage
    .from(PARCEL_IMAGES_BUCKET)
    .upload(parcel.remoteImagePath, bytes, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  const { data } = supabase.storage
    .from(PARCEL_IMAGES_BUCKET)
    .getPublicUrl(parcel.remoteImagePath);

  return data?.publicUrl ?? null;
}

async function upsertParcelToSupabase(parcel: ParcelRecord, remoteUrl: string | null): Promise<void> {
  if (!supabase) return;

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
      staff_name: parcel.staffName,
      staff_code: parcel.staffCode,
      scanned_at: parcel.scannedAt,
      image_path: parcel.remoteImagePath,
      image_url: remoteUrl ?? parcel.remoteImageUrl,
      image_filename: parcel.imageFilename,
      image_size_bytes: parcel.imageSizeBytes,
      image_width: parcel.imageWidth,
      image_height: parcel.imageHeight,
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
    try {
      await updateSyncQueueItemStatus(item.id, 'uploading');
      await updateParcelSyncState(item.parcelId, 'uploading');

      const parcel = await getParcelById(item.parcelId);
      if (!parcel) {
        await removeSyncQueueItem(item.id);
        continue;
      }

      if (isSupabaseConfigured && supabase) {
        let remoteUrl = parcel.remoteImageUrl;
        if (parcel.localImageUri && parcel.remoteImagePath) {
          remoteUrl = await uploadParcelPhotoToSupabase(parcel);
        }
        await upsertParcelToSupabase(parcel, remoteUrl);
        await updateParcelSyncState(parcel.id, 'synced', remoteUrl);
      } else {
        // Offline-first local simulation when Supabase keys are not yet configured
        await updateParcelSyncState(parcel.id, 'synced');
      }

      await removeSyncQueueItem(item.id);
      syncedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown sync error';
      await updateSyncQueueItemStatus(item.id, 'failed', msg);
      await updateParcelSyncState(item.parcelId, 'failed');
      failedCount += 1;
    }
  }

  const remaining = await listSyncQueue();
  return {
    syncedCount,
    failedCount,
    remainingCount: remaining.length,
  };
}
