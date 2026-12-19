import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StaffProfile } from '@scantrack/shared';

const PROFILE_STORAGE_KEY = 'scantrack_personal_profile_v1';

const DEFAULT_PERSONAL_PROFILE: StaffProfile = {
  id: 'personal-device',
  staffCode: 'PERSONAL',
  fullName: 'Personal Scanner',
  email: 'local@device',
  role: 'admin',
  hubName: 'Personal Hub',
  bayName: 'Local Device',
};

interface AuthState {
  profile: StaffProfile;
  isAuthenticated: boolean;
  isLoading: boolean;
  isOfflineSession: boolean;
  hydrateSession: () => Promise<void>;
  updateProfile: (partial: Partial<StaffProfile>) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  profile: DEFAULT_PERSONAL_PROFILE,
  isAuthenticated: true,
  isLoading: false,
  isOfflineSession: false,

  hydrateSession: async () => {
    try {
      const saved = await AsyncStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<StaffProfile>;
        set({
          profile: { ...DEFAULT_PERSONAL_PROFILE, ...parsed },
          isAuthenticated: true,
          isLoading: false,
          isOfflineSession: false,
        });
        return;
      }
    } catch {
      // Fall back to default personal profile
    }
    set({
      profile: DEFAULT_PERSONAL_PROFILE,
      isAuthenticated: true,
      isLoading: false,
      isOfflineSession: false,
    });
  },

  updateProfile: async (partial) => {
    const nextProfile: StaffProfile = {
      ...get().profile,
      ...partial,
    };
    set({ profile: nextProfile });
    try {
      await AsyncStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    } catch {
      // Ignore storage write error
    }
  },
}));
