import { CourierCode } from './types';

export const COURIERS: CourierCode[] = ['UPS', 'FedEx', 'DHL', 'USPS', 'Other'];

export function detectCourierFromTracking(rawTracking: string): {
  courier: CourierCode;
  serviceLevel: string;
} {
  const code = rawTracking.trim().toUpperCase();

  // UPS: starts with 1Z (18 chars) or T + 10 digits
  if (/^1Z[A-Z0-9]{10,18}$/.test(code) || /^T\d{10}$/.test(code)) {
    return { courier: 'UPS', serviceLevel: 'UPS Ground' };
  }

  // USPS: 20-22 digits starting with 94, 92, 93, 95 or 13-char international ending US
  if (/^(94|92|93|95)\d{18,22}$/.test(code) || /^[A-Z]{2}\d{9}US$/.test(code)) {
    return { courier: 'USPS', serviceLevel: 'USPS Priority' };
  }

  // DHL: JD01... or 10 digits or JJDs
  if (/^(JD|JJD)\d{12,20}$/.test(code) || /^\d{10}$/.test(code)) {
    return { courier: 'DHL', serviceLevel: 'DHL Express' };
  }

  // FedEx: 12, 15, or 20-22 digits (common 794..., 612..., 02...)
  if (/^\d{12}$/.test(code) || /^\d{15}$/.test(code) || /^(96|02|61)\d{18,20}$/.test(code)) {
    return { courier: 'FedEx', serviceLevel: 'FedEx Priority' };
  }

  return { courier: 'Other', serviceLevel: 'Standard Parcel' };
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
  isoDate: string
): { folderPath: string; filename: string; fullRelativePath: string } {
  const dateFolder = formatDateFolder(isoDate);
  const safeTracking = sanitizeFilenameSegment(trackingNumber);
  const filename = `${safeTracking}.jpg`;
  const folderPath = `${dateFolder}/${courier}`;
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

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
