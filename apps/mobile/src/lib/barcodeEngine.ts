import BarcodeScanning, { BarcodeFormat as MLKitFormat } from '@react-native-ml-kit/barcode-scanning';
import type { BarcodeFormat } from '@scantrack/shared';

export interface DecodedBarcodeResult {
  value: string;
  format: BarcodeFormat;
}

export function normalizeVisionCameraCodeType(type?: string): BarcodeFormat {
  switch (type) {
    case 'code-128':
      return 'CODE-128';
    case 'code-39':
      return 'CODE-39';
    case 'qr':
      return 'QR_CODE';
    case 'ean-13':
      return 'EAN-13';
    case 'upc-a':
      return 'UPC-A';
    case 'pdf-417':
      return 'PDF417';
    case 'data-matrix':
      return 'DATA_MATRIX';
    default:
      return 'CODE-128';
  }
}

export function normalizeMlKitFormat(format?: number): BarcodeFormat {
  switch (format) {
    case MLKitFormat.CODE_128:
      return 'CODE-128';
    case MLKitFormat.CODE_39:
      return 'CODE-39';
    case MLKitFormat.QR_CODE:
      return 'QR_CODE';
    case MLKitFormat.EAN_13:
      return 'EAN-13';
    case MLKitFormat.UPC_A:
      return 'UPC-A';
    case MLKitFormat.PDF417:
      return 'PDF417';
    case MLKitFormat.DATA_MATRIX:
      return 'DATA_MATRIX';
    default:
      return 'UNKNOWN';
  }
}

/**
 * Secondary ML Kit verification on a captured parcel label photo.
 * Useful for high-accuracy fallback or verifying barcodes from still images.
 */
export async function scanBarcodeFromImageUri(imageUri: string): Promise<DecodedBarcodeResult | null> {
  try {
    const normalized = imageUri.startsWith('file://') ? imageUri : `file://${imageUri}`;
    const barcodes = await BarcodeScanning.scan(normalized);
    if (!barcodes || barcodes.length === 0) return null;
    const first = barcodes[0];
    if (!first?.value) return null;
    return {
      value: first.value.trim(),
      format: normalizeMlKitFormat(first.format),
    };
  } catch {
    return null;
  }
}
