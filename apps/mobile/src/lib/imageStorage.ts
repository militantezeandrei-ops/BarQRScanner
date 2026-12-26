import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { buildOrganizedImagePath, CourierCode } from '@scantrack/shared';

interface SquareHeicResult {
  path: string;
  uri: string;
  filename: string;
  extension: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  format: string;
}

interface ScanBeeperImageModule {
  processSquareHeic?: (
    sourcePath: string,
    outputDir: string,
    baseName: string,
    maxSize: number,
    quality: number
  ) => Promise<SquareHeicResult>;
}

const nativeImageProcessor =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<ScanBeeperImageModule>('ScanBeeper')
    : null;

function getBaseDir(): string {
  if (!FileSystem.documentDirectory) {
    throw new Error('Local document storage directory is unavailable on this device.');
  }
  return `${FileSystem.documentDirectory}ScanTrack/`;
}

export function getImageExtensionFromUri(uri: string | null | undefined): string {
  if (!uri) return 'jpg';
  const clean = uri.split('?')[0] ?? uri;
  const match = clean.match(/\.([a-zA-Z0-9]+)$/);
  const ext = match?.[1]?.toLowerCase();
  if (ext === 'heic' || ext === 'heif' || ext === 'webp' || ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'jpg';
}

export function getMimeTypeForUri(uri: string | null | undefined): string {
  const ext = getImageExtensionFromUri(uri);
  switch (ext) {
    case 'heic':
    case 'heif':
      return 'image/heic';
    case 'webp':
      return 'image/webp';
    case 'png':
      return 'image/png';
    default:
      return 'image/jpeg';
  }
}

export interface SavedImageMeta {
  localUri: string;
  folderPath: string;
  filename: string;
  relativePath: string;
  sizeBytes: number;
  width: number;
  height: number;
  format: string;
  savedToGallery: boolean;
}

function stripUriQuery(uri: string): string {
  return uri.split('?')[0] ?? uri;
}

function createUniqueCaptureSuffix(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export async function saveOrganizedParcelPhoto(
  sourceUri: string,
  trackingNumber: string,
  courier: CourierCode,
  scannedAtIso: string,
  folderName?: string | null,
  fallbackWidth = 1024,
  fallbackHeight = 1024
): Promise<SavedImageMeta> {
  const { folderPath, filename: heicFilename } = buildOrganizedImagePath(
    trackingNumber,
    courier,
    scannedAtIso,
    folderName,
    'heic'
  );
  const safeBaseName = heicFilename.replace(/\.[^.]+$/, '');
  const uniqueBaseName = `${safeBaseName}_${createUniqueCaptureSuffix()}`;

  const targetDir = `${getBaseDir()}${folderPath}/`;
  await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });

  const normalizedSource = sourceUri.startsWith('file://') ? sourceUri : `file://${sourceUri}`;
  let targetUri = '';
  let finalFilename = '';
  let finalRelativePath = '';
  let width = fallbackWidth;
  let height = fallbackHeight;
  let format = getImageExtensionFromUri(normalizedSource);
  let sizeBytes = 0;

  if (Platform.OS === 'android' && nativeImageProcessor?.processSquareHeic) {
    try {
      const processed = await nativeImageProcessor.processSquareHeic(
        normalizedSource,
        targetDir,
        uniqueBaseName,
        1024,
        76
      );
      targetUri = processed.uri.startsWith('file://') ? processed.uri : `file://${processed.path}`;
      finalFilename = processed.filename;
      finalRelativePath = `${folderPath}/${finalFilename}`;
      width = processed.width;
      height = processed.height;
      format = processed.format || processed.extension || 'heic';
      sizeBytes = processed.sizeBytes;

      if (normalizedSource !== targetUri) {
        try {
          await FileSystem.deleteAsync(normalizedSource, { idempotent: true });
        } catch {
          // Non-fatal cleanup of temp camera cache file
        }
      }
    } catch {
      targetUri = '';
    }
  }

  if (!targetUri) {
    const sourceExt = getImageExtensionFromUri(normalizedSource);
    finalFilename = `${uniqueBaseName}.${sourceExt}`;
    finalRelativePath = `${folderPath}/${finalFilename}`;
    format = sourceExt;
    targetUri = `${targetDir}${finalFilename}`;
    await FileSystem.copyAsync({
      from: normalizedSource,
      to: targetUri,
    });
    if (normalizedSource !== targetUri) {
      try {
        await FileSystem.deleteAsync(normalizedSource, { idempotent: true });
      } catch {
        // Non-fatal cleanup of temp camera cache file
      }
    }
  }

  if (sizeBytes <= 0) {
    const info = await FileSystem.getInfoAsync(targetUri, { size: true });
    sizeBytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  }

  let savedToGallery = false;
  try {
    savedToGallery = await saveImageToDeviceGallery(targetUri);
  } catch {
    savedToGallery = false;
  }

  return {
    localUri: targetUri,
    folderPath,
    filename: finalFilename,
    relativePath: finalRelativePath,
    sizeBytes,
    width,
    height,
    format,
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
  const cleanCurrentUri = stripUriQuery(currentLocalUri);
  const existingExt = getImageExtensionFromUri(cleanCurrentUri);
  const { folderPath, filename } = buildOrganizedImagePath(
    newTrackingNumber,
    newCourier,
    scannedAtIso,
    folderName,
    existingExt
  );
  const finalFilename = `${filename.replace(/\.[^.]+$/, '')}_${createUniqueCaptureSuffix()}.${existingExt}`;
  const finalRelativePath = `${folderPath}/${finalFilename}`;

  const targetDir = `${getBaseDir()}${folderPath}/`;
  await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
  const targetUri = `${targetDir}${finalFilename}`;

  if (cleanCurrentUri !== targetUri) {
    const exists = await FileSystem.getInfoAsync(cleanCurrentUri);
    if (exists.exists) {
      await FileSystem.moveAsync({ from: cleanCurrentUri, to: targetUri });
    }
  }

  const info = await FileSystem.getInfoAsync(targetUri, { size: true });
  const sizeBytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;

  return {
    localUri: targetUri,
    folderPath,
    filename: finalFilename,
    relativePath: finalRelativePath,
    sizeBytes,
    width: 0,
    height: 0,
    format: existingExt,
    savedToGallery: false,
  };
}

export async function deleteLocalParcelPhoto(localUri: string | null | undefined): Promise<void> {
  if (!localUri) return;
  try {
    const cleanUri = stripUriQuery(localUri);
    await FileSystem.deleteAsync(cleanUri, { idempotent: true });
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
    mimeType: getMimeTypeForUri(localUri),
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
