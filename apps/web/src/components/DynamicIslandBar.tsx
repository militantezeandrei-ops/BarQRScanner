'use client';

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Info,
  Layers,
  Package,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';

export type WebIslandNotificationType = 'success' | 'sync' | 'info' | 'error';

export interface WebIslandNotification {
  id: string;
  type: WebIslandNotificationType;
  title: string;
  subtitle?: string;
}

interface DynamicIslandBarProps {
  activeTab: 'parcels' | 'batches';
  onTabChange: (tab: 'parcels' | 'batches') => void;
  parcelCount: number;
  batchCount: number;
  isSupabaseConfigured: boolean;
  loading: boolean;
  onRefresh: () => void;
  onExportAll: () => void;
  notification: WebIslandNotification | null;
  onDismissNotification: () => void;
}

function getNotificationStyles(type: WebIslandNotificationType) {
  switch (type) {
    case 'success':
      return {
        badge: 'bg-emerald/15 text-emerald border-emerald/30',
        dot: 'bg-emerald',
        Icon: CheckCircle2,
      };
    case 'sync':
      return {
        badge: 'bg-emerald/15 text-emerald border-emerald/30',
        dot: 'bg-emerald',
        Icon: RefreshCw,
      };
    case 'error':
      return {
        badge: 'bg-dark-error/15 text-dark-error border-dark-error/30',
        dot: 'bg-dark-error',
        Icon: AlertCircle,
      };
    case 'info':
    default:
      return {
        badge: 'bg-sky-400/15 text-sky-400 border-sky-400/30',
        dot: 'bg-sky-400',
        Icon: Info,
      };
  }
}

/**
 * Floating centered Dynamic Island capsule for navigation and live notifications.
 * Morphs smoothly between the compact navigation controls and active status alerts.
 */
export function DynamicIslandBar({
  activeTab,
  onTabChange,
  parcelCount,
  batchCount,
  isSupabaseConfigured,
  loading,
  onRefresh,
  onExportAll,
  notification,
  onDismissNotification,
}: DynamicIslandBarProps) {
  const notifStyles = notification ? getNotificationStyles(notification.type) : null;

  return (
    <nav
      aria-label="Primary dashboard navigation and status"
      className="sticky top-3 z-40 mx-auto w-fit max-w-[95vw]"
    >
      <div className="bg-[#0B0F14] border border-dark-outline-variant rounded-full shadow-xl text-dark-on-surface px-2.5 py-2 transition-all duration-300 ease-out overflow-x-auto">
        {notification && notifStyles ? (
          <div
            key={notification.id}
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 px-1.5 min-w-[260px] max-w-[90vw] transition-all duration-300 ease-out"
          >
            <div
              className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 ${notifStyles.badge}`}
            >
              <notifStyles.Icon
                className={`w-3.5 h-3.5 ${notification.type === 'sync' ? 'animate-spin' : ''}`}
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={`w-1.5 h-1.5 rounded-full ${notifStyles.dot}`} />
                <span className="text-xs font-semibold text-dark-on-surface whitespace-nowrap">
                  {notification.title}
                </span>
              </div>
              {notification.subtitle ? (
                <span className="font-mono text-[11px] text-dark-on-surface-variant truncate max-w-[240px]">
                  {notification.subtitle}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={onDismissNotification}
              aria-label="Dismiss notification"
              className="w-6 h-6 rounded-full flex items-center justify-center text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 whitespace-nowrap transition-all duration-300 ease-out">
            {/* ScanTrack Brand Mini-Badge + Live Status Dot */}
            <div className="flex items-center gap-2 pl-1 pr-1.5 shrink-0">
              <div className="w-7 h-7 rounded-full bg-[#10B981] flex items-center justify-center">
                <QrCode className="w-4 h-4 text-[#002113]" />
              </div>
              <span className="hidden sm:inline text-xs font-semibold tracking-tight text-dark-on-surface">
                ScanTrack
              </span>
              <span
                title={
                  isSupabaseConfigured
                    ? 'Supabase PostgreSQL Connected'
                    : 'Demo Mode (Configure .env)'
                }
                aria-label={isSupabaseConfigured ? 'Supabase connected' : 'Demo mode'}
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isSupabaseConfigured ? 'bg-[#10B981]' : 'bg-warning'
                }`}
              />
            </div>

            <span className="h-5 w-px bg-dark-outline-variant shrink-0" aria-hidden="true" />

            {/* View Tabs */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('parcels')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  activeTab === 'parcels'
                    ? 'bg-[#10B981] text-[#002113]'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                Parcels ({parcelCount})
              </button>

              <button
                type="button"
                onClick={() => onTabChange('batches')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  activeTab === 'batches'
                    ? 'bg-[#10B981] text-[#002113]'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Batches ({batchCount})
              </button>
            </div>

            <span className="h-5 w-px bg-dark-outline-variant shrink-0" aria-hidden="true" />

            {/* Quick Actions */}
            <div className="flex items-center gap-1 pr-0.5 shrink-0">
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Refresh database records"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-dark-on-surface bg-dark-surface-container border border-dark-outline-variant hover:bg-dark-surface-container-high disabled:opacity-60 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={onExportAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-dark-on-surface bg-dark-surface-container border border-dark-outline-variant hover:bg-dark-surface-container-high transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export CSV</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
