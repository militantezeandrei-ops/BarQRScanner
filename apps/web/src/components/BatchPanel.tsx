'use client';

import React from 'react';
import { Download, Layers } from 'lucide-react';
import { BatchRecord, formatShortDateTime, ParcelRecord } from '@scantrack/shared';
import { downloadParcelsCsv } from '@/lib/csvExport';

interface BatchPanelProps {
  batches: BatchRecord[];
  parcels: ParcelRecord[];
  onUpdateBatchStatus?: (batchId: string, status: 'closed' | 'exported') => Promise<void> | void;
}

export function BatchPanel({ batches, parcels, onUpdateBatchStatus }: BatchPanelProps) {
  if (batches.length === 0) {
    return (
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-8 text-center">
        <div className="w-10 h-10 rounded-full bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center mx-auto mb-3">
          <Layers className="w-5 h-5 text-light-on-surface-variant" />
        </div>
        <p className="text-sm font-medium text-light-on-surface">
          No batches recorded yet — start a batch in the ScanTrack mobile app.
        </p>
      </section>
    );
  }

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {batches.map((batch) => {
        const isActive = batch.status === 'active';
        const batchParcels = parcels.filter((p) => p.batchId === batch.id);
        const hasParcels = batchParcels.length > 0;
        return (
          <article
            key={batch.id}
            className={`bg-light-surface-container-lowest rounded-lg p-5 shadow-sm flex flex-col justify-between gap-4 ${
              isActive
                ? 'border-2 border-emerald'
                : 'border border-light-outline-variant'
            }`}
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                  {batch.code}
                </span>
                {isActive ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-tint text-on-emerald-tint text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald" />
                    Recording
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-light-on-surface-variant capitalize">
                    {batch.status}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-light-primary shrink-0" />
                <h3 className="font-semibold text-base text-light-on-surface">{batch.name}</h3>
              </div>

              <p className="text-xs text-light-on-surface-variant tabular-nums">
                {batch.parcelCount.toLocaleString()} parcels · {batch.duplicateCount} duplicates ·{' '}
                {batch.imageCount.toLocaleString()} images
              </p>
              <p className="text-xs text-light-outline tabular-nums">
                Started {formatShortDateTime(batch.startedAt)} · {batch.staffName}
              </p>
            </div>

            <div className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-light-on-surface-variant">{batch.hubName}</span>
              <div className="flex items-center gap-2">
                {isActive && onUpdateBatchStatus ? (
                  <button
                    type="button"
                    onClick={() => onUpdateBatchStatus(batch.id, 'closed')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
                  >
                    Close Batch
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!hasParcels}
                  title={!hasParcels ? 'No parcels in this batch' : undefined}
                  onClick={() => {
                    if (!hasParcels) return;
                    downloadParcelsCsv(
                      batchParcels,
                      'batch_' + batch.code.replace('#', '')
                    );
                    if (onUpdateBatchStatus && batch.status === 'closed') {
                      onUpdateBatchStatus(batch.id, 'exported');
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md border text-xs font-semibold ${
                    hasParcels
                      ? 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
                      : 'bg-light-surface-container-low/50 border-light-outline-variant/60 text-light-outline cursor-not-allowed'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}
