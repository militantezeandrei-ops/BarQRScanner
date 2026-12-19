import { create } from 'zustand';
import NetInfo from '@react-native-community/netinfo';
import type { SyncQueueItem } from '@scantrack/shared';
import { listSyncQueue } from '../lib/sqlite';
import { processSyncQueue, SyncRunResult } from '../lib/syncQueue';
import { useNotificationStore } from './useNotificationStore';

interface SyncState {
  isOnline: boolean;
  connectionType: string;
  queueItems: SyncQueueItem[];
  pendingCount: number;
  pendingBytes: number;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  initNetworkListener: () => () => void;
  refreshQueue: () => Promise<void>;
  triggerSyncNow: () => Promise<SyncRunResult>;
}

export const useSyncStore = create<SyncState>((set, get) => ({
  isOnline: true,
  connectionType: 'Wi-Fi',
  queueItems: [],
  pendingCount: 0,
  pendingBytes: 0,
  isSyncing: false,
  lastSyncedAt: new Date().toISOString(),

  initNetworkListener: () => {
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

      // Automatically flush SQLite sync queue when connectivity returns
      if (online && wasOffline && get().pendingCount > 0) {
        get().triggerSyncNow().catch(() => {});
      }
    });
    return unsubscribe;
  },

  refreshQueue: async () => {
    const items = await listSyncQueue();
    const totalBytes = items.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
    set({
      queueItems: items,
      pendingCount: items.length,
      pendingBytes: totalBytes,
    });
  },

  triggerSyncNow: async () => {
    if (get().isSyncing) {
      return { syncedCount: 0, failedCount: 0, remainingCount: get().pendingCount };
    }
    set({ isSyncing: true });
    try {
      const result = await processSyncQueue();
      await get().refreshQueue();
      set({
        isSyncing: false,
        lastSyncedAt: result.syncedCount > 0 ? new Date().toISOString() : get().lastSyncedAt,
      });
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
      set({ isSyncing: false });
      return { syncedCount: 0, failedCount: 1, remainingCount: get().pendingCount };
    }
  },
}));
