import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrganizedImagePath,
  CSV_COLUMNS,
  detectCourierFromTracking,
  formatBytes,
  formatDateFolder,
  generateParcelsCsv,
  mapParcelsToCsvRows,
  sanitizeFilenameSegment,
  type ParcelRecord,
} from '../src';

describe('detectCourierFromTracking', () => {
  it('detects UPS tracking numbers', () => {
    assert.deepEqual(detectCourierFromTracking('1Z999AA10123456784'), {
      courier: 'UPS',
      serviceLevel: 'UPS Ground',
    });
    assert.deepEqual(detectCourierFromTracking('t1234567890'), {
      courier: 'UPS',
      serviceLevel: 'UPS Ground',
    });
  });

  it('detects USPS tracking numbers', () => {
    assert.deepEqual(detectCourierFromTracking('94001118992238471902'), {
      courier: 'USPS',
      serviceLevel: 'USPS Priority',
    });
    assert.deepEqual(detectCourierFromTracking('EA123456789US'), {
      courier: 'USPS',
      serviceLevel: 'USPS Priority',
    });
  });

  it('detects DHL tracking numbers', () => {
    assert.deepEqual(detectCourierFromTracking('JD0146000087421902'), {
      courier: 'DHL',
      serviceLevel: 'DHL Express',
    });
    assert.deepEqual(detectCourierFromTracking('1234567890'), {
      courier: 'DHL',
      serviceLevel: 'DHL Express',
    });
  });

  it('detects FedEx tracking numbers', () => {
    assert.deepEqual(detectCourierFromTracking('794698712345'), {
      courier: 'FedEx',
      serviceLevel: 'FedEx Priority',
    });
    assert.deepEqual(detectCourierFromTracking('123456789012345'), {
      courier: 'FedEx',
      serviceLevel: 'FedEx Priority',
    });
    assert.deepEqual(detectCourierFromTracking('96120190000000000001'), {
      courier: 'FedEx',
      serviceLevel: 'FedEx Priority',
    });
  });

  it('falls back to Other for unrecognized tracking numbers', () => {
    assert.deepEqual(detectCourierFromTracking('CUSTOM-99'), {
      courier: 'Other',
      serviceLevel: 'Standard Parcel',
    });
  });
});

describe('path and formatting helpers', () => {
  it('sanitizes filename segments', () => {
    assert.equal(sanitizeFilenameSegment('  1Z/999:AA*1  '), '1Z_999_AA_1');
    assert.equal(sanitizeFilenameSegment('ABC-123_xyz'), 'ABC-123_xyz');
  });

  it('formats date folders as YYYY-MM-DD', () => {
    const iso = '2026-03-07T12:00:00.000Z';
    const d = new Date(iso);
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    assert.equal(formatDateFolder(iso), expected);
  });

  it('builds organized image paths', () => {
    const iso = '2026-12-18T12:00:00.000Z';
    const expectedDate = formatDateFolder(iso);
    const result = buildOrganizedImagePath('1Z/999 AA', 'UPS', iso);
    assert.deepEqual(result, {
      folderPath: `${expectedDate}/UPS`,
      filename: '1Z_999_AA.jpg',
      fullRelativePath: `${expectedDate}/UPS/1Z_999_AA.jpg`,
    });
  });

  it('formats byte sizes', () => {
    assert.equal(formatBytes(0), '0 KB');
    assert.equal(formatBytes(-50), '0 KB');
    assert.equal(formatBytes(200), '1 KB');
    assert.equal(formatBytes(2048), '2 KB');
    assert.equal(formatBytes(1024 * 1024 * 1.5), '1.5 MB');
  });
});

describe('CSV export helpers', () => {
  const sampleParcels: ParcelRecord[] = [
    {
      id: 'pcl-1',
      trackingNumber: '1Z999AA10123456784',
      courier: 'UPS',
      serviceLevel: 'UPS Ground',
      barcodeFormat: 'CODE-128',
      status: 'verified',
      batchId: 'batch-1',
      batchCode: '#B-402',
      staffId: 'uuid-1',
      staffName: 'M. Vance',
      staffCode: 'WH-4082',
      scannedAt: '2026-12-18T10:15:00.000Z',
      localImageUri: null,
      remoteImagePath: '2026-12-18/UPS/1Z999AA10123456784.jpg',
      remoteImageUrl: null,
      imageFilename: '1Z999AA10123456784.jpg',
      imageSizeBytes: 335872,
      imageWidth: 1600,
      imageHeight: 1200,
      syncStatus: 'synced',
    },
    {
      id: 'pcl-2',
      trackingNumber: '794698712345',
      courier: 'FedEx',
      serviceLevel: 'FedEx Priority',
      barcodeFormat: 'QR_CODE',
      status: 'duplicate',
      batchId: 'batch-1',
      batchCode: '#B-402',
      staffId: 'uuid-1',
      staffName: 'A. Chen',
      staffCode: 'WH-1009',
      scannedAt: '2026-12-18T10:20:00.000Z',
      localImageUri: null,
      remoteImagePath: null,
      remoteImageUrl: null,
      imageFilename: '794698712345.jpg',
      imageSizeBytes: 301056,
      imageWidth: 1600,
      imageHeight: 1200,
      syncStatus: 'pending',
    },
  ];

  it('maps parcels to CSV rows using remoteImagePath fallback to imageFilename', () => {
    const rows = mapParcelsToCsvRows(sampleParcels);
    assert.deepEqual(rows, [
      {
        tracking_number: '1Z999AA10123456784',
        courier: 'UPS',
        timestamp: '2026-12-18T10:15:00.000Z',
        staff: 'M. Vance (WH-4082)',
        status: 'verified',
        batch_id: '#B-402',
        barcode_format: 'CODE-128',
        image_filename: '2026-12-18/UPS/1Z999AA10123456784.jpg',
      },
      {
        tracking_number: '794698712345',
        courier: 'FedEx',
        timestamp: '2026-12-18T10:20:00.000Z',
        staff: 'A. Chen (WH-1009)',
        status: 'duplicate',
        batch_id: '#B-402',
        barcode_format: 'QR_CODE',
        image_filename: '794698712345.jpg',
      },
    ]);
  });

  it('generates CSV with expected header columns and CRLF line endings', () => {
    const csv = generateParcelsCsv(sampleParcels);
    const lines = csv.split('\r\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[0], CSV_COLUMNS.join(','));
    assert.equal(
      lines[1],
      '1Z999AA10123456784,UPS,2026-12-18T10:15:00.000Z,M. Vance (WH-4082),verified,#B-402,CODE-128,2026-12-18/UPS/1Z999AA10123456784.jpg'
    );
    assert.equal(
      lines[2],
      '794698712345,FedEx,2026-12-18T10:20:00.000Z,A. Chen (WH-1009),duplicate,#B-402,QR_CODE,794698712345.jpg'
    );
  });
});
