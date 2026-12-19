import '../global.css';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono';
import { useAuthStore } from '../src/store/useAuthStore';
import { useScannerStore } from '../src/store/useScannerStore';
import { useSyncStore } from '../src/store/useSyncStore';
import { DynamicIslandNotification } from '../src/components/DynamicIslandNotification';

export default function RootLayout() {
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const hydrateScanner = useScannerStore((s) => s.hydrate);
  const initNetworkListener = useSyncStore((s) => s.initNetworkListener);

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  });

  useEffect(() => {
    hydrateSession();
    hydrateScanner();
    const unsub = initNetworkListener();
    return () => unsub();
  }, [hydrateSession, hydrateScanner, initNetworkListener]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <View className="flex-1">
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="parcel/[id]" />
          <Stack.Screen name="organizer/[id]" />
          <Stack.Screen
            name="viewer/[id]"
            options={{ presentation: 'fullScreenModal', animation: 'fade' }}
          />
          <Stack.Screen name="scan-feedback" />
          <Stack.Screen name="batches" />
          <Stack.Screen name="export" />
          <Stack.Screen name="sync" />
          <Stack.Screen name="settings" />
        </Stack>
        <DynamicIslandNotification />
      </View>
    </SafeAreaProvider>
  );
}
