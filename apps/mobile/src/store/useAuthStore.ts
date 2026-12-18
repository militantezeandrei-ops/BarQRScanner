import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StaffProfile } from '@scantrack/shared';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const SESSION_KEY = 'scantrack_staff_session_v1';

const DEFAULT_STAFF: StaffProfile = {
  id: 'staff-wh-4082',
  staffCode: 'WH-4082',
  fullName: 'Marcus Vance',
  email: 'm.vance@scantrack.hub',
  role: 'supervisor',
  hubName: 'ORD-North Distribution Hub',
  bayName: 'Bay 4',
};

interface AuthState {
  profile: StaffProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isOfflineSession: boolean;
  error: string | null;
  hydrateSession: () => Promise<void>;
  signIn: (identifier: string, password: string, keepSignedIn: boolean) => Promise<boolean>;
  signInOfflineDemo: (staffCode?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  profile: null,
  isAuthenticated: false,
  isLoading: true,
  isOfflineSession: false,
  error: null,

  hydrateSession: async () => {
    set({ isLoading: true });
    try {
      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          const user = data.session.user;
          const { data: dbProfile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single();

          const profile: StaffProfile = dbProfile
            ? {
                id: dbProfile.id,
                staffCode: dbProfile.staff_code,
                fullName: dbProfile.full_name,
                email: dbProfile.email,
                role: dbProfile.role,
                hubName: dbProfile.hub_name,
                bayName: dbProfile.bay_name,
              }
            : {
                ...DEFAULT_STAFF,
                id: user.id,
                email: user.email ?? DEFAULT_STAFF.email,
              };

          set({ profile, isAuthenticated: true, isOfflineSession: false, isLoading: false });
          return;
        }
      }

      const cached = await AsyncStorage.getItem(SESSION_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as StaffProfile;
        set({ profile: parsed, isAuthenticated: true, isOfflineSession: true, isLoading: false });
        return;
      }
    } catch {
      // Fallback to logged out state
    }
    set({ isLoading: false });
  },

  signIn: async (identifier, password, keepSignedIn) => {
    set({ error: null, isLoading: true });
    const trimmed = identifier.trim();

    if (!trimmed || !password.trim()) {
      set({ error: 'Enter your staff ID/email and PIN or password.', isLoading: false });
      return false;
    }

    if (isSupabaseConfigured && supabase && trimmed.includes('@')) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmed,
        password,
      });

      if (error || !data.user) {
        set({ error: error?.message ?? 'Sign-in failed.', isLoading: false });
        return false;
      }

      const profile: StaffProfile = {
        ...DEFAULT_STAFF,
        id: data.user.id,
        email: data.user.email ?? trimmed,
      };
      if (keepSignedIn) {
        await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(profile));
      }
      set({ profile, isAuthenticated: true, isOfflineSession: false, isLoading: false });
      return true;
    }

    // Staff badge ID / Offline bay sign-in
    const staffProfile: StaffProfile = {
      ...DEFAULT_STAFF,
      staffCode: trimmed.includes('@') ? DEFAULT_STAFF.staffCode : trimmed.toUpperCase(),
      email: trimmed.includes('@') ? trimmed : DEFAULT_STAFF.email,
    };

    if (keepSignedIn) {
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(staffProfile));
    }
    set({
      profile: staffProfile,
      isAuthenticated: true,
      isOfflineSession: !isSupabaseConfigured,
      isLoading: false,
    });
    return true;
  },

  signInOfflineDemo: async (staffCode = 'WH-4082') => {
    const profile: StaffProfile = { ...DEFAULT_STAFF, staffCode };
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(profile));
    set({ profile, isAuthenticated: true, isOfflineSession: true, error: null });
  },

  signOut: async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    await AsyncStorage.removeItem(SESSION_KEY);
    set({ profile: null, isAuthenticated: false, isOfflineSession: false });
  },
}));
