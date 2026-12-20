'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, QrCode, X } from 'lucide-react';
import { formatDateTime, ParcelRecord } from '@scantrack/shared';

interface ImageViewerModalProps {
  parcel: ParcelRecord | null;
  onClose: () => void;
}

export function ImageViewerModal({ parcel, onClose }: ImageViewerModalProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopied(false);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [parcel]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!parcel) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [parcel, onClose]);

  if (!parcel) return null;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(parcel.trackingNumber);
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-dark-surface/95 backdrop-blur-sm flex flex-col justify-between text-dark-on-surface"
      role="dialog"
      aria-modal="true"
      aria-label={`Scan details for ${parcel.trackingNumber}`}
    >
      <header className="px-6 py-4 bg-dark-surface-container-low border-b border-dark-outline-variant flex items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h2 className="font-mono text-sm font-semibold text-dark-on-surface truncate tabular-nums">
            {parcel.trackingNumber}
          </h2>
          <span className="text-xs text-dark-on-surface-variant tabular-nums">
            {parcel.courier} · {formatDateTime(parcel.scannedAt)}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close viewer"
          className="w-9 h-9 rounded-full bg-dark-surface-container border border-dark-outline flex items-center justify-center hover:bg-dark-surface-container-high transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white text-slate-900 rounded-md p-6 border-2 border-dark-outline shadow-xl flex flex-col gap-4">
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
            <span className="font-bold text-2xl tracking-tight">{parcel.courier}</span>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 border border-slate-300">
              {parcel.barcodeFormat}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="font-mono text-xl font-semibold tabular-nums break-all">
              {parcel.trackingNumber}
            </span>
            <span className="text-xs text-slate-600 tabular-nums">
              {formatDateTime(parcel.scannedAt)}
            </span>
          </div>

          <div className="h-24 rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center">
            <QrCode className="w-12 h-12 text-slate-800" />
          </div>

          <p className="text-[11px] text-slate-500 text-center">
            Photos stay local on the phone.
          </p>
        </div>
      </main>

      <footer className="px-6 py-4 bg-dark-surface-container-low border-t border-dark-outline-variant flex items-center justify-end">
        <button
          type="button"
          onClick={handleCopyText}
          className="inline-flex items-center gap-1.5 bg-emerald text-on-emerald px-4 py-2 rounded-md text-xs font-semibold hover:opacity-95 transition-opacity"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? 'Copied!' : 'Copy Code'}
        </button>
      </footer>
    </div>
  );
}
