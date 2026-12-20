import { create } from 'zustand';
import NetInfo from '@react-native-community/netinfo';
import type { SyncQueueItem } from '@scantrack/shared';
import { getSyncQueueStats, listSyncQueue } from '../lib/sqlite';
import { processSyncQueue, SyncRunResult } from '../lib/syncQueue';
import { isSupabaseConfigured, testSupabaseConnection } from '../lib/supabase';
import { useNotificationStore } from './useNotificationStore';

export type DbConnectionStatus = 'not_configured' | 'checking' | 'connected' | 'error';

interface SyncState {
  isOnline: boolean;
  connectionType: string;
  dbStatus: DbConnectionStatus;
  dbMessage: string;
  dbLatencyMs: number | null;
  queueItems: SyncQueueItem[];
  pendingCount: number;
  pendingBytes: number;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  initNetworkListener: () => () => void;
  checkDatabaseConnection: () => Promise<void>;
  refreshQueueStats: () => Promise<void>;
  recordEnqueuedItem: (sizeBytes?: number) => void;
  refreshQueue: (limit?: number) => Promise<void>;
  triggerSyncNow: () => Promise<SyncRunResult>;
}

const syncCompleteListeners = new Set<() => void>();
let resyncRequested = false;

export function registerSyncCompleteListener(listener: () => void): () => void {
  syncCompleteListeners.add(listener);
  return () => {
    syncCompleteListeners.delete(listener);
  };
}

export const useSyncStore = create<SyncState>((set, get) => ({
  isOnline: true,
  connectionType: 'Wi-Fi',
  dbStatus: isSupabaseConfigured ? 'checking' : 'not_configured',
  dbMessage: isSupabaseConfigured
    ? 'Checking database...'
    : 'Local only · No database keys',
  dbLatencyMs: null,
  queueItems: [],
  pendingCount: 0,
  pendingBytes: 0,
  isSyncing: false,
  lastSyncedAt: null,

  checkDatabaseConnection: async () => {
    if (!isSupabaseConfigured) {
      set({
        dbStatus: 'not_configured',
        dbMessage: 'Local only · No database keys',
        dbLatencyMs: null,
      });
      return;
    }

    set({ dbStatus: 'checking', dbMessage: 'Checking database...' });
    const result = await testSupabaseConnection();
    set({
      dbStatus: result.status,
      dbMessage: result.message,
      dbLatencyMs: result.latencyMs ?? null,
    });
  },

  initNetworkListener: () => {
    if (isSupabaseConfigured) {
      void get().checkDatabaseConnection();
    }

    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      const label =
        state.type === 'wifi'
          ? 'Wi-Fi'
          : state.type === 'cellular'
          ? 'Cellular'
          : online
          ? 'Online'
          : 'Offline';

      const wasOffline = !get().isOnline;
      set({ isOnline: online, connectionType: label });

      // Check database and flush SQLite sync queue when connectivity returns
      if (online && wasOffline) {
        if (isSupabaseConfigured) {
          void get().checkDatabaseConnection();
        }
        if (isSupabaseConfigured && get().pendingCount > 0) {
          get().triggerSyncNow().catch(() => {});
        }
      }
    });
    return unsubscribe;
  },

  refreshQueueStats: async () => {
    const stats = await getSyncQueueStats();
    set({
      pendingCount: stats.count,
      pendingBytes: stats.totalBytes,
    });
  },

  recordEnqueuedItem: (sizeBytes = 256) => {
    set((s) => ({
      pendingCount: s.pendingCount + 1,
      pendingBytes: s.pendingBytes + sizeBytes,
    }));
  },

  refreshQueue: async (limit?: number) => {
    const [stats, items] = await Promise.all([
      getSyncQueueStats(),
      listSyncQueue(limit),
    ]);
    set({
      queueItems: items,
      pendingCount: stats.count,
      pendingBytes: stats.totalBytes,
    });
  },

  triggerSyncNow: async () => {
    if (!isSupabaseConfigured) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingCount: get().pendingCount,
        skippedNotConfigured: true,
      };
    }

    if (get().isSyncing) {
      resyncRequested = true;
      return { syncedCount: 0, failedCount: 0, remainingCount: get().pendingCount };
    }
    set({ isSyncing: true });
    let result: SyncRunResult = { syncedCount: 0, failedCount: 0, remainingCount: get().pendingCount };
    try {
      result = await processSyncQueue();
      await get().refreshQueue(50);
      set({
        isSyncing: false,
        lastSyncedAt: result.syncedCount > 0 ? new Date().toISOString() : get().lastSyncedAt,
      });
      if (result.skippedNotConfigured) {
        return result;
      }
      if (result.syncedCount > 0 && result.failedCount === 0) {
        useNotificationStore.getState().notify({
          type: 'sync',
          title: 'Synced to Database',
          subtitle: `${result.syncedCount} barcode text record${result.syncedCount === 1 ? '' : 's'} saved`,
          badge: 'DB',
        });
      } else if (result.failedCount > 0) {
        useNotificationStore.getState().notify({
          type: 'error',
          title: 'Sync Incomplete',
          subtitle: `${result.failedCount} failed · ${result.remainingCount} queued`,
          badge: 'ERR',
        });
      }
      return result;
    } catch {
      result = { syncedCount: 0, failedCount: 1, remainingCount: get().pendingCount };
      set({ isSyncing: false });
      return result;
    } finally {
      if (result.syncedCount > 0 || result.failedCount > 0) {
        syncCompleteListeners.forEach((listener) => {
          try {
            listener();
          } catch {
            // Isolate listener errors
          }
        });
      }
      if (resyncRequested && get().isOnline) {
        resyncRequested = false;
        void get().triggerSyncNow();
      } else {
        resyncRequested = false;
      }
    }
  },
}));
