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
  Edit3,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Home,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  List,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeFolderTreeStats,
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  flattenFoldersForTree,
  FolderRecord,
  formatDateFolder,
  formatDateHeading,
  formatDateTime,
  getChildFolders,
  getDescendantFolderIds,
  getFolderBreadcrumb,
  getFolderPathString,
  groupParcelsByDate,
  ParcelListType,
  ParcelRecord,
} from '@scantrack/shared';
import { downloadParcelsCsv } from '@/lib/csvExport';

interface ParcelTableProps {
  parcels: ParcelRecord[];
  folders: FolderRecord[];
  onViewImage: (parcel: ParcelRecord) => void;
  onCreateFolder: (
    name: string,
    listType: ParcelListType,
    parentId?: string | null
  ) => FolderRecord | null;
  onRenameFolder: (folderId: string, nextName: string) => Promise<void>;
  onMoveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  onDeleteFolder: (folderId: string, deleteContents: boolean) => Promise<void>;
  onEditParcel: (
    parcelId: string,
    updates: {
      trackingNumber: string;
      sku: string | null;
      courier: CourierCode;
      folderId: string | null;
      folderName: string | null;
    }
  ) => Promise<void>;
  onAssignFolder: (
    parcelId: string,
    folderId: string | null,
    folderName: string | null
  ) => Promise<void>;
  onAssignFoldersBulk: (
    parcelIds: string[],
    folderId: string | null,
    folderName: string | null
  ) => Promise<void>;
  onDeleteParcels: (ids: string[]) => Promise<void>;
}

const FILTER_COURIERS: Array<CourierCode | 'ALL'> = ['ALL', ...COURIERS];
const HOLD_DELAY_MS = 320;

