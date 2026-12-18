'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import {
  CourierCode,
  formatBytes,
  formatShortDateTime,
  ParcelRecord,
} from '@scantrack/shared';
import { downloadParcelsCsv } from '@/lib/csvExport';

interface ParcelTableProps {
  parcels: ParcelRecord[];
  onViewImage: (parcel: ParcelRecord) => void;
}

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', 'UPS', 'FedEx', 'DHL', 'USPS', 'Other'];

/**
 * Admin Parcel Table — strictly follows "dont display the image in ui just add a icon when click it view the image".
 * Every parcel row displays a clickable Image Icon button that triggers the full-screen modal viewer.
 */
export function ParcelTable({ parcels, onViewImage }: ParcelTableProps) {
  const [search, setSearch] = useState('');
  const [courier, setCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'duplicate'>('all');

  const filtered = useMemo(() => {
    return parcels.filter((p) => {
      if (courier !== 'ALL' && p.courier !== courier) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.trackingNumber.toLowerCase().includes(q) ||
          p.batchCode.toLowerCase().includes(q) ||
          p.staffName.toLowerCase().includes(q) ||
          p.courier.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [parcels, courier, statusFilter, search]);

  return (
    <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-light-outline-variant flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_COURIERS.map((c) => {
            const active = courier === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCourier(c)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
                }`}
              >
                {c === 'ALL' ? `All (${parcels.length})` : c}
              </button>
            );
          })}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'verified' | 'duplicate')}
            className="px-3 py-1.5 rounded-full text-xs font-semibold bg-light-surface-container-low text-light-on-surface border border-light-outline-variant"
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="verified">Verified only</option>
            <option value="duplicate">Duplicates only</option>
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking, batch, staff..."
              className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-md pl-9 pr-3 py-1.5 text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-emerald"
            />
          </div>

          <button
            type="button"
            onClick={() => downloadParcelsCsv(filtered, `scantrack_${courier.toLowerCase()}`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:opacity-95 shrink-0"
          >
            <Download className="w-4 h-4" />
            Export CSV ({filtered.length})
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-xs font-semibold text-light-on-surface-variant">
              <th className="py-3 px-4 w-16 text-center">Photo</th>
              <th className="py-3 px-4">Tracking Number</th>
              <th className="py-3 px-4">Courier</th>
              <th className="py-3 px-4">Batch</th>
              <th className="py-3 px-4">Staff</th>
              <th className="py-3 px-4">Scanned At</th>
              <th className="py-3 px-4">Organized Path</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant text-sm">
            {filtered.map((parcel) => (
              <tr
                key={parcel.id}
                className="hover:bg-light-surface-container-low/60 transition-colors"
              >
                {/* Clickable Image Icon ONLY — never renders thumbnail inline */}
                <td className="py-3 px-4 text-center">
                  <button
                    type="button"
                    onClick={() => onViewImage(parcel)}
                    title={`View label image (${parcel.imageFilename})`}
                    aria-label={`View parcel label image for ${parcel.trackingNumber}`}
                    className="w-9 h-9 rounded-md bg-emerald-tint border border-emerald/30 text-on-emerald-tint inline-flex items-center justify-center hover:bg-emerald hover:text-on-emerald transition-colors"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                </td>
                <td className="py-3 px-4 font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                  {parcel.trackingNumber}
                  <div className="text-[11px] font-sans font-normal text-light-on-surface-variant">
                    {parcel.barcodeFormat}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <span className="font-semibold text-light-on-surface">{parcel.courier}</span>
                  {parcel.serviceLevel ? (
                    <div className="text-xs text-light-on-surface-variant">
                      {parcel.serviceLevel}
                    </div>
                  ) : null}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {parcel.batchCode}
                </td>
                <td className="py-3 px-4 text-xs text-light-on-surface">
                  {parcel.staffName}
                  <div className="font-mono text-[11px] text-light-on-surface-variant">
                    {parcel.staffCode}
                  </div>
                </td>
                <td className="py-3 px-4 text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                  {formatShortDateTime(parcel.scannedAt)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant max-w-[240px] truncate">
                  {parcel.remoteImagePath ?? parcel.imageFilename}
                  <div className="font-sans text-[11px] text-light-outline">
                    {formatBytes(parcel.imageSizeBytes)}
                  </div>
                </td>
                <td className="py-3 px-4">
                  {parcel.status === 'duplicate' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-duplicate-tint text-on-duplicate-tint text-xs font-semibold">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Duplicate
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-tint text-on-emerald-tint text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  )}
                </td>
              </tr>
            ))}

            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-sm text-light-on-surface-variant">
                  No parcel records match your filter criteria.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
