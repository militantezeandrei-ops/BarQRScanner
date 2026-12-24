import Papa from 'papaparse';
import { formatDateFolder, formatTime12h } from './courier';
import { CsvExportRow, ParcelRecord } from './types';

export const CSV_COLUMNS: (keyof CsvExportRow)[] = [
  'tracking_number',
  'courier',
  'list_type',
  'folder',
  'sku',
  'barcode_format',
  'scan_date',
  'scan_time',
  'status',
];

export function mapParcelsToCsvRows(parcels: ParcelRecord[]): CsvExportRow[] {
  const sorted = [...parcels].sort(
    (a, b) => new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime()
  );

  return sorted.map((p) => ({
    tracking_number: p.trackingNumber,
    courier: p.courier,
    list_type: p.listType ?? 'normal',
    folder: p.folderName ?? '',
    sku: p.sku ?? '',
    barcode_format: p.barcodeFormat,
    scan_date: formatDateFolder(p.scannedAt),
    scan_time: formatTime12h(p.scannedAt),
    status: p.status,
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
