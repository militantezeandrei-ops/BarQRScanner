import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrganizedImagePath,
  canMoveFolder,
  computeFolderTreeStats,
  COURIER_COLORS,
  COURIERS,
  CSV_COLUMNS,
  detectCourierFromTracking,
  evaluateCodeInReticle,
  evaluateScanConsensus,
  flattenFoldersForTree,
  formatBytes,
  formatDateFolder,
  formatDateHeading,
  formatDateTime,
  formatDateTime12h,
  formatTime12h,
  formatTimeHms,
  generateParcelsCsv,
  getChildFolders,
  getDescendantFolderIds,
  getFolderBreadcrumb,
  getFolderPathString,
  groupParcelsByDate,
  isFallbackSymbologyAllowed,
  mapParcelsToCsvRows,
  MAX_FOLDER_DEPTH,
  normalizeFolderName,
  normalizeSku,
  sanitizeFilenameSegment,
  validateAndDetectPhCourier,
  validateScanForAnyCourier,
  validateScanForSelectedCourier,
  type FolderRecord,
  type ParcelRecord,
} from '../src';

describe('validateAndDetectPhCourier', () => {
  it('defines the exact 9 Philippines couriers', () => {
    assert.deepEqual(COURIERS, [
      'LEX/Lazada',
      'SPX/Shopee',
      'Flash Express',
      'J&T Express',
      'XDE',
      'YTO Express',
      'J&T Cargo',
      'Ninja Van',
      'Drop Off',
    ]);
  });

  it('defines brand colors for all 9 Philippines couriers', () => {
    const hexRegex = /^#[0-9A-Fa-f]{6}$/;
    for (const courier of COURIERS) {
      const palette = COURIER_COLORS[courier];
      assert.ok(palette, `Missing COURIER_COLORS entry for ${courier}`);
      for (const key of ['bg', 'text', 'tintBg', 'tintBorder', 'tintText'] as const) {
        assert.match(palette[key], hexRegex, `Invalid hex for ${courier}.${key}`);
      }
    }
  });

  it('detects SPX/Shopee tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('SPEPH061234567890').courier, 'SPX/Shopee');
    assert.equal(validateAndDetectPhCourier('spxph04123456789a').courier, 'SPX/Shopee');
    assert.equal(validateAndDetectPhCourier('SPX123456789012').courier, 'SPX/Shopee');
    assert.equal(validateAndDetectPhCourier('PH2412345678901A').courier, 'SPX/Shopee');
  });

  it('detects LEX/Lazada tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('LEXPH0123456789').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('LXPH0123456789').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('LEL0123456789').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('LZD0123456789').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('MPDS-361988186-8383').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('MP1354062276').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('J30MP00003625047').courier, 'LEX/Lazada');
    assert.equal(validateAndDetectPhCourier('MYMP000000913140').courier, 'LEX/Lazada');
  });

  it('detects Flash Express tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('P42038EQCRFF').courier, 'Flash Express');
    assert.equal(validateAndDetectPhCourier('P01234567890123').courier, 'Flash Express');
    assert.equal(validateAndDetectPhCourier('FE1234567890').courier, 'Flash Express');
    assert.equal(validateAndDetectPhCourier('FEX1234567890').courier, 'Flash Express');
    assert.equal(validateAndDetectPhCourier('FLPH1234567890').courier, 'Flash Express');
  });

  it('detects J&T Express tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('781234567890').courier, 'J&T Express');
    assert.equal(validateAndDetectPhCourier('941351660566').courier, 'J&T Express');
    assert.equal(validateAndDetectPhCourier('351234567890').courier, 'J&T Express');
    assert.equal(validateAndDetectPhCourier('JT1234567890').courier, 'J&T Express');
    assert.equal(validateAndDetectPhCourier('JTE1234567890').courier, 'J&T Express');
    assert.equal(validateAndDetectPhCourier('JD0123456789').courier, 'J&T Express');
  });

  it('detects J&T Cargo tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('200123456789').courier, 'J&T Cargo');
    assert.equal(validateAndDetectPhCourier('JTC123456789').courier, 'J&T Cargo');
    assert.equal(validateAndDetectPhCourier('JTCARGO123456').courier, 'J&T Cargo');
    assert.equal(validateAndDetectPhCourier('CG1234567890').courier, 'J&T Cargo');
  });

  it('detects XDE tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('XDE123456789').courier, 'XDE');
    assert.equal(validateAndDetectPhCourier('XSM012345678901').courier, 'XDE');
    assert.equal(validateAndDetectPhCourier('XSW012345678901').courier, 'XDE');
    assert.equal(validateAndDetectPhCourier('XMX123456789').courier, 'XDE');
  });

  it('detects YTO Express tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('YT123456789012').courier, 'YTO Express');
    assert.equal(validateAndDetectPhCourier('YTO1234567890').courier, 'YTO Express');
    assert.equal(validateAndDetectPhCourier('YTP1234567890').courier, 'YTO Express');
  });

  it('detects Ninja Van tracking numbers', () => {
    assert.equal(validateAndDetectPhCourier('NVPH1234567890').courier, 'Ninja Van');
    assert.equal(validateAndDetectPhCourier('NVPK12345678').courier, 'Ninja Van');
    assert.equal(validateAndDetectPhCourier('NVSG1234567890').courier, 'Ninja Van');
    assert.equal(validateAndDetectPhCourier('NLPH1234567890').courier, 'Ninja Van');
    assert.equal(validateAndDetectPhCourier('SHP123456789NV').courier, 'Ninja Van');
    assert.equal(validateAndDetectPhCourier('NJV1234567890').courier, 'Ninja Van');
    assert.equal(validateAndDetectPhCourier('TKPH987654321').courier, 'Ninja Van');
  });

  it('detects Drop Off prefix codes', () => {
    assert.equal(validateAndDetectPhCourier('DO12345678').courier, 'Drop Off');
    assert.equal(validateAndDetectPhCourier('DROP-12345678').courier, 'Drop Off');
    assert.equal(validateAndDetectPhCourier('RTS12345678').courier, 'Drop Off');
  });

  it('rejects links, QR schemes, phone numbers, whitespace, and non-PH codes', () => {
    const rejected = [
      '',
      '   ',
      'https://spx.ph/track?id=SPEPH061234567890',
      'http://shopee.ph/promo',
      'www.lazada.com.ph/products/123',
      'shopee.ph',
      'mailto:test@example.com',
      'tel:+639171234567',
      'WIFI:S:Store;T:WPA;P:pass;;',
      'BEGIN:VCARD\nFN:Test\nEND:VCARD',
      '{"tracking":"SPEPH061234567890"}',
      '09171234567',
      '639171234567',
      'Hello World 12345',
      '1Z999AA10123456784',
      '94001118992238471902',
      'SHORT1',
      '-SPEPH061234567890',
      'SPEPH--061234567890',
    ];
    for (const input of rejected) {
      const result = validateAndDetectPhCourier(input);
      assert.equal(result.valid, false, `Expected "${input}" to be rejected`);
      assert.equal(result.courier, null);
    }
    assert.equal(detectCourierFromTracking('https://spx.ph'), null);
    assert.equal(detectCourierFromTracking('1Z999AA10123456784'), null);
  });

  it('supports dropOffMode while still rejecting links and phone numbers', () => {
    const matched = validateAndDetectPhCourier('SPEPH061234567890', { dropOffMode: true });
    assert.equal(matched.valid, true);
    assert.equal(matched.courier, 'Drop Off');

    const fallback = validateAndDetectPhCourier('ABC1234567', { dropOffMode: true });
    assert.equal(fallback.valid, true);
    assert.equal(fallback.courier, 'Drop Off');

    const url = validateAndDetectPhCourier('https://shopee.ph/item/123', { dropOffMode: true });
    assert.equal(url.valid, false);
    assert.equal(url.courier, null);

    const phone = validateAndDetectPhCourier('09171234567', { dropOffMode: true });
    assert.equal(phone.valid, false);
    assert.equal(phone.courier, null);
  });
});

