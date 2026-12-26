import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CourierCode,
  ParcelListType,
  ParcelRecord,
} from '@scantrack/shared';

const SHEET_SYNC_STORAGE_KEY = 'zdm.sheetSyncConfig.v1';
const AUTO_SYNC_DEBOUNCE_MS = 1200;

export type SheetUrlKind = 'none' | 'webhook' | 'open_sheet';
export type SheetSyncFormatMode = 'auto' | 'courier_columns' | 'tracking_sku';

export interface SheetTargetConfig {
  spreadsheetUrl: string;
  sheetName: string;
  formatMode: SheetSyncFormatMode;
}

export interface SheetSyncConfig {
  endpointUrl: string;
  autoSync: boolean;
  scansTarget: SheetTargetConfig;
  refundTarget: SheetTargetConfig;
  folderTargets: Record<string, SheetTargetConfig>;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SheetInspectResult {
  ok: boolean;
  service?: string;
  spreadsheetName?: string;
  sheetName?: string;
  detectedMode?: 'courier_columns' | 'tracking_sku' | 'empty';
  headerRow?: number;
  matchedCouriers?: string[];
  matchedColumns?: { trackingCol: number; skuCol: number };
  availableTabs?: string[];
  error?: string;
}

export interface SheetSyncResult {
  ok: boolean;
  syncedCount: number;
  added?: number;
  skipped?: number;
  skuFilled?: number;
  unmatched?: number;
  mode?: string;
  sheetName?: string;
  error?: string;
}

export const COURIER_MATRIX_COLUMNS: Array<{ header: string; courier: CourierCode }> = [
  { header: 'LEX/LAZADA', courier: 'LEX/Lazada' },
  { header: 'SPX/SHOPEE', courier: 'SPX/Shopee' },
  { header: 'FLASH EXPRESS', courier: 'Flash Express' },
  { header: 'JNT EXPRESS', courier: 'J&T Express' },
  { header: 'XIMEX/XDE', courier: 'XDE' },
  { header: 'YTO EXPRESS', courier: 'YTO Express' },
  { header: 'J&T CARGO', courier: 'J&T Cargo' },
  { header: 'NINJA VAN', courier: 'Ninja Van' },
  { header: 'DROP OFF', courier: 'Drop Off' },
];

export const DEFAULT_SHEET_TARGET: SheetTargetConfig = {
  spreadsheetUrl: '',
  sheetName: '',
  formatMode: 'auto',
};

export const DEFAULT_SHEET_SYNC_CONFIG: SheetSyncConfig = {
  endpointUrl: '',
  autoSync: true,
  scansTarget: { ...DEFAULT_SHEET_TARGET },
  refundTarget: { ...DEFAULT_SHEET_TARGET },
  folderTargets: {},
  lastSyncedAt: null,
  lastError: null,
};

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * ZDM Parcel Scanner -> Adaptive Append-Only Google Sheets / AppSheet Sync (Code.gs)
 *
 * DEPLOY ONCE — works with ALL your spreadsheets, including new daily sheets!
 *
 * Setup (takes ~60 seconds):
 * 1. Go to https://script.google.com -> New project (or inside any Google Sheet: Extensions -> Apps Script).
 * 2. Delete any starter code, paste this entire file, and click Save.
 * 3. Click Deploy -> New deployment -> Select type: "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone   <-- IMPORTANT (otherwise you get HTTP 401!)
 * 4. Click Deploy, authorize, and copy the Web app URL (ends in /exec).
 * 5. Paste that single /exec URL into ZDM -> Settings -> Google Sheets & Sync -> Master Endpoint.
 *
 * Non-destructive guarantee:
 * - STRICTLY APPEND-ONLY: never clears, edits, or overwrites any existing cell or data.
 * - Mode A ("courier_columns"): 9-column courier matrix for Scans & Return Tracker (Tracking Number ONLY).
 *   Appends strictly below the last filled cell of each courier column independently; skips duplicates.
 * - Mode B ("tracking_sku"): Return Waybill format (Tracking Number + SKU).
 *   Appends new rows below existing data; for existing tracking numbers, ONLY fills SKU if that cell is blank.
 * - New sheet or tab per date? Just paste the new Sheet link (with #gid=...) or Tab Name in ZDM.
 *   You never need to edit or redeploy this script.
 * - Google AppSheet reads the same Google Sheet automatically!
 */

const COURIER_MATRIX_HEADERS = [
  'LEX/LAZADA',
  'SPX/SHOPEE',
  'FLASH EXPRESS',
  'JNT EXPRESS',
  'XIMEX/XDE',
  'YTO EXPRESS',
  'J&T CARGO',
  'NINJA VAN',
  'DROP OFF',
];

const TRACKING_SKU_HEADERS = ['Tracking Number', 'SKU'];

const TRACKING_HEADER_ALIASES = new Set([
  'TRACKING NUMBER',
  'TRACKING NO',
  'TRACKING NO.',
  'TRACKING #',
  'TRACKING',
  'TRACKING CODE',
  'WAYBILL',
  'WAYBILL NO',
  'WAYBILL NO.',
  'WAYBILL NUMBER',
  'AWB',
  'PARCEL ID',
  'ORDER ID',
]);

const SKU_HEADER_ALIASES = new Set([
  'SKU',
  'ITEM SKU',
  'PRODUCT SKU',
  'SKU CODE',
  'ITEM CODE',
]);

function normalizeHeader_(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/\\s+/g, ' ')
    .trim();
}

function matchCourierHeader_(rawHeader) {
  const h = normalizeHeader_(rawHeader);
  if (!h) return null;

  // Check J&T Cargo BEFORE J&T Express so "J&T CARGO" / "JNT CARGO" never mis-map.
  if (h.indexOf('CARGO') !== -1) return 'J&T Cargo';
  if (h.indexOf('LEX') !== -1 || h.indexOf('LAZADA') !== -1 || h.indexOf('LEL') !== -1 || h.indexOf('LZD') !== -1) {
    return 'LEX/Lazada';
  }
  if (h.indexOf('SPX') !== -1 || h.indexOf('SHOPEE') !== -1) return 'SPX/Shopee';
  if (h.indexOf('FLASH') !== -1 || h.indexOf('FLPH') !== -1) return 'Flash Express';
  if (h.indexOf('J&T') !== -1 || h.indexOf('JNT') !== -1) return 'J&T Express';
  if (h.indexOf('XDE') !== -1 || h.indexOf('XIMEX') !== -1) return 'XDE';
  if (h.indexOf('YTO') !== -1) return 'YTO Express';
  if (h.indexOf('NINJA') !== -1 || h === 'NV' || h === 'NINJAVAN') return 'Ninja Van';
  if (h.indexOf('DROP') !== -1) return 'Drop Off';

  return null;
}

function matchTrackingHeader_(rawHeader) {
  const h = normalizeHeader_(rawHeader);
  if (!h) return false;
  if (TRACKING_HEADER_ALIASES.has(h)) return true;
  if (matchCourierHeader_(rawHeader) !== null) return false;
  return h.indexOf('TRACKING') !== -1 || h.indexOf('WAYBILL') !== -1;
}

function matchSkuHeader_(rawHeader) {
  const h = normalizeHeader_(rawHeader);
  if (!h) return false;
  if (SKU_HEADER_ALIASES.has(h)) return true;
  return h.indexOf('SKU') !== -1;
}

function extractSpreadsheetId_(url) {
  const match = String(url || '').match(/\\/d\\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : null;
}

function extractGid_(url) {
  const str = String(url || '');
  const hashMatch = str.match(/#gid=(\\d+)/);
  if (hashMatch) return Number(hashMatch[1]);
  const queryMatch = str.match(/[?&]gid=(\\d+)/);
  return queryMatch ? Number(queryMatch[1]) : null;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function resolveTargetSheet_(spreadsheetUrl, sheetName) {
  const cleanUrl = String(spreadsheetUrl || '').trim();
  const cleanTab = String(sheetName || '').trim();

  let ss;
  if (cleanUrl) {
    const id = extractSpreadsheetId_(cleanUrl);
    if (id) {
      ss = SpreadsheetApp.openById(id);
    } else {
      ss = SpreadsheetApp.openByUrl(cleanUrl);
    }
  } else {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  }

  if (!ss) {
    throw new Error('No target spreadsheet linked yet. Paste a Google Sheet URL in ZDM (shared as "Anyone with link can edit").');
  }

  const sheets = ss.getSheets();
  const availableTabs = sheets.map(function (s) {
    return s.getName();
  });

  let sheet = null;
  if (cleanTab) {
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].getName() === cleanTab) {
        sheet = sheets[i];
        break;
      }
    }
    if (!sheet) {
      const targetLower = cleanTab.toLowerCase();
      for (let i = 0; i < sheets.length; i++) {
        if (sheets[i].getName().trim().toLowerCase() === targetLower) {
          sheet = sheets[i];
          break;
        }
      }
    }
    if (!sheet) {
      throw new Error(
        'Tab "' + cleanTab + '" not found in "' + ss.getName() + '". Available tabs: ' + availableTabs.join(', ')
      );
    }
  } else if (cleanUrl) {
    const gid = extractGid_(cleanUrl);
    if (gid !== null) {
      for (let i = 0; i < sheets.length; i++) {
        if (sheets[i].getSheetId() === gid) {
          sheet = sheets[i];
          break;
        }
      }
    }
  }

  if (!sheet) {
    sheet = sheets[0];
  }

  return {
    ss: ss,
    sheet: sheet,
    spreadsheetName: ss.getName(),
    sheetName: sheet.getName(),
    availableTabs: availableTabs,
  };
}

function ensureRowCapacity_(sheet, neededLastRow) {
  if (typeof sheet.getMaxRows !== 'function' || typeof sheet.insertRowsAfter !== 'function') {
    return;
  }
  const maxRows = sheet.getMaxRows();
  if (neededLastRow > maxRows) {
    sheet.insertRowsAfter(maxRows, neededLastRow - maxRows);
  }
}

function readRangeStrings_(range) {
  return typeof range.getDisplayValues === 'function' ? range.getDisplayValues() : range.getValues();
}

function scanHeaders_(sheet, requestedMode) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    return {
      isEmpty: true,
      mode: 'empty',
      headerRow: 1,
      courierCols: {},
      trackingCol: 0,
      skuCol: 0,
    };
  }

  const scanRows = Math.min(100, lastRow);
  const scanWidth = Math.min(Math.max(lastCol, 1), 40);
  const grid = readRangeStrings_(sheet.getRange(1, 1, scanRows, scanWidth));

  let best = {
    score: -1,
    headerRow: 1,
    courierCols: {},
    trackingCol: 0,
    skuCol: 0,
  };

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    const courierCols = {};
    let trackingCol = 0;
    let skuCol = 0;

    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!String(cell || '').trim()) continue;
      const colNum = c + 1;

      const courierKey = matchCourierHeader_(cell);
      if (courierKey && !courierCols[courierKey]) {
        courierCols[courierKey] = colNum;
      }
      if (!trackingCol && matchTrackingHeader_(cell)) {
        trackingCol = colNum;
      }
      if (!skuCol && matchSkuHeader_(cell)) {
        skuCol = colNum;
      }
    }

    const courierCount = Object.keys(courierCols).length;
    const score = courierCount * 2 + (trackingCol > 0 ? 3 : 0) + (skuCol > 0 ? 2 : 0);
    if (score > best.score) {
      best = {
        score: score,
        headerRow: r + 1,
        courierCols: courierCols,
        trackingCol: trackingCol,
        skuCol: skuCol,
      };
    }
  }

  const courierCount = Object.keys(best.courierCols).length;
  let mode;
  if (requestedMode === 'courier_columns') {
    mode = 'courier_columns';
  } else if (requestedMode === 'tracking_sku') {
    mode = 'tracking_sku';
  } else if (courierCount >= 2) {
    mode = 'courier_columns';
  } else if (best.trackingCol > 0) {
    mode = 'tracking_sku';
  } else if (courierCount > 0) {
    mode = 'courier_columns';
  } else {
    mode = 'tracking_sku';
  }

  return {
    isEmpty: false,
    mode: mode,
    headerRow: best.headerRow,
    courierCols: best.courierCols,
    trackingCol: best.trackingCol,
    skuCol: best.skuCol,
  };
}

