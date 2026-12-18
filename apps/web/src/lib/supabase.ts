import { createClient, SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured =
  Boolean(url) && Boolean(key) && !url.includes('your-project-ref');

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, key)
  : null;

export const PARCEL_IMAGES_BUCKET = 'parcel-images';

export async function getParcelSignedImageUrl(imagePath: string): Promise<string | null> {
  if (!supabase || !imagePath) return null;
  const { data, error } = await supabase.storage
    .from(PARCEL_IMAGES_BUCKET)
    .createSignedUrl(imagePath, 3600);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
