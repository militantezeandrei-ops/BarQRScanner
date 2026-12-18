'use client';

import React from 'react';
import { Download, Layers } from 'lucide-react';
import { BatchRecord, formatShortDateTime, ParcelRecord } from '@scantrack/shared';
import { downloadParcelsCsv } from '@/lib/csvExport';

interface BatchPanelProps {
  batches: BatchRecord[];
  parcels: ParcelRecord[];
}

export function BatchPanel({ batches, parcels }: BatchPanelProps) {
  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {batches.map((batch) => {
        const isActive = batch.status === 'active';
        const batchParcels = parcels.filter((p) => p.batchId === batch.id);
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

            <div className="pt-3 border-t border-light-outline-variant flex items-center justify-between">
              <span className="text-xs text-light-on-surface-variant">{batch.hubName}</span>
              <button
                type="button"
                onClick={() =>
                  downloadParcelsCsv(
                    batchParcels.length > 0 ? batchParcels : parcels,
                    `batch_${batch.code.replace('#', '')}`
                  )
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