function detectSheetLayout_(sheet, requestedMode) {
  if (sheet.getLastRow() === 0) {
    const defaultHeaders =
      requestedMode === 'tracking_sku' ? TRACKING_SKU_HEADERS : COURIER_MATRIX_HEADERS;
    sheet.getRange(1, 1, 1, defaultHeaders.length).setValues([defaultHeaders]);
    sheet.setFrozenRows(1);
  }
  return scanHeaders_(sheet, requestedMode);
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const wantsInspect =
      params.action === 'inspect' ||
      Boolean(params.spreadsheetUrl) ||
      Boolean(params.sheetName);

    if (!wantsInspect) {
      return jsonResponse_({
        ok: true,
        service: 'ZDM Adaptive Sheet Sync',
      });
    }

    const modeParam = String(params.mode || 'auto').trim();
    const target = resolveTargetSheet_(params.spreadsheetUrl || '', params.sheetName || '');
    const layout = scanHeaders_(target.sheet, modeParam);

    return jsonResponse_({
      ok: true,
      service: 'ZDM Adaptive Sheet Sync',
      spreadsheetName: target.spreadsheetName,
      sheetName: target.sheetName,
      detectedMode: layout.mode,
      headerRow: layout.headerRow,
      matchedCouriers: Object.keys(layout.courierCols),
      matchedColumns: {
        trackingCol: layout.trackingCol,
        skuCol: layout.skuCol,
      },
      availableTabs: target.availableTabs,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: String(err && err.message ? err.message : err),
    });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let hasLock = false;
  try {
    lock.waitLock(15000);
    hasLock = true;
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const requestedMode = String(body.mode || 'auto').trim();
    const target = resolveTargetSheet_(body.spreadsheetUrl || '', body.sheetName || '');
    const sheet = target.sheet;
    const layout = detectSheetLayout_(sheet, requestedMode);

    if (rows.length === 0) {
      return jsonResponse_({
        ok: true,
        mode: layout.mode,
        spreadsheetName: target.spreadsheetName,
        sheetName: target.sheetName,
        headerRow: layout.headerRow,
        added: 0,
        skipped: 0,
      });
    }

    if (layout.mode === 'courier_columns') {
      const lastRow = sheet.getLastRow();
      const grouped = {};
      let unmatched = 0;

      for (let i = 0; i < rows.length; i++) {
        const item = rows[i] || {};
        const tracking = String(item.tracking_number || '').trim();
        if (!tracking) continue;
        const courierKey = matchCourierHeader_(item.courier);
        if (!courierKey || !layout.courierCols[courierKey]) {
          unmatched++;
          continue;
        }
        if (!grouped[courierKey]) grouped[courierKey] = [];
        grouped[courierKey].push(tracking);
      }

      let added = 0;
      let skipped = 0;

      const courierKeys = Object.keys(grouped);
      for (let k = 0; k < courierKeys.length; k++) {
        const courierKey = courierKeys[k];
        const colIdx = layout.courierCols[courierKey];
        const incoming = grouped[courierKey];

        const existingSet = new Set();
        let lastFilledOffset = 0;

        if (lastRow > layout.headerRow) {
          const numRows = lastRow - layout.headerRow;
          const colVals = readRangeStrings_(sheet.getRange(layout.headerRow + 1, colIdx, numRows, 1));
          for (let r = 0; r < colVals.length; r++) {
            const raw = String(colVals[r][0] || '').trim();
            if (raw !== '') {
              existingSet.add(raw.toUpperCase());
              lastFilledOffset = r + 1;
            }
          }
        }

        const toAppend = [];
        for (let j = 0; j < incoming.length; j++) {
          const tracking = incoming[j];
          const upper = tracking.toUpperCase();
          if (existingSet.has(upper)) {
            skipped++;
          } else {
            existingSet.add(upper);
            toAppend.push([tracking]);
          }
        }

        if (toAppend.length > 0) {
          const startRow = layout.headerRow + 1 + lastFilledOffset;
          ensureRowCapacity_(sheet, startRow + toAppend.length - 1);
          const writeRange = sheet.getRange(startRow, colIdx, toAppend.length, 1);
          writeRange.setNumberFormat('@');
          writeRange.setValues(toAppend);
          added += toAppend.length;
        }
      }

      return jsonResponse_({
        ok: true,
        mode: 'courier_columns',
        spreadsheetName: target.spreadsheetName,
        sheetName: target.sheetName,
        headerRow: layout.headerRow,
        added: added,
        skipped: skipped,
        unmatched: unmatched,
      });
    }

    // Mode B: tracking_sku (append-only; NEVER overwrites a non-empty SKU)
    if (layout.trackingCol <= 0) {
      return jsonResponse_({
        ok: false,
        error: 'No Tracking Number column found in rows 1-100 of tab "' + target.sheetName + '".',
      });
    }

    const lastRow = sheet.getLastRow();
    const existingByTracking = {};
    let lastFilledRow = layout.headerRow;

    if (lastRow > layout.headerRow) {
      const numRows = lastRow - layout.headerRow;
      const trackVals = readRangeStrings_(
        sheet.getRange(layout.headerRow + 1, layout.trackingCol, numRows, 1)
      );
      const skuVals =
        layout.skuCol > 0
          ? readRangeStrings_(sheet.getRange(layout.headerRow + 1, layout.skuCol, numRows, 1))
          : null;

      for (let r = 0; r < numRows; r++) {
        const tRaw = String(trackVals[r][0] || '').trim();
        const sRaw = skuVals ? String(skuVals[r][0] || '').trim() : '';
        const rowNum = layout.headerRow + 1 + r;
        if (tRaw !== '' || sRaw !== '') {
          lastFilledRow = rowNum;
        }
        if (tRaw !== '') {
          const upper = tRaw.toUpperCase();
          if (!existingByTracking[upper]) {
            existingByTracking[upper] = {
              rowNum: rowNum,
              hasSku: sRaw !== '',
            };
          }
        }
      }
    }

    const toAppendTracking = [];
    const toAppendSku = [];
    const pendingIndex = {};
    let added = 0;
    let skuFilled = 0;
    let skipped = 0;

    for (let i = 0; i < rows.length; i++) {
      const item = rows[i] || {};
      const tracking = String(item.tracking_number || '').trim();
      const sku = String(item.sku || '').trim();
      if (!tracking) continue;

      const upper = tracking.toUpperCase();
      const existing = existingByTracking[upper];
      if (existing) {
        if (layout.skuCol > 0 && !existing.hasSku && sku !== '') {
          const skuCell = sheet.getRange(existing.rowNum, layout.skuCol);
          skuCell.setNumberFormat('@');
          skuCell.setValue(sku);
          existing.hasSku = true;
          skuFilled++;
        } else {
          skipped++;
        }
        continue;
      }

      if (upper in pendingIndex) {
        const pIdx = pendingIndex[upper];
        if (!toAppendSku[pIdx][0] && sku !== '') {
          toAppendSku[pIdx][0] = sku;
          skuFilled++;
        } else {
          skipped++;
        }
        continue;
      }

      pendingIndex[upper] = toAppendTracking.length;
      toAppendTracking.push([tracking]);
      toAppendSku.push([sku]);
    }

    if (toAppendTracking.length > 0) {
      const startRow = lastFilledRow + 1;
      ensureRowCapacity_(sheet, startRow + toAppendTracking.length - 1);
      const trackRange = sheet.getRange(startRow, layout.trackingCol, toAppendTracking.length, 1);
      trackRange.setNumberFormat('@');
      trackRange.setValues(toAppendTracking);
      if (layout.skuCol > 0) {
        const skuRange = sheet.getRange(startRow, layout.skuCol, toAppendSku.length, 1);
        skuRange.setNumberFormat('@');
        skuRange.setValues(toAppendSku);
      }
      added = toAppendTracking.length;
    }

    return jsonResponse_({
      ok: true,
      mode: 'tracking_sku',
      spreadsheetName: target.spreadsheetName,
      sheetName: target.sheetName,
      headerRow: layout.headerRow,
      added: added,
      skuFilled: skuFilled,
      skipped: skipped,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: String(err && err.message ? err.message : err),
    });
  } finally {
    if (hasLock) lock.releaseLock();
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

function normalizeFormatMode(raw: unknown): SheetSyncFormatMode {
  if (raw === 'courier_columns' || raw === 'tracking_sku' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

function normalizeTargetConfig(raw: unknown): SheetTargetConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SHEET_TARGET };
  }
  const obj = raw as Partial<SheetTargetConfig>;
  return {
    spreadsheetUrl: typeof obj.spreadsheetUrl === 'string' ? obj.spreadsheetUrl.trim() : '',
    sheetName: typeof obj.sheetName === 'string' ? obj.sheetName.trim() : '',
    formatMode: normalizeFormatMode(obj.formatMode),
  };
}

function isTargetEmpty(target: SheetTargetConfig | null | undefined): boolean {
  if (!target) return true;
  return (
    target.spreadsheetUrl.trim().length === 0 &&
    target.sheetName.trim().length === 0 &&
    target.formatMode === 'auto'
  );
}

export async function loadSheetSyncConfig(): Promise<SheetSyncConfig> {
  try {
    const raw = await AsyncStorage.getItem(SHEET_SYNC_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHEET_SYNC_CONFIG, scansTarget: { ...DEFAULT_SHEET_TARGET }, refundTarget: { ...DEFAULT_SHEET_TARGET }, folderTargets: {} };

    const parsed = JSON.parse(raw) as Partial<SheetSyncConfig> & { sheetUrl?: string };
    let endpointUrl = typeof parsed.endpointUrl === 'string' ? parsed.endpointUrl.trim() : '';
    const scansTarget = normalizeTargetConfig(parsed.scansTarget);
    const refundTarget = normalizeTargetConfig(parsed.refundTarget);

    // Backward-compatible migration from legacy single sheetUrl field
    if (typeof parsed.sheetUrl === 'string' && parsed.sheetUrl.trim()) {
      const legacyUrl = parsed.sheetUrl.trim();
      if (!endpointUrl && classifySheetUrl(legacyUrl) === 'webhook') {
        endpointUrl = legacyUrl;
      } else if (!scansTarget.spreadsheetUrl && classifySheetUrl(legacyUrl) === 'open_sheet') {
        scansTarget.spreadsheetUrl = legacyUrl;
      }
    }

    const folderTargets: Record<string, SheetTargetConfig> = {};
    if (parsed.folderTargets && typeof parsed.folderTargets === 'object') {
      for (const [folderId, val] of Object.entries(parsed.folderTargets)) {
        const normalized = normalizeTargetConfig(val);
        if (!isTargetEmpty(normalized)) {
          folderTargets[folderId] = normalized;
        }
      }
    }

    return {
      endpointUrl,
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
      scansTarget,
      refundTarget,
      folderTargets,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return {
      ...DEFAULT_SHEET_SYNC_CONFIG,
      scansTarget: { ...DEFAULT_SHEET_TARGET },
      refundTarget: { ...DEFAULT_SHEET_TARGET },
      folderTargets: {},
    };
  }
}

export async function saveSheetSyncConfig(config: SheetSyncConfig): Promise<void> {
  await AsyncStorage.setItem(SHEET_SYNC_STORAGE_KEY, JSON.stringify(config));
}

export async function setFolderSheetTarget(
  folderId: string,
  target: SheetTargetConfig | null
): Promise<SheetSyncConfig> {
  const current = await loadSheetSyncConfig();
  const nextFolderTargets = { ...current.folderTargets };
  const normalized = target ? normalizeTargetConfig(target) : null;
  if (!normalized || isTargetEmpty(normalized)) {
    delete nextFolderTargets[folderId];
  } else {
    nextFolderTargets[folderId] = normalized;
  }
  const nextConfig: SheetSyncConfig = {
    ...current,
    folderTargets: nextFolderTargets,
  };
  await saveSheetSyncConfig(nextConfig);
  return nextConfig;
}

export function resolveSheetTarget(
  cfg: SheetSyncConfig,
  listType: ParcelListType,
  folderId?: string | null
): { endpointUrl: string; target: SheetTargetConfig; isFolderOverride: boolean } {
  const listDefault = listType === 'refund' ? cfg.refundTarget : cfg.scansTarget;
  const folderOverride = folderId ? cfg.folderTargets[folderId] : undefined;

  if (folderOverride && !isTargetEmpty(folderOverride)) {
    const overrideUrl = folderOverride.spreadsheetUrl.trim();
    if (overrideUrl && classifySheetUrl(overrideUrl) === 'webhook') {
      return {
        endpointUrl: overrideUrl,
        target: {
          spreadsheetUrl: '',
          sheetName: folderOverride.sheetName.trim(),
          formatMode: folderOverride.formatMode,
        },
        isFolderOverride: true,
      };
    }

    return {
      endpointUrl: cfg.endpointUrl.trim(),
      target: {
        spreadsheetUrl: overrideUrl || listDefault.spreadsheetUrl.trim(),
        sheetName: folderOverride.sheetName.trim() || (overrideUrl ? '' : listDefault.sheetName.trim()),
        formatMode:
          folderOverride.formatMode !== 'auto'
            ? folderOverride.formatMode
            : listDefault.formatMode,
      },
      isFolderOverride: true,
    };
  }

  return {
    endpointUrl: cfg.endpointUrl.trim(),
    target: {
      spreadsheetUrl: listDefault.spreadsheetUrl.trim(),
      sheetName: listDefault.sheetName.trim(),
      formatMode: listDefault.formatMode,
    },
    isFolderOverride: false,
  };
}

function buildAppsScriptHttpError(status: number): string {
  if (status === 401 || status === 403) {
    return `HTTP ${status} — In Apps Script Deploy → Manage deployments, set "Who has access" to "Anyone" and use the /exec URL.`;
  }
  return `HTTP ${status} from endpoint.`;
}

function parseAppsScriptJson<T extends { ok: boolean; error?: string }>(
  rawText: string
): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
    return null;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

const INSPECT_TIMEOUT_MS = 25000;
const SYNC_TIMEOUT_MS = 30000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function inspectSheetTarget(
  endpointUrl: string,
  target?: Partial<SheetTargetConfig>
): Promise<SheetInspectResult> {
  const trimmed = endpointUrl.trim();
  if (!trimmed || classifySheetUrl(trimmed) !== 'webhook') {
    return {
      ok: false,
      error: 'Enter a valid Google Apps Script /exec URL first.',
    };
  }

  let fullUrl = trimmed;
  if (target !== undefined) {
    const queryParts = ['action=inspect'];
    const spreadsheetUrl = target.spreadsheetUrl?.trim() ?? '';
    const sheetName = target.sheetName?.trim() ?? '';
    const mode = target.formatMode ?? 'auto';
    if (spreadsheetUrl) queryParts.push(`spreadsheetUrl=${encodeURIComponent(spreadsheetUrl)}`);
    if (sheetName) queryParts.push(`sheetName=${encodeURIComponent(sheetName)}`);
    if (mode) queryParts.push(`mode=${encodeURIComponent(mode)}`);

    const sep = trimmed.includes('?') ? '&' : '?';
    fullUrl = `${trimmed}${sep}${queryParts.join('&')}`;
  }

  try {
    const response = await fetchWithTimeout(
      fullUrl,
      {
        method: 'GET',
        redirect: 'follow',
      },
      INSPECT_TIMEOUT_MS
    );

    if (!response.ok) {
      return {
        ok: false,
        error: buildAppsScriptHttpError(response.status),
      };
    }

    const rawText = await response.text();
    const parsed = parseAppsScriptJson<SheetInspectResult>(rawText);
    if (!parsed) {
      return {
        ok: false,
        error:
          'Endpoint returned HTML instead of JSON. Check that your Apps Script Web App is deployed with "Who has access: Anyone" and ends in /exec.',
      };
    }
    return parsed;
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? 'Timed out after 25s — Google Sheets took too long to wake up. Tap Test & Detect again.'
        : err instanceof Error
        ? err.message
        : 'Network error testing Apps Script endpoint.',
    };
  }
}

export async function syncParcelsToSheet(
  endpointUrl: string,
  parcels: ParcelRecord[],
  target?: Partial<SheetTargetConfig>
): Promise<SheetSyncResult> {
  const trimmed = endpointUrl.trim();
  if (!trimmed || classifySheetUrl(trimmed) !== 'webhook') {
    return {
      ok: false,
      syncedCount: 0,
      error: 'Enter a valid Google Apps Script /exec URL or webhook URL.',
    };
  }

  if (parcels.length === 0) {
    return { ok: true, syncedCount: 0, added: 0, skipped: 0 };
  }

  const ordered = [...parcels].sort(
    (a, b) => new Date(a.scannedAt).getTime() - new Date(b.scannedAt).getTime()
  );
  const rows = ordered.map((p) => ({
    tracking_number: p.trackingNumber,
    courier: p.courier,
    sku: (p.sku ?? '').trim(),
  }));

  try {
    const response = await fetchWithTimeout(
      trimmed,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          source: 'zdm',
          action: 'append_adaptive',
          spreadsheetUrl: target?.spreadsheetUrl?.trim() ?? '',
          sheetName: target?.sheetName?.trim() ?? '',
          mode: target?.formatMode ?? 'auto',
          rows,
        }),
        redirect: 'follow',
      },
      SYNC_TIMEOUT_MS
    );

    if (!response.ok) {
      const errorMsg = buildAppsScriptHttpError(response.status);
      const current = await loadSheetSyncConfig();
      if (current.endpointUrl.trim() === trimmed) {
        await saveSheetSyncConfig({ ...current, lastError: errorMsg });
      }
      return {
        ok: false,
        syncedCount: 0,
        error: errorMsg,
      };
    }

    const rawText = await response.text();
    const parsed = parseAppsScriptJson<{
      ok: boolean;
      added?: number;
      skipped?: number;
      skuFilled?: number;
      unmatched?: number;
      mode?: string;
      sheetName?: string;
      error?: string;
    }>(rawText);

    if (!parsed) {
      const errorMsg =
        'Endpoint returned HTML instead of JSON. Redeploy Apps Script with "Who has access: Anyone" and use the /exec URL.';
      const current = await loadSheetSyncConfig();
      if (current.endpointUrl.trim() === trimmed) {
        await saveSheetSyncConfig({ ...current, lastError: errorMsg });
      }
      return { ok: false, syncedCount: 0, error: errorMsg };
    }

    if (!parsed.ok) {
      const errorMsg = parsed.error ?? 'Apps Script rejected the sync request.';
      const current = await loadSheetSyncConfig();
      if (current.endpointUrl.trim() === trimmed) {
        await saveSheetSyncConfig({ ...current, lastError: errorMsg });
      }
      return { ok: false, syncedCount: 0, error: errorMsg };
    }

    const now = new Date().toISOString();
    const current = await loadSheetSyncConfig();
    await saveSheetSyncConfig({
      ...current,
      lastSyncedAt: now,
      lastError: null,
    });

    const added = Number(parsed.added ?? 0);
    const skuFilled = Number(parsed.skuFilled ?? 0);
    return {
      ok: true,
      syncedCount: added + skuFilled,
      added,
      skipped: Number(parsed.skipped ?? 0),
      skuFilled,
      unmatched: Number(parsed.unmatched ?? 0),
      mode: parsed.mode,
      sheetName: parsed.sheetName,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const message = isAbort
      ? 'Sync timed out after 30s — check your connection or tap Sync again.'
      : err instanceof Error
      ? err.message
      : 'Network error syncing to Sheet.';
    const current = await loadSheetSyncConfig();
    if (current.endpointUrl.trim() === trimmed) {
      await saveSheetSyncConfig({
        ...current,
        lastError: message,
      });
    }
    return { ok: false, syncedCount: 0, error: message };
  }
}

