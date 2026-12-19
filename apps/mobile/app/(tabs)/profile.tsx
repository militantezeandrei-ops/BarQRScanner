import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useScannerStore } from '../../src/store/useScannerStore';
import { useSyncStore } from '../../src/store/useSyncStore';

export default function HubScreen() {
  const router = useRouter();
  const profile = useAuthStore((s) => s.profile);
  const parcels = useScannerStore((s) => s.parcels);
  const pendingCount = useSyncStore((s) => s.pendingCount);

  const initials = (profile?.fullName ?? 'Personal Scanner')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />

      {/* Top Header */}
      <View className="bg-light-surface-container-lowest border-b border-light-outline-variant px-4 py-3 flex-row items-center justify-between gap-2">
        <Text className="font-bold text-2xl text-light-on-surface">Hub</Text>
        <View className="px-2.5 py-1 rounded-full bg-emerald-tint">
          <Text className="font-medium text-xs text-on-emerald-tint">
            Personal Mode · Text DB + Local Images
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 110 }}
      >
        {/* Device Identity Card */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex-row items-center gap-3.5">
          <View className="w-16 h-16 rounded-full bg-emerald-tint border border-emerald/30 items-center justify-center shrink-0">
            <Text className="font-bold text-xl text-on-emerald-tint">{initials}</Text>
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="font-medium text-lg text-light-on-surface">
              {profile?.fullName ?? 'Personal Scanner'}
            </Text>
            <Text className="font-sans text-xs text-light-on-surface-variant">
              {profile?.bayName ?? 'Local Device'} · No login required
            </Text>
            <Text className="font-medium text-xs text-light-primary">
              {profile?.hubName ?? 'Personal Hub'}
            </Text>
          </View>
        </View>

        {/* Shift Performance */}
        <View className="flex-row gap-3">
          <View className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3.5 gap-1">
            <Text className="font-medium text-xs text-light-on-surface-variant">Shift scans</Text>
            <Text className="font-bold text-xl text-light-on-surface">
              {parcels.length.toLocaleString()}
            </Text>
          </View>
          <View className="flex-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3.5 gap-1">
            <Text className="font-medium text-xs text-light-on-surface-variant">Scan speed</Text>
            <Text className="font-bold text-xl text-light-on-surface">42 / min</Text>
          </View>
        </View>

        {/* Management Links */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <Pressable
            onPress={() => router.push('/settings')}
            className="px-4 py-3.5 flex-row items-center justify-between border-b border-light-outline-variant active:bg-light-surface-container-low"
          >
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="tune" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">Scanner Settings</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color="#475569" />
          </Pressable>

          <Pressable
            onPress={() => router.push('/batches')}
            className="px-4 py-3.5 flex-row items-center justify-between border-b border-light-outline-variant active:bg-light-surface-container-low"
          >
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="layers" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">Batch Management</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color="#475569" />
          </Pressable>

          <Pressable
            onPress={() => router.push('/export')}
            className="px-4 py-3.5 flex-row items-center justify-between border-b border-light-outline-variant active:bg-light-surface-container-low"
          >
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="download" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">
                Export Center (CSV &amp; Share)
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color="#475569" />
          </Pressable>

          <Pressable
            onPress={() => router.push('/sync')}
            className="px-4 py-3.5 flex-row items-center justify-between active:bg-light-surface-container-low"
          >
            <View className="flex-row items-center gap-3">
              <MaterialIcons name="cloud-sync" size={20} color="#006C49" />
              <Text className="font-medium text-sm text-light-on-surface">
                Database Sync Status
              </Text>
            </View>
            <View className="px-2.5 py-1 rounded-full bg-warning-tint">
              <Text className="font-medium text-xs text-on-warning-tint">
                {pendingCount} pending
              </Text>
            </View>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
