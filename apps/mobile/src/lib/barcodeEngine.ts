import type { BarcodeFormat } from '@scantrack/shared';

export interface DecodedBarcodeResult {
  value: string;
  format: BarcodeFormat;
}

/**
 * Normalizes barcode symbology names returned by VisionCamera's built-in
 * ML Kit / Apple Vision live code scanner into shared ScanTrack BarcodeFormat values.
 */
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
