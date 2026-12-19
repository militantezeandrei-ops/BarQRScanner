export type CourierCode = 'UPS' | 'FedEx' | 'DHL' | 'USPS' | 'Other';

export type ParcelStatus = 'verified' | 'duplicate';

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
  code: string; // e.g., "#B-402"
  name: string; // e.g., "Morning Inbound Sort"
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
  courier: CourierCode;
  serviceLevel?: string; // e.g. "UPS Ground"
  barcodeFormat: BarcodeFormat;
  status: ParcelStatus;
  batchId: string;
  batchCode: string;
  staffId: string;
  staffName: string;
  staffCode: string;
  scannedAt: string; // ISO string
  localImageUri: string | null;
  remoteImagePath: string | null; // e.g. "2026-12-18/UPS/1Z999AA10123456784.jpg"
  remoteImageUrl: string | null;
  imageFilename: string; // e.g. "1Z999AA10123456784.jpg"
  imageSizeBytes: number;
  imageWidth: number;
  imageHeight: number;
  syncStatus: SyncStatus;
  duplicateOfId?: string | null;
  duplicateOriginalTime?: string | null;
  duplicateOriginalStaff?: string | null;
}

export interface SyncQueueItem {
  id: string;
  parcelId: string;
  trackingNumber: string;
  operation: 'upsert_parcel' | 'upload_image' | 'delete_parcel' | 'upsert_batch';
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
  autoCapturePhoto: boolean;
  blockDuplicates: boolean;
  successBellEnabled: boolean;
  duplicateSoundEnabled: boolean;
  autoTorchLowLight: boolean;
}

export interface CsvExportRow {
  tracking_number: string;
  courier: string;
  timestamp: string;
  staff: string;
  status: string;
  batch_id: string;
  barcode_format: string;
  image_filename: string;
}