describe('validateScanForSelectedCourier', () => {
  it('accepts exact matching PH courier codes without fallback flag', () => {
    const spx = validateScanForSelectedCourier('SPEPH061234567890', 'SPX/Shopee');
    assert.equal(spx.valid, true);
    assert.equal(spx.courier, 'SPX/Shopee');
    assert.equal(spx.detectedCourier, 'SPX/Shopee');
    assert.equal(spx.mismatch, false);
    assert.equal(spx.isFallbackCode, false);

    const lexLp = validateScanForSelectedCourier('LP00123456789012', 'LEX/Lazada');
    assert.equal(lexLp.valid, true);
    assert.equal(lexLp.courier, 'LEX/Lazada');
    assert.equal(lexLp.isFallbackCode, false);
  });

  it('rejects codes belonging to a different courier without auto-sorting', () => {
    const wrong = validateScanForSelectedCourier('SPEPH061234567890', 'LEX/Lazada');
    assert.equal(wrong.valid, false);
    assert.equal(wrong.courier, null);
    assert.equal(wrong.detectedCourier, 'SPX/Shopee');
    assert.equal(wrong.mismatch, true);
    assert.equal(wrong.isFallbackCode, false);
    assert.equal(wrong.reason, 'Belongs to SPX/Shopee');

    const jtOnFlash = validateScanForSelectedCourier('781234567890', 'Flash Express');
    assert.equal(jtOnFlash.valid, false);
    assert.equal(jtOnFlash.mismatch, true);
    assert.equal(jtOnFlash.detectedCourier, 'J&T Express');
  });

  it('accepts surviving non-link barcodes under selected courier when main barcode is destroyed', () => {
    const shopeeOrderId = validateScanForSelectedCourier('2612204PNYXKJB', 'SPX/Shopee');
    assert.equal(shopeeOrderId.valid, true);
    assert.equal(shopeeOrderId.courier, 'SPX/Shopee');
    assert.equal(shopeeOrderId.isFallbackCode, true);
    assert.equal(shopeeOrderId.mismatch, false);

    const lazadaOrderNo = validateScanForSelectedCourier('449882076456992', 'LEX/Lazada');
    assert.equal(lazadaOrderNo.valid, true);
    assert.equal(lazadaOrderNo.courier, 'LEX/Lazada');
    assert.equal(lazadaOrderNo.isFallbackCode, true);

    const tiktokOrderId = validateScanForSelectedCourier('577234567890123456', 'J&T Express');
    assert.equal(tiktokOrderId.valid, true);
    assert.equal(tiktokOrderId.courier, 'J&T Express');
    assert.equal(tiktokOrderId.isFallbackCode, true);
  });

  it('still excludes URLs, phone numbers, short sort codes, and pure-letter text', () => {
    const rejected = [
      'https://shopee.ph/order/123456',
      'www.lazada.com.ph',
      '09171234567',
      '639171234567',
      'H-PNC-A5',
      'MNL-01-A',
      'ABCDEFGH',
      'SHORT12',
    ];
    for (const value of rejected) {
      const result = validateScanForSelectedCourier(value, 'LEX/Lazada');
      assert.equal(result.valid, false, `Expected "${value}" to be rejected`);
      assert.equal(result.courier, null);
    }
  });
});

