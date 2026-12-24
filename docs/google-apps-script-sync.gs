/**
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
