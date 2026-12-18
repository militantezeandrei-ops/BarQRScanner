import { createAudioPlayer, AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const successBellAsset = require('../../assets/sounds/success-bell.wav');
const duplicateAlertAsset = require('../../assets/sounds/duplicate-alert.wav');

let successPlayer: AudioPlayer | null = null;
let duplicatePlayer: AudioPlayer | null = null;

function ensurePlayers(): void {
  if (!successPlayer) {
    successPlayer = createAudioPlayer(successBellAsset);
  }
  if (!duplicatePlayer) {
    duplicatePlayer = createAudioPlayer(duplicateAlertAsset);
  }
}

export async function playSuccessBell(enabled: boolean): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (!enabled) return;
    ensurePlayers();
    if (successPlayer) {
      successPlayer.seekTo(0);
      successPlayer.play();
    }
  } catch {
    // Gracefully ignore audio errors on simulators/web
  }
}

export async function playDuplicateAlert(enabled: boolean): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    if (!enabled) return;
    ensurePlayers();
    if (duplicatePlayer) {
      duplicatePlayer.seekTo(0);
      duplicatePlayer.play();
    }
  } catch {
    // Gracefully ignore audio errors on simulators/web
  }
}

export function releaseSoundPlayers(): void {
  try {
    successPlayer?.remove();
    duplicatePlayer?.remove();
  } catch {
    // Ignore cleanup errors
  } finally {
    successPlayer = null;
    duplicatePlayer = null;
  }
}
