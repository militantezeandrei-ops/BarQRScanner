'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import {
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  formatDateFolder,
  formatDateHeading,
  formatDateTime,
  groupParcelsByDate,
  ParcelListType,
  ParcelRecord,
} from '@scantrack/shared';
import { downloadParcelsCsv } from '@/lib/csvExport';

interface ParcelTableProps {
  parcels: ParcelRecord[];
  onViewImage: (parcel: ParcelRecord) => void;
}

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', ...COURIERS];

export function ParcelTable({ parcels, onViewImage }: ParcelTableProps) {
  const [listType, setListType] = useState<ParcelListType>('normal');
  const [search, setSearch] = useState('');
  const [courier, setCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'duplicate'>('all');
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const normalCount = useMemo(
    () => parcels.filter((p) => (p.listType ?? 'normal') === 'normal').length,
    [parcels]
  );
  const refundCount = useMemo(
    () => parcels.filter((p) => p.listType === 'refund').length,
    [parcels]
  );

  const listParcels = useMemo(
    () => parcels.filter((p) => (p.listType ?? 'normal') === listType),
    [parcels, listType]
  );

  const availableFolders = useMemo(() => {
    const names = new Set<string>();
    for (const p of listParcels) {
      if (p.folderName) names.add(p.folderName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [listParcels]);

  useEffect(() => {
    if (selectedFolder !== 'ALL' && !availableFolders.includes(selectedFolder)) {
      setSelectedFolder('ALL');
    }
  }, [availableFolders, selectedFolder]);

  const availableDates = useMemo(() => {
    const dates = new Set<string>();
    for (const p of listParcels) {
      dates.add(formatDateFolder(p.scannedAt));
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [listParcels]);

  useEffect(() => {
    if (selectedDate !== 'ALL' && !availableDates.includes(selectedDate)) {
      setSelectedDate('ALL');
    }
  }, [availableDates, selectedDate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listParcels.filter((p) => {
      if (courier !== 'ALL' && p.courier !== courier) return false;
      if (selectedFolder !== 'ALL' && (p.folderName ?? '') !== selectedFolder) return false;
      if (selectedDate !== 'ALL' && formatDateFolder(p.scannedAt) !== selectedDate) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        return (
          p.trackingNumber.toLowerCase().includes(q) ||
          p.courier.toLowerCase().includes(q) ||
          p.barcodeFormat.toLowerCase().includes(q) ||
          (p.folderName ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [listParcels, courier, selectedFolder, selectedDate, statusFilter, search]);

  const dateGroups = useMemo(() => groupParcelsByDate(filtered), [filtered]);

  const handleCopyCourierCodes = async () => {
    if (courier === 'ALL' || filtered.length === 0) return;
    const text = filtered.map((p) => p.trackingNumber).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  };

  return (
    <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-light-outline-variant flex flex-col gap-3">
        {/* Top List Switcher: Scans vs Refund/Cancel */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={() => setListType('normal')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                listType === 'normal'
                  ? 'bg-emerald text-on-emerald'
                  : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
              }`}
            >
              Scans ({normalCount})
            </button>
            <button
              type="button"
              onClick={() => setListType('refund')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                listType === 'refund'
                  ? 'bg-duplicate text-white'
                  : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
              }`}
            >
              Refund/Cancel ({refundCount})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {courier !== 'ALL' ? (
              <button
                type="button"
                onClick={handleCopyCourierCodes}
                disabled={filtered.length === 0}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors shrink-0 ${
                  filtered.length === 0
                    ? 'bg-light-surface-container text-light-on-surface-variant cursor-not-allowed'
                    : copied
                    ? 'bg-emerald text-on-emerald'
                    : 'bg-light-secondary text-light-on-secondary hover:opacity-90'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : `Copy (${filtered.length})`}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() =>
                downloadParcelsCsv(
                  filtered,
                  `scantrack_${listType}_${
                    selectedDate === 'ALL'
                      ? courier.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()
                      : selectedDate
                  }`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:opacity-95 shrink-0"
            >
              <Download className="w-4 h-4" />
              Export CSV ({filtered.length})
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {FILTER_COURIERS.map((c) => {
              const active = courier === c;
              if (c === 'ALL') {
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
                    All ({listParcels.length})
                  </button>
                );
              }
              const brand = COURIER_COLORS[c];
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCourier(c)}
                  style={{
                    backgroundColor: active ? brand.bg : brand.tintBg,
                    borderColor: active ? brand.bg : brand.tintBorder,
                    color: active ? brand.text : brand.tintText,
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-opacity hover:opacity-90"
                >
                  {!active ? (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: brand.bg }}
                    />
                  ) : null}
                  {c}
                </button>
              );
            })}

            {availableFolders.length > 0 ? (
              <select
                value={selectedFolder}
                onChange={(e) => setSelectedFolder(e.target.value)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-light-surface-container-low text-light-on-surface border border-light-outline-variant"
                aria-label="Filter by folder"
              >
                <option value="ALL">All folders</option>
                {availableFolders.map((folderName) => (
                  <option key={folderName} value={folderName}>
                    {folderName}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 rounded-full text-xs font-mono font-semibold bg-light-surface-container-low text-light-on-surface border border-light-outline-variant"
              aria-label="Filter by scan date"
            >
              <option value="ALL">All dates</option>
              {availableDates.map((dateKey) => (
                <option key={dateKey} value={dateKey}>
                  {dateKey}
                </option>
              ))}
            </select>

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

          <div className="relative flex-1 md:max-w-xs">
            <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking code..."
              className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-md pl-9 pr-3 py-1.5 text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-emerald"
            />
          </div>
        </div>
      </div>

      {/* Simplified Date-Grouped Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-xs font-semibold text-light-on-surface-variant">
              <th className="py-2.5 px-4 w-16 text-center">Photo</th>
              <th className="py-2.5 px-4">Code</th>
              <th className="py-2.5 px-4">Courier</th>
              <th className="py-2.5 px-4">Date &amp; Time</th>
              <th className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant text-sm">
            {dateGroups.map((group) => (
              <React.Fragment key={group.date}>
                <tr
                  className={
                    listType === 'refund' ? 'bg-duplicate-tint/70' : 'bg-light-surface-container/70'
                  }
                >
                  <td colSpan={5} className="py-2 px-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-light-primary" />
                        <span className="font-semibold text-xs text-light-on-surface">
                          {listType === 'refund'
                            ? `Refund/Cancel · ${formatDateHeading(group.date)}`
                            : formatDateHeading(group.date)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold ${
                            listType === 'refund'
                              ? 'bg-duplicate text-white'
                              : 'bg-emerald-tint text-on-emerald-tint'
                          }`}
                        >
                          {group.parcels.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          downloadParcelsCsv(group.parcels, `scantrack_${listType}_${group.date}`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-[11px] font-semibold text-light-on-surface hover:bg-light-surface-container-low transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export Day CSV
                      </button>
                    </div>
                  </td>
                </tr>

                {group.parcels.map((parcel) => (
                  <tr
                    key={parcel.id}
                    className="hover:bg-light-surface-container-low/60 transition-colors"
                  >
                    <td className="py-2 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => onViewImage(parcel)}
                        title={`View code details (${parcel.trackingNumber})`}
                        aria-label={`View details for ${parcel.trackingNumber}`}
                        className="w-8 h-8 rounded-md bg-emerald-tint border border-emerald/30 text-on-emerald-tint inline-flex items-center justify-center hover:bg-emerald hover:text-on-emerald transition-colors"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                    </td>
                    <td className="py-2 px-4 font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{parcel.trackingNumber}</span>
                        {parcel.folderName ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-light-surface-container text-[10px] font-sans font-semibold text-light-on-surface-variant border border-light-outline-variant">
                            {parcel.folderName}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-2 px-4">
                      {(() => {
                        const brand = COURIER_COLORS[parcel.courier];
                        return (
                          <span
                            style={{
                              backgroundColor: brand.tintBg,
                              borderColor: brand.tintBorder,
                              color: brand.tintText,
                            }}
                            className="inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold"
                          >
                            {parcel.courier}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-2 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {formatDateTime(parcel.scannedAt)}
                    </td>
                    <td className="py-2 px-4">
                      {parcel.status === 'duplicate' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-duplicate-tint text-on-duplicate-tint text-xs font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Duplicate
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-tint text-on-emerald-tint text-xs font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </React.Fragment>
            ))}

            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-sm text-light-on-surface-variant">
                  {listType === 'refund' ? 'No refund/cancel scans yet.' : 'No scans yet.'}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
