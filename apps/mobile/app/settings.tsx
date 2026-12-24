import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useScannerStore } from '../src/store/useScannerStore';
import { useSyncStore } from '../src/store/useSyncStore';
import { useNotificationStore } from '../src/store/useNotificationStore';
import { isSupabaseConfigured, supabaseUrlHost } from '../src/lib/supabase';
import {
  AudioStatus,
  getAudioStatus,
  playDuplicateAlert,
  playSuccessBell,
  SoundPlayResult,
} from '../src/lib/sound';
import {
  hasDeletePassword,
  setDeletePassword,
  verifyDeletePassword,
} from '../src/lib/deleteSecurity';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { ToggleSwitch } from '../src/components/ToggleSwitch';

type SecurityModalMode = 'set' | 'change' | 'confirm_delete' | null;

export default function SettingsScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const totalCount = useScannerStore((s) => s.totalCount);
  const settings = useScannerStore((s) => s.settings);
  const updateSetting = useScannerStore((s) => s.updateSetting);
  const clearAllData = useScannerStore((s) => s.clearAllData);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const isOnline = useSyncStore((s) => s.isOnline);
  const dbStatus = useSyncStore((s) => s.dbStatus);
  const dbMessage = useSyncStore((s) => s.dbMessage);
  const dbLatencyMs = useSyncStore((s) => s.dbLatencyMs);
  const checkDatabaseConnection = useSyncStore((s) => s.checkDatabaseConnection);

  const [audioStatus, setAudioStatus] = useState<AudioStatus | null>(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [modalMode, setModalMode] = useState<SecurityModalMode>(null);
  const [pendingDeleteAfterSet, setPendingDeleteAfterSet] = useState(false);
  const [currentInput, setCurrentInput] = useState('');
  const [newInput, setNewInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isFocused) {
      setAudioStatus(getAudioStatus());
      void hasDeletePassword().then(setHasPassword);
    }
  }, [isFocused]);

  const resetModalState = useCallback(() => {
    setCurrentInput('');
    setNewInput('');
    setConfirmInput('');
    setShowPassword(false);
    setModalError(null);
    setSubmitting(false);
  }, []);

  const closeModal = useCallback(() => {
    if (submitting) return;
    resetModalState();
    setPendingDeleteAfterSet(false);
    setModalMode(null);
  }, [submitting, resetModalState]);

  // Dismiss in-screen overlay cleanly with Android hardware back button
  useEffect(() => {
    if (modalMode === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeModal();
      return true;
    });
    return () => sub.remove();
  }, [modalMode, closeModal]);

  const openPasswordModal = (mode: Exclude<SecurityModalMode, null>, deleteAfter = false) => {
    resetModalState();
    setPendingDeleteAfterSet(deleteAfter);
    setModalMode(mode);
  };

  const handleSoundResult = (result: SoundPlayResult) => {
    setAudioStatus(getAudioStatus());
    if (result.muted) {
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Phone Volume Muted',
        subtitle: 'Turn up Media or Notification volume',
        badge: 'VOL',
      });
    }
  };

  const handleTestSuccess = () => {
    void playSuccessBell(true).then(handleSoundResult);
  };

  const handleTestDuplicate = () => {
    void playDuplicateAlert(true).then(handleSoundResult);
  };

  const handleToggleSuccessBell = (next: boolean) => {
    updateSetting('successBellEnabled', next);
    if (next) {
      handleTestSuccess();
    }
  };

  const handleToggleDuplicateSound = (next: boolean) => {
    updateSetting('duplicateSoundEnabled', next);
    if (next) {
      handleTestDuplicate();
    }
  };

  const handleClearAllPress = async () => {
    const exists = await hasDeletePassword();
    setHasPassword(exists);
    if (exists) {
      openPasswordModal('confirm_delete', false);
    } else {
      openPasswordModal('set', true);
    }
  };

  const handleSubmitModal = async () => {
    if (submitting || !modalMode) return;
    setModalError(null);

    if (modalMode === 'set') {
      const next = newInput.trim();
      const confirm = confirmInput.trim();
      if (next.length < 4) {
        setModalError('Password must be at least 4 characters.');
        return;
      }
      if (next !== confirm) {
        setModalError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        await setDeletePassword(next);
        setHasPassword(true);
        if (pendingDeleteAfterSet) {
          resetModalState();
          setPendingDeleteAfterSet(false);
          setModalMode('confirm_delete');
          return;
        }
        resetModalState();
        setModalMode(null);
        useNotificationStore.getState().notify({
          type: 'success',
          title: 'Delete Password Saved',
          subtitle: 'Clear All Local Data is now protected',
          badge: 'LOCK',
        });
      } catch (err) {
        setModalError(err instanceof Error ? err.message : 'Unable to save password.');
        setSubmitting(false);
      }
      return;
    }

    if (modalMode === 'change') {
      const curr = currentInput.trim();
      const next = newInput.trim();
      const confirm = confirmInput.trim();
      if (!curr) {
        setModalError('Enter your current password.');
        return;
      }
      setSubmitting(true);
      try {
        const ok = await verifyDeletePassword(curr);
        if (!ok) {
          setModalError('Current password is incorrect.');
          setSubmitting(false);
          return;
        }
        if (next.length < 4) {
          setModalError('New password must be at least 4 characters.');
          setSubmitting(false);
          return;
        }
        if (next !== confirm) {
          setModalError('New passwords do not match.');
          setSubmitting(false);
          return;
        }
        await setDeletePassword(next);
        setHasPassword(true);
        resetModalState();
        setModalMode(null);
        useNotificationStore.getState().notify({
          type: 'success',
          title: 'Password Updated',
          subtitle: 'Delete confirmation password changed',
          badge: 'LOCK',
        });
      } catch (err) {
        setModalError(err instanceof Error ? err.message : 'Unable to update password.');
        setSubmitting(false);
      }
      return;
    }

    // confirm_delete
    const entered = currentInput.trim();
    if (!entered) {
      setModalError('Enter your delete password to continue.');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await verifyDeletePassword(entered);
      if (!ok) {
        setModalError('Incorrect password.');
        setSubmitting(false);
        return;
      }
      await clearAllData();
      resetModalState();
      setModalMode(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to clear local data.');
      setSubmitting(false);
    }
  };

  const isPhoneVolumeMuted =
    audioStatus !== null &&
    audioStatus.mediaVolume === 0 &&
    audioStatus.notifVolume === 0;

  const dbBadgeBg =
    dbStatus === 'connected'
      ? 'bg-emerald-tint'
      : dbStatus === 'error'
      ? 'bg-duplicate-tint'
      : 'bg-warning-tint';
  const dbDot =
    dbStatus === 'connected'
      ? 'bg-emerald'
      : dbStatus === 'error'
      ? 'bg-duplicate'
      : 'bg-warning';
  const dbBadgeText =
    dbStatus === 'connected'
      ? 'text-on-emerald-tint'
      : dbStatus === 'error'
      ? 'text-on-duplicate-tint'
      : 'text-on-warning-tint';
  const dbShortLabel =
    dbStatus === 'connected'
      ? 'Connected'
      : dbStatus === 'checking'
      ? 'Checking...'
      : dbStatus === 'error'
      ? 'Error'
      : 'Local Only · Not Configured';

  const modalTitle =
    modalMode === 'confirm_delete'
      ? 'Confirm Clear All Data'
      : modalMode === 'change'
      ? 'Change Delete Password'
      : 'Set Delete Password';

  const modalSubtitle =
    modalMode === 'confirm_delete'
      ? `Enter your password to permanently delete all ${totalCount} scan record${
          totalCount === 1 ? '' : 's'
        } and local photos from this phone.`
      : modalMode === 'change'
      ? 'Verify your current password and choose a new password (minimum 4 characters).'
      : pendingDeleteAfterSet
      ? 'Create a delete password first to protect your scan data. You will confirm it next before clearing.'
      : 'Require a password before Clear All Local Data can remove records and photos.';

  const overlayContent = (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.overlayScrollContent}
    >
      <View className="w-full max-w-[360px] bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-5 gap-3.5">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2 flex-1">
            <View
              className={`w-8 h-8 rounded-full items-center justify-center ${
                modalMode === 'confirm_delete' ? 'bg-duplicate-tint' : 'bg-emerald-tint'
              }`}
            >
              <MaterialIcons
                name={modalMode === 'confirm_delete' ? 'delete-forever' : 'lock'}
                size={18}
                color={modalMode === 'confirm_delete' ? '#DC2626' : '#065F46'}
              />
            </View>
            <Text className="font-bold text-base text-light-on-surface flex-1" numberOfLines={1}>
              {modalTitle}
            </Text>
          </View>
          <Pressable onPress={closeModal} hitSlop={8} accessibilityLabel="Close dialog">
            <MaterialIcons name="close" size={20} color="#64748B" />
          </Pressable>
        </View>

        <Text className="font-sans text-xs text-light-on-surface-variant leading-4">
          {modalSubtitle}
        </Text>

        {modalMode === 'change' || modalMode === 'confirm_delete' ? (
          <View className="gap-1">
            <Text className="font-medium text-xs text-light-on-surface">
              {modalMode === 'change' ? 'Current password' : 'Password'}
            </Text>
            <View className="flex-row items-center bg-light-surface-container-low border border-light-outline-variant rounded-md px-3">
              <TextInput
                value={currentInput}
                onChangeText={(v) => {
                  setCurrentInput(v);
                  if (modalError) setModalError(null);
                }}
                placeholder={modalMode === 'change' ? 'Enter current password' : 'Enter password'}
                placeholderTextColor="#64748B"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                className="flex-1 py-2.5 text-sm text-light-on-surface font-mono"
              />
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                hitSlop={8}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <MaterialIcons
                  name={showPassword ? 'visibility-off' : 'visibility'}
                  size={18}
                  color="#64748B"
                />
              </Pressable>
            </View>
          </View>
        ) : null}

        {modalMode === 'set' || modalMode === 'change' ? (
          <>
            <View className="gap-1">
              <Text className="font-medium text-xs text-light-on-surface">
                {modalMode === 'change' ? 'New password' : 'Password'}
              </Text>
              <View className="flex-row items-center bg-light-surface-container-low border border-light-outline-variant rounded-md px-3">
                <TextInput
                  value={newInput}
                  onChangeText={(v) => {
                    setNewInput(v);
                    if (modalError) setModalError(null);
                  }}
                  placeholder="At least 4 characters"
                  placeholderTextColor="#64748B"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="flex-1 py-2.5 text-sm text-light-on-surface font-mono"
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={8}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  <MaterialIcons
                    name={showPassword ? 'visibility-off' : 'visibility'}
                    size={18}
                    color="#64748B"
                  />
                </Pressable>
              </View>
            </View>

            <View className="gap-1">
              <Text className="font-medium text-xs text-light-on-surface">
                Confirm {modalMode === 'change' ? 'new ' : ''}password
              </Text>
              <View className="flex-row items-center bg-light-surface-container-low border border-light-outline-variant rounded-md px-3">
                <TextInput
                  value={confirmInput}
                  onChangeText={(v) => {
                    setConfirmInput(v);
                    if (modalError) setModalError(null);
                  }}
                  placeholder="Re-enter password"
                  placeholderTextColor="#64748B"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="flex-1 py-2.5 text-sm text-light-on-surface font-mono"
                />
              </View>
            </View>
          </>
        ) : null}

        {modalError ? (
          <View className="flex-row items-center gap-1.5 rounded-md bg-duplicate-tint border border-duplicate/30 px-2.5 py-2">
            <MaterialIcons name="error-outline" size={15} color="#DC2626" />
            <Text className="font-medium text-xs text-on-duplicate-tint flex-1">
              {modalError}
            </Text>
          </View>
        ) : null}

        <View className="flex-row items-center gap-2.5 pt-1">
          <Pressable
            onPress={closeModal}
            disabled={submitting}
            className="flex-1 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant items-center active:opacity-80"
          >
            <Text className="font-medium text-xs text-light-on-surface">Cancel</Text>
          </Pressable>
          <Pressable
            onPress={() => void handleSubmitModal()}
            disabled={submitting}
            className={`flex-1 py-2.5 rounded-md items-center flex-row justify-center gap-1.5 active:opacity-85 ${
              modalMode === 'confirm_delete' ? 'bg-light-error' : 'bg-light-primary'
            }`}
          >
            {submitting ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text className="font-medium text-xs text-white">
              {modalMode === 'confirm_delete'
                ? 'Delete All'
                : modalMode === 'change'
                ? 'Update'
                : pendingDeleteAfterSet
                ? 'Save & Continue'
                : 'Save Password'}
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader
        title="Settings"
        backLabel="Back"
        rightSlot={
          <View
            className={`flex-row items-center gap-1.5 px-2.5 py-1 rounded-full ${
              isOnline ? 'bg-emerald-tint' : 'bg-warning-tint'
            }`}
          >
            <View
              className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald' : 'bg-warning'}`}
            />
            <Text
              className={`font-medium text-xs ${
                isOnline ? 'text-on-emerald-tint' : 'text-on-warning-tint'
              }`}
            >
              {isOnline ? 'Online' : 'Offline'}
            </Text>
          </View>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      >
        {/* Database Connection Status */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3 gap-2.5">
          <View className="flex-row items-center justify-between">
            <Text className="font-medium text-[11px] uppercase tracking-wider text-light-on-surface-variant">
              Database
            </Text>
            <View className={`flex-row items-center gap-1.5 px-2 py-0.5 rounded-full ${dbBadgeBg}`}>
              <View className={`w-2 h-2 rounded-full ${dbDot}`} />
              <Text className={`font-medium text-[11px] ${dbBadgeText}`}>
                {dbShortLabel}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center justify-between gap-3">
            <Text className="font-sans text-xs text-light-on-surface-variant flex-1" numberOfLines={2}>
              {isSupabaseConfigured
                ? dbStatus === 'connected' && dbLatencyMs !== null
                  ? `${supabaseUrlHost ?? 'Supabase'} · ${dbLatencyMs} ms`
                  : `${supabaseUrlHost ?? 'Supabase'} · ${dbMessage}`
                : 'No Supabase keys in this build. Scans stay in local SQLite only.'}
            </Text>
            {isSupabaseConfigured ? (
              <Pressable
                onPress={() => void checkDatabaseConnection()}
                disabled={dbStatus === 'checking'}
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant active:opacity-75"
              >
                {dbStatus === 'checking' ? (
                  <ActivityIndicator size="small" color="#006C49" />
                ) : (
                  <MaterialIcons name="refresh" size={14} color="#006C49" />
                )}
                <Text className="font-medium text-xs text-light-primary">Test</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Scanner Toggles */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3 gap-3">
          <Text className="font-medium text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Scanner
          </Text>

          <Pressable
            onPress={() => updateSetting('continuousAutoScan', !settings.continuousAutoScan)}
            className="flex-row items-center justify-between gap-3 py-0.5 active:opacity-75"
          >
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Continuous auto-scan
            </Text>
            <ToggleSwitch
              value={settings.continuousAutoScan}
              onValueChange={(v) => updateSetting('continuousAutoScan', v)}
              accessibilityLabel="Continuous auto-scan"
            />
          </Pressable>

          <View className="border-t border-light-outline-variant" />

          <Pressable
            onPress={() => updateSetting('blockDuplicates', !settings.blockDuplicates)}
            className="flex-row items-center justify-between gap-3 py-0.5 active:opacity-75"
          >
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Block duplicates (Scans &amp; Refund)
            </Text>
            <ToggleSwitch
              value={settings.blockDuplicates}
              onValueChange={(v) => updateSetting('blockDuplicates', v)}
              accessibilityLabel="Block duplicates across Scans and Refund"
            />
          </Pressable>

          <View className="border-t border-light-outline-variant" />

          <Pressable
            onPress={() => handleToggleSuccessBell(!settings.successBellEnabled)}
            className="flex-row items-center justify-between gap-2 py-0.5 active:opacity-75"
          >
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Success scan beep
            </Text>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                handleTestSuccess();
              }}
              hitSlop={6}
              accessibilityLabel="Test success scan beep"
              className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-tint border border-emerald/30 active:opacity-75"
            >
              <MaterialIcons name="volume-up" size={14} color="#065F46" />
              <Text className="font-medium text-[11px] text-on-emerald-tint">Test</Text>
            </Pressable>
            <ToggleSwitch
              value={settings.successBellEnabled}
              onValueChange={handleToggleSuccessBell}
              accessibilityLabel="Success scan beep"
            />
          </Pressable>

          <View className="border-t border-light-outline-variant" />

          <Pressable
            onPress={() => handleToggleDuplicateSound(!settings.duplicateSoundEnabled)}
            className="flex-row items-center justify-between gap-2 py-0.5 active:opacity-75"
          >
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Duplicate warning buzz
            </Text>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                handleTestDuplicate();
              }}
              hitSlop={6}
              accessibilityLabel="Test duplicate warning buzz"
              className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-duplicate-tint border border-duplicate/30 active:opacity-75"
            >
              <MaterialIcons name="volume-up" size={14} color="#991B1B" />
              <Text className="font-medium text-[11px] text-on-duplicate-tint">Test</Text>
            </Pressable>
            <ToggleSwitch
              value={settings.duplicateSoundEnabled}
              onValueChange={handleToggleDuplicateSound}
              accessibilityLabel="Duplicate warning buzz"
            />
          </Pressable>

          {isPhoneVolumeMuted ? (
            <View className="flex-row items-center gap-2 rounded-md bg-warning-tint border border-warning/30 px-3 py-2">
              <MaterialIcons name="volume-off" size={16} color="#92400E" />
              <Text className="font-medium text-xs text-on-warning-tint flex-1">
                Phone volume is at 0% — press Volume Up to hear scan beeps
              </Text>
            </View>
          ) : null}

          <View className="border-t border-light-outline-variant" />

          <Pressable
            onPress={() => updateSetting('autoTorchLowLight', !settings.autoTorchLowLight)}
            className="flex-row items-center justify-between gap-3 py-0.5 active:opacity-75"
          >
            <Text className="font-medium text-sm text-light-on-surface flex-1">
              Auto-torch in low light
            </Text>
            <ToggleSwitch
              value={settings.autoTorchLowLight}
              onValueChange={(v) => updateSetting('autoTorchLowLight', v)}
              accessibilityLabel="Auto-torch in low light"
            />
          </Pressable>
        </View>

        {/* Actions */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <Pressable
            onPress={() => router.push('/sync')}
            className="px-4 py-3.5 flex-row items-center justify-between border-b border-light-outline-variant active:bg-light-surface-container-low"
          >
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="cloud-sync" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">
                Google Sheets / Cloud Sync
              </Text>
            </View>
            <View className="flex-row items-center gap-2">
              {isSupabaseConfigured && pendingCount > 0 ? (
                <View className="px-2 py-0.5 rounded-full bg-warning-tint">
                  <Text className="font-mono text-xs text-on-warning-tint">
                    {pendingCount}
                  </Text>
                </View>
              ) : null}
              <MaterialIcons name="chevron-right" size={20} color="#64748B" />
            </View>
          </Pressable>

          <Pressable
            onPress={() => router.push('/export')}
            className="px-4 py-3.5 flex-row items-center justify-between active:bg-light-surface-container-low"
          >
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="download" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">
                Export CSV ({totalCount})
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color="#64748B" />
          </Pressable>
        </View>

        {/* Security & Data */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3.5 gap-3">
          <Text className="font-medium text-[11px] uppercase tracking-wider text-light-on-surface-variant">
            Security &amp; Data
          </Text>

          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 min-w-0 gap-1">
              <View className="flex-row items-center gap-2">
                <MaterialIcons
                  name={hasPassword ? 'lock' : 'lock-open'}
                  size={16}
                  color={hasPassword ? '#065F46' : '#92400E'}
                />
                <Text className="font-medium text-sm text-light-on-surface">
                  Delete Data Password
                </Text>
              </View>
              <View className="flex-row items-center">
                <View
                  className={`px-2 py-0.5 rounded-full ${
                    hasPassword ? 'bg-emerald-tint' : 'bg-warning-tint'
                  }`}
                >
                  <Text
                    className={`font-medium text-[11px] ${
                      hasPassword ? 'text-on-emerald-tint' : 'text-on-warning-tint'
                    }`}
                  >
                    {hasPassword ? 'Protected' : 'Not set'}
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              onPress={() => openPasswordModal(hasPassword ? 'change' : 'set', false)}
              className="px-3 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant active:opacity-75"
            >
              <Text className="font-medium text-xs text-light-on-surface">
                {hasPassword ? 'Change' : 'Set Password'}
              </Text>
            </Pressable>
          </View>

          <View className="border-t border-light-outline-variant" />

          <Pressable
            onPress={() => void handleClearAllPress()}
            className="bg-light-surface-container-lowest border border-light-error/40 rounded-lg px-4 py-3 flex-row items-center justify-center gap-2 active:bg-duplicate-tint"
          >
            <MaterialIcons name="delete-forever" size={20} color="#DC2626" />
            <Text className="font-medium text-sm text-light-error">
              Clear All Local Data
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Glitch-free in-screen overlay (replaces native Modal + Android KAV flicker) */}
      {modalMode !== null ? (
        <View style={styles.overlayBackdrop}>
          {Platform.OS === 'ios' ? (
            <KeyboardAvoidingView behavior="padding" style={styles.overlayFlex}>
              {overlayContent}
            </KeyboardAvoidingView>
          ) : (
            <View style={styles.overlayFlex}>{overlayContent}</View>
          )}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11, 15, 20, 0.65)',
    zIndex: 50,
    elevation: 20,
  },
  overlayFlex: {
    flex: 1,
  },
  overlayScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
});