export async function syncParcelsToWebhook(
  url: string,
  parcels: ParcelRecord[]
): Promise<SheetSyncResult> {
  return syncParcelsToSheet(url, parcels);
}

// Debounced auto-sync batcher grouped by resolved target so rapid scans send 1 clean POST.
interface PendingSyncBucket {
  endpointUrl: string;
  target: SheetTargetConfig;
  parcelsById: Map<string, ParcelRecord>;
}

const pendingAutoSyncBuckets = new Map<string, PendingSyncBucket>();
let autoSyncFlushTimer: ReturnType<typeof setTimeout> | null = null;

async function flushAutoSyncBuckets(): Promise<void> {
  const entries = Array.from(pendingAutoSyncBuckets.values());
  pendingAutoSyncBuckets.clear();

  for (const bucket of entries) {
    const batch = Array.from(bucket.parcelsById.values());
    if (batch.length === 0) continue;
    try {
      await syncParcelsToSheet(bucket.endpointUrl, batch, bucket.target);
    } catch {
      // Never block or crash scanning on background Sheet sync errors.
    }
  }
}

export function autoSyncParcelToSheetIfEnabled(parcel: ParcelRecord): void {
  void (async () => {
    try {
      const cfg = await loadSheetSyncConfig();
      if (!cfg.autoSync) return;
      const resolved = resolveSheetTarget(
        cfg,
        parcel.listType ?? 'normal',
        parcel.folderId ?? null
      );
      if (!resolved.endpointUrl || classifySheetUrl(resolved.endpointUrl) !== 'webhook') {
        return;
      }
      const key = `${resolved.endpointUrl}||${resolved.target.spreadsheetUrl}||${resolved.target.sheetName}||${resolved.target.formatMode}`;
      let bucket = pendingAutoSyncBuckets.get(key);
      if (!bucket) {
        bucket = {
          endpointUrl: resolved.endpointUrl,
          target: resolved.target,
          parcelsById: new Map(),
        };
        pendingAutoSyncBuckets.set(key, bucket);
      }
      bucket.parcelsById.set(parcel.id, parcel);

      if (autoSyncFlushTimer) {
        clearTimeout(autoSyncFlushTimer);
      }
      autoSyncFlushTimer = setTimeout(() => {
        autoSyncFlushTimer = null;
        void flushAutoSyncBuckets();
      }, AUTO_SYNC_DEBOUNCE_MS);
    } catch {
      // Never block or crash scanning on background Sheet sync errors.
    }
  })();
}

