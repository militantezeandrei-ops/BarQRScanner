import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { generateParcelsCsv, ParcelRecord } from '@scantrack/shared';

export async function exportParcelsToCsvAndShare(
  parcels: ParcelRecord[],
  label = 'scantrack-export'
): Promise<{ fileUri: string; rowCount: number }> {
  const csvContent = generateParcelsCsv(parcels);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
  const exportDir = `${FileSystem.documentDirectory ?? ''}ScanTrack/exports/`;

  await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true });
  const fileUri = `${exportDir}${safeLabel}_${stamp}.csv`;

  await FileSystem.writeAsStringAsync(fileUri, csvContent, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: `Share ${safeLabel}.csv`,
      UTI: 'public.comma-separated-values-text',
    });
  }

  return { fileUri, rowCount: parcels.length };
}