describe('validateScanForAnyCourier and folder helpers', () => {
  it('accepts any PH courier without mismatch in any-courier rapid scan mode', () => {
    const cases: Array<[string, string]> = [
      ['SPEPH061234567890', 'SPX/Shopee'],
      ['LEXPH0123456789', 'LEX/Lazada'],
      ['781234567890', 'J&T Express'],
      ['P123456789012', 'Flash Express'],
      ['NVPH1234567890', 'Ninja Van'],
      ['XDE12345678', 'XDE'],
      ['YT123456789012', 'YTO Express'],
      ['200123456789', 'J&T Cargo'],
      ['DOP12345678', 'Drop Off'],
    ];
    for (const [code, expectedCourier] of cases) {
      const res = validateScanForAnyCourier(code, 'Drop Off');
      assert.equal(res.valid, true, `Expected ${code} to be valid`);
      assert.equal(res.courier, expectedCourier);
      assert.equal(res.detectedCourier, expectedCourier);
      assert.equal(res.mismatch, false);
      assert.equal(res.isFallbackCode, false);
    }
  });

  it('accepts surviving non-link fallback barcodes under fallback courier in any-courier mode', () => {
    const orderId = validateScanForAnyCourier('2612204PNYXKJB', 'SPX/Shopee');
    assert.equal(orderId.valid, true);
    assert.equal(orderId.courier, 'SPX/Shopee');
    assert.equal(orderId.detectedCourier, null);
    assert.equal(orderId.mismatch, false);
    assert.equal(orderId.isFallbackCode, true);
  });

  it('rejects URLs, phone numbers, short sort codes, and pure letters in any-courier mode', () => {
    const rejected = [
      'https://shopee.ph/order/123456',
      'www.lazada.com.ph',
      '09171234567',
      '639171234567',
      'H-PNC-A5',
      'MNL-01-A',
      'ABCDEFGH',
      'SHORT12',
    ];
    for (const value of rejected) {
      const res = validateScanForAnyCourier(value, 'Drop Off');
      assert.equal(res.valid, false, `Expected "${value}" to be rejected`);
      assert.equal(res.courier, null);
      assert.equal(res.mismatch, false);
    }
  });

  it('normalizes folder names by trimming, collapsing spaces, and capping at 40 chars', () => {
    assert.equal(normalizeFolderName('   Morning   RTS   Batch  '), 'Morning RTS Batch');
    assert.equal(normalizeFolderName('   '), '');
    const longName = 'A'.repeat(60);
    assert.equal(normalizeFolderName(longName).length, 40);
  });

  it('normalizes optional SKUs cleanly and returns null when empty', () => {
    assert.equal(normalizeSku(undefined), null);
    assert.equal(normalizeSku(null), null);
    assert.equal(normalizeSku('   '), null);
    assert.equal(normalizeSku('  SKU   1234-A  '), 'SKU 1234-A');
    const longSku = 'X'.repeat(80);
    assert.equal(normalizeSku(longSku)?.length, 64);
  });
});

