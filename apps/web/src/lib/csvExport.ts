import { generateParcelsCsv, ParcelRecord } from '@scantrack/shared';

export function downloadParcelsCsv(parcels: ParcelRecord[], filenamePrefix = 'scantrack-parcels') {
  const csv = generateParcelsCsv(parcels);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${filenamePrefix}_${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
