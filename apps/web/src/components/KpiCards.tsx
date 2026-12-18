'use client';

import React from 'react';
import { AlertTriangle, Camera, Package, Truck } from 'lucide-react';
import { formatBytes, ParcelRecord } from '@scantrack/shared';

interface KpiCardsProps {
  parcels: ParcelRecord[];
}

export function KpiCards({ parcels }: KpiCardsProps) {
  const verified = parcels.filter((p) => p.status === 'verified').length;
  const duplicates = parcels.filter((p) => p.status === 'duplicate').length;
  const dupRate = parcels.length > 0 ? ((duplicates / parcels.length) * 100).toFixed(1) : '0.0';
  const totalBytes = parcels.reduce((acc, p) => acc + (p.imageSizeBytes || 0), 0);
  const couriers = Array.from(new Set(parcels.map((p) => p.courier)));

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 shadow-sm flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-light-on-surface-variant">
            Today&apos;s scans
          </span>
          <Package className="w-4 h-4 text-light-primary" />
        </div>
        <p className="text-3xl font-bold text-light-on-surface tabular-nums">
          {verified.toLocaleString()}
        </p>
        <span className="text-xs text-light-primary tabular-nums">Verified parcel records</span>
      </article>

      <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 shadow-sm flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-light-on-surface-variant">
            Duplicates blocked
          </span>
          <AlertTriangle className="w-4 h-4 text-light-error" />
        </div>
        <p className="text-3xl font-bold text-light-on-surface tabular-nums">
          {duplicates.toLocaleString()}
        </p>
        <span className="text-xs text-light-on-surface-variant tabular-nums">
          {dupRate}% duplicate rate
        </span>
      </article>

      <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 shadow-sm flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-light-on-surface-variant">Label images</span>
          <Camera className="w-4 h-4 text-light-primary" />
        </div>
        <p className="text-3xl font-bold text-light-on-surface tabular-nums">
          {parcels.length.toLocaleString()}
        </p>
        <span className="text-xs text-light-on-surface-variant tabular-nums">
          {formatBytes(totalBytes)} organized
        </span>
      </article>

      <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 shadow-sm flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-light-on-surface-variant">
            Couriers active
          </span>
          <Truck className="w-4 h-4 text-light-primary" />
        </div>
        <p className="text-3xl font-bold text-light-on-surface tabular-nums">
          {couriers.length}
        </p>
        <span className="text-xs text-light-on-surface-variant truncate">
          {couriers.join(', ') || 'None'}
        </span>
      </article>
    </section>
  );
}