describe('hierarchical folder tree helpers', () => {
  const mkFolder = (
    id: string,
    name: string,
    parentId: string | null = null,
    listType: 'normal' | 'refund' = 'normal'
  ): FolderRecord => ({
    id,
    name,
    parentId,
    listType,
    anyCourier: true,
    createdAt: '2026-12-21T00:00:00.000Z',
  });

  const tree: FolderRecord[] = [
    mkFolder('a', 'Folder A'),
    mkFolder('b', 'Folder B'),
    mkFolder('a1', 'Subfolder A1', 'a'),
    mkFolder('a2', 'Subfolder A2', 'a'),
    mkFolder('a21', 'Subfolder A2-1', 'a2'),
    mkFolder('b1', 'Subfolder B1', 'b'),
    mkFolder('r1', 'Refund Root', null, 'refund'),
  ];

  it('lists root and child folders sorted alphabetically per listType', () => {
    assert.deepEqual(
      getChildFolders(tree, null, 'normal').map((f) => f.id),
      ['a', 'b']
    );
    assert.deepEqual(
      getChildFolders(tree, 'a', 'normal').map((f) => f.id),
      ['a1', 'a2']
    );
    assert.deepEqual(
      getChildFolders(tree, null, 'refund').map((f) => f.id),
      ['r1']
    );
  });

  it('builds breadcrumbs and path strings accurately', () => {
    assert.deepEqual(
      getFolderBreadcrumb(tree, 'a21').map((f) => f.name),
      ['Folder A', 'Subfolder A2', 'Subfolder A2-1']
    );
    assert.equal(getFolderPathString(tree, 'a21'), 'Folder A / Subfolder A2 / Subfolder A2-1');
    assert.equal(getFolderPathString(tree, null), '');
  });

  it('collects descendants and enforces move constraints (self, cycle, listType, depth)', () => {
    assert.deepEqual(Array.from(getDescendantFolderIds(tree, 'a')).sort(), ['a1', 'a2', 'a21']);
    assert.equal(canMoveFolder(tree, 'a', 'b').allowed, true);
    assert.equal(canMoveFolder(tree, 'a', 'a').allowed, false);
    assert.equal(canMoveFolder(tree, 'a', 'a21').allowed, false);
    assert.equal(canMoveFolder(tree, 'a', 'r1').allowed, false);

    // Build a chain at MAX_FOLDER_DEPTH to verify overflow blocking
    const deep: FolderRecord[] = [];
    for (let i = 0; i < MAX_FOLDER_DEPTH; i += 1) {
      deep.push(mkFolder(`d${i}`, `D${i}`, i === 0 ? null : `d${i - 1}`));
    }
    deep.push(mkFolder('extra', 'Extra', null));
    assert.equal(canMoveFolder(deep, 'extra', `d${MAX_FOLDER_DEPTH - 1}`).allowed, false);
  });

  it('flattens tree in pre-order respecting exclusions and computes recursive stats', () => {
    const flat = flattenFoldersForTree(tree, 'normal', new Set(['a2', 'a21']));
    assert.deepEqual(
      flat.map((n) => `${n.depth}:${n.folder.id}`),
      ['0:a', '1:a1', '0:b', '1:b1']
    );
    const stats = computeFolderTreeStats(tree, { a: 2, a1: 3, a21: 5, b1: 1 });
    assert.equal(stats.totalCounts.a, 10);
    assert.equal(stats.totalCounts.a2, 5);
    assert.equal(stats.directCounts.a, 2);
    assert.equal(stats.subfolderCounts.a, 2);
    assert.equal(stats.totalCounts.b, 1);
  });
});

