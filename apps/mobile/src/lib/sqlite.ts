import * as SQLite from 'expo-sqlite';
import type {
  BarcodeFormat,
  BatchRecord,
  CourierCode,
  ParcelRecord,
  ParcelStatus,
  SyncQueueItem,
  SyncStatus,
} from '@scantrack/shared';
import { isSupabaseConfigured } from './supabase';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  const db = await SQLite.openDatabaseAsync('scantrack.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      started_at TEXT NOT NULL,
      closed_at TEXT,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      hub_name TEXT NOT NULL,
      parcel_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      image_count INTEGER NOT NULL DEFAULT 0,
      synced INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS parcels (
      id TEXT PRIMARY KEY NOT NULL,
      tracking_number TEXT NOT NULL,
      courier TEXT NOT NULL,
      service_level TEXT,
      barcode_format TEXT NOT NULL DEFAULT 'CODE-128',
      status TEXT NOT NULL DEFAULT 'verified',
      batch_id TEXT NOT NULL,
      batch_code TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      staff_code TEXT NOT NULL,
      scanned_at TEXT NOT NULL,
      local_image_uri TEXT,
      remote_image_path TEXT,
      remote_image_url TEXT,
      image_filename TEXT NOT NULL,
      image_size_bytes INTEGER NOT NULL DEFAULT 0,
      image_width INTEGER NOT NULL DEFAULT 0,
      image_height INTEGER NOT NULL DEFAULT 0,
      sync_status TEXT NOT NULL DEFAULT 'pending',
      duplicate_of_id TEXT,
      duplicate_original_time TEXT,
      duplicate_original_staff TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_parcels_tracking ON parcels(tracking_number);
    CREATE INDEX IF NOT EXISTS idx_parcels_batch ON parcels(batch_id);
    CREATE INDEX IF NOT EXISTS idx_parcels_scanned_at ON parcels(scanned_at DESC);

    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY NOT NULL,
      parcel_id TEXT NOT NULL,
      tracking_number TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sync_queue_status ON sync_queue(status, created_at ASC);
  `);

  dbInstance = db;
  await seedInitialDataIfEmpty(db);
  return db;
}

function mapBatchRow(row: Record<string, unknown>): BatchRecord {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    status: row.status as BatchRecord['status'],
    startedAt: String(row.started_at),
    closedAt: row.closed_at ? String(row.closed_at) : null,
    staffId: String(row.staff_id),
    staffName: String(row.staff_name),
    hubName: String(row.hub_name),
    parcelCount: Number(row.parcel_count ?? 0),
    duplicateCount: Number(row.duplicate_count ?? 0),
    imageCount: Number(row.image_count ?? 0),
    synced: Boolean(row.synced),
  };
}

function mapParcelRow(row: Record<string, unknown>): ParcelRecord {
  return {
    id: String(row.id),
    trackingNumber: String(row.tracking_number),
    courier: row.courier as CourierCode,
    serviceLevel: row.service_level ? String(row.service_level) : undefined,
    barcodeFormat: (row.barcode_format as BarcodeFormat) ?? 'CODE-128',
    status: row.status as ParcelStatus,
    batchId: String(row.batch_id),
    batchCode: String(row.batch_code),
    staffId: String(row.staff_id),
    staffName: String(row.staff_name),
    staffCode: String(row.staff_code),
    scannedAt: String(row.scanned_at),
    localImageUri: row.local_image_uri ? String(row.local_image_uri) : null,
    remoteImagePath: row.remote_image_path ? String(row.remote_image_path) : null,
    remoteImageUrl: row.remote_image_url ? String(row.remote_image_url) : null,
    imageFilename: String(row.image_filename),
    imageSizeBytes: Number(row.image_size_bytes ?? 0),
    imageWidth: Number(row.image_width ?? 0),
    imageHeight: Number(row.image_height ?? 0),
    syncStatus: (row.sync_status as SyncStatus) ?? 'pending',
    duplicateOfId: row.duplicate_of_id ? String(row.duplicate_of_id) : null,
    duplicateOriginalTime: row.duplicate_original_time ? String(row.duplicate_original_time) : null,
    duplicateOriginalStaff: row.duplicate_original_staff ? String(row.duplicate_original_staff) : null,
  };
}

function mapSyncRow(row: Record<string, unknown>): SyncQueueItem {
  return {
    id: String(row.id),
    parcelId: String(row.parcel_id),
    trackingNumber: String(row.tracking_number),
    operation: row.operation as SyncQueueItem['operation'],
    payloadJson: String(row.payload_json),
    status: row.status as SyncQueueItem['status'],
    retryCount: Number(row.retry_count ?? 0),
    lastError: row.last_error ? String(row.last_error) : null,
    sizeBytes: Number(row.size_bytes ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function seedInitialDataIfEmpty(db: SQLite.SQLiteDatabase): Promise<void> {
  if (isSupabaseConfigured) return;

  const existing = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM batches');
  if (existing && existing.count > 0) return;

  const now = new Date();
  const isoDate = now.toISOString().slice(0, 10);

  await db.runAsync(
    `INSERT INTO batches (id, code, name, status, started_at, closed_at, staff_id, staff_name, hub_name, parcel_count, duplicate_count, image_count, synced)
     VALUES
     ('batch-402', '#B-402', 'Morning Inbound Sort', 'active', ?, NULL, 'staff-wh-4082', 'M. Vance', 'ORD-North Distribution Hub', 4, 1, 4, 0),
     ('batch-401', '#B-401', 'UPS Express Air Cage', 'exported', ?, ?, 'staff-wh-4082', 'M. Vance', 'ORD-North Distribution Hub', 540, 4, 540, 1),
     ('batch-400', '#B-400', 'FedEx Priority Overnight', 'exported', ?, ?, 'staff-wh-4082', 'M. Vance', 'ORD-North Distribution Hub', 332, 2, 332, 1)`,
    [
      new Date(now.getTime() - 3 * 3600 * 1000).toISOString(),
      new Date(now.getTime() - 6 * 3600 * 1000).toISOString(),
      new Date(now.getTime() - 4 * 3600 * 1000).toISOString(),
      new Date(now.getTime() - 9 * 3600 * 1000).toISOString(),
      new Date(now.getTime() - 7 * 3600 * 1000).toISOString(),
    ]
  );

  const seedParcels: Array<{
    id: string;
    tracking: string;
    courier: CourierCode;
    service: string;
    format: BarcodeFormat;
    status: ParcelStatus;
    offsetMin: number;
    syncStatus: SyncStatus;
    sizeBytes: number;
  }> = [
    {
      id: 'pcl-1001',
      tracking: '1Z999AA10123456784',
      courier: 'UPS',
      service: 'UPS Ground',
      format: 'CODE-128',
      status: 'verified',
      offsetMin: 2,
      syncStatus: 'pending',
      sizeBytes: 335872,
    },
    {
      id: 'pcl-1002',
      tracking: '794698712345',
      courier: 'FedEx',
      service: 'FedEx Priority',
      format: 'CODE-128',
      status: 'duplicate',
      offsetMin: 4,
      syncStatus: 'synced',
      sizeBytes: 301056,
    },
    {
      id: 'pcl-1003',
      tracking: 'JD0146000087421902',
      courier: 'DHL',
      service: 'DHL Express',
      format: 'QR_CODE',
      status: 'verified',
      offsetMin: 6,
      syncStatus: 'pending',
      sizeBytes: 294912,
    },
    {
      id: 'pcl-1004',
      tracking: '94001118992238471902',
      courier: 'USPS',
      service: 'USPS Priority',
      format: 'CODE-128',
      status: 'verified',
      offsetMin: 8,
      syncStatus: 'pending',
      sizeBytes: 317440,
    },
  ];

  for (const item of seedParcels) {
    const scannedAt = new Date(now.getTime() - item.offsetMin * 60 * 1000).toISOString();
    const relPath = `${isoDate}/${item.courier}/${item.tracking}.jpg`;
    await db.runAsync(
      `INSERT INTO parcels (
        id, tracking_number, courier, service_level, barcode_format, status,
        batch_id, batch_code, staff_id, staff_name, staff_code, scanned_at,
        local_image_uri, remote_image_path, remote_image_url, image_filename,
        image_size_bytes, image_width, image_height, sync_status,
        duplicate_of_id, duplicate_original_time, duplicate_original_staff
      ) VALUES (?, ?, ?, ?, ?, ?, 'batch-402', '#B-402', 'staff-wh-4082', 'M. Vance', 'WH-4082', ?, NULL, ?, NULL, ?, ?, 1600, 1200, ?, ?, ?, ?)`,
      [
        item.id,
        item.tracking,
        item.courier,
        item.service,
        item.format,
        item.status,
        scannedAt,
        relPath,
        `${item.tracking}.jpg`,
        item.sizeBytes,
        item.syncStatus,
        item.status === 'duplicate' ? 'pcl-1001' : null,
        item.status === 'duplicate' ? new Date(now.getTime() - 18 * 60 * 1000).toISOString() : null,
        item.status === 'duplicate' ? 'M. Vance' : null,
      ]
    );

    if (item.syncStatus === 'pending') {
      await db.runAsync(
        `INSERT INTO sync_queue (id, parcel_id, tracking_number, operation, payload_json, status, retry_count, last_error, size_bytes, created_at, updated_at)
         VALUES (?, ?, ?, 'upsert_parcel', ?, 'queued', 0, NULL, ?, ?, ?)`,
        [
          `sq-${item.id}`,
          item.id,
          item.tracking,
          JSON.stringify({ parcelId: item.id, trackingNumber: item.tracking }),
          item.sizeBytes,
          scannedAt,
          scannedAt,
        ]
      );
    }
  }
}

// --- Batch Queries ---
export async function listBatches(): Promise<BatchRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM batches ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, started_at DESC`
  );
  return rows.map(mapBatchRow);
}

