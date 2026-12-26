import { CourierCode, ParcelDateGroup, ParcelRecord } from './types';

export const COURIERS: CourierCode[] = [
  'LEX/Lazada',
  'SPX/Shopee',
  'Flash Express',
  'J&T Express',
  'XDE',
  'YTO Express',
  'J&T Cargo',
  'Ninja Van',
  'Drop Off',
];

export const COURIER_FOLDER_SLUG: Record<CourierCode, string> = {
  'LEX/Lazada': 'LEX-Lazada',
  'SPX/Shopee': 'SPX-Shopee',
  'Flash Express': 'Flash-Express',
  'J&T Express': 'JnT-Express',
  XDE: 'XDE',
  'YTO Express': 'YTO-Express',
  'J&T Cargo': 'JnT-Cargo',
  'Ninja Van': 'Ninja-Van',
  'Drop Off': 'Drop-Off',
};

export interface CourierBrandColor {
  bg: string;
  text: string;
  tintBg: string;
  tintBorder: string;
  tintText: string;
}

export const COURIER_COLORS: Record<CourierCode, CourierBrandColor> = {
  'LEX/Lazada': {
    bg: '#17259A',
    text: '#FFFFFF',
    tintBg: '#EEF2FF',
    tintBorder: '#B4C2FA',
    tintText: '#17259A',
  },
  'SPX/Shopee': {
    bg: '#EE4D2D',
    text: '#FFFFFF',
    tintBg: '#FFF1EE',
    tintBorder: '#FBBFB2',
    tintText: '#C93618',
  },
  'Flash Express': {
    bg: '#FFD600',
    text: '#111827',
    tintBg: '#FEFCE8',
    tintBorder: '#FACC15',
    tintText: '#854D0E',
  },
  'J&T Express': {
    bg: '#E60012',
    text: '#FFFFFF',
    tintBg: '#FEF2F2',
    tintBorder: '#FCA5A5',
    tintText: '#B91C1C',
  },
  XDE: {
    bg: '#0284C7',
    text: '#FFFFFF',
    tintBg: '#E0F2FE',
    tintBorder: '#7DD3FC',
    tintText: '#0369A1',
  },
  'YTO Express': {
    bg: '#6D28D9',
    text: '#FFFFFF',
    tintBg: '#F3E8FF',
    tintBorder: '#D8B4FE',
    tintText: '#5B21B6',
  },
  'J&T Cargo': {
    bg: '#15803D',
    text: '#FFFFFF',
    tintBg: '#DCFCE7',
    tintBorder: '#86EFAC',
    tintText: '#166534',
  },
  'Ninja Van': {
    bg: '#9F1239',
    text: '#FFFFFF',
    tintBg: '#FFF1F2',
    tintBorder: '#FDA4AF',
    tintText: '#881337',
  },
  'Drop Off': {
    bg: '#0D9488',
    text: '#FFFFFF',
    tintBg: '#F0FDFA',
    tintBorder: '#99F6E4',
    tintText: '#0F766E',
  },
};

export interface CourierMatchResult {
  valid: boolean;
  normalizedCode: string;
  courier: CourierCode | null;
  reason?: string;
}

const REJECTED_PREFIXES = [
  'http:',
  'https:',
  'www.',
  'ftp:',
  'mailto:',
  'tel:',
  'sms:',
  'smsto:',
  'geo:',
  'wifi:',
  'begin:',
  'upi:',
  'gcash:',
  'maya:',
  'shopee:',
  'lazada:',
];

