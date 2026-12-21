'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  FolderRecord,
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
  folders: FolderRecord[];
  onViewImage: (parcel: ParcelRecord) => void;
  onCreateFolder: (name: string, listType: ParcelListType) => FolderRecord | null;
  onUpdateSku: (parcelId: string, sku: string | null) => Promise<void>;
  onAssignFolder: (
    parcelId: string,
    folderId: string | null,
    folderName: string | null
  ) => Promise<void>;
  onDeleteParcels: (ids: string[]) => Promise<void>;
}

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', ...COURIERS];
const LONG_PRESS_MS = 450;

export function ParcelTable({
  parcels,
  folders,
  onViewImage,
  onCreateFolder,
  onUpdateSku,
  onAssignFolder,
  onDeleteParcels,
}: ParcelTableProps) {
  const [listType, setListType] = useState<ParcelListType>('normal');
  const [search, setSearch] = useState('');
  const [courier, setCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'duplicate'>('all');
  const [copied, setCopied] = useState(false);

  // Expandable row & inline SKU editor state
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [skuDrafts, setSkuDrafts] = useState<Record<string, string>>({});
  const [savingSkuId, setSavingSkuId] = useState<string | null>(null);

  // Hold-to-select & bulk action state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);

  // Popups
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [organizeTarget, setOrganizeTarget] = useState<ParcelRecord | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateFolderOpen(false);
        setOrganizeTarget(null);
        setConfirmDeleteIds(null);
        if (selectionMode) {
          setSelectionMode(false);
          setSelectedIds(new Set());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectionMode]);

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

  // Merge user-created folders for this list with any folder names present on synced parcels
  const availableFolders = useMemo(() => {
    const byName = new Map<string, { id: string; name: string; count: number }>();
    for (const f of folders) {
      if (f.listType !== listType) continue;
      byName.set(f.name.toLowerCase(), { id: f.id, name: f.name, count: 0 });
    }
    for (const p of listParcels) {
      if (!p.folderName) continue;
      const key = p.folderName.toLowerCase();
      const existing = byName.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        byName.set(key, {
          id: p.folderId ?? `synced-${key}`,
          name: p.folderName,
          count: 1,
        });
      }
    }
    return Array.from(byName.values());
  }, [folders, listParcels, listType]);

  useEffect(() => {
    if (
      selectedFolder !== 'ALL' &&
      !availableFolders.some((f) => f.name === selectedFolder)
    ) {
      setSelectedFolder('ALL');
    }
  }, [availableFolders, selectedFolder]);

  const folderScopedParcels = useMemo(() => {
    if (selectedFolder === 'ALL') return listParcels;
    return listParcels.filter((p) => (p.folderName ?? '') === selectedFolder);
  }, [listParcels, selectedFolder]);

  const availableDates = useMemo(() => {
    const dates = new Set<string>();
    for (const p of folderScopedParcels) {
      dates.add(formatDateFolder(p.scannedAt));
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [folderScopedParcels]);

  useEffect(() => {
    if (selectedDate !== 'ALL' && !availableDates.includes(selectedDate)) {
      setSelectedDate('ALL');
    }
  }, [availableDates, selectedDate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return folderScopedParcels.filter((p) => {
      if (courier !== 'ALL' && p.courier !== courier) return false;
      if (selectedDate !== 'ALL' && formatDateFolder(p.scannedAt) !== selectedDate) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        return (
          p.trackingNumber.toLowerCase().includes(q) ||
          p.courier.toLowerCase().includes(q) ||
          p.barcodeFormat.toLowerCase().includes(q) ||
          (p.folderName ?? '').toLowerCase().includes(q) ||
          (p.sku ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [folderScopedParcels, courier, selectedDate, statusFilter, search]);

  const dateGroups = useMemo(() => groupParcelsByDate(filtered), [filtered]);

  // Clear selection/expanded when switching list or folder
  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setExpandedIds(new Set());
  }, [listType, selectedFolder]);

  // Keep selectedIds valid for current filtered list
  useEffect(() => {
    if (!selectionMode) return;
    const valid = new Set(filtered.map((p) => p.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
      }
      if (next.size === 0) setSelectionMode(false);
      return next.size === prev.size ? prev : next;
    });
  }, [filtered, selectionMode]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const handleRowPointerDown = useCallback(
    (parcelId: string, e: React.PointerEvent<HTMLTableRowElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, a, label')) return;
      longPressedRef.current = false;
      clearHoldTimer();
      holdTimerRef.current = setTimeout(() => {
        longPressedRef.current = true;
        setExpandedIds(new Set());
        setSelectionMode(true);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.add(parcelId);
          return next;
        });
      }, LONG_PRESS_MS);
    },
    [clearHoldTimer]
  );

  const handleRowClick = useCallback(
    (parcel: ParcelRecord) => {
      if (longPressedRef.current) {
        longPressedRef.current = false;
        return;
      }
      if (selectionMode) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(parcel.id)) {
            next.delete(parcel.id);
          } else {
            next.add(parcel.id);
          }
          if (next.size === 0) setSelectionMode(false);
          return next;
        });
        return;
      }
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(parcel.id)) {
          next.delete(parcel.id);
        } else {
          next.add(parcel.id);
          setSkuDrafts((drafts) => ({
            ...drafts,
            [parcel.id]: drafts[parcel.id] ?? parcel.sku ?? '',
          }));
        }
        return next;
      });
    },
    [selectionMode]
  );

  const handleToggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((p) => p.id)));
    }
  };

  const handleCopyText = async (text: string) => {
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

  const handleCopySelected = async () => {
    const chosen = filtered.filter((p) => selectedIds.has(p.id));
    if (chosen.length === 0) return;
    await handleCopyText(chosen.map((p) => p.trackingNumber).join('\n'));
  };

  const handleSaveSku = async (parcel: ParcelRecord) => {
    const draft = skuDrafts[parcel.id] ?? '';
    setSavingSkuId(parcel.id);
    try {
      await onUpdateSku(parcel.id, draft);
    } finally {
      setSavingSkuId(null);
    }
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created = onCreateFolder(newFolderName, listType);
    if (created) {
      setSelectedFolder(created.name);
      setNewFolderName('');
      setCreateFolderOpen(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteIds || confirmDeleteIds.length === 0) return;
    const ids = confirmDeleteIds;
    setConfirmDeleteIds(null);
    await onDeleteParcels(ids);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setExpandedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const isRefundList = listType === 'refund';

  return (
    <div className="flex flex-col gap-3">
      {/* Sticky Top Folder Navigation (visible while scrolling, placed before items) */}
      <div className="sticky top-[74px] z-30 bg-light-surface-container-lowest/95 backdrop-blur-md border border-light-outline-variant rounded-lg shadow-sm px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 transition-all">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedFolder('ALL')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all duration-150 ${
              selectedFolder === 'ALL'
                ? 'bg-light-secondary text-light-on-secondary shadow-sm'
                : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
            }`}
          >
            All ({listParcels.length})
          </button>

          {availableFolders.map((folder) => {
            const active = selectedFolder === folder.name;
            return (
              <button
                key={folder.name}
                type="button"
                onClick={() => setSelectedFolder(folder.name)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 transition-all duration-150 ${
                  active
                    ? isRefundList
                      ? 'bg-duplicate text-white border-duplicate shadow-sm'
                      : 'bg-emerald text-on-emerald border-emerald shadow-sm'
                    : isRefundList
                    ? 'bg-duplicate-tint text-on-duplicate-tint border-duplicate/30 hover:opacity-90'
                    : 'bg-emerald-tint text-on-emerald-tint border-emerald/30 hover:opacity-90'
                }`}
              >
                {active ? (
                  <FolderOpen className="w-3.5 h-3.5" />
                ) : (
                  <Folder className="w-3.5 h-3.5" />
                )}
                {folder.name}
                {folder.count > 0 ? (
                  <span className="font-mono text-[11px] opacity-85">{folder.count}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setListType('normal')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 ${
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
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 ${
              listType === 'refund'
                ? 'bg-duplicate text-white'
                : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
            }`}
          >
            Refund/Cancel ({refundCount})
          </button>
        </div>
      </div>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-light-outline-variant flex flex-col gap-3">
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
                      All ({folderScopedParcels.length})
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

            <div className="flex items-center gap-2">
              {courier !== 'ALL' || selectedFolder !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => void handleCopyText(filtered.map((p) => p.trackingNumber).join('\n'))}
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

          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:max-w-sm">
              <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tracking code, SKU, or folder..."
                className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-md pl-9 pr-3 py-1.5 text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-emerald"
              />
            </div>
            <span className="text-[11px] text-light-on-surface-variant hidden sm:inline">
              Hold any row to select · Click row to expand
            </span>
          </div>
        </div>

        {/* Bulk Action Bar (shown when Hold-to-Select activates Selection Mode) */}
        {selectionMode ? (
          <div className="px-4 py-2.5 bg-dark-surface text-dark-on-surface flex flex-wrap items-center justify-between gap-2 border-b border-dark-outline-variant transition-all duration-200">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode(false);
                  setSelectedIds(new Set());
                }}
                aria-label="Cancel selection"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold">
                {selectedIds.size} selected
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
              >
                {selectedIds.size === filtered.length && filtered.length > 0
                  ? 'Clear all'
                  : 'Select all'}
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => void handleCopySelected()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => setConfirmDeleteIds(Array.from(selectedIds))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-duplicate hover:opacity-90 disabled:opacity-40 text-white text-xs font-semibold transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete ({selectedIds.size})
              </button>
            </div>
          </div>
        ) : null}

        {/* Table with SKU & Expandable Rows */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-xs font-semibold text-light-on-surface-variant">
                <th className="py-2.5 px-3 w-12 text-center">
                  {selectionMode ? '✓' : 'View'}
                </th>
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">SKU</th>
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
                      listType === 'refund'
                        ? 'bg-duplicate-tint/70'
                        : 'bg-light-surface-container/70'
                    }
                  >
                    <td colSpan={6} className="py-2 px-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-light-primary" />
                          <span className="font-semibold text-xs text-light-on-surface">
                            {selectedFolder !== 'ALL'
                              ? `📁 ${selectedFolder} · ${formatDateHeading(group.date)}`
                              : listType === 'refund'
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

                  {group.parcels.map((parcel) => {
                    const isSelected = selectedIds.has(parcel.id);
                    const isExpanded = expandedIds.has(parcel.id) && !selectionMode;
                    const brand = COURIER_COLORS[parcel.courier];
                    const skuDraft = skuDrafts[parcel.id] ?? parcel.sku ?? '';
                    const isSavingSku = savingSkuId === parcel.id;

                    return (
                      <React.Fragment key={parcel.id}>
                        <tr
                          onPointerDown={(e) => handleRowPointerDown(parcel.id, e)}
                          onPointerUp={clearHoldTimer}
                          onPointerLeave={clearHoldTimer}
                          onPointerCancel={clearHoldTimer}
                          onClick={() => handleRowClick(parcel)}
                          className={`cursor-pointer select-none transition-colors ${
                            isSelected
                              ? 'bg-emerald-tint/60'
                              : isExpanded
                              ? 'bg-light-surface-container-low'
                              : 'hover:bg-light-surface-container-low/60'
                          }`}
                        >
                          <td className="py-2 px-3 text-center">
                            {selectionMode ? (
                              isSelected ? (
                                <CheckSquare className="w-4 h-4 text-on-emerald-tint mx-auto" />
                              ) : (
                                <Square className="w-4 h-4 text-light-on-surface-variant mx-auto" />
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewImage(parcel);
                                }}
                                title={`View code details (${parcel.trackingNumber})`}
                                aria-label={`View details for ${parcel.trackingNumber}`}
                                className="w-8 h-8 rounded-md bg-emerald-tint border border-emerald/30 text-on-emerald-tint inline-flex items-center justify-center hover:bg-emerald hover:text-on-emerald transition-colors"
                              >
                                <ImageIcon className="w-4 h-4" />
                              </button>
                            )}
                          </td>

                          <td className="py-2 px-4 font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-light-on-surface-variant shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-light-on-surface-variant shrink-0" />
                              )}
                              <span>{parcel.trackingNumber}</span>
                              {parcel.folderName ? (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-light-surface-container text-[10px] font-sans font-semibold text-light-on-surface-variant border border-light-outline-variant">
                                  {parcel.folderName}
                                </span>
                              ) : null}
                            </div>
                          </td>

                          <td className="py-2 px-4 font-mono text-xs text-light-on-surface">
                            {parcel.sku ? (
                              <span className="px-2 py-0.5 rounded bg-light-surface-container border border-light-outline-variant text-[11px] font-semibold">
                                {parcel.sku}
                              </span>
                            ) : (
                              <span className="text-light-on-surface-variant/60">—</span>
                            )}
                          </td>

                          <td className="py-2 px-4">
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

                        {/* Smooth Expandable Row Detail Panel */}
                        <tr className={isExpanded ? 'bg-light-surface-container-low/80' : ''}>
                          <td colSpan={6} className="p-0 border-0">
                            <div
                              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                                isExpanded
                                  ? 'grid-rows-[1fr] opacity-100'
                                  : 'grid-rows-[0fr] opacity-0'
                              }`}
                            >
                              <div className="overflow-hidden">
                                <div
                                  className="px-6 py-3.5 border-b border-light-outline-variant flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* Metadata + Optional Inline SKU Editor */}
                                  <div className="flex flex-col gap-2 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-light-on-surface-variant">
                                      <span>
                                        Format:{' '}
                                        <strong className="font-mono text-light-on-surface">
                                          {parcel.barcodeFormat}
                                        </strong>
                                      </span>
                                      <span>
                                        Folder:{' '}
                                        <strong className="text-light-on-surface">
                                          {parcel.folderName ?? 'None'}
                                        </strong>
                                      </span>
                                      <span>
                                        List:{' '}
                                        <strong className="text-light-on-surface">
                                          {parcel.listType === 'refund' ? 'Refund/Cancel' : 'Scans'}
                                        </strong>
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2 max-w-sm">
                                      <label
                                        htmlFor={`sku-${parcel.id}`}
                                        className="text-xs font-semibold text-light-on-surface-variant shrink-0"
                                      >
                                        SKU (optional)
                                      </label>
                                      <input
                                        id={`sku-${parcel.id}`}
                                        type="text"
                                        value={skuDraft}
                                        onChange={(e) =>
                                          setSkuDrafts((prev) => ({
                                            ...prev,
                                            [parcel.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="Enter SKU or leave empty"
                                        maxLength={64}
                                        className="flex-1 bg-white border border-light-outline-variant rounded-md px-2.5 py-1 text-xs font-mono text-light-on-surface focus:outline-none focus:border-emerald"
                                      />
                                      <button
                                        type="button"
                                        disabled={isSavingSku}
                                        onClick={() => void handleSaveSku(parcel)}
                                        className="px-3 py-1 rounded-md bg-emerald text-on-emerald text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                                      >
                                        {isSavingSku ? 'Saving...' : 'Save'}
                                      </button>
                                    </div>
                                  </div>

                                  {/* Quick Actions */}
                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setOrganizeTarget(parcel)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-secondary text-light-on-secondary text-xs font-semibold hover:opacity-90 transition-opacity"
                                    >
                                      <FolderOpen className="w-3.5 h-3.5" />
                                      Organize
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyText(parcel.trackingNumber)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-light-outline-variant text-light-on-surface text-xs font-semibold hover:bg-light-surface-container"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      Copy
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteIds([parcel.id])}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-duplicate-tint border border-duplicate/30 text-on-duplicate-tint text-xs font-semibold hover:opacity-90"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              ))}

              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-light-on-surface-variant">
                    {selectedFolder !== 'ALL'
                      ? `Folder "${selectedFolder}" has no matching items.`
                      : listType === 'refund'
                      ? 'No refund/cancel scans yet.'
                      : 'No scans yet.'}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Floating Circular (+) Button for Creating Folders Anywhere */}
      {!selectionMode ? (
        <button
          type="button"
          onClick={() => {
            setNewFolderName('');
            setCreateFolderOpen(true);
          }}
          aria-label={`Create new ${isRefundList ? 'Refund/Cancel' : 'Scans'} folder`}
          title={`Create new ${isRefundList ? 'Refund/Cancel' : 'Scans'} folder`}
          className={`fixed bottom-6 right-6 z-30 w-14 h-14 rounded-full shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 ${
            isRefundList
              ? 'bg-duplicate text-white'
              : 'bg-emerald text-on-emerald'
          }`}
        >
          <Plus className="w-7 h-7" />
        </button>
      ) : null}

      {/* Create Folder Centered Popup */}
      {createFolderOpen ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setCreateFolderOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Create new folder"
        >
          <form
            onSubmit={handleCreateFolderSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-light-outline-variant shadow-2xl p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center ${
                    isRefundList
                      ? 'bg-duplicate-tint text-on-duplicate-tint'
                      : 'bg-emerald-tint text-on-emerald-tint'
                  }`}
                >
                  <FolderPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-light-on-surface">
                    New {isRefundList ? 'Refund/Cancel' : 'Scans'} Folder
                  </h3>
                  <p className="text-xs text-light-on-surface-variant">
                    Organize scanned items cleanly
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateFolderOpen(false)}
                className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center"
              >
                <X className="w-4 h-4 text-light-on-surface-variant" />
              </button>
            </div>

            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name (e.g. Morning RTS)"
              maxLength={40}
              autoFocus
              className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-2.5 text-sm text-light-on-surface focus:outline-none focus:border-emerald"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateFolderOpen(false)}
                className="px-4 py-2 rounded-lg border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newFolderName.trim()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-50 ${
                  isRefundList
                    ? 'bg-duplicate text-white'
                    : 'bg-emerald text-on-emerald'
                }`}
              >
                Create Folder
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Organize Folder Selection Popup */}
      {organizeTarget ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setOrganizeTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Organize item to folder"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-light-outline-variant shadow-2xl p-5 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-light-on-surface">
                  Organize to Folder
                </h3>
                <p className="text-xs font-mono text-light-on-surface-variant truncate">
                  {organizeTarget.trackingNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrganizeTarget(null)}
                className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4 text-light-on-surface-variant" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  void onAssignFolder(organizeTarget.id, null, null);
                  setOrganizeTarget(null);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors ${
                  !organizeTarget.folderName
                    ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
                }`}
              >
                <span>No Folder (Default)</span>
                {!organizeTarget.folderName ? <Check className="w-4 h-4" /> : null}
              </button>

              {availableFolders.map((folder) => {
                const active = organizeTarget.folderName === folder.name;
                return (
                  <button
                    key={folder.name}
                    type="button"
                    onClick={() => {
                      void onAssignFolder(organizeTarget.id, folder.id, folder.name);
                      setOrganizeTarget(null);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-emerald-tint text-on-emerald-tint border-emerald'
                        : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <FolderOpen className="w-4 h-4 shrink-0" />
                      <span className="truncate">{folder.name}</span>
                    </span>
                    {active ? <Check className="w-4 h-4 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Bulk / Single Delete Confirmation Modal */}
      {confirmDeleteIds ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteIds(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-light-outline-variant shadow-2xl p-5 flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-duplicate-tint text-on-duplicate-tint flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-light-on-surface">
                  Delete {confirmDeleteIds.length} item{confirmDeleteIds.length === 1 ? '' : 's'}?
                </h3>
                <p className="text-xs text-light-on-surface-variant mt-1">
                  This permanently deletes only the selected item{confirmDeleteIds.length === 1 ? '' : 's'}. This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteIds(null)}
                className="px-4 py-2 rounded-lg border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-duplicate text-white text-xs font-semibold hover:opacity-90"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
