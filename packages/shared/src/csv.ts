import Papa from 'papaparse';
import { CsvExportRow, ParcelRecord } from './types';

export const CSV_COLUMNS: (keyof CsvExportRow)[] = [
  'tracking_number',
  'courier',
  'timestamp',
  'staff',
  'status',
  'batch_id',
  'barcode_format',
  'image_filename',
];

export function mapParcelsToCsvRows(parcels: ParcelRecord[]): CsvExportRow[] {
  return parcels.map((p) => ({
    tracking_number: p.trackingNumber,
    courier: p.courier,
    timestamp: p.scannedAt,
    staff: `${p.staffName} (${p.staffCode})`,
    status: p.status,
    batch_id: p.batchCode,
    barcode_format: p.barcodeFormat,
    image_filename: p.remoteImagePath ?? p.imageFilename,
  }));
}

export function generateParcelsCsv(parcels: ParcelRecord[]): string {
  const rows = mapParcelsToCsvRows(parcels);
  return Papa.unparse(rows, {
    columns: CSV_COLUMNS,
    header: true,
    newline: '\r\n',
  });
}
