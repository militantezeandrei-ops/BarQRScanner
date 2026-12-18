'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Cloud,
  Download,
  Layers,
  LogOut,
  Package,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import type { BatchRecord, ParcelRecord } from '@scantrack/shared';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { DEMO_BATCHES, DEMO_PARCELS } from '@/lib/mockData';
import { downloadParcelsCsv } from '@/lib/csvExport';
import { KpiCards } from '@/components/KpiCards';
import { ParcelTable } from '@/components/ParcelTable';
import { BatchPanel } from '@/components/BatchPanel';
import { ImageViewerModal } from '@/components/ImageViewerModal';

type AdminTab = 'parcels' | 'batches';

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('parcels');
  const [parcels, setParcels] = useState<ParcelRecord[]>(DEMO_PARCELS);
  const [batches, setBatches] = useState<BatchRecord[]>(DEMO_BATCHES);
  const [loading, setLoading] = useState(false);
  const [viewerParcel, setViewerParcel] = useState<ParcelRecord | null>(null);
  const [userEmail, setUserEmail] = useState<string>('M. Vance (Admin)');

  const fetchDashboardData = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setLoading(true);
    try {
      const [{ data: sessionData }, { data: parcelRows }, { data: batchRows }] =
        await Promise.all([
          supabase.auth.getSession(),
          supabase
            .from('parcels')
            .select('*')
            .order('scanned_at', { ascending: false })
            .limit(500),
          supabase
            .from('batches')
            .select('*')
            .order('started_at', { ascending: false })
            .limit(50),
        ]);

      if (sessionData?.session?.user?.email) {
        setUserEmail(sessionData.session.user.email);
      }

      if (parcelRows && parcelRows.length > 0) {
        setParcels(
          parcelRows.map((r) => ({
            id: String(r.id),
            trackingNumber: String(r.tracking_number),
            courier: r.courier,
            serviceLevel: r.service_level ?? undefined,
            barcodeFormat: r.barcode_format ?? 'CODE-128',
            status: r.status,
            batchId: String(r.batch_id ?? ''),
            batchCode: String(r.batch_code ?? '#B-402'),
            staffId: String(r.staff_id ?? ''),
            staffName: String(r.staff_name ?? 'Staff'),
            staffCode: String(r.staff_code ?? 'WH-0000'),
            scannedAt: String(r.scanned_at),
            localImageUri: null,
            remoteImagePath: r.image_path ?? null,
            remoteImageUrl: r.image_url ?? null,
            imageFilename: String(r.image_filename ?? `${r.tracking_number}.jpg`),
            imageSizeBytes: Number(r.image_size_bytes ?? 0),
            imageWidth: Number(r.image_width ?? 1600),
            imageHeight: Number(r.image_height ?? 1200),
            syncStatus: 'synced',
          }))
        );
      }

      if (batchRows && batchRows.length > 0) {
        setBatches(
          batchRows.map((b) => ({
            id: String(b.id),
            code: String(b.code),
            name: String(b.name),
            status: b.status,
            startedAt: String(b.started_at),
            closedAt: b.closed_at ? String(b.closed_at) : null,
            staffId: String(b.staff_id ?? ''),
            staffName: String(b.staff_name ?? 'Staff'),
            hubName: String(b.hub_name ?? 'ORD-North Distribution Hub'),
            parcelCount: Number(b.parcel_count ?? 0),
            duplicateCount: Number(b.duplicate_count ?? 0),
            imageCount: Number(b.image_count ?? 0),
            synced: true,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant px-6 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-emerald flex items-center justify-center">
            <QrCode className="w-5 h-5 text-on-emerald" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-light-on-surface">
              ScanTrack Admin Dashboard
            </h1>
            <p className="text-xs text-light-on-surface-variant">
              ORD-North Distribution Hub · {userEmail}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-tint text-on-emerald-tint text-xs font-semibold">
            <Cloud className="w-3.5 h-3.5" />
            {isSupabaseConfigured ? 'Supabase PostgreSQL Connected' : 'Demo Mode (Configure .env)'}
          </span>

          <button
            type="button"
            onClick={fetchDashboardData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <Link
            href="/login"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-error hover:bg-duplicate-tint"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-6 flex flex-col gap-6">
        {/* Hero Operational Banner */}
        <section className="bg-dark-surface text-dark-on-surface rounded-lg p-6 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-dark-surface-container text-emerald text-xs font-semibold">
                LIVE OPERATIONS
              </span>
              <span className="font-mono text-xs text-dark-on-surface-variant">
                Click any row&apos;s photo icon to open the full-screen label viewer
              </span>
            </div>
            <h2 className="text-xl font-semibold">Central Parcel &amp; Batch Registry</h2>
          </div>

          <button
            type="button"
            onClick={() => downloadParcelsCsv(parcels, 'scantrack_all_records')}
            className="inline-flex items-center justify-center gap-2 bg-emerald text-on-emerald px-4 py-2.5 rounded-md text-sm font-semibold hover:opacity-95 shrink-0"
          >
            <Download className="w-4 h-4" />
            Export All CSV ({parcels.length})
          </button>
        </section>

        {/* KPI Cards */}
        <KpiCards parcels={parcels} />

        {/* View Tabs */}
        <div className="flex items-center gap-2 border-b border-light-outline-variant pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('parcels')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'parcels'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
            }`}
          >
            <Package className="w-4 h-4" />
            Parcels ({parcels.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('batches')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'batches'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
            }`}
          >
            <Layers className="w-4 h-4" />
            Batches ({batches.length})
          </button>
        </div>

        {/* Active View */}
        {activeTab === 'parcels' ? (
          <ParcelTable parcels={parcels} onViewImage={(p) => setViewerParcel(p)} />
        ) : (
          <BatchPanel batches={batches} parcels={parcels} />
        )}
      </main>

      {/* Dedicated Image Viewer Modal — opened ONLY when clicking a parcel's photo icon */}
      <ImageViewerModal parcel={viewerParcel} onClose={() => setViewerParcel(null)} />
    </div>
  );
}
