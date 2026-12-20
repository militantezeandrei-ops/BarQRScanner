import 'react-native-url-polyfill/auto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured =
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_ANON_KEY) &&
  !SUPABASE_URL.includes('your-project-ref');

export const supabaseUrlHost: string | null = (() => {
  if (!isSupabaseConfigured) return null;
  try {
    return new URL(SUPABASE_URL).host;
  } catch {
    return null;
  }
})();

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

export interface DatabaseCheckResult {
  ok: boolean;
  status: 'connected' | 'not_configured' | 'error';
  message: string;
  latencyMs?: number;
}

export async function testSupabaseConnection(): Promise<DatabaseCheckResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      status: 'not_configured',
      message: 'Not configured (Local SQLite only)',
    };
  }

  const start = Date.now();
  try {
    const { error } = await supabase
      .from('parcels')
      .select('id', { head: true, count: 'exact' })
      .limit(1);

    if (error) {
      return {
        ok: false,
        status: 'error',
        message: error.message,
      };
    }

    return {
      ok: true,
      status: 'connected',
      message: 'Connected to Supabase',
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to reach database',
    };
  }
}
