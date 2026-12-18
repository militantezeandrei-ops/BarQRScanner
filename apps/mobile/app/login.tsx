import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useAuthStore } from '../src/store/useAuthStore';
import { useSyncStore } from '../src/store/useSyncStore';

export default function LoginScreen() {
  const router = useRouter();
  const signIn = useAuthStore((s) => s.signIn);
  const signInOfflineDemo = useAuthStore((s) => s.signInOfflineDemo);
  const isLoading = useAuthStore((s) => s.isLoading);
  const authError = useAuthStore((s) => s.error);
  const pendingCount = useSyncStore((s) => s.pendingCount);

  const [identifier, setIdentifier] = useState('WH-4082');
  const [password, setPassword] = useState('849201');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);

  const handleSubmit = async () => {
    const ok = await signIn(identifier, password, keepSignedIn);
    if (ok) {
      router.replace('/(tabs)');
    }
  };

  const handleBadgeQuickSignIn = async () => {
    await signInOfflineDemo(identifier || 'WH-4082');
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
          className="px-4 py-6"
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Brand Header */}
          <View className="gap-3 pt-2">
            <View className="flex-row items-center gap-3">
              <View className="w-12 h-12 rounded-md bg-emerald items-center justify-center">
                <MaterialIcons name="qr-code-scanner" size={26} color="#002113" />
              </View>
              <View>
                <Text className="font-medium text-lg text-light-on-surface">ScanTrack</Text>
                <Text className="font-sans text-xs text-light-on-surface-variant">
                  Warehouse Parcel Operations
                </Text>
              </View>
            </View>
            <View className="gap-1 pt-2">
              <Text className="font-bold text-2xl text-light-on-surface">Staff sign in</Text>
              <Text className="font-sans text-sm text-light-on-surface-variant">
                Sign in with your Supabase staff account or warehouse badge ID to sync batches and export records.
              </Text>
            </View>
          </View>

          {/* Auth Form Card */}
          <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 gap-4 my-5">
            {/* Hub Selector */}
            <View className="flex-row items-center justify-between bg-light-surface-container-low rounded-md px-3 py-2.5 border border-light-outline-variant">
              <View className="flex-row items-center gap-2">
                <MaterialIcons name="warehouse" size={18} color="#006C49" />
                <Text className="font-medium text-xs text-light-on-surface">
                  ORD-North Distribution Hub
                </Text>
              </View>
              <Text className="font-medium text-xs text-light-primary">Bay 4</Text>
            </View>

            {/* Staff ID / Email */}
            <View className="gap-1.5">
              <Text className="font-medium text-xs text-light-on-surface">
                Staff ID or email
              </Text>
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
                placeholder="WH-4082 or name@hub.com"
                placeholderTextColor="#94A3B8"
                className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-3 py-3 text-sm text-light-on-surface font-sans"
              />
            </View>

            {/* PIN / Password */}
            <View className="gap-1.5">
              <View className="flex-row items-center justify-between">
                <Text className="font-medium text-xs text-light-on-surface">
                  PIN or password
                </Text>
                <Text className="font-medium text-xs text-light-primary">Forgot PIN?</Text>
              </View>
              <View className="flex-row items-center bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-3">
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="Enter PIN or password"
                  placeholderTextColor="#94A3B8"
                  className="flex-1 py-3 text-sm text-light-on-surface font-sans"
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  accessibilityLabel="Toggle password visibility"
                  className="p-1"
                >
                  <MaterialIcons
                    name={showPassword ? 'visibility-off' : 'visibility'}
                    size={20}
                    color="#475569"
                  />
                </Pressable>
              </View>
            </View>

            {/* Keep signed in */}
            <Pressable
              onPress={() => setKeepSignedIn((v) => !v)}
              className="flex-row items-center gap-2.5"
            >
              <MaterialIcons
                name={keepSignedIn ? 'check-box' : 'check-box-outline-blank'}
                size={20}
                color={keepSignedIn ? '#006C49' : '#94A3B8'}
              />
              <Text className="font-sans text-xs text-light-on-surface-variant">
                Keep bay device signed in for 12-hour shift
              </Text>
            </Pressable>

            {authError ? (
              <View className="bg-duplicate-tint border border-duplicate/30 rounded-md px-3 py-2">
                <Text className="font-medium text-xs text-on-duplicate-tint">{authError}</Text>
              </View>
            ) : null}

            {/* Primary CTA */}
            <Pressable
              onPress={handleSubmit}
              disabled={isLoading}
              className="w-full flex-row items-center justify-center gap-2 bg-light-primary px-4 py-3.5 rounded-md active:opacity-90"
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Text className="font-medium text-sm text-light-on-primary">
                    Sign in to Bay 4
                  </Text>
                  <MaterialIcons name="arrow-forward" size={18} color="#FFFFFF" />
                </>
              )}
            </Pressable>
          </View>

          {/* Footer Quick Badge Scan */}
          <View className="items-center gap-2.5 pb-2">
            <Pressable
              onPress={handleBadgeQuickSignIn}
              className="w-full flex-row items-center justify-center gap-2 bg-light-surface-container-lowest border border-light-outline-variant px-4 py-3.5 rounded-md active:bg-light-surface-container-low"
            >
              <MaterialIcons name="badge" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">
                Quick shift badge sign-in (Offline Ready)
              </Text>
            </Pressable>
            <Text className="font-sans text-xs text-light-on-surface-variant">
              Offline SQLite mode ready · {pendingCount} queued records
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