describe('path and formatting helpers', () => {
  it('sanitizes filename segments', () => {
    assert.equal(sanitizeFilenameSegment('  SPEPH/06:12*3  '), 'SPEPH_06_12_3');
    assert.equal(sanitizeFilenameSegment('MPDS-361988186-8383'), 'MPDS-361988186-8383');
  });

  it('formats date folders as YYYY-MM-DD', () => {
    const iso = '2026-03-07T12:00:00.000Z';
    const d = new Date(iso);
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    assert.equal(formatDateFolder(iso), expected);
  });

  it('formats date/time as YYYY-MM-DD HH:mm:ss', () => {
    const iso = '2026-03-07T12:34:56.000Z';
    assert.equal(formatDateTime(iso), `${formatDateFolder(iso)} ${formatTimeHms(iso)}`);
  });

  it('formats date headings for Today, Yesterday, and older dates', () => {
    const ref = new Date(2026, 11, 20, 12, 0, 0);
    assert.equal(formatDateHeading('2026-12-20', ref), '2026-12-20 · Today');
    assert.equal(formatDateHeading('2026-12-19', ref), '2026-12-19 · Yesterday');
    assert.equal(formatDateHeading('2026-12-18', ref), '2026-12-18 · Fri, Dec 18');
  });

  it('builds organized image paths using safe courier folder slugs', () => {
    const iso = '2026-12-18T12:00:00.000Z';
    const expectedDate = formatDateFolder(iso);
    assert.deepEqual(buildOrganizedImagePath('SPEPH061234567890', 'SPX/Shopee', iso), {
      folderPath: `${expectedDate}/SPX-Shopee`,
      filename: 'SPEPH061234567890.jpg',
      fullRelativePath: `${expectedDate}/SPX-Shopee/SPEPH061234567890.jpg`,
    });
    assert.deepEqual(buildOrganizedImagePath('LEXPH0123456789', 'LEX/Lazada', iso), {
      folderPath: `${expectedDate}/LEX-Lazada`,
      filename: 'LEXPH0123456789.jpg',
      fullRelativePath: `${expectedDate}/LEX-Lazada/LEXPH0123456789.jpg`,
    });
    assert.deepEqual(buildOrganizedImagePath('781234567890', 'J&T Express', iso), {
      folderPath: `${expectedDate}/JnT-Express`,
      filename: '781234567890.jpg',
      fullRelativePath: `${expectedDate}/JnT-Express/781234567890.jpg`,
    });
    assert.deepEqual(buildOrganizedImagePath('200123456789', 'J&T Cargo', iso), {
      folderPath: `${expectedDate}/JnT-Cargo`,
      filename: '200123456789.jpg',
      fullRelativePath: `${expectedDate}/JnT-Cargo/200123456789.jpg`,
    });
    assert.deepEqual(buildOrganizedImagePath('SPEPH061234567890', 'SPX/Shopee', iso, 'RTS Batch 1'), {
      folderPath: `${expectedDate}/RTS_Batch_1`,
      filename: 'SPEPH061234567890.jpg',
      fullRelativePath: `${expectedDate}/RTS_Batch_1/SPEPH061234567890.jpg`,
    });
    assert.deepEqual(
      buildOrganizedImagePath('SPEPH061234567890', 'SPX/Shopee', iso, 'RTS Batch 1', 'heic'),
      {
        folderPath: `${expectedDate}/RTS_Batch_1`,
        filename: 'SPEPH061234567890.heic',
        fullRelativePath: `${expectedDate}/RTS_Batch_1/SPEPH061234567890.heic`,
      }
    );
  });

  it('formats byte sizes', () => {
    assert.equal(formatBytes(0), '0 KB');
    assert.equal(formatBytes(-50), '0 KB');
    assert.equal(formatBytes(200), '1 KB');
    assert.equal(formatBytes(2048), '2 KB');
    assert.equal(formatBytes(1024 * 1024 * 1.5), '1.5 MB');
  });

  it('formats 12-hour AM/PM timestamps without seconds', () => {
    assert.equal(formatTime12h(new Date(2026, 11, 24, 0, 5, 42).toISOString()), '12:05 AM');
    assert.equal(formatTime12h(new Date(2026, 11, 24, 9, 7, 15).toISOString()), '9:07 AM');
    assert.equal(formatTime12h(new Date(2026, 11, 24, 12, 30, 59).toISOString()), '12:30 PM');
    assert.equal(formatTime12h(new Date(2026, 11, 24, 22, 14, 3).toISOString()), '10:14 PM');
    assert.equal(
      formatDateTime12h(new Date(2026, 11, 24, 22, 14, 3).toISOString()),
      '2026-12-24 10:14 PM'
    );
  });
});

