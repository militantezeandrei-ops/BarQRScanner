'use client';

import React, { useEffect, useState } from 'react';
import { Download, QrCode, X } from 'lucide-react';
import {
  formatBytes,
  formatDateFolder,
  formatShortDateTime,
  ParcelRecord,
} from '@scantrack/shared';
import { getParcelSignedImageUrl } from '@/lib/supabase';

interface ImageViewerModalProps {
  parcel: ParcelRecord | null;
  onClose: () => void;
}

/**
 * Full-Screen Parcel Image Viewer Modal (Dark #0B0F14).
 * Opened ONLY when an admin clicks the Image Icon in the parcel table.
 */
export function ImageViewerModal({ parcel, onClose }: ImageViewerModalProps) {
  const [zoom, setZoom] = useState<1 | 1.5 | 2.5>(1);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!parcel) return;
      setZoom(1);
      if (parcel.remoteImageUrl) {
        setImageUrl(parcel.remoteImageUrl);
        return;
      }
      if (parcel.remoteImagePath) {
        setLoading(true);
        const signed = await getParcelSignedImageUrl(parcel.remoteImagePath);
        if (active) {
          setImageUrl(signed);
          setLoading(false);
        }
      } else {
        setImageUrl(null);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [parcel]);

  if (!parcel) return null;

  const folder = `${formatDateFolder(parcel.scannedAt)}/${parcel.courier}/`;

  return (
    <div
      className="fixed inset-0 z-50 bg-dark-surface/95 backdrop-blur-sm flex flex-col justify-between text-dark-on-surface"
      role="dialog"
      aria-modal="true"
      aria-label={`Parcel label image viewer for ${parcel.trackingNumber}`}
    >
      {/* Top Bar */}
      <header className="px-6 py-4 bg-dark-surface-container-low border-b border-dark-outline-variant flex items-center justify-between">
        <div className="flex flex-col min-w-0">
          <h2 className="font-mono text-sm font-semibold text-dark-on-surface truncate tabular-nums">
            {parcel.imageFilename}
          </h2>
          <span className="text-xs text-dark-on-surface-variant tabular-nums">
            {parcel.courier} · {formatShortDateTime(parcel.scannedAt)} · {parcel.staffName} (
            {parcel.staffCode})
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="w-9 h-9 rounded-full bg-dark-surface-container border border-dark-outline flex items-center justify-center hover:bg-dark-surface-container-high transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Main Canvas */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 overflow-auto">
        {loading ? (
          <div className="text-sm text-dark-on-surface-variant">
            Fetching label image from Supabase Storage...
          </div>
        ) : imageUrl ? (
          <div className="overflow-auto max-w-full max-h-[65vh] rounded-md border border-dark-outline-variant bg-black/40 p-2">
            <img
              src={imageUrl}
              alt={`Parcel label ${parcel.trackingNumber}`}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              className="max-h-[60vh] object-contain transition-transform duration-150"
            />
          </div>
        ) : (
          /* Clean shipping label sheet preview when Supabase Storage has no live photo uploaded yet */
          <div
            style={{ transform: `scale(${zoom === 1 ? 1 : 1.15})` }}
            className="w-full max-w-md bg-white text-slate-900 rounded-md p-6 border-2 border-dark-outline shadow-xl transition-transform duration-150 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
              <span className="font-bold text-2xl tracking-tight">{parcel.courier}</span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 border border-slate-300">
                {parcel.barcodeFormat}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Supabase Storage Label Archive
              </span>
              <span className="font-mono text-xl font-semibold tabular-nums break-all">
                {parcel.trackingNumber}
              </span>
              <span className="text-xs text-slate-600">
                Batch {parcel.batchCode} · {parcel.serviceLevel ?? parcel.courier}
              </span>
            </div>
            <div className="h-24 rounded border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center gap-1">
              <QrCode className="w-12 h-12 text-slate-800" />
              <span className="font-mono text-[11px] text-slate-500">{parcel.imageFilename}</span>
            </div>
            <p className="text-[11px] text-slate-500 text-center">
              Connect Supabase Storage to display synced mobile camera label photos at full resolution.
            </p>
          </div>
        )}

        {/* Zoom Controls */}
        <div className="mt-5 inline-flex items-center gap-1 bg-dark-surface-container border border-dark-outline-variant rounded-full p-1">
          {(
            [
              { val: 1, label: 'Fit' },
              { val: 1.5, label: '1.5x' },
              { val: 2.5, label: '2.5x' },
            ] as const
          ).map((z) => (
            <button
              key={z.label}
              type="button"
              onClick={() => setZoom(z.val)}
              className={`px-4 py-1.5 rounded-full font-mono text-xs transition-colors ${
                zoom === z.val
                  ? 'bg-emerald text-on-emerald font-semibold'
                  : 'text-dark-on-surface hover:bg-dark-surface-container-high'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>
      </main>

      {/* Bottom Metadata & Action Footer */}
      <footer className="px-6 py-4 bg-dark-surface-container-low border-t border-dark-outline-variant flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="text-xs font-semibold text-dark-on-surface-variant">Stored Folder</span>
          <span className="font-mono text-xs text-emerald">{folder}</span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-xs text-dark-on-surface-variant tabular-nums">
            {formatBytes(parcel.imageSizeBytes)} · {parcel.imageWidth}×{parcel.imageHeight}
          </span>
          {imageUrl ? (
            <a
              href={imageUrl}
              download={parcel.imageFilename}
              className="inline-flex items-center gap-1.5 bg-emerald text-on-emerald px-4 py-2 rounded-md text-xs font-semibold hover:opacity-95"
            >
              <Download className="w-4 h-4" />
              Download JPG
            </a>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