export function buildCourierMatrixTsv(parcels: ParcelRecord[]): string {
  const columns: string[][] = COURIER_MATRIX_COLUMNS.map(() => []);
  const seenSets: Set<string>[] = COURIER_MATRIX_COLUMNS.map(() => new Set<string>());
  const colIndexByCourier = new Map<CourierCode, number>();
  COURIER_MATRIX_COLUMNS.forEach((col, idx) => {
    colIndexByCourier.set(col.courier, idx);
  });

  // Sort oldest-first so columns read naturally top-to-bottom in scan order.
  const ordered = [...parcels].sort(
    (a, b) => new Date(a.scannedAt).getTime() - new Date(b.scannedAt).getTime()
  );

  for (const p of ordered) {
    const idx = colIndexByCourier.get(p.courier);
    if (idx === undefined) continue;
    const clean = p.trackingNumber.trim().replace(/[\t\r\n]+/g, ' ');
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (seenSets[idx].has(key)) continue;
    seenSets[idx].add(key);
    columns[idx].push(clean);
  }

  const maxLen = columns.reduce((m, col) => Math.max(m, col.length), 0);
  const header = COURIER_MATRIX_COLUMNS.map((c) => c.header).join('\t');
  const lines: string[] = [header];
  for (let r = 0; r < maxLen; r++) {
    lines.push(columns.map((col) => col[r] ?? '').join('\t'));
  }
  return lines.join('\n');
}

export function buildTrackingSkuTsv(parcels: ParcelRecord[]): string {
  const header = ['Tracking Number', 'SKU'].join('\t');
  const ordered = [...parcels].sort(
    (a, b) => new Date(a.scannedAt).getTime() - new Date(b.scannedAt).getTime()
  );
  const seen = new Set<string>();
  const lines: string[] = [header];
  for (const p of ordered) {
    const tracking = p.trackingNumber.trim().replace(/[\t\r\n]+/g, ' ');
    if (!tracking) continue;
    const key = tracking.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const sku = (p.sku ?? '').trim().replace(/[\t\r\n]+/g, ' ');
    lines.push(`${tracking}\t${sku}`);
  }
  return lines.join('\n');
}

export function buildSheetTsv(parcels: ParcelRecord[]): string {
  return buildCourierMatrixTsv(parcels);
}
