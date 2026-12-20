import AsyncStorage from '@react-native-async-storage/async-storage';

const DELETE_PASSWORD_STORAGE_KEY = 'scantrack_delete_password_hash_v1';
const HASH_SALT = 'st_ph_clear_v1::';

/**
 * Pure-JS deterministic salted hash (FNV-1a + DJB2 combined hex digest)
 * so password protection works offline without extra native crypto modules.
 */
function hashDeletePassword(password: string): string {
  const input = `${HASH_SALT}${password}`;
  let fnv = 0x811c9dc5;
  let djb = 5381;

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 0x01000193);
    djb = (Math.imul(djb, 33) ^ code) >>> 0;
  }

  const partA = (fnv >>> 0).toString(16).padStart(8, '0');
  const partB = (djb >>> 0).toString(16).padStart(8, '0');
  return `v1:${partA}${partB}`;
}

export async function hasDeletePassword(): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(DELETE_PASSWORD_STORAGE_KEY);
    return Boolean(stored && stored.trim().length > 0);
  } catch {
    return false;
  }
}

export async function setDeletePassword(password: string): Promise<void> {
  const trimmed = password.trim();
  if (trimmed.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  const digest = hashDeletePassword(trimmed);
  await AsyncStorage.setItem(DELETE_PASSWORD_STORAGE_KEY, digest);
}

export async function verifyDeletePassword(password: string): Promise<boolean> {
  const trimmed = password.trim();
  if (!trimmed) return false;
  try {
    const stored = await AsyncStorage.getItem(DELETE_PASSWORD_STORAGE_KEY);
    if (!stored) return false;
    return stored === hashDeletePassword(trimmed);
  } catch {
    return false;
  }
}