describe('date grouping helper', () => {
  it('groups parcels by local scan date and sorts groups and items newest first', () => {
    const d1Early = new Date(2026, 11, 17, 9, 0, 0).toISOString();
    const d1Late = new Date(2026, 11, 17, 15, 30, 0).toISOString();
    const d2 = new Date(2026, 11, 18, 10, 0, 0).toISOString();

    const makeParcel = (id: string, scannedAt: string): ParcelRecord => ({
      id,
      trackingNumber: id,
      courier: 'SPX/Shopee',
      barcodeFormat: 'CODE-128',
      status: 'verified',
      listType: 'normal',
      batchId: 'batch-1',
      batchCode: '#2026-12-18',
      staffId: 'personal-device',
      staffName: 'Personal',
      staffCode: 'DEVICE',
      scannedAt,
      localImageUri: null,
      remoteImagePath: null,
      remoteImageUrl: null,
      imageFilename: `${id}.jpg`,
      imageSizeBytes: 0,
      imageWidth: 0,
      imageHeight: 0,
      syncStatus: 'synced',
    });

    const groups = groupParcelsByDate([
      makeParcel('a', d1Early),
      makeParcel('c', d2),
      makeParcel('b', d1Late),
    ]);

    assert.equal(groups.length, 2);
    assert.equal(groups[0].date, formatDateFolder(d2));
    assert.deepEqual(
      groups[0].parcels.map((p) => p.id),
      ['c']
    );
    assert.equal(groups[1].date, formatDateFolder(d1Late));
    assert.deepEqual(
      groups[1].parcels.map((p) => p.id),
      ['b', 'a']
    );
  });
});

describe('CSV export helpers', () => {
  const sampleParcels: ParcelRecord[] = [
    {
      id: 'pcl-1',
      trackingNumber: 'SPEPH061234567890',
      courier: 'SPX/Shopee',
      serviceLevel: 'SPX/Shopee',
      barcodeFormat: 'CODE-128',
      status: 'verified',
      listType: 'normal',
      batchId: 'batch-1',
      batchCode: '#2026-12-18',
      staffId: 'personal-device',
      staffName: 'Personal',
      staffCode: 'DEVICE',
      scannedAt: '2026-12-18T10:15:00.000Z',
      localImageUri: null,
      remoteImagePath: '2026-12-18/SPX-Shopee/SPEPH061234567890.jpg',
      remoteImageUrl: null,
      imageFilename: 'SPEPH061234567890.jpg',
      imageSizeBytes: 0,
      imageWidth: 0,
      imageHeight: 0,
      syncStatus: 'synced',
    },
    {
      id: 'pcl-2',
      trackingNumber: '781234567890',
      sku: 'SKU-BAG-01',
      courier: 'J&T Express',
      serviceLevel: 'J&T Express',
      barcodeFormat: 'QR_CODE',
      status: 'duplicate',
      listType: 'refund',
      folderId: 'fld-1',
      folderName: 'Refund Bin A',
      batchId: 'batch-1',
      batchCode: '#2026-12-18',
      staffId: 'personal-device',
      staffName: 'Personal',
      staffCode: 'DEVICE',
      scannedAt: '2026-12-18T10:20:00.000Z',
      localImageUri: null,
      remoteImagePath: null,
      remoteImageUrl: null,
      imageFilename: '781234567890.jpg',
      imageSizeBytes: 0,
      imageWidth: 0,
      imageHeight: 0,
      syncStatus: 'pending',
    },
  ];

  it('maps parcels to simplified CSV rows including normal and refund list_type sorted newest-first', () => {
    const rows = mapParcelsToCsvRows(sampleParcels);
    assert.deepEqual(rows, [
      {
        tracking_number: '781234567890',
        courier: 'J&T Express',
        list_type: 'refund',
        folder: 'Refund Bin A',
        sku: 'SKU-BAG-01',
        barcode_format: 'QR_CODE',
        scan_date: formatDateFolder('2026-12-18T10:20:00.000Z'),
        scan_time: formatTime12h('2026-12-18T10:20:00.000Z'),
        status: 'duplicate',
      },
      {
        tracking_number: 'SPEPH061234567890',
        courier: 'SPX/Shopee',
        list_type: 'normal',
        folder: '',
        sku: '',
        barcode_format: 'CODE-128',
        scan_date: formatDateFolder('2026-12-18T10:15:00.000Z'),
        scan_time: formatTime12h('2026-12-18T10:15:00.000Z'),
        status: 'verified',
      },
    ]);
  });

  it('generates CSV with simplified header columns including list_type and CRLF line endings', () => {
    const csv = generateParcelsCsv(sampleParcels);
    const lines = csv.split('\r\n');
    const date1 = formatDateFolder('2026-12-18T10:15:00.000Z');
    const time1 = formatTime12h('2026-12-18T10:15:00.000Z');
    const date2 = formatDateFolder('2026-12-18T10:20:00.000Z');
    const time2 = formatTime12h('2026-12-18T10:20:00.000Z');

    assert.equal(lines.length, 3);
    assert.equal(lines[0], CSV_COLUMNS.join(','));
    assert.equal(lines[1], `781234567890,J&T Express,refund,Refund Bin A,SKU-BAG-01,QR_CODE,${date2},${time2},duplicate`);
    assert.equal(lines[2], `SPEPH061234567890,SPX/Shopee,normal,,,CODE-128,${date1},${time1},verified`);
  });
});

