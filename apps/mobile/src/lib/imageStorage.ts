import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { buildOrganizedImagePath, CourierCode } from '@scantrack/shared';

const BASE_DIR = `${FileSystem.documentDirectory ?? ''}ScanTrack/`;

export interface SavedImageMeta {
  localUri: string;
  folderPath: string;
  filename: string;
  relativePath: string;
  sizeBytes: number;
}

export async function saveOrganizedParcelPhoto(
  sourceUri: string,
  trackingNumber: string,
  courier: CourierCode,
  scannedAtIso: string
): Promise<SavedImageMeta> {
  const { folderPath, filename, fullRelativePath } = buildOrganizedImagePath(
    trackingNumber,
    courier,
    scannedAtIso
  );

  const targetDir = `${BASE_DIR}${folderPath}/`;
  await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });

  const normalizedSource = sourceUri.startsWith('file://') ? sourceUri : `file://${sourceUri}`;
  const targetUri = `${targetDir}${filename}`;

  await FileSystem.copyAsync({
    from: normalizedSource,
    to: targetUri,
  });

  const info = await FileSystem.getInfoAsync(targetUri, { size: true });
  const sizeBytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;

  return {
    localUri: targetUri,
    folderPath,
    filename,
    relativePath: fullRelativePath,
    sizeBytes,
  };
}

export async function moveOrganizedParcelPhoto(
  currentLocalUri: string,
  newTrackingNumber: string,
  newCourier: CourierCode,
  scannedAtIso: string
): Promise<SavedImageMeta> {
  const { folderPath, filename, fullRelativePath } = buildOrganizedImagePath(
    newTrackingNumber,
    newCourier,
    scannedAtIso
  );

  const targetDir = `${BASE_DIR}${folderPath}/`;
  await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
  const targetUri = `${targetDir}${filename}`;

  if (currentLocalUri !== targetUri) {
    const exists = await FileSystem.getInfoAsync(currentLocalUri);
    if (exists.exists) {
      await FileSystem.moveAsync({ from: currentLocalUri, to: targetUri });
    }
  }

  const info = await FileSystem.getInfoAsync(targetUri, { size: true });
  const sizeBytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;

  return {
    localUri: targetUri,
    folderPath,
    filename,
    relativePath: fullRelativePath,
    sizeBytes,
  };
}

export async function shareParcelImage(localUri: string): Promise<void> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(localUri, {
    mimeType: 'image/jpeg',
    dialogTitle: 'Share Parcel Label Image',
  });
}

export async function saveImageToDeviceGallery(localUri: string): Promise<void> {
  const permission = await MediaLibrary.requestPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Media library permission is required to save images.');
  }
  await MediaLibrary.saveToLibraryAsync(localUri);
}
