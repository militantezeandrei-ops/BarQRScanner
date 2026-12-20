import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as Haptics from 'expo-haptics';

export interface AudioStatus {
  mediaVolume: number;
  mediaMaxVolume: number;
  notifVolume: number;
  notifMaxVolume: number;
  ringerMode: number;
  loaded: boolean;
}

export interface SoundPlayResult {
  played: boolean;
  muted: boolean;
  engine?: string;
  mediaVolume?: number;
  mediaMaxVolume?: number;
  notifVolume?: number;
  notifMaxVolume?: number;
  ringerMode?: number;
}

interface ScanBeeperNativeModule {
  preload: () => AudioStatus;
  playSuccess: () => SoundPlayResult;
  playDuplicate: () => SoundPlayResult;
  getAudioStatus: () => AudioStatus;
}

const nativeBeeper =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<ScanBeeperNativeModule>('ScanBeeper')
    : null;

export async function preloadSounds(): Promise<void> {
  if (Platform.OS !== 'android' || !nativeBeeper) return;
  try {
    nativeBeeper.preload();
  } catch {
    // Gracefully ignore native preload errors
  }
}

export function getAudioStatus(): AudioStatus | null {
  if (Platform.OS !== 'android' || !nativeBeeper) return null;
  try {
    return nativeBeeper.getAudioStatus();
  } catch {
    return null;
  }
}

export async function playSuccessBell(enabled: boolean): Promise<SoundPlayResult> {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  if (!enabled || Platform.OS === 'web') {
    return { played: false, muted: false };
  }

  if (Platform.OS === 'android' && nativeBeeper) {
    try {
      return nativeBeeper.playSuccess();
    } catch {
      return { played: false, muted: false, engine: 'error' };
    }
  }

  return { played: false, muted: false };
}

export async function playDuplicateAlert(enabled: boolean): Promise<SoundPlayResult> {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  if (!enabled || Platform.OS === 'web') {
    return { played: false, muted: false };
  }

  if (Platform.OS === 'android' && nativeBeeper) {
    try {
      return nativeBeeper.playDuplicate();
    } catch {
      return { played: false, muted: false, engine: 'error' };
    }
  }

  return { played: false, muted: false };
}

export function releaseSoundPlayers(): void {
  // Native ScanBeeperModule cleans up SoundPool and ToneGenerator instances in OnDestroy.
}