const REJECTED_CHARS_REGEX = /[/?&=#:@;{}[\]<>\\|"'`]/;
const DOMAIN_TLD_REGEX =
  /\.(com|ph|net|org|io|co|me|app|gov|edu|info|biz|ly|gg|xyz|tv|shop|store|site|online)\b/i;
const PH_PHONE_REGEX = /^(09\d{9}|639\d{9})$/;

const PH_COURIER_PATTERNS: Array<{ courier: CourierCode; patterns: RegExp[] }> = [
  {
    courier: 'SPX/Shopee',
    patterns: [
      /^SPEPH[A-Z0-9]{10,16}$/,
      /^SPXPH[A-Z0-9]{10,16}$/,
      /^SPX\d{10,16}[A-Z]?$/,
      /^PH\d{12,15}[A-Z]?$/,
    ],
  },
  {
    courier: 'LEX/Lazada',
    patterns: [
      /^LEXPH[A-Z0-9]{8,16}$/,
      /^LXPH[A-Z0-9]{8,16}$/,
      /^LEL[A-Z0-9]{8,16}$/,
      /^LZD[A-Z0-9]{8,16}$/,
      /^LP\d{12,16}$/,
      /^MPDS-\d{6,12}-\d{3,6}$/,
      /^MP\d{8,14}$/,
      /^[A-Z]\d{2}MP\d{8,14}$/,
      /^(MY|PH)MP\d{8,14}$/,
    ],
  },
  {
    courier: 'Ninja Van',
    patterns: [
      /^NV(PH|PK|SG)[A-Z0-9]{8,16}$/,
      /^NLPH[A-Z0-9]{8,16}$/,
      /^SHP[A-Z0-9]{6,14}NV$/,
      /^NJV[A-Z0-9]{8,16}$/,
      /^TKPH\d{9,14}$/,
    ],
  },
  {
    courier: 'XDE',
    patterns: [
      /^XDE[A-Z0-9]{7,16}$/,
      /^XS[MW]\d{10,14}$/,
      /^XMX[A-Z0-9]{8,14}$/,
    ],
  },
  {
    courier: 'YTO Express',
    patterns: [
      /^YT\d{10,16}$/,
      /^YTO[A-Z0-9]{8,16}$/,
      /^YTP[A-Z0-9]{8,16}$/,
    ],
  },
  {
    courier: 'Flash Express',
    patterns: [
      /^P(?!H)(?=(?:.*\d){4,})[A-Z0-9]{11,15}$/,
      /^F(E|EX|LPH)[A-Z0-9]{8,15}$/,
    ],
  },
  {
    courier: 'J&T Cargo',
    patterns: [
      /^200\d{9,12}$/,
      /^JTC(ARGO)?[A-Z0-9]{6,15}$/,
      /^CG\d{10,14}$/,
    ],
  },
  {
    courier: 'J&T Express',
    patterns: [
      /^JT(?!C)\d{10,14}$/,
      /^JTE[A-Z0-9]{8,14}$/,
      /^J[DOP]\d{10,12}$/,
      /^(35|6\d|7\d|8\d|9\d)\d{10}$/,
    ],
  },
  {
    courier: 'Drop Off',
    patterns: [/^(DO|DOP|DRP|DROP|RTS)[A-Z0-9-]{6,16}$/],
  },
];

export function validateAndDetectPhCourier(
  rawValue: string,
  options?: { dropOffMode?: boolean }
): CourierMatchResult {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { valid: false, normalizedCode: '', courier: null, reason: 'Empty code' };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalizedCode: trimmed.toUpperCase(),
      courier: null,
      reason: 'Contains whitespace',
    };
  }

  const lower = trimmed.toLowerCase();
  if (
    REJECTED_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    trimmed.includes('://') ||
    REJECTED_CHARS_REGEX.test(trimmed) ||
    DOMAIN_TLD_REGEX.test(trimmed)
  ) {
    return {
      valid: false,
      normalizedCode: trimmed.toUpperCase(),
      courier: null,
      reason: 'Links excluded',
    };
  }

  const code = trimmed.toUpperCase();

  if (
    code.length < 8 ||
    code.length > 30 ||
    !/^[A-Z0-9-]+$/.test(code) ||
    code.startsWith('-') ||
    code.endsWith('-') ||
    code.includes('--')
  ) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      reason: 'Not a PH courier format',
    };
  }

  if (PH_PHONE_REGEX.test(code)) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      reason: 'Phone numbers excluded',
    };
  }

  for (const entry of PH_COURIER_PATTERNS) {
    if (entry.patterns.some((regex) => regex.test(code))) {
      return {
        valid: true,
        normalizedCode: code,
        courier: options?.dropOffMode ? 'Drop Off' : entry.courier,
      };
    }
  }

  if (options?.dropOffMode && /^(?=(?:.*\d){4,})[A-Z0-9-]{8,24}$/.test(code)) {
    return {
      valid: true,
      normalizedCode: code,
      courier: 'Drop Off',
    };
  }

  return {
    valid: false,
    normalizedCode: code,
    courier: null,
    reason: 'Not a PH courier format',
  };
}

export interface SelectedCourierValidationResult {
  valid: boolean;
  normalizedCode: string;
  courier: CourierCode | null;
  detectedCourier: CourierCode | null;
  mismatch: boolean;
  isFallbackCode: boolean;
  reason?: string;
}

const SHORT_SORT_CODE_REGEX = /^[A-Z0-9]{1,3}-[A-Z0-9]{2,4}(-[A-Z0-9]{1,4})?$/;

