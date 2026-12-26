import * as SQLite from 'expo-sqlite';
import type {
  BarcodeFormat,
  BatchRecord,
  CourierCode,
  FolderRecord,
  ParcelListType,
  ParcelRecord,
  ParcelStatus,
  SyncQueueItem,
  SyncStatus,
} from '@scantrack/shared';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let txQueue: Promise<void> = Promise.resolve();

async function runSerializedTransaction(
  db: SQLite.SQLiteDatabase,
  fn: () => Promise<void>
): Promise<void> {
  const prev = txQueue;
  let release!: () => void;
  txQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    await db.withTransactionAsync(fn);
  } finally {
    release();
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    const db = await SQLite.openDatabaseAsync('scantrack.db');

    try {
      await db.execAsync('PRAGMA journal_mode = WAL;');
    } catch {
      // Safe fallback on devices/filesystems that reject WAL mode
    }

    try {
      await db.execAsync(`
        PRAGMA synchronous = NORMAL;
        PRAGMA temp_store = MEMORY;
        PRAGMA cache_size = -8000;
      `);
    } catch {
      // Safe fallback on devices/filesystems that reject tuning PRAGMAs
    }

    await db.execAsync(`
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

      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        parent_id TEXT,
        list_type TEXT NOT NULL DEFAULT 'normal',
        any_courier INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_folders_list_type ON folders(list_type, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);

      CREATE TABLE IF NOT EXISTS parcels (
        id TEXT PRIMARY KEY NOT NULL,
        tracking_number TEXT NOT NULL,
        sku TEXT,
        courier TEXT NOT NULL,
        service_level TEXT,
        barcode_format TEXT NOT NULL DEFAULT 'CODE-128',
        status TEXT NOT NULL DEFAULT 'verified',
        list_type TEXT NOT NULL DEFAULT 'normal',
        folder_id TEXT,
        folder_name TEXT,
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
      CREATE INDEX IF NOT EXISTS idx_parcels_tracking_status ON parcels(tracking_number, status);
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

    const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
    const userVersion = Number(versionRow?.user_version ?? 0);
    if (userVersion < 2) {
      await db.execAsync(`
        DELETE FROM sync_queue;
        DELETE FROM parcels;
        DELETE FROM batches;
        PRAGMA user_version = 2;
      `);
    }

    if (userVersion < 3) {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(parcels);');
      if (!cols.some((c) => c.name === 'list_type')) {
        await db.execAsync(
          "ALTER TABLE parcels ADD COLUMN list_type TEXT NOT NULL DEFAULT 'normal';"
        );
      }
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_parcels_list_type ON parcels(list_type, scanned_at DESC);
        PRAGMA user_version = 3;
      `);
    }

    if (userVersion < 4) {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(parcels);');
      if (!cols.some((c) => c.name === 'folder_id')) {
        await db.execAsync('ALTER TABLE parcels ADD COLUMN folder_id TEXT;');
      }
      if (!cols.some((c) => c.name === 'folder_name')) {
        await db.execAsync('ALTER TABLE parcels ADD COLUMN folder_name TEXT;');
      }
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_parcels_folder ON parcels(folder_id, scanned_at DESC);
        PRAGMA user_version = 4;
      `);
    }

    if (userVersion < 5) {
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(parcels);');
      if (!cols.some((c) => c.name === 'sku')) {
        await db.execAsync('ALTER TABLE parcels ADD COLUMN sku TEXT;');
      }
      await db.execAsync('PRAGMA user_version = 5;');
    }

    if (userVersion < 6) {
      const fCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(folders);');
      if (!fCols.some((c) => c.name === 'parent_id')) {
        await db.execAsync('ALTER TABLE folders ADD COLUMN parent_id TEXT;');
      }
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
        PRAGMA user_version = 6;
      `);
    }

    dbInstance = db;
    return db;
  })();

  try {
    return await dbInitPromise;
  } catch (err) {
    dbInitPromise = null;
    throw err;
  }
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

function mapFolderRow(row: Record<string, unknown>): FolderRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    parentId: row.parent_id ? String(row.parent_id) : null,
    listType: row.list_type === 'refund' ? 'refund' : 'normal',
    anyCourier: Number(row.any_courier ?? 1) !== 0,
    createdAt: String(row.created_at),
  };
}