describe('evaluateScanConsensus', () => {
  it('requires 2 consecutive frames for checksummed exact matches', () => {
    const first = evaluateScanConsensus(null, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-128',
      now: 1000,
    });
    assert.equal(first.confirmed, false);
    assert.equal(first.count, 1);

    const second = evaluateScanConsensus(first.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-128',
      now: 1050,
    });
    assert.equal(second.confirmed, true);
    assert.equal(second.count, 2);
  });

  it('suppresses single-frame hallucination 2136813176L and confirms real PH262136923176L', () => {
    const hallucination = evaluateScanConsensus(null, {
      kind: 'fallback',
      normalizedCode: '2136813176L',
      codeType: 'code-128',
      now: 1000,
    });
    assert.equal(hallucination.confirmed, false);

    const real1 = evaluateScanConsensus(hallucination.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-128',
      now: 1060,
    });
    assert.equal(real1.confirmed, false);
    assert.equal(real1.count, 1);

    const real2 = evaluateScanConsensus(real1.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-128',
      now: 1110,
    });
    assert.equal(real2.confirmed, true);
    assert.equal(real2.count, 2);
  });

  it('blocks code-39 from fallback and requires 4 frames spanning >=150ms for exact code-39', () => {
    assert.equal(isFallbackSymbologyAllowed('code-39'), false);
    assert.equal(isFallbackSymbologyAllowed('unknown'), false);
    assert.equal(isFallbackSymbologyAllowed('code-128'), true);
    assert.equal(isFallbackSymbologyAllowed('qr'), true);

    const fallbackBlocked = evaluateScanConsensus(null, {
      kind: 'fallback',
      normalizedCode: '2612204PNYXKJB',
      codeType: 'code-39',
      now: 1000,
    });
    assert.equal(fallbackBlocked.confirmed, false);
    assert.equal(fallbackBlocked.nextState, null);

    let state = evaluateScanConsensus(null, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-39',
      now: 1000,
    });
    assert.equal(state.confirmed, false);
    state = evaluateScanConsensus(state.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-39',
      now: 1040,
    });
    state = evaluateScanConsensus(state.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-39',
      now: 1080,
    });
    // 4th frame arrives too quickly (<150ms span)
    state = evaluateScanConsensus(state.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-39',
      now: 1120,
    });
    assert.equal(state.confirmed, false);

    // 5th frame meets >=4 frames and >=150ms span
    state = evaluateScanConsensus(state.nextState, {
      kind: 'exact',
      normalizedCode: 'PH262136923176L',
      codeType: 'code-39',
      now: 1160,
    });
    assert.equal(state.confirmed, true);
  });

  it('requires 4 frames spanning >=180ms for checksummed fallback codes', () => {
    let state = evaluateScanConsensus(null, {
      kind: 'fallback',
      normalizedCode: '2612204PNYXKJB',
      codeType: 'code-128',
      now: 2000,
    });
    state = evaluateScanConsensus(state.nextState, {
      kind: 'fallback',
      normalizedCode: '2612204PNYXKJB',
      codeType: 'code-128',
      now: 2050,
    });
    state = evaluateScanConsensus(state.nextState, {
      kind: 'fallback',
      normalizedCode: '2612204PNYXKJB',
      codeType: 'code-128',
      now: 2100,
    });
    assert.equal(state.confirmed, false);

    // 4th frame before 180ms span
    state = evaluateScanConsensus(state.nextState, {
      kind: 'fallback',
      normalizedCode: '2612204PNYXKJB',
      codeType: 'code-128',
      now: 2150,
    });
    assert.equal(state.confirmed, false);

    // Meets >=4 frames and >=180ms span
    state = evaluateScanConsensus(state.nextState, {
      kind: 'fallback',
      normalizedCode: '2612204PNYXKJB',
      codeType: 'code-128',
      now: 2190,
    });
    assert.equal(state.confirmed, true);
  });

  it('requires 2 consecutive frames for wrong_courier warnings and resets after stale gaps', () => {
    const w1 = evaluateScanConsensus(null, {
      kind: 'wrong_courier',
      normalizedCode: 'SPEPH061234567890',
      codeType: 'code-128',
      now: 3000,
    });
    assert.equal(w1.confirmed, false);

    // Stale gap (>650ms) resets counter back to 1
    const wStale = evaluateScanConsensus(w1.nextState, {
      kind: 'wrong_courier',
      normalizedCode: 'SPEPH061234567890',
      codeType: 'code-128',
      now: 3700,
    });
    assert.equal(wStale.confirmed, false);
    assert.equal(wStale.count, 1);

    const w2 = evaluateScanConsensus(wStale.nextState, {
      kind: 'wrong_courier',
      normalizedCode: 'SPEPH061234567890',
      codeType: 'code-128',
      now: 3760,
    });
    assert.equal(w2.confirmed, true);
  });
});