export async function getActiveBatch(): Promise<BatchRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT * FROM batches WHERE status = 'active' ORDER BY started_at DESC LIMIT 1`
  );
  return row ? mapBatchRow(row) : null;
}

export async function getBatchById(id: string): Promise<BatchRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT * FROM batches WHERE id = ? LIMIT 1`,
    [id]
  );
  return row ? mapBatchRow(row) : null;
}

export async function markBatchSynced(id: string, synced: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`UPDATE batches SET synced = ? WHERE id = ?`, [synced ? 1 : 0, id]);
}

export async function createBatch(batch: BatchRecord): Promise<void> {
  const db = await getDatabase();
  // Close any currently active batch first
  await db.runAsync(
    `UPDATE batches SET status = 'closed', closed_at = ? WHERE status = 'active'`,
    [new Date().toISOString()]
  );
  await db.runAsync(
    `INSERT INTO batches (id, code, name, status, started_at, closed_at, staff_id, staff_name, hub_name, parcel_count, duplicate_count, image_count, synced)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      batch.id,
      batch.code,
      batch.name,
      batch.status,
      batch.startedAt,
      batch.closedAt,
      batch.staffId,
      batch.staffName,
      batch.hubName,
      batch.parcelCount,
      batch.duplicateCount,
      batch.imageCount,
      batch.synced ? 1 : 0,
    ]
  );
}

export async function closeBatchById(batchId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE batches SET status = 'closed', closed_at = ? WHERE id = ?`,
    [new Date().toISOString(), batchId]
  );
}