function mapParcelRow(row: Record<string, unknown>): ParcelRecord {
  return {
    id: String(row.id),
    trackingNumber: String(row.tracking_number),
    sku: row.sku ? String(row.sku) : null,
    courier: row.courier as CourierCode,
    serviceLevel: row.service_level ? String(row.service_level) : undefined,
    barcodeFormat: (row.barcode_format as BarcodeFormat) ?? 'CODE-128',
    status: row.status as ParcelStatus,
    listType: row.list_type === 'refund' ? 'refund' : 'normal',
    folderId: row.folder_id ? String(row.folder_id) : null,
    folderName: row.folder_name ? String(row.folder_name) : null,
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

// --- Folder Queries ---
export async function listFolders(): Promise<FolderRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM folders ORDER BY created_at DESC`
  );
  return rows.map(mapFolderRow);
}

export async function insertFolder(folder: FolderRecord): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO folders (id, name, parent_id, list_type, any_courier, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      folder.id,
      folder.name,
      folder.parentId ?? null,
      folder.listType,
      folder.anyCourier ? 1 : 0,
      folder.createdAt,
    ]
  );
}

export async function moveFolderById(
  id: string,
  targetParentId: string | null
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`UPDATE folders SET parent_id = ? WHERE id = ?`, [
    targetParentId,
    id,
  ]);
}

export async function renameFolderById(id: string, name: string): Promise<void> {
  const db = await getDatabase();
  await runSerializedTransaction(db, async () => {
    await db.runAsync(`UPDATE folders SET name = ? WHERE id = ?`, [name, id]);
    await db.runAsync(`UPDATE parcels SET folder_name = ? WHERE folder_id = ?`, [name, id]);
  });
}

export async function updateFolderAnyCourierById(
  id: string,
  anyCourier: boolean
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`UPDATE folders SET any_courier = ? WHERE id = ?`, [
    anyCourier ? 1 : 0,
    id,
  ]);
}

export async function deleteFoldersSubtree(
  ids: string[],
  options?: {
    reassignToFolderId?: string | null;
    reassignToFolderName?: string | null;
    deleteContents?: boolean;
  }
): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDatabase();
  const placeholders = ids.map(() => '?').join(', ');
  await runSerializedTransaction(db, async () => {
    if (options?.deleteContents) {
      const rows = await db.getAllAsync<Record<string, unknown>>(
        `SELECT id, status, batch_id, local_image_uri, remote_image_path FROM parcels WHERE folder_id IN (${placeholders})`,
        ids
      );
      for (const row of rows) {
        const pid = String(row.id);
        await db.runAsync(`DELETE FROM sync_queue WHERE parcel_id = ?`, [pid]);
        const batchId = String(row.batch_id);
        if (row.status === 'duplicate') {
          await db.runAsync(
            `UPDATE batches SET duplicate_count = MAX(0, duplicate_count - 1) WHERE id = ?`,
            [batchId]
          );
        } else {
          const hasImage = row.local_image_uri || row.remote_image_path ? 1 : 0;
          await db.runAsync(
            `UPDATE batches SET parcel_count = MAX(0, parcel_count - 1), image_count = MAX(0, image_count - ?) WHERE id = ?`,
            [hasImage, batchId]
          );
        }
      }
      await db.runAsync(`DELETE FROM parcels WHERE folder_id IN (${placeholders})`, ids);
    } else {
      await db.runAsync(
        `UPDATE parcels SET folder_id = ?, folder_name = ?, sync_status = 'pending' WHERE folder_id IN (${placeholders})`,
        [
          options?.reassignToFolderId ?? null,
          options?.reassignToFolderName ?? null,
          ...ids,
        ]
      );
    }
    await db.runAsync(`DELETE FROM folders WHERE id IN (${placeholders})`, ids);
  });
}

export async function deleteFolderById(id: string): Promise<void> {
  await deleteFoldersSubtree([id]);
}

export async function updateParcelFolder(
  id: string,
  folderId: string | null,
  folderName: string | null,
  listType?: ParcelListType
): Promise<void> {
  await assignParcelsFolderBulk([id], folderId, folderName, listType);
}

export async function assignParcelsFolderBulk(
  ids: string[],
  folderId: string | null,
  folderName: string | null,
  listType?: ParcelListType
): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDatabase();
  const placeholders = ids.map(() => '?').join(', ');
  await runSerializedTransaction(db, async () => {
    if (listType) {
      await db.runAsync(
        `UPDATE parcels SET list_type = ?, folder_id = ?, folder_name = ?, sync_status = 'pending' WHERE id IN (${placeholders})`,
        [listType, folderId, folderName, ...ids]
      );
    } else {
      await db.runAsync(
        `UPDATE parcels SET folder_id = ?, folder_name = ?, sync_status = 'pending' WHERE id IN (${placeholders})`,
        [folderId, folderName, ...ids]
      );
    }
  });
}

export async function listParcelsByFolder(
  listType: ParcelListType,
  folderId: string | null
): Promise<ParcelRecord[]> {
  const db = await getDatabase();
  if (folderId) {
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM parcels WHERE list_type = ? AND folder_id = ? ORDER BY scanned_at DESC`,
      [listType, folderId]
    );
    return rows.map(mapParcelRow);
  }
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM parcels WHERE list_type = ? AND folder_id IS NULL ORDER BY scanned_at DESC`,
    [listType]
  );
  return rows.map(mapParcelRow);
}

// --- Parcel Queries ---
export async function listParcels(options?: {
  courier?: CourierCode | 'ALL';
  listType?: ParcelListType | 'ALL';
  folderId?: string;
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
  if (options?.listType && options.listType !== 'ALL') {
    where.push('list_type = ?');
    params.push(options.listType);
  }
  if (options?.folderId) {
    where.push('folder_id = ?');
    params.push(options.folderId);
  }
  if (options?.batchId) {
    where.push('batch_id = ?');
    params.push(options.batchId);
  }
  if (options?.search && options.search.trim().length > 0) {
    where.push(
      "(tracking_number LIKE ? OR batch_code LIKE ? OR courier LIKE ? OR COALESCE(folder_name, '') LIKE ? OR COALESCE(sku, '') LIKE ?)"
    );
    const q = `%${options.search.trim()}%`;
    params.push(q, q, q, q, q);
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

export async function findDuplicateTracking(
  trackingNumber: string
): Promise<ParcelRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT * FROM parcels WHERE tracking_number = ? AND status = 'verified' ORDER BY scanned_at ASC LIMIT 1`,
    [trackingNumber.trim()]
  );
  return row ? mapParcelRow(row) : null;
}

