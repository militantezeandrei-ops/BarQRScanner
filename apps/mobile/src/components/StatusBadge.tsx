import React from 'react';
import { Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import type { ParcelStatus, SyncStatus } from '@scantrack/shared';

interface StatusBadgeProps {
  status: ParcelStatus;
  syncStatus?: SyncStatus;
}

export function StatusBadge({ status, syncStatus }: StatusBadgeProps) {
  if (status === 'duplicate') {
    return (
      <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-duplicate-tint shrink-0">
        <MaterialIcons name="error" size={14} color="#991B1B" />
        <Text className="font-medium text-xs text-on-duplicate-tint">Duplicate</Text>
      </View>
    );
  }

  if (syncStatus === 'failed') {
    return (
      <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-duplicate-tint shrink-0">
        <MaterialIcons name="sync-problem" size={14} color="#991B1B" />
        <Text className="font-medium text-xs text-on-duplicate-tint">Sync Failed</Text>
      </View>
    );
  }

  if (syncStatus === 'pending') {
    return (
      <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-warning-tint shrink-0">
        <MaterialIcons name="schedule" size={14} color="#92400E" />
        <Text className="font-medium text-xs text-on-warning-tint">Queued</Text>
      </View>
    );
  }

  const label =
    syncStatus === 'synced'
      ? 'Synced'
      : syncStatus === 'uploading'
      ? 'Syncing'
      : 'Verified';

  return (
    <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-tint shrink-0">
      <MaterialIcons name="check-circle" size={14} color="#065F46" />
      <Text className="font-medium text-xs text-on-emerald-tint">{label}</Text>
    </View>
  );
}
