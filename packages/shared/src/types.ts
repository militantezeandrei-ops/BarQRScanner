export type CourierCode =
  | 'LEX/Lazada'
  | 'SPX/Shopee'
  | 'Flash Express'
  | 'J&T Express'
  | 'XDE'
  | 'YTO Express'
  | 'J&T Cargo'
  | 'Ninja Van'
  | 'Drop Off';

export type ParcelStatus = 'verified' | 'duplicate';

export type ParcelListType = 'normal' | 'refund';

export interface FolderRecord {
  id: string;
  name: string;
  parentId?: string | null;
  listType: ParcelListType;
  anyCourier: boolean;
  createdAt: string;
}

export type SyncStatus = 'pending' | 'uploading' | 'synced' | 'failed';

export type BatchStatus = 'active' | 'closed' | 'exported';

export type BarcodeFormat =
  | 'CODE-128'
  | 'CODE-39'
  | 'QR_CODE'
  | 'EAN-13'
  | 'UPC-A'
  | 'PDF417'
  | 'DATA_MATRIX'
  | 'UNKNOWN';

export interface StaffProfile {
  id: string;
  staffCode: string;
  fullName: string;
  email: string;
  role: 'staff' | 'supervisor' | 'admin';
  hubName: string;
  bayName: string;
}

export interface BatchRecord {
  id: string;
  code: string;
  name: string;
  status: BatchStatus;
  startedAt: string; // ISO string
  closedAt: string | null;
  staffId: string;
  staffName: string;
  hubName: string;
  parcelCount: number;
  duplicateCount: number;
  imageCount: number;
  synced: boolean;
}

export interface ParcelRecord {
  id: string;
  trackingNumber: string;
  sku?: string | null;
  courier: CourierCode;
  serviceLevel?: string;
  barcodeFormat: BarcodeFormat;
  status: ParcelStatus;
  listType: ParcelListType;
  folderId?: string | null;
  folderName?: string | null;
  batchId: string;
  batchCode: string;
  staffId: string;
  staffName: string;
  staffCode: string;
  scannedAt: string; // ISO string
  localImageUri: string | null;
  remoteImagePath: string | null; // e.g. "2026-12-20/SPX-Shopee/SPEPH061234567890.jpg"
  remoteImageUrl: string | null;
  imageFilename: string; // e.g. "SPEPH061234567890.jpg"
  imageSizeBytes: number;
  imageWidth: number;
  imageHeight: number;
  syncStatus: SyncStatus;
  duplicateOfId?: string | null;
  duplicateOriginalTime?: string | null;
  duplicateOriginalStaff?: string | null;
}

export interface ParcelDateGroup {
  date: string; // YYYY-MM-DD
  parcels: ParcelRecord[];
}

export interface SyncQueueItem {
  id: string;
  parcelId: string;
  trackingNumber: string;
  operation: 'upsert_parcel' | 'delete_parcel' | 'upsert_batch';
  payloadJson: string;
  status: 'queued' | 'uploading' | 'failed';
  retryCount: number;
  lastError: string | null;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScannerSettings {
  continuousAutoScan: boolean;
  blockDuplicates: boolean;
  successBellEnabled: boolean;
  duplicateSoundEnabled: boolean;
  autoTorchLowLight: boolean;
}

export interface CsvExportRow {
  tracking_number: string;
  courier: string;
  list_type: string;
  folder: string;
  sku: string;
  barcode_format: string;
  scan_date: string;
  scan_time: string;
  status: string;
}