export async function insertParcel(parcel: ParcelRecord): Promise<void> {
  await insertParcelWithSync(parcel);
}

export async function insertParcelWithSync(
  parcel: ParcelRecord,
  syncItem?: SyncQueueItem
): Promise<void> {
  const db = await getDatabase();
  await runSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO parcels (
        id, tracking_number, sku, courier, service_level, barcode_format, status, list_type,
        folder_id, folder_name,
        batch_id, batch_code, staff_id, staff_name, staff_code, scanned_at,
        local_image_uri, remote_image_path, remote_image_url, image_filename,
        image_size_bytes, image_width, image_height, sync_status,
        duplicate_of_id, duplicate_original_time, duplicate_original_staff
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        parcel.id,
        parcel.trackingNumber,
        parcel.sku ?? null,
        parcel.courier,
        parcel.serviceLevel ?? null,
        parcel.barcodeFormat,
        parcel.status,
        parcel.listType ?? 'normal',
        parcel.folderId ?? null,
        parcel.folderName ?? null,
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

    if (syncItem) {
      await db.runAsync(
        `INSERT OR REPLACE INTO sync_queue (id, parcel_id, tracking_number, operation, payload_json, status, retry_count, last_error, size_bytes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          syncItem.id,
          syncItem.parcelId,
          syncItem.trackingNumber,
          syncItem.operation,
          syncItem.payloadJson,
          syncItem.status,
          syncItem.retryCount,
          syncItem.lastError,
          syncItem.sizeBytes,
          syncItem.createdAt,
          syncItem.updatedAt,
        ]
      );
    }
  });
}

export async function updateParcelListType(
  id: string,
  listType: ParcelListType
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE parcels SET list_type = ?, folder_id = NULL, folder_name = NULL, sync_status = 'pending' WHERE id = ?`,
    [listType, id]
  );
}

export async function updateParcelSku(
  id: string,
  sku: string | null
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE parcels SET sku = ?, sync_status = 'pending' WHERE id = ?`,
    [sku, id]
  );
}

export async function updateParcelOrganization(
  id: string,
  updates: {
    courier: CourierCode;
    batchCode: string;
    trackingNumber: string;
    imageFilename: string;
    remoteImagePath: string;
    localImageUri?: string | null;
    sku?: string | null;
    hasSkuUpdate?: boolean;
    folderId?: string | null;
    folderName?: string | null;
    hasFolderUpdate?: boolean;
    listType?: ParcelListType;
    hasListTypeUpdate?: boolean;
  }
): Promise<void> {
  const db = await getDatabase();
  const sets = [
    'courier = ?',
    'batch_code = ?',
    'tracking_number = ?',
    'image_filename = ?',
    'remote_image_path = ?',
    'local_image_uri = COALESCE(?, local_image_uri)',
    "sync_status = 'pending'",
  ];
  const params: Array<string | null> = [
    updates.courier,
    updates.batchCode,
    updates.trackingNumber,
    updates.imageFilename,
    updates.remoteImagePath,
    updates.localImageUri ?? null,
  ];
  if (updates.hasSkuUpdate) {
    sets.push('sku = ?');
    params.push(updates.sku ?? null);
  }
  if (updates.hasFolderUpdate) {
    sets.push('folder_id = ?', 'folder_name = ?');
    params.push(updates.folderId ?? null, updates.folderName ?? null);
  }
  if (updates.hasListTypeUpdate && updates.listType) {
    sets.push('list_type = ?');
    params.push(updates.listType);
  }
  params.push(id);
  await db.runAsync(`UPDATE parcels SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function updateParcelLocalPhoto(
  id: string,
  photo: {
    localImageUri: string;
    imageSizeBytes: number;
    imageWidth: number;
    imageHeight: number;
    imageFilename: string;
    remoteImagePath: string;
  }
): Promise<void> {
  const db = await getDatabase();
  await runSerializedTransaction(db, async () => {
    const existing = await db.getFirstAsync<{
      batch_id: string;
      local_image_uri: string | null;
    }>(`SELECT batch_id, local_image_uri FROM parcels WHERE id = ? LIMIT 1`, [id]);

    await db.runAsync(
      `UPDATE parcels
       SET local_image_uri = ?, image_size_bytes = ?, image_width = ?, image_height = ?, image_filename = ?, remote_image_path = ?
       WHERE id = ?`,
      [
        photo.localImageUri,
        photo.imageSizeBytes,
        photo.imageWidth,
        photo.imageHeight,
        photo.imageFilename,
        photo.remoteImagePath,
        id,
      ]
    );

    if (existing && !existing.local_image_uri) {
      await db.runAsync(
        `UPDATE batches SET image_count = image_count + 1 WHERE id = ?`,
        [existing.batch_id]
      );
    }
  });
}

export async function clearParcelLocalPhoto(id: string): Promise<void> {
  const db = await getDatabase();
  await runSerializedTransaction(db, async () => {
    const row = await db.getFirstAsync<{
      batch_id: string;
      local_image_uri: string | null;
    }>(`SELECT batch_id, local_image_uri FROM parcels WHERE id = ? LIMIT 1`, [id]);

    await db.runAsync(
      `UPDATE parcels
       SET local_image_uri = NULL, image_size_bytes = 0, image_width = 0, image_height = 0
       WHERE id = ?`,
      [id]
    );

    if (row && row.local_image_uri) {
      await db.runAsync(
        `UPDATE batches SET image_count = MAX(0, image_count - 1) WHERE id = ?`,
        [row.batch_id]
      );
    }
  });
}

export async function clearAllLocalData(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    DELETE FROM sync_queue;
    DELETE FROM parcels;
    DELETE FROM folders;
    DELETE FROM batches;
  `);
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
  await deleteParcelsByIds([id]);
}

export async function deleteParcelsByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDatabase();
  await runSerializedTransaction(db, async () => {
    for (const id of ids) {
      const row = await db.getFirstAsync<Record<string, unknown>>(
        `SELECT status, batch_id, local_image_uri, remote_image_path FROM parcels WHERE id = ? LIMIT 1`,
        [id]
      );
      await db.runAsync(`DELETE FROM parcels WHERE id = ?`, [id]);
      await db.runAsync(`DELETE FROM sync_queue WHERE parcel_id = ?`, [id]);

      if (row) {
        const batchId = String(row.batch_id);
        if (row.status === 'duplicate') {
          await db.runAsync(
            `UPDATE batches SET duplicate_count = MAX(0, duplicate_count - 1) WHERE id = ?`,
            [batchId]
          );
        } else {
          const hasImage = row.local_image_uri || row.remote_image_path ? 1 : 0;
          await db.runAsync(
            `UPDATE batches SET parcel_count = MAX(0, parcel_count - 1), image_count = MAX(0, image_count - ?) WHERE id = ?`,
            [hasImage, batchId]
          );
        }
      }
    }
  });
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

export async function getSyncQueueStats(): Promise<{
  count: number;
  totalBytes: number;
}> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ cnt: number; total_bytes: number }>(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS total_bytes FROM sync_queue`
  );
  return {
    count: Number(row?.cnt ?? 0),
    totalBytes: Number(row?.total_bytes ?? 0),
  };
}

export async function listSyncQueue(limit?: number): Promise<SyncQueueItem[]> {
  const db = await getDatabase();
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM sync_queue ORDER BY created_at DESC LIMIT ?`,
      [Math.floor(limit)]
    );
    return rows.map(mapSyncRow);
  }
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
