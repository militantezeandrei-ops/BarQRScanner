import { create } from 'zustand';

export type IslandNotificationType = 'success' | 'duplicate' | 'sync' | 'info' | 'error';

export interface IslandNotification {
  id: string;
  type: IslandNotificationType;
  title: string;
  subtitle?: string;
  badge?: string;
  durationMs?: number;
  actionRoute?: string;
}

interface NotificationState {
  current: IslandNotification | null;
  notify: (input: Omit<IslandNotification, 'id'>) => void;
  dismiss: () => void;
}

let dismissTimer: ReturnType<typeof setTimeout> | null = null;

export const useNotificationStore = create<NotificationState>((set) => ({
  current: null,

  notify: (input) => {
    if (dismissTimer) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }

    const id = `island-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const durationMs = input.durationMs ?? 3200;

    set({
      current: {
        ...input,
        id,
        durationMs,
      },
    });

    if (durationMs > 0) {
      dismissTimer = setTimeout(() => {
        dismissTimer = null;
        set((state) => (state.current?.id === id ? { current: null } : state));
      }, durationMs);
    }
  },

  dismiss: () => {
    if (dismissTimer) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    set({ current: null });
  },
}));