// --- Parcel Queries ---
export async function listParcels(options?: {
  courier?: CourierCode | 'ALL';
  search?: string;
  batchId?: string;
  limit?: number;
}): Promise<ParcelRecord[]> {
  const db = await getDatabase();
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (options?.courier && options.courier !== 'ALL') {
    where.push('courier = ?');
    params.push(options.courier);
  }
  if (options?.batchId) {
    where.push('batch_id = ?');
    params.push(options.batchId);
  }
  if (options?.search && options.search.trim().length > 0) {
    where.push('(tracking_number LIKE ? OR batch_code LIKE ? OR courier LIKE ?)');
    const q = `%${options.search.trim()}%`;
    params.push(q, q, q);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const limitClause = options?.limit ? `LIMIT ${Number(options.limit)}` : '';
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM parcels ${whereClause} ORDER BY scanned_at DESC ${limitClause}`,
    params
  );
  return rows.map(mapParcelRow);
}

export async function getParcelById(id: string): Promise<ParcelRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT * FROM parcels WHERE id = ? LIMIT 1`,
    [id]
  );
  return row ? mapParcelRow(row) : null;
}

export async function findDuplicateTracking(trackingNumber: string): Promise<ParcelRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT * FROM parcels WHERE tracking_number = ? AND status = 'verified' ORDER BY scanned_at ASC LIMIT 1`,
    [trackingNumber.trim()]
  );
  return row ? mapParcelRow(row) : null;
}

export async function insertParcel(parcel: ParcelRecord): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO parcels (
      id, tracking_number, courier, service_level, barcode_format, status,
      batch_id, batch_code, staff_id, staff_name, staff_code, scanned_at,
      local_image_uri, remote_image_path, remote_image_url, image_filename,
      image_size_bytes, image_width, image_height, sync_status,
      duplicate_of_id, duplicate_original_time, duplicate_original_staff
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      parcel.id,
      parcel.trackingNumber,
      parcel.courier,
      parcel.serviceLevel ?? null,
      parcel.barcodeFormat,
      parcel.status,
      parcel.batchId,
      parcel.batchCode,
      parcel.staffId,
      parcel.staffName,
      parcel.staffCode,
      parcel.scannedAt,
      parcel.localImageUri,
      parcel.remoteImagePath,
      parcel.remoteImageUrl,
      parcel.imageFilename,
      parcel.imageSizeBytes,
      parcel.imageWidth,
      parcel.imageHeight,
      parcel.syncStatus,
      parcel.duplicateOfId ?? null,
      parcel.duplicateOriginalTime ?? null,
      parcel.duplicateOriginalStaff ?? null,
    ]
  );

  // Update batch counters
  if (parcel.status === 'duplicate') {
    await db.runAsync(
      `UPDATE batches SET duplicate_count = duplicate_count + 1 WHERE id = ?`,
      [parcel.batchId]
    );
  } else {
    await db.runAsync(
      `UPDATE batches SET parcel_count = parcel_count + 1, image_count = image_count + ? WHERE id = ?`,
      [parcel.localImageUri || parcel.remoteImagePath ? 1 : 0, parcel.batchId]
    );
  }
}

export async function updateParcelOrganization(
  id: string,
  updates: {
    courier: CourierCode;
    batchCode: string;
    trackingNumber: string;
    imageFilename: string;
    remoteImagePath: string;
  }
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE parcels
     SET courier = ?, batch_code = ?, tracking_number = ?, image_filename = ?, remote_image_path = ?, sync_status = 'pending'
     WHERE id = ?`,
    [
      updates.courier,
      updates.batchCode,
      updates.trackingNumber,
      updates.imageFilename,
      updates.remoteImagePath,
      id,
    ]
  );
}