/**
 * Validates a scanned barcode/QR against a manually selected PH courier.
 * - Never auto-sorts: if the code matches a different PH courier's format,
 *   returns mismatch: true with detectedCourier so the UI warns the user.
 * - When the main courier barcode is destroyed, accepts surviving non-link
 *   barcodes (e.g. Shopee/Lazada/TikTok Order IDs) under selectedCourier,
 *   still blocking URLs/links, phone numbers, and short routing/sort codes.
 */
export function validateScanForSelectedCourier(
  rawValue: string,
  selectedCourier: CourierCode
): SelectedCourierValidationResult {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedCode: '',
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Empty code',
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalizedCode: trimmed.toUpperCase(),
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Contains whitespace',
    };
  }

  const lower = trimmed.toLowerCase();
  if (
    REJECTED_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    trimmed.includes('://') ||
    REJECTED_CHARS_REGEX.test(trimmed) ||
    DOMAIN_TLD_REGEX.test(trimmed)
  ) {
    return {
      valid: false,
      normalizedCode: trimmed.toUpperCase(),
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Links excluded',
    };
  }

  const code = trimmed.toUpperCase();

  if (
    code.length < 8 ||
    code.length > 30 ||
    !/^[A-Z0-9-]+$/.test(code) ||
    code.startsWith('-') ||
    code.endsWith('-') ||
    code.includes('--')
  ) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Invalid barcode format',
    };
  }

  if (PH_PHONE_REGEX.test(code)) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Phone numbers excluded',
    };
  }

  let matchedCourier: CourierCode | null = null;
  for (const entry of PH_COURIER_PATTERNS) {
    if (entry.patterns.some((regex) => regex.test(code))) {
      matchedCourier = entry.courier;
      break;
    }
  }

  if (matchedCourier === selectedCourier) {
    return {
      valid: true,
      normalizedCode: code,
      courier: selectedCourier,
      detectedCourier: matchedCourier,
      mismatch: false,
      isFallbackCode: false,
    };
  }

  if (matchedCourier !== null) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: matchedCourier,
      mismatch: true,
      isFallbackCode: false,
      reason: `Belongs to ${matchedCourier}`,
    };
  }

  // Fallback for destroyed main barcode: accept surviving non-link barcode
  // (e.g. Order IDs) while rejecting short hub routing/sort codes & pure letters.
  if (SHORT_SORT_CODE_REGEX.test(code)) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Sort code excluded',
    };
  }

  const strippedLen = code.replace(/-/g, '').length;
  if (strippedLen >= 8 && /(?:.*\d){4,}/.test(code)) {
    return {
      valid: true,
      normalizedCode: code,
      courier: selectedCourier,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: true,
    };
  }

  return {
    valid: false,
    normalizedCode: code,
    courier: null,
    detectedCourier: null,
    mismatch: false,
    isFallbackCode: false,
    reason: 'Invalid barcode format',
  };
}

export function normalizeFolderName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 40).trim();
}

export function normalizeSku(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const normalized = raw.trim().replace(/\s+/g, ' ').slice(0, 64).trim();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Validates a scanned barcode/QR in Any-Courier Rapid Scan mode (inside folders).
 * - Accepts any of the 9 PH couriers immediately with mismatch: false so rapid
 *   scanning keeps every parcel inside the active folder without auto-sorting.
 * - Also accepts surviving non-link barcodes (e.g. Order IDs) under fallbackCourier
 *   while still rejecting URLs/links, phone numbers, and short routing/sort codes.
 */
export function validateScanForAnyCourier(
  rawValue: string,
  fallbackCourier: CourierCode = 'Drop Off'
): SelectedCourierValidationResult {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedCode: '',
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Empty code',
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalizedCode: trimmed.toUpperCase(),
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Contains whitespace',
    };
  }

  const lower = trimmed.toLowerCase();
  if (
    REJECTED_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    trimmed.includes('://') ||
    REJECTED_CHARS_REGEX.test(trimmed) ||
    DOMAIN_TLD_REGEX.test(trimmed)
  ) {
    return {
      valid: false,
      normalizedCode: trimmed.toUpperCase(),
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Links excluded',
    };
  }

  const code = trimmed.toUpperCase();

  if (
    code.length < 8 ||
    code.length > 30 ||
    !/^[A-Z0-9-]+$/.test(code) ||
    code.startsWith('-') ||
    code.endsWith('-') ||
    code.includes('--')
  ) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Invalid barcode format',
    };
  }

  if (PH_PHONE_REGEX.test(code)) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Phone numbers excluded',
    };
  }

  for (const entry of PH_COURIER_PATTERNS) {
    if (entry.patterns.some((regex) => regex.test(code))) {
      return {
        valid: true,
        normalizedCode: code,
        courier: entry.courier,
        detectedCourier: entry.courier,
        mismatch: false,
        isFallbackCode: false,
      };
    }
  }

  if (SHORT_SORT_CODE_REGEX.test(code)) {
    return {
      valid: false,
      normalizedCode: code,
      courier: null,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: false,
      reason: 'Sort code excluded',
    };
  }

  const strippedLen = code.replace(/-/g, '').length;
  if (strippedLen >= 8 && /(?:.*\d){4,}/.test(code)) {
    return {
      valid: true,
      normalizedCode: code,
      courier: fallbackCourier,
      detectedCourier: null,
      mismatch: false,
      isFallbackCode: true,
    };
  }

  return {
    valid: false,
    normalizedCode: code,
    courier: null,
    detectedCourier: null,
    mismatch: false,
    isFallbackCode: false,
    reason: 'Invalid barcode format',
  };
}