export function ParcelTable({
  parcels,
  folders,
  onViewImage,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onEditParcel,
  onAssignFolder,
  onAssignFoldersBulk,
  onDeleteParcels,
}: ParcelTableProps) {
  const [listType, setListType] = useState<ParcelListType>('normal');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewingUnfiled, setViewingUnfiled] = useState(false);
  const [folderViewMode, setFolderViewMode] = useState<'grid' | 'list'>('grid');

  const [search, setSearch] = useState('');
  const [courier, setCourier] = useState<CourierCode | 'ALL'>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'duplicate'>('all');
  const [copied, setCopied] = useState(false);

  // Expandable read-only rows (NO inline editing!)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  // Selection mode + Hold-and-Hover drag-to-select state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const isDragSelectingRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragActivatedRef = useRef(false);
  const toggledInGestureRef = useRef<Set<string>>(new Set());
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modals
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FolderRecord | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [moveFolderTarget, setMoveFolderTarget] = useState<FolderRecord | null>(null);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<FolderRecord | null>(null);
  const [deleteFolderContents, setDeleteFolderContents] = useState(false);

  const [editTarget, setEditTarget] = useState<ParcelRecord | null>(null);
  const [editTracking, setEditTracking] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editCourier, setEditCourier] = useState<CourierCode>('SPX/Shopee');
  const [editFolderId, setEditFolderId] = useState<string | null>(null);
  const [editFolderPickerOpen, setEditFolderPickerOpen] = useState(false);

  const [organizeTarget, setOrganizeTarget] = useState<ParcelRecord | null>(null);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);

  const isRefundList = listType === 'refund';
  const isInsideDirectory = currentFolderId !== null || viewingUnfiled;

  const listFolders = useMemo(
    () => folders.filter((f) => f.listType === listType),
    [folders, listType]
  );

  const directCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of parcels) {
      if ((p.listType ?? 'normal') !== listType) continue;
      if (p.folderId) {
        counts[p.folderId] = (counts[p.folderId] ?? 0) + 1;
      }
    }
    return counts;
  }, [parcels, listType]);

  const treeStats = useMemo(
    () => computeFolderTreeStats(listFolders, directCounts),
    [listFolders, directCounts]
  );

  const childFolders = useMemo(
    () => getChildFolders(listFolders, currentFolderId, listType),
    [listFolders, currentFolderId, listType]
  );

  const breadcrumb = useMemo(
    () => (currentFolderId ? getFolderBreadcrumb(listFolders, currentFolderId) : []),
    [listFolders, currentFolderId]
  );

  const currentFolder = currentFolderId
    ? listFolders.find((f) => f.id === currentFolderId) ?? null
    : null;

  const currentPathString = currentFolderId
    ? getFolderPathString(listFolders, currentFolderId)
    : '';

  const normalCount = useMemo(
    () => parcels.filter((p) => (p.listType ?? 'normal') === 'normal').length,
    [parcels]
  );
  const refundCount = useMemo(
    () => parcels.filter((p) => p.listType === 'refund').length,
    [parcels]
  );
  const unfiledCount = useMemo(
    () => parcels.filter((p) => (p.listType ?? 'normal') === listType && !p.folderId).length,
    [parcels, listType]
  );

  const folderParcels = useMemo(() => {
    if (!isInsideDirectory) return [];
    return parcels.filter((p) => {
      if ((p.listType ?? 'normal') !== listType) return false;
      if (viewingUnfiled) return !p.folderId;
      return p.folderId === currentFolderId;
    });
  }, [parcels, listType, isInsideDirectory, viewingUnfiled, currentFolderId]);

  const availableDates = useMemo(() => {
    const dates = new Set<string>();
    for (const p of folderParcels) dates.add(formatDateFolder(p.scannedAt));
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [folderParcels]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return folderParcels.filter((p) => {
      if (courier !== 'ALL' && p.courier !== courier) return false;
      if (selectedDate !== 'ALL' && formatDateFolder(p.scannedAt) !== selectedDate) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        return (
          p.trackingNumber.toLowerCase().includes(q) ||
          (p.sku ?? '').toLowerCase().includes(q) ||
          p.courier.toLowerCase().includes(q) ||
          p.barcodeFormat.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [folderParcels, courier, selectedDate, statusFilter, search]);

  const dateGroups = useMemo(() => groupParcelsByDate(filtered), [filtered]);

  // Reset directory state when switching Scans / Refund
  useEffect(() => {
    setCurrentFolderId(null);
    setViewingUnfiled(false);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setExpandedIds(new Set());
  }, [listType]);

  // Reset filters & selection on directory navigation
  useEffect(() => {
    setSearch('');
    setCourier('ALL');
    setSelectedDate('ALL');
    setStatusFilter('all');
    setExpandedIds(new Set());
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, [currentFolderId, viewingUnfiled]);

  // If current folder was deleted externally, step up safely
  useEffect(() => {
    if (currentFolderId && !listFolders.some((f) => f.id === currentFolderId)) {
      setCurrentFolderId(null);
    }
  }, [currentFolderId, listFolders]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const stopDragSelect = useCallback(() => {
    clearHoldTimer();
    isDragSelectingRef.current = false;
    toggledInGestureRef.current.clear();
  }, [clearHoldTimer]);

  // Global release listeners for hold-and-hover drag-to-select
  useEffect(() => {
    const onPointerUp = () => stopDragSelect();
    const onPointerCancel = () => stopDragSelect();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateFolderOpen(false);
        setRenameTarget(null);
        setMoveFolderTarget(null);
        setDeleteFolderTarget(null);
        setEditTarget(null);
        setOrganizeTarget(null);
        setBulkMoveOpen(false);
        setConfirmDeleteIds(null);
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      clearHoldTimer();
    };
  }, [stopDragSelect, clearHoldTimer]);

  const toggleIdInSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const startDragOnRow = useCallback(
    (parcelId: string) => {
      dragActivatedRef.current = true;
      isDragSelectingRef.current = true;
      toggledInGestureRef.current = new Set([parcelId]);
      setExpandedIds(new Set());
      setSelectionMode(true);
      toggleIdInSelection(parcelId);
    },
    [toggleIdInSelection]
  );

  const handleRowPointerDown = useCallback(
    (parcelId: string, e: React.PointerEvent<HTMLTableRowElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, a, label')) return;

      dragActivatedRef.current = false;
      clearHoldTimer();

      // If already in selection mode, pressing immediately starts drag-select!
      if (selectionMode) {
        startDragOnRow(parcelId);
        return;
      }

      holdTimerRef.current = setTimeout(() => {
        startDragOnRow(parcelId);
      }, HOLD_DELAY_MS);
    },
    [clearHoldTimer, selectionMode, startDragOnRow]
  );

  const handleRowPointerEnter = useCallback(
    (parcelId: string) => {
      if (!isDragSelectingRef.current) return;
      if (toggledInGestureRef.current.has(parcelId)) return;
      toggledInGestureRef.current.add(parcelId);
      toggleIdInSelection(parcelId);
    },
    [toggleIdInSelection]
  );

  // Touch drag support (elementFromPoint reads hovered row under finger)
  const handleTablePointerMove = useCallback(
    (e: React.PointerEvent<HTMLTableSectionElement>) => {
      if (!isDragSelectingRef.current || e.pointerType === 'mouse') return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const tr = el?.closest('tr[data-parcel-id]') as HTMLElement | null;
      const pid = tr?.dataset.parcelId;
      if (pid && !toggledInGestureRef.current.has(pid)) {
        toggledInGestureRef.current.add(pid);
        toggleIdInSelection(pid);
      }
    },
    [toggleIdInSelection]
  );

  const handleRowClick = useCallback(
    (parcel: ParcelRecord) => {
      if (dragActivatedRef.current) {
        dragActivatedRef.current = false;
        return;
      }
      if (selectionMode) {
        toggleIdInSelection(parcel.id);
        return;
      }
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(parcel.id)) next.delete(parcel.id);
        else next.add(parcel.id);
        return next;
      });
    },
    [selectionMode, toggleIdInSelection]
  );

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const openEditModal = (parcel: ParcelRecord) => {
    setEditTarget(parcel);
    setEditTracking(parcel.trackingNumber);
    setEditSku(parcel.sku ?? '');
    setEditCourier(parcel.courier);
    setEditFolderId(parcel.folderId ?? null);
    setEditFolderPickerOpen(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const destFolder = editFolderId
      ? folders.find((f) => f.id === editFolderId) ?? null
      : null;
    await onEditParcel(editTarget.id, {
      trackingNumber: editTracking.trim() || editTarget.trackingNumber,
      sku: editSku.trim() || null,
      courier: editCourier,
      folderId: destFolder?.id ?? null,
      folderName: destFolder?.name ?? null,
    });
    setEditTarget(null);
  };

  const moveExcludeIds = useMemo(() => {
    if (!moveFolderTarget) return undefined;
    return new Set<string>([
      moveFolderTarget.id,
      ...getDescendantFolderIds(listFolders, moveFolderTarget.id),
    ]);
  }, [moveFolderTarget, listFolders]);

  const pickerTreeForCurrentList = useMemo(
    () => flattenFoldersForTree(folders, listType),
    [folders, listType]
  );

  const moveTreeNodes = useMemo(
    () => flattenFoldersForTree(folders, listType, moveExcludeIds),
    [folders, listType, moveExcludeIds]
  );

  const renderFolderCards = (items: FolderRecord[], includeUnfiled: boolean) => {
    if (folderViewMode === 'list') {
      return (
        <div className="flex flex-col divide-y divide-light-outline-variant rounded-xl border border-light-outline-variant bg-white overflow-hidden">
          {items.map((folder) => {
            const subCount = treeStats.subfolderCounts[folder.id] ?? 0;
            const total = treeStats.totalCounts[folder.id] ?? 0;
            return (
              <div
                key={folder.id}
                onClick={() => {
                  setViewingUnfiled(false);
                  setCurrentFolderId(folder.id);
                }}
                className="flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer hover:bg-light-surface-container-low transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Folder
                    className={`w-5 h-5 shrink-0 ${
                      isRefundList ? 'text-duplicate' : 'text-on-emerald-tint'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-light-on-surface truncate">
                      {folder.name}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {subCount > 0 ? `${subCount} subfolder${subCount === 1 ? '' : 's'} · ` : ''}
                      {total} item{total === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTarget(folder);
                      setRenameDraft(folder.name);
                    }}
                    title="Rename folder"
                    className="p-1.5 rounded-lg hover:bg-light-surface-container text-light-on-surface-variant"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMoveFolderTarget(folder)}
                    title="Move folder"
                    className="p-1.5 rounded-lg hover:bg-light-surface-container text-light-on-surface-variant"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteFolderContents(false);
                      setDeleteFolderTarget(folder);
                    }}
                    title="Delete folder"
                    className="p-1.5 rounded-lg hover:bg-duplicate-tint text-light-error"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {includeUnfiled && unfiledCount > 0 ? (
            <div
              onClick={() => {
                setCurrentFolderId(null);
                setViewingUnfiled(true);
              }}
              className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-light-surface-container-low"
            >
              <Inbox className="w-5 h-5 text-light-on-surface-variant shrink-0" />
              <div>
                <div className="text-sm font-semibold text-light-on-surface">Unfiled</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  {unfiledCount} item{unfiledCount === 1 ? '' : 's'}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {items.map((folder) => {
          const subCount = treeStats.subfolderCounts[folder.id] ?? 0;
          const total = treeStats.totalCounts[folder.id] ?? 0;
          return (
            <div
              key={folder.id}
              onClick={() => {
                setViewingUnfiled(false);
                setCurrentFolderId(folder.id);
              }}
              className={`group rounded-xl border p-3.5 bg-white cursor-pointer transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 flex flex-col gap-2 ${
                isRefundList ? 'border-duplicate/25 hover:border-duplicate/60' : 'border-emerald/25 hover:border-emerald/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                    isRefundList
                      ? 'bg-duplicate-tint text-duplicate'
                      : 'bg-emerald-tint text-on-emerald-tint'
                  }`}
                >
                  <Folder className="w-5 h-5" />
                </div>
                <div
                  className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTarget(folder);
                      setRenameDraft(folder.name);
                    }}
                    title="Rename"
                    className="p-1 rounded hover:bg-light-surface-container text-light-on-surface-variant"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMoveFolderTarget(folder)}
                    title="Move"
                    className="p-1 rounded hover:bg-light-surface-container text-light-on-surface-variant"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteFolderContents(false);
                      setDeleteFolderTarget(folder);
                    }}
                    title="Delete"
                    className="p-1 rounded hover:bg-duplicate-tint text-light-error"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="text-sm font-semibold text-light-on-surface truncate">
                {folder.name}
              </div>
              <div className="text-[11px] text-light-on-surface-variant">
                {subCount > 0 ? `${subCount} subfolder${subCount === 1 ? '' : 's'} · ` : ''}
                {total} item{total === 1 ? '' : 's'}
              </div>
            </div>
          );
        })}

        {includeUnfiled && unfiledCount > 0 ? (
          <div
            onClick={() => {
              setCurrentFolderId(null);
              setViewingUnfiled(true);
            }}
            className="rounded-xl border border-light-outline-variant p-3.5 bg-white cursor-pointer transition-all duration-150 hover:shadow-md flex flex-col gap-2"
          >
            <div className="w-10 h-10 rounded-lg bg-light-surface-container flex items-center justify-center text-light-on-surface-variant">
              <Inbox className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-light-on-surface">Unfiled</div>
            <div className="text-[11px] text-light-on-surface-variant">
              {unfiledCount} item{unfiledCount === 1 ? '' : 's'}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Sticky Breadcrumb Navigation Bar (NO horizontal folder strip!) */}
      <div className="sticky top-[74px] z-30 bg-light-surface-container-lowest/95 backdrop-blur-md border border-light-outline-variant rounded-xl shadow-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Folder breadcrumb" className="flex items-center gap-1 flex-wrap min-w-0">
          <button
            type="button"
            onClick={() => {
              setCurrentFolderId(null);
              setViewingUnfiled(false);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
              !isInsideDirectory
                ? 'bg-light-secondary text-light-on-secondary'
                : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            Home
          </button>

          {viewingUnfiled ? (
            <>
              <ChevronRight className="w-4 h-4 text-light-on-surface-variant" />
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-light-surface-container border border-light-outline-variant">
                Unfiled
              </span>
            </>
          ) : (
            breadcrumb.map((node, idx) => {
              const isLast = idx === breadcrumb.length - 1;
              return (
                <React.Fragment key={node.id}>
                  <ChevronRight className="w-4 h-4 text-light-on-surface-variant shrink-0" />
                  <button
                    type="button"
                    onClick={() => {
                      if (!isLast) {
                        setViewingUnfiled(false);
                        setCurrentFolderId(node.id);
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      isLast
                        ? isRefundList
                          ? 'bg-duplicate-tint text-on-duplicate-tint border border-duplicate/30'
                          : 'bg-emerald-tint text-on-emerald-tint border border-emerald/30'
                        : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {node.name}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-full border border-light-outline-variant bg-light-surface-container-low p-0.5">
            <button
              type="button"
              onClick={() => setFolderViewMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-full transition-colors ${
                folderViewMode === 'grid' ? 'bg-white shadow-sm text-light-on-surface' : 'text-light-on-surface-variant'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFolderViewMode('list')}
              aria-label="List view"
              className={`p-1.5 rounded-full transition-colors ${
                folderViewMode === 'list' ? 'bg-white shadow-sm text-light-on-surface' : 'text-light-on-surface-variant'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setListType('normal')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              listType === 'normal'
                ? 'bg-emerald text-on-emerald'
                : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant'
            }`}
          >
            Scans ({normalCount})
          </button>
          <button
            type="button"
            onClick={() => setListType('refund')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              listType === 'refund'
                ? 'bg-duplicate text-white'
                : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant'
            }`}
          >
            Refund/Cancel ({refundCount})
          </button>
        </div>
      </div>

      {/* MAIN DIRECTORY: Folders ONLY (NO parcel records table at root!) */}
      {!isInsideDirectory ? (
        <section className="flex flex-col gap-3">
          {childFolders.length === 0 && unfiledCount === 0 ? (
            <div className="rounded-xl border border-dashed border-light-outline bg-white py-16 px-6 flex flex-col items-center justify-center gap-3 text-center">
              <div
                className={`w-14 h-14 rounded-full flex items-center justify-center ${
                  isRefundList ? 'bg-duplicate-tint text-duplicate' : 'bg-emerald-tint text-on-emerald-tint'
                }`}
              >
                <FolderPlus className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-light-on-surface">
                No {isRefundList ? 'Refund/Cancel' : 'Scans'} folders yet
              </h3>
              <p className="text-xs text-light-on-surface-variant max-w-sm">
                Click the floating + button to create a root folder. Open any folder to manage subfolders and scanned records.
              </p>
            </div>
          ) : (
            renderFolderCards(childFolders, true)
          )}
        </section>
      ) : (
        /* INSIDE A FOLDER: Subfolders + Scoped Parcel Records Table */
        <>
          {!viewingUnfiled && childFolders.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant px-1">
                Subfolders ({childFolders.length})
              </h3>
              {renderFolderCards(childFolders, false)}
            </section>
          ) : null}

          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl shadow-sm overflow-hidden">
            {/* Folder Table Toolbar */}
            <div className="p-4 border-b border-light-outline-variant flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {FILTER_COURIERS.map((c) => {
                    const active = courier === c;
                    if (c === 'ALL') {
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCourier(c)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold ${
                            active
                              ? 'bg-light-secondary text-light-on-secondary'
                              : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant'
                          }`}
                        >
                          All ({folderParcels.length})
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border"
                      >
                        {c}
                      </button>
                    );
                  })}

                  <select
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-light-surface-container-low border border-light-outline-variant"
                  >
                    <option value="ALL">All dates</option>
                    {availableDates.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | 'verified' | 'duplicate')}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold bg-light-surface-container-low border border-light-outline-variant"
                  >
                    <option value="all">All statuses</option>
                    <option value="verified">Verified</option>
                    <option value="duplicate">Duplicates</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectionMode) {
                        setSelectionMode(false);
                        setSelectedIds(new Set());
                      } else {
                        setExpandedIds(new Set());
                        setSelectionMode(true);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                      selectionMode
                        ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                        : 'bg-white text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    {selectionMode ? 'Done' : 'Select'}
                  </button>

                  {filtered.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(filtered.map((p) => p.trackingNumber).join('\n'))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-xs font-semibold hover:bg-light-surface-container"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied!' : `Copy (${filtered.length})`}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() =>
                      downloadParcelsCsv(filtered, `scantrack_${listType}_${currentFolder?.name ?? 'unfiled'}`)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV ({filtered.length})
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search tracking code or SKU..."
                    className="w-full bg-light-surface-container-low border border-light-outline-variant rounded-md pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:border-emerald"
                  />
                </div>
                <span className="text-[11px] text-light-on-surface-variant">
                  Hold &amp; drag across rows to toggle checkboxes · Click row to expand
                </span>
              </div>
            </div>

            {/* Bulk Action Bar */}
            {selectionMode ? (
              <div className="px-4 py-2.5 bg-dark-surface text-dark-on-surface flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionMode(false);
                      setSelectedIds(new Set());
                    }}
                    className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold">{selectedIds.size} selected</span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds((prev) =>
                        prev.size === filtered.length && filtered.length > 0
                          ? new Set()
                          : new Set(filtered.map((p) => p.id))
                      )
                    }
                    className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold"
                  >
                    {selectedIds.size === filtered.length && filtered.length > 0
                      ? 'Clear all'
                      : 'Select all'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={() => setBulkMoveOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    Move
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={() => {
                      const chosen = filtered.filter((p) => selectedIds.has(p.id));
                      void handleCopyText(chosen.map((p) => p.trackingNumber).join('\n'));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-semibold"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={() => setConfirmDeleteIds(Array.from(selectedIds))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-duplicate hover:opacity-90 disabled:opacity-40 text-white text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete ({selectedIds.size})
                  </button>
                </div>
              </div>
            ) : null}

            {/* Parcel Records Table (STRICTLY NO inline editing!) */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-xs font-semibold text-light-on-surface-variant">
                    <th className="py-2.5 px-3 w-12 text-center">
                      {selectionMode ? '✓' : 'View'}
                    </th>
                    <th className="py-2.5 px-4">ID / Tracking</th>
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-4">Courier</th>
                    <th className="py-2.5 px-4">Date &amp; Time</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y divide-light-outline-variant text-sm select-none"
                  onPointerMove={handleTablePointerMove}
                >
                  {dateGroups.map((group) => (
                    <React.Fragment key={group.date}>
                      <tr className={isRefundList ? 'bg-duplicate-tint/70' : 'bg-light-surface-container/70'}>
                        <td colSpan={6} className="py-2 px-4">
                          <div className="inline-flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-light-primary" />
                            <span className="font-semibold text-xs">
                              {formatDateHeading(group.date)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold bg-white/80">
                              {group.parcels.length}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {group.parcels.map((parcel) => {
                        const isSelected = selectedIds.has(parcel.id);
                        const isExpanded = expandedIds.has(parcel.id) && !selectionMode;
                        const brand = COURIER_COLORS[parcel.courier];

                        return (
                          <React.Fragment key={parcel.id}>
                            <tr
                              data-parcel-id={parcel.id}
                              onPointerDown={(e) => handleRowPointerDown(parcel.id, e)}
                              onPointerEnter={() => handleRowPointerEnter(parcel.id)}
                              onClick={() => handleRowClick(parcel)}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-emerald-tint/60'
                                  : isExpanded
                                  ? 'bg-light-surface-container-low'
                                  : 'hover:bg-light-surface-container-low/60'
                              }`}
                            >
                              <td className="py-2 px-3 text-center">
                                {selectionMode ? (
                                  <button
                                    type="button"
                                    aria-label={isSelected ? 'Uncheck item' : 'Check item'}
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      startDragOnRow(parcel.id);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center justify-center"
                                  >
                                    {isSelected ? (
                                      <CheckSquare className="w-4 h-4 text-on-emerald-tint" />
                                    ) : (
                                      <Square className="w-4 h-4 text-light-on-surface-variant" />
                                    )}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onViewImage(parcel);
                                    }}
                                    aria-label={`View ${parcel.trackingNumber}`}
                                    className="w-8 h-8 rounded-md bg-emerald-tint border border-emerald/30 text-on-emerald-tint inline-flex items-center justify-center hover:bg-emerald hover:text-on-emerald"
                                  >
                                    <ImageIcon className="w-4 h-4" />
                                  </button>
                                )}
                              </td>

                              <td className="py-2 px-4 font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                                <div className="flex items-center gap-1.5">
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-light-on-surface-variant shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-light-on-surface-variant shrink-0" />
                                  )}
                                  <span>{parcel.trackingNumber}</span>
                                </div>
                              </td>

                              <td className="py-2 px-4 font-mono text-xs text-light-on-surface">
                                {parcel.sku || <span className="text-light-on-surface-variant/60">—</span>}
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

                              <td className="py-2 px-4 font-mono text-xs text-light-on-surface-variant whitespace-nowrap">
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

                            {/* Read-only Expandable Row Detail Panel (All edits via Edit modal!) */}
                            <tr>
                              <td colSpan={6} className="p-0 border-0">
                                <div
                                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                                    isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                                  }`}
                                >
                                  <div className="overflow-hidden">
                                    <div
                                      className="px-6 py-3.5 bg-light-surface-container-low border-b border-light-outline-variant flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1.5 text-xs">
                                        <div>
                                          <div className="text-[10px] font-semibold uppercase text-light-on-surface-variant">
                                            Record ID
                                          </div>
                                          <div className="font-mono text-light-on-surface truncate max-w-[140px]">
                                            {parcel.id}
                                          </div>
                                        </div>
                                        <div>
                                          <div className="text-[10px] font-semibold uppercase text-light-on-surface-variant">
                                            SKU (Optional)
                                          </div>
                                          <div className="font-mono text-light-on-surface">
                                            {parcel.sku || '—'}
                                          </div>
                                        </div>
                                        <div>
                                          <div className="text-[10px] font-semibold uppercase text-light-on-surface-variant">
                                            Format
                                          </div>
                                          <div className="font-mono text-light-on-surface">
                                            {parcel.barcodeFormat}
                                          </div>
                                        </div>
                                        <div>
                                          <div className="text-[10px] font-semibold uppercase text-light-on-surface-variant">
                                            Folder Path
                                          </div>
                                          <div className="text-light-on-surface truncate max-w-[180px]">
                                            {currentPathString ? `Home / ${currentPathString}` : 'Unfiled'}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => openEditModal(parcel)}
                                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald text-on-emerald text-xs font-semibold hover:opacity-90"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setOrganizeTarget(parcel)}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-secondary text-light-on-secondary text-xs font-semibold"
                                        >
                                          <FolderInput className="w-3.5 h-3.5" />
                                          Organize
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleCopyText(parcel.trackingNumber)}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-light-outline-variant text-xs font-semibold"
                                        >
                                          <Copy className="w-3.5 h-3.5" />
                                          Copy
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteIds([parcel.id])}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-duplicate-tint border border-duplicate/30 text-on-duplicate-tint text-xs font-semibold"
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
                        No records in this folder yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Floating Circular (+) Button */}
      {!selectionMode && !viewingUnfiled ? (
        <button
          type="button"
          onClick={() => {
            setNewFolderName('');
            setCreateFolderOpen(true);
          }}
          title={currentFolder ? `New subfolder in ${currentFolder.name}` : 'New root folder'}
          className={`fixed bottom-6 right-6 z-30 w-14 h-14 rounded-full shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 ${
            isRefundList ? 'bg-duplicate text-white' : 'bg-emerald text-on-emerald'
          }`}
        >
          <Plus className="w-7 h-7" />
        </button>
      ) : null}

      {/* Create Folder Modal */}
      {createFolderOpen ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setCreateFolderOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const created = onCreateFolder(newFolderName, listType, currentFolderId);
              if (created) {
                setNewFolderName('');
                setCreateFolderOpen(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-light-outline-variant p-5 flex flex-col gap-3.5"
          >
            <div>
              <h3 className="text-sm font-bold text-light-on-surface">
                {currentFolder ? 'New Subfolder' : 'New Folder'}
              </h3>
              <p className="text-xs text-light-on-surface-variant">
                Inside Home{currentPathString ? ` / ${currentPathString}` : ''}
              </p>
            </div>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name..."
              maxLength={40}
              autoFocus
              className="w-full rounded-lg border border-light-outline-variant px-3 py-2 text-sm focus:outline-none focus:border-emerald"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateFolderOpen(false)}
                className="px-4 py-2 rounded-lg border border-light-outline-variant text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newFolderName.trim()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-50 ${
                  isRefundList ? 'bg-duplicate text-white' : 'bg-emerald text-on-emerald'
                }`}
              >
                Create
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Rename Folder Modal */}
      {renameTarget ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 flex items-center justify-center p-4"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onRenameFolder(renameTarget.id, renameDraft);
              setRenameTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border p-5 flex flex-col gap-3.5"
          >
            <h3 className="text-sm font-bold">Rename Folder</h3>
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={40}
              autoFocus
              className="w-full rounded-lg border border-light-outline-variant px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTarget(null)} className="px-4 py-2 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald text-on-emerald text-xs font-semibold">
                Save
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Move Folder Hierarchical Modal */}
      {moveFolderTarget ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 flex items-center justify-center p-4"
          onClick={() => setMoveFolderTarget(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border p-5 flex flex-col gap-3">
            <h3 className="text-sm font-bold">Move &ldquo;{moveFolderTarget.name}&rdquo;</h3>
            <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
              <button
                type="button"
                onClick={async () => {
                  await onMoveFolder(moveFolderTarget.id, null);
                  setMoveFolderTarget(null);
                }}
                className="w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold hover:bg-light-surface-container-low"
              >
                Home (Main Directory)
              </button>
              {moveTreeNodes.map(({ folder, depth }) => (
                <button
                  key={folder.id}
                  type="button"
                  style={{ marginLeft: `${Math.min(depth, 5) * 14}px` }}
                  onClick={async () => {
                    await onMoveFolder(moveFolderTarget.id, folder.id);
                    setMoveFolderTarget(null);
                  }}
                  className="text-left px-3 py-2 rounded-lg border text-xs font-semibold hover:bg-light-surface-container-low flex items-center gap-2"
                >
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete Folder Confirmation Modal */}
      {deleteFolderTarget ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 flex items-center justify-center p-4"
          onClick={() => setDeleteFolderTarget(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border p-5 flex flex-col gap-3.5">
            <h3 className="text-sm font-bold">Delete &ldquo;{deleteFolderTarget.name}&rdquo;?</h3>
            <p className="text-xs text-light-on-surface-variant">
              Contains {getDescendantFolderIds(listFolders, deleteFolderTarget.id).size} subfolder(s) and{' '}
              {treeStats.totalCounts[deleteFolderTarget.id] ?? 0} record(s).
            </p>
            <label className="flex items-center gap-2 text-xs text-light-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={deleteFolderContents}
                onChange={(e) => setDeleteFolderContents(e.target.checked)}
              />
              Also permanently delete all contained records
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteFolderTarget(null)} className="px-4 py-2 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteFolder(deleteFolderTarget.id, deleteFolderContents);
                  setDeleteFolderTarget(null);
                }}
                className="px-4 py-2 rounded-lg bg-duplicate text-white text-xs font-semibold"
              >
                Delete Folder
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Dedicated Edit Record Modal (NO inline table editing!) */}
      {editTarget ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 flex items-center justify-center p-4"
          onClick={() => setEditTarget(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border p-5 flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Edit Parcel Record</h3>
              <button type="button" onClick={() => setEditTarget(null)} className="p-1 rounded-full hover:bg-light-surface-container">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold uppercase text-light-on-surface-variant">
                Tracking Number
              </label>
              <input
                type="text"
                value={editTracking}
                onChange={(e) => setEditTracking(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold uppercase text-light-on-surface-variant">
                SKU (Optional)
              </label>
              <input
                type="text"
                value={editSku}
                onChange={(e) => setEditSku(e.target.value)}
                placeholder="Leave empty if none"
                maxLength={64}
                className="w-full rounded-lg border px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-semibold uppercase text-light-on-surface-variant">
                Courier
              </label>
              <select
                value={editCourier}
                onChange={(e) => setEditCourier(e.target.value as CourierCode)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              >
                {COURIERS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 relative">
              <label className="text-[11px] font-semibold uppercase text-light-on-surface-variant">
                Destination Folder
              </label>
              <button
                type="button"
                onClick={() => setEditFolderPickerOpen((v) => !v)}
                className="w-full rounded-lg border px-3 py-2 text-sm flex items-center justify-between"
              >
                <span className="truncate">
                  {editFolderId
                    ? `Home / ${getFolderPathString(listFolders, editFolderId)}`
                    : 'Unfiled (No folder)'}
                </span>
                <ChevronDown className="w-4 h-4 shrink-0" />
              </button>
              {editFolderPickerOpen ? (
                <div className="mt-1 rounded-lg border bg-white shadow-lg max-h-40 overflow-y-auto p-1 flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditFolderId(null);
                      setEditFolderPickerOpen(false);
                    }}
                    className="text-left px-2.5 py-1.5 rounded text-xs hover:bg-light-surface-container"
                  >
                    Unfiled (No folder)
                  </button>
                  {pickerTreeForCurrentList.map(({ folder, depth }) => (
                    <button
                      key={folder.id}
                      type="button"
                      style={{ paddingLeft: `${10 + Math.min(depth, 5) * 14}px` }}
                      onClick={() => {
                        setEditFolderId(folder.id);
                        setEditFolderPickerOpen(false);
                      }}
                      className="text-left px-2.5 py-1.5 rounded text-xs hover:bg-light-surface-container truncate"
                    >
                      {folder.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald text-on-emerald text-xs font-semibold">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Organize / Bulk Move Hierarchical Popup */}
      {organizeTarget || bulkMoveOpen ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 flex items-center justify-center p-4"
          onClick={() => {
            setOrganizeTarget(null);
            setBulkMoveOpen(false);
          }}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border p-5 flex flex-col gap-3">
            <h3 className="text-sm font-bold">
              {bulkMoveOpen
                ? `Move ${selectedIds.size} Selected`
                : `Organize ${organizeTarget?.trackingNumber ?? ''}`}
            </h3>
            <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
              <button
                type="button"
                onClick={async () => {
                  if (bulkMoveOpen) {
                    await onAssignFoldersBulk(Array.from(selectedIds), null, null);
                    setBulkMoveOpen(false);
                    setSelectionMode(false);
                    setSelectedIds(new Set());
                  } else if (organizeTarget) {
                    await onAssignFolder(organizeTarget.id, null, null);
                    setOrganizeTarget(null);
                  }
                }}
                className="w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold hover:bg-light-surface-container-low"
              >
                Unfiled (No Folder)
              </button>
              {pickerTreeForCurrentList.map(({ folder, depth }) => (
                <button
                  key={folder.id}
                  type="button"
                  style={{ marginLeft: `${Math.min(depth, 5) * 14}px` }}
                  onClick={async () => {
                    if (bulkMoveOpen) {
                      await onAssignFoldersBulk(Array.from(selectedIds), folder.id, folder.name);
                      setBulkMoveOpen(false);
                      setSelectionMode(false);
                      setSelectedIds(new Set());
                    } else if (organizeTarget) {
                      await onAssignFolder(organizeTarget.id, folder.id, folder.name);
                      setOrganizeTarget(null);
                    }
                  }}
                  className="text-left px-3 py-2 rounded-lg border text-xs font-semibold hover:bg-light-surface-container-low flex items-center gap-2"
                >
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete Confirmation Modal */}
      {confirmDeleteIds ? (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/60 flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteIds(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border p-5 flex flex-col gap-3.5">
            <h3 className="text-sm font-bold">
              Delete {confirmDeleteIds.length} record{confirmDeleteIds.length === 1 ? '' : 's'}?
            </h3>
            <p className="text-xs text-light-on-surface-variant">
              Only the selected record{confirmDeleteIds.length === 1 ? '' : 's'} will be permanently deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteIds(null)} className="px-4 py-2 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ids = confirmDeleteIds;
                  setConfirmDeleteIds(null);
                  await onDeleteParcels(ids);
                  setSelectionMode(false);
                  setSelectedIds(new Set());
                }}
                className="px-4 py-2 rounded-lg bg-duplicate text-white text-xs font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
