import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { buildOrganizedImagePath, CourierCode } from '@scantrack/shared';

function getBaseDir(): string {
  if (!FileSystem.documentDirectory) {
    throw new Error('Local document storage directory is unavailable on this device.');
  }
  return `${FileSystem.documentDirectory}ScanTrack/`;
}

export interface SavedImageMeta {
  localUri: string;
  folderPath: string;
  filename: string;
  relativePath: string;
  sizeBytes: number;
  savedToGallery: boolean;
}

export async function saveOrganizedParcelPhoto(
  sourceUri: string,
  trackingNumber: string,
  courier: CourierCode,
  scannedAtIso: string,
  folderName?: string | null
): Promise<SavedImageMeta> {
  const { folderPath, filename, fullRelativePath } = buildOrganizedImagePath(
    trackingNumber,
    courier,
    scannedAtIso,
    folderName
  );

  const targetDir = `${getBaseDir()}${folderPath}/`;
  await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });

  const normalizedSource = sourceUri.startsWith('file://') ? sourceUri : `file://${sourceUri}`;
  const targetUri = `${targetDir}${filename}`;

  await FileSystem.copyAsync({
    from: normalizedSource,
    to: targetUri,
  });

  const info = await FileSystem.getInfoAsync(targetUri, { size: true });
  const sizeBytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;

  let savedToGallery = false;
  try {
    savedToGallery = await saveImageToDeviceGallery(targetUri);
  } catch {
    savedToGallery = false;
  }

  return {
    localUri: targetUri,
    folderPath,
    filename,
    relativePath: fullRelativePath,
    sizeBytes,
    savedToGallery,
  };
}

export async function moveOrganizedParcelPhoto(
  currentLocalUri: string,
  newTrackingNumber: string,
  newCourier: CourierCode,
  scannedAtIso: string,
  folderName?: string | null
): Promise<SavedImageMeta> {
  const { folderPath, filename, fullRelativePath } = buildOrganizedImagePath(
    newTrackingNumber,
    newCourier,
    scannedAtIso,
    folderName
  );

  const targetDir = `${getBaseDir()}${folderPath}/`;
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
    savedToGallery: false,
  };
}

export async function deleteLocalParcelPhoto(localUri: string | null | undefined): Promise<void> {
  if (!localUri) return;
  try {
    await FileSystem.deleteAsync(localUri, { idempotent: true });
  } catch {
    // Non-fatal if the local file was already removed externally
  }
}

export async function clearAllLocalPhotos(): Promise<void> {
  try {
    if (!FileSystem.documentDirectory) return;
    await FileSystem.deleteAsync(`${FileSystem.documentDirectory}ScanTrack/`, { idempotent: true });
  } catch {
    // Non-fatal if the directory does not exist
  }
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

export async function saveImageToDeviceGallery(localUri: string): Promise<boolean> {
  const existing = await MediaLibrary.getPermissionsAsync(true);
  if (!existing.granted) {
    const requested = await MediaLibrary.requestPermissionsAsync(true);
    if (!requested.granted) {
      return false;
    }
  }
  await MediaLibrary.saveToLibraryAsync(localUri);
  return true;
}