export function detectCourierFromTracking(rawTracking: string): {
  courier: CourierCode;
  serviceLevel: string;
} | null {
  const match = validateAndDetectPhCourier(rawTracking);
  if (!match.valid || !match.courier) {
    return null;
  }
  return {
    courier: match.courier,
    serviceLevel: match.courier,
  };
}

export function sanitizeFilenameSegment(input: string): string {
  return input.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function formatDateFolder(isoDate: string): string {
  const d = new Date(isoDate);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildOrganizedImagePath(
  trackingNumber: string,
  courier: CourierCode,
  isoDate: string,
  folderName?: string | null,
  extension: string = 'jpg'
): { folderPath: string; filename: string; fullRelativePath: string } {
  const dateFolder = formatDateFolder(isoDate);
  const safeTracking = sanitizeFilenameSegment(trackingNumber);
  const cleanExt = extension.trim().replace(/^\.+/, '').toLowerCase() || 'jpg';
  const filename = `${safeTracking}.${cleanExt}`;
  const trimmedFolder = folderName?.trim();
  const folderSlug = trimmedFolder
    ? sanitizeFilenameSegment(trimmedFolder)
    : COURIER_FOLDER_SLUG[courier];
  const folderPath = `${dateFolder}/${folderSlug}`;
  return {
    folderPath,
    filename,
    fullRelativePath: `${folderPath}/${filename}`,
  };
}

export function formatTimeHms(isoDate: string): string {
  const d = new Date(isoDate);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatShortDateTime(isoDate: string): string {
  const d = new Date(isoDate);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getMonth()]} ${d.getDate()}, ${formatTimeHms(isoDate)}`;
}

export function formatDateTime(isoDate: string): string {
  return `${formatDateFolder(isoDate)} ${formatTimeHms(isoDate)}`;
}

export function formatTime12h(isoDate: string): string {
  const d = new Date(isoDate);
  const rawHour = d.getHours();
  const period = rawHour >= 12 ? 'PM' : 'AM';
  const hour12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hour12}:${mm} ${period}`;
}

export function formatDateTime12h(isoDate: string): string {
  return `${formatDateFolder(isoDate)} ${formatTime12h(isoDate)}`;
}

export function formatDateHeading(dateKey: string, referenceDate: Date = new Date()): string {
  const todayKey = formatDateFolder(referenceDate.toISOString());
  const yesterday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - 1
  );
  const yesterdayKey = formatDateFolder(yesterday.toISOString());

  if (dateKey === todayKey) {
    return `${dateKey} · Today`;
  }
  if (dateKey === yesterdayKey) {
    return `${dateKey} · Yesterday`;
  }

  const parts = dateKey.split('-').map((part) => Number(part));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const [year, month, day] = parts;
    const localDate = new Date(year, month - 1, day);
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${dateKey} · ${weekdays[localDate.getDay()]}, ${months[localDate.getMonth()]} ${localDate.getDate()}`;
  }

  return dateKey;
}

export function groupParcelsByDate(parcels: ParcelRecord[]): ParcelDateGroup[] {
  const grouped = new Map<string, ParcelRecord[]>();

  for (const parcel of parcels) {
    const dateKey = formatDateFolder(parcel.scannedAt);
    const list = grouped.get(dateKey) ?? [];
    list.push(parcel);
    grouped.set(dateKey, list);
  }

  return Array.from(grouped.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => ({
      date,
      parcels: list.sort(
        (a, b) => new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime()
      ),
    }));
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