describe('evaluateCodeInReticle', () => {
  it('accepts centered barcode and rejects top/bottom edge barcodes on Android portrait', () => {
    const previewSize = { width: 393, height: 852 };
    const scannerFrame = { width: 640, height: 480 }; // raw landscape buffer
    const reticleRect = { x: 64, y: 260, width: 265, height: 199 };

    // Upright coords (480x640): center (240, 290) maps near screen center inside reticle
    const centered = evaluateCodeInReticle({
      codeFrame: { x: 180, y: 270, width: 120, height: 40 },
      scannerFrame,
      previewSize,
      reticleRect,
      isAndroid: true,
      marginPx: 36,
    });
    assert.equal(centered.bypassed, false);
    assert.equal(centered.inside, true);

    // Near top edge (y=20..60) -> outside reticle
    const topEdge = evaluateCodeInReticle({
      codeFrame: { x: 180, y: 20, width: 120, height: 40 },
      scannerFrame,
      previewSize,
      reticleRect,
      isAndroid: true,
      marginPx: 36,
    });
    assert.equal(topEdge.bypassed, false);
    assert.equal(topEdge.inside, false);

    // Near bottom edge (y=580..620) -> outside reticle
    const bottomEdge = evaluateCodeInReticle({
      codeFrame: { x: 180, y: 580, width: 120, height: 40 },
      scannerFrame,
      previewSize,
      reticleRect,
      isAndroid: true,
      marginPx: 36,
    });
    assert.equal(bottomEdge.bypassed, false);
    assert.equal(bottomEdge.inside, false);
  });

  it('fails open when codeFrame, reticleRect, or coordinates are missing/out-of-range', () => {
    const missingFrame = evaluateCodeInReticle({
      codeFrame: null,
      scannerFrame: { width: 640, height: 480 },
      previewSize: { width: 393, height: 852 },
      reticleRect: { x: 64, y: 260, width: 265, height: 199 },
      isAndroid: true,
    });
    assert.equal(missingFrame.inside, true);
    assert.equal(missingFrame.bypassed, true);

    const missingReticle = evaluateCodeInReticle({
      codeFrame: { x: 10, y: 10, width: 80, height: 30 },
      scannerFrame: { width: 640, height: 480 },
      previewSize: { width: 393, height: 852 },
      reticleRect: null,
      isAndroid: true,
    });
    assert.equal(missingReticle.inside, true);
    assert.equal(missingReticle.bypassed, true);

    const outOfRange = evaluateCodeInReticle({
      codeFrame: { x: 900, y: 1000, width: 100, height: 40 },
      scannerFrame: { width: 640, height: 480 },
      previewSize: { width: 393, height: 852 },
      reticleRect: { x: 64, y: 260, width: 265, height: 199 },
      isAndroid: true,
    });
    assert.equal(outOfRange.inside, true);
    assert.equal(outOfRange.bypassed, true);
  });
});

