import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  formatDateFolder,
  formatTime12h,
  ParcelRecord,
} from '@scantrack/shared';

const SHEET_SYNC_STORAGE_KEY = 'zdm.sheetSyncConfig.v1';

export type SheetUrlKind = 'none' | 'webhook' | 'open_sheet';

export interface SheetSyncConfig {
  sheetUrl: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SheetSyncResult {
  ok: boolean;
  syncedCount: number;
  error?: string;
}

export const DEFAULT_SHEET_SYNC_CONFIG: SheetSyncConfig = {
  sheetUrl: '',
  autoSync: true,
  lastSyncedAt: null,
  lastError: null,
};

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * ZDM Parcel Scanner -> Google Sheets / AppSheet Live Sync (Code.gs)
 *
 * Setup (takes ~60 seconds, works with any Google Sheet you can edit):
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Delete any code there, paste this entire file, and click Save.
 * 3. Click Deploy -> New deployment -> select "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Click Deploy, authorize, copy the Web app URL (ends in /exec),
 *    and paste it into ZDM -> Settings -> Google Sheets / Cloud Sync.
 *
 * Google AppSheet reads this same Google Sheet automatically!
 */
const HEADERS = [
  'Tracking Number',
  'Courier',
  'List',
  'Folder',
  'SKU',
  'Format',
  'Date',
  'Time',
  'Status',
];

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'ZDM Sheet Sync' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const sheet = getOrCreateSheet_();

    const lastRow = sheet.getLastRow();
    const existingRowByTracking = new Map();
    if (lastRow > 1) {
      const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < keys.length; i++) {
        const key = String(keys[i][0] || '').trim().toUpperCase();
        if (key) existingRowByTracking.set(key, i + 2);
      }
    }

    const toAppend = [];
    let updated = 0;

    for (const item of rows) {
      const tracking = String(item.tracking_number || '').trim();
      if (!tracking) continue;
      const values = [
        tracking,
        String(item.courier || ''),
        String(item.list_type || 'normal'),
        String(item.folder || ''),
        String(item.sku || ''),
        String(item.barcode_format || ''),
        String(item.scan_date || ''),
        String(item.scan_time || ''),
        String(item.status || 'verified'),
      ];

      const key = tracking.toUpperCase();
      const rowNum = existingRowByTracking.get(key);
      if (rowNum) {
        sheet.getRange(rowNum, 1, 1, HEADERS.length).setValues([values]);
        updated++;
      } else {
        toAppend.push(values);
        existingRowByTracking.set(key, lastRow + toAppend.length);
      }
    }

    if (toAppend.length > 0) {
      sheet
        .getRange(sheet.getLastRow() + 1, 1, toAppend.length, HEADERS.length)
        .setValues(toAppend);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, added: toAppend.length, updated }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
`;

export function classifySheetUrl(rawUrl: string): SheetUrlKind {
  const url = rawUrl.trim();
  if (!url) return 'none';
  if (!/^https?:\/\//i.test(url)) return 'none';

  const lower = url.toLowerCase();
  if (
    lower.includes('script.google.com/macros/') ||
    lower.includes('script.googleusercontent.com/') ||
    lower.includes('hook.us1.make.com') ||
    lower.includes('hook.eu1.make.com') ||
    lower.includes('hook.eu2.make.com') ||
    lower.includes('hooks.zapier.com') ||
    lower.includes('/webhook') ||
    lower.includes('n8n.')
  ) {
    return 'webhook';
  }

  return 'open_sheet';
}

export async function loadSheetSyncConfig(): Promise<SheetSyncConfig> {
  try {
    const raw = await AsyncStorage.getItem(SHEET_SYNC_STORAGE_KEY);
    if (!raw) return DEFAULT_SHEET_SYNC_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SheetSyncConfig>;
    return {
      sheetUrl: typeof parsed.sheetUrl === 'string' ? parsed.sheetUrl : '',
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return DEFAULT_SHEET_SYNC_CONFIG;
  }
}

export async function saveSheetSyncConfig(config: SheetSyncConfig): Promise<void> {
  await AsyncStorage.setItem(SHEET_SYNC_STORAGE_KEY, JSON.stringify(config));
}

export function buildSheetTsv(parcels: ParcelRecord[]): string {
  const header = [
    'Tracking Number',
    'Courier',
    'List',
    'Folder',
    'SKU',
    'Date',
    'Time',
    'Status',
  ].join('\t');

  const sorted = [...parcels].sort(
    (a, b) => new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime()
  );

  const lines = sorted.map((p) =>
    [
      p.trackingNumber,
      p.courier,
      p.listType ?? 'normal',
      p.folderName ?? '',
      p.sku ?? '',
      formatDateFolder(p.scannedAt),
      formatTime12h(p.scannedAt),
      p.status,
    ]
      .map((val) => String(val).replace(/[\t\r\n]+/g, ' '))
      .join('\t')
  );

  return [header, ...lines].join('\n');
}

export async function syncParcelsToWebhook(
  url: string,
  parcels: ParcelRecord[]
): Promise<SheetSyncResult> {
  const trimmed = url.trim();
  if (!trimmed || classifySheetUrl(trimmed) !== 'webhook') {
    return {
      ok: false,
      syncedCount: 0,
      error: 'Enter a valid Google Apps Script /exec URL or webhook URL.',
    };
  }

  if (parcels.length === 0) {
    return { ok: true, syncedCount: 0 };
  }

  const rows = parcels.map((p) => ({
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

  try {
    const response = await fetch(trimmed, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        source: 'zdm',
        action: 'upsert_batch',
        rows,
      }),
      redirect: 'follow',
    });

    if (!response.ok) {
      return {
        ok: false,
        syncedCount: 0,
        error: `HTTP ${response.status} from endpoint.`,
      };
    }

    const now = new Date().toISOString();
    const current = await loadSheetSyncConfig();
    if (current.sheetUrl.trim() === trimmed) {
      await saveSheetSyncConfig({
        ...current,
        lastSyncedAt: now,
        lastError: null,
      });
    }

    return { ok: true, syncedCount: rows.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error syncing to Sheet.';
    const current = await loadSheetSyncConfig();
    if (current.sheetUrl.trim() === trimmed) {
      await saveSheetSyncConfig({
        ...current,
        lastError: message,
      });
    }
    return { ok: false, syncedCount: 0, error: message };
  }
}

export function autoSyncParcelToSheetIfEnabled(parcel: ParcelRecord): void {
  void (async () => {
    try {
      const cfg = await loadSheetSyncConfig();
      if (!cfg.autoSync || classifySheetUrl(cfg.sheetUrl) !== 'webhook') return;
      await syncParcelsToWebhook(cfg.sheetUrl, [parcel]);
    } catch {
      // Never block or crash scanning on background Sheet sync errors.
    }
  })();
}