export async function updateParcelSyncState(
  id: string,
  syncStatus: SyncStatus,
  remoteImageUrl?: string | null
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE parcels SET sync_status = ?, remote_image_url = COALESCE(?, remote_image_url) WHERE id = ?`,
    [syncStatus, remoteImageUrl ?? null, id]
  );
}

export async function deleteParcelById(id: string): Promise<void> {
  const db = await getDatabase();
  const parcel = await getParcelById(id);
  await db.runAsync(`DELETE FROM parcels WHERE id = ?`, [id]);
  await db.runAsync(`DELETE FROM sync_queue WHERE parcel_id = ?`, [id]);

  if (parcel) {
    if (parcel.status === 'duplicate') {
      await db.runAsync(
        `UPDATE batches SET duplicate_count = MAX(0, duplicate_count - 1) WHERE id = ?`,
        [parcel.batchId]
      );
    } else {
      const hasImage = parcel.localImageUri || parcel.remoteImagePath ? 1 : 0;
      await db.runAsync(
        `UPDATE batches SET parcel_count = MAX(0, parcel_count - 1), image_count = MAX(0, image_count - ?) WHERE id = ?`,
        [hasImage, parcel.batchId]
      );
    }
  }
}

// --- Sync Queue Queries ---
export async function enqueueSyncItem(item: SyncQueueItem): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO sync_queue (id, parcel_id, tracking_number, operation, payload_json, status, retry_count, last_error, size_bytes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.parcelId,
      item.trackingNumber,
      item.operation,
      item.payloadJson,
      item.status,
      item.retryCount,
      item.lastError,
      item.sizeBytes,
      item.createdAt,
      item.updatedAt,
    ]
  );
}

export async function listSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM sync_queue ORDER BY created_at ASC`
  );
  return rows.map(mapSyncRow);
}

export async function updateSyncQueueItemStatus(
  id: string,
  status: SyncQueueItem['status'],
  errorMessage?: string | null
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE sync_queue SET status = ?, retry_count = retry_count + ?, last_error = ?, updated_at = ? WHERE id = ?`,
    [status, status === 'failed' ? 1 : 0, errorMessage ?? null, new Date().toISOString(), id]
  );
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [id]);
}
