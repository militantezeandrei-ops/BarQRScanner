import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useAuthStore } from '../src/store/useAuthStore';
import { useScannerStore } from '../src/store/useScannerStore';

export default function SplashScreen() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const isHydrated = useScannerStore((s) => s.isHydrated);

  useEffect(() => {
    if (isAuthLoading || !isHydrated) return;
    const timer = setTimeout(() => {
      if (isAuthenticated) {
        router.replace('/(tabs)');
      } else {
        router.replace('/login');
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [isAuthenticated, isAuthLoading, isHydrated, router]);

  return (
    <SafeAreaView className="flex-1 bg-dark-surface justify-between px-6 py-6">
      <StatusBar style="light" />

      {/* Top status bar */}
      <View className="flex-row items-center justify-between pt-2">
        <Text className="font-mono text-xs text-dark-on-surface-variant">
          SCANTRACK · V2.4.0
        </Text>
        <View className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-dark-surface-container">
          <View className="w-2 h-2 rounded-full bg-emerald" />
          <Text className="font-medium text-xs text-dark-on-surface-variant">
            Camera Ready
          </Text>
        </View>
      </View>

      {/* Center Brand Mark */}
      <View className="items-center gap-4">
        <View className="w-20 h-20 rounded-xl bg-emerald items-center justify-center">
          <MaterialIcons name="qr-code-scanner" size={44} color="#002113" />
        </View>
        <View className="items-center gap-1.5">
          <Text className="font-bold text-3xl text-dark-on-surface tracking-tight">
            ScanTrack
          </Text>
          <Text className="font-sans text-sm text-dark-on-surface-variant text-center max-w-[260px]">
            High-speed parcel barcode scanning &amp; label archive
          </Text>
        </View>
      </View>

      {/* Bottom Initialization Progress */}
      <View className="items-center gap-3 pb-4">
        <View className="w-full max-w-[260px] bg-dark-surface-container rounded-full h-1.5 overflow-hidden">
          <View className="bg-emerald h-1.5 rounded-full w-3/4" />
        </View>
        <View className="flex-row items-center gap-2">
          <MaterialIcons name="sync" size={16} color="#10B981" />
          <Text className="font-sans text-xs text-dark-on-surface-variant">
            Loading local SQLite duplicate index &amp; ML Kit engine...
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}
