import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { formatTimeHms } from '@scantrack/shared';
import { useScannerStore } from '../src/store/useScannerStore';
import { exportParcelsToCsvAndShare } from '../src/lib/exportService';
import { ScreenHeader } from '../src/components/ScreenHeader';

export default function BatchManagementScreen() {
  const router = useRouter();
  const batches = useScannerStore((s) => s.batches);
  const parcels = useScannerStore((s) => s.parcels);
  const activeBatch = useScannerStore((s) => s.activeBatch);
  const createNewBatch = useScannerStore((s) => s.createNewBatch);
  const closeActiveBatch = useScannerStore((s) => s.closeActiveBatch);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newBatchName, setNewBatchName] = useState('');

  const completedBatches = batches.filter((b) => b.status !== 'active');

  const handleCreate = async () => {
    if (!newBatchName.trim()) {
      Alert.alert('Batch name required', 'Enter a name like "Afternoon Outbound Sort".');
      return;
    }
    await createNewBatch(newBatchName);
    setNewBatchName('');
    setShowCreateForm(false);
  };

  const handleCloseBatch = () => {
    if (!activeBatch) return;
    Alert.alert('Close active batch', `Close ${activeBatch.code} (${activeBatch.name})?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close batch', onPress: () => closeActiveBatch() },
    ]);
  };

  const handleExportBatch = async (batchId: string, batchCode: string) => {
    const matching = parcels.filter((p) => p.batchId === batchId);
    try {
      await exportParcelsToCsvAndShare(
        matching.length > 0 ? matching : parcels,
        `batch_${batchCode.replace('#', '')}`
      );
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unable to export CSV.');
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader
        title="Batch Management"
        rightSlot={
          <Pressable
            onPress={() => setShowCreateForm((v) => !v)}
            className="flex-row items-center gap-1 px-3 py-1 rounded-full bg-light-primary"
          >
            <MaterialIcons name="add" size={16} color="#FFFFFF" />
            <Text className="font-medium text-xs text-light-on-primary">New</Text>
          </Pressable>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 32 }}
      >
        {showCreateForm ? (
          <View className="bg-light-surface-container-lowest border border-emerald rounded-lg p-4 gap-3">
            <Text className="font-medium text-sm text-light-on-surface">Create new batch</Text>
            <TextInput
              value={newBatchName}
              onChangeText={setNewBatchName}
              placeholder="e.g. Afternoon Outbound Sort"
              placeholderTextColor="#94A3B8"
              className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2.5 text-sm text-light-on-surface font-sans"
            />
            <View className="flex-row gap-2">
              <Pressable
                onPress={handleCreate}
                className="flex-1 bg-light-primary py-2.5 rounded-md items-center"
              >
                <Text className="font-medium text-xs text-light-on-primary">Start Batch</Text>
              </Pressable>
              <Pressable
                onPress={() => setShowCreateForm(false)}
                className="px-4 bg-light-surface-container-low border border-light-outline-variant py-2.5 rounded-md items-center"
              >
                <Text className="font-medium text-xs text-light-on-surface">Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Active Batch */}
        <View className="gap-2">
          <Text className="font-medium text-xs text-light-on-surface-variant">
            CURRENTLY ACTIVE
          </Text>
          {activeBatch ? (
            <View className="bg-light-surface-container-lowest border-2 border-emerald rounded-lg p-4 gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="font-mono text-sm text-light-primary">{activeBatch.code}</Text>
                <View className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-tint">
                  <View className="w-2 h-2 rounded-full bg-emerald" />
                  <Text className="font-medium text-xs text-on-emerald-tint">Recording</Text>
                </View>
              </View>

              <View className="gap-1">
                <Text className="font-medium text-lg text-light-on-surface">
                  {activeBatch.name}
                </Text>
                <Text className="font-sans text-xs text-light-on-surface-variant">
                  {activeBatch.parcelCount} parcels · {activeBatch.duplicateCount} duplicates
                  blocked · Started {formatTimeHms(activeBatch.startedAt).slice(0, 5)}
                </Text>
              </View>

              <View className="flex-row gap-2.5 pt-3 border-t border-light-outline-variant">
                <Pressable
                  onPress={() => router.push('/(tabs)/scanner')}
                  className="flex-1 bg-light-primary py-2.5 rounded-md items-center"
                >
                  <Text className="font-medium text-xs text-light-on-primary">Open scanner</Text>
                </Pressable>
                <Pressable
                  onPress={handleCloseBatch}
                  className="flex-1 bg-light-surface-container-low border border-light-outline-variant py-2.5 rounded-md items-center"
                >
                  <Text className="font-medium text-xs text-light-on-surface">Close batch</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 items-center gap-2">
              <Text className="font-sans text-sm text-light-on-surface-variant">
                No active batch running. Tap New to start one.
              </Text>
            </View>
          )}
        </View>

        {/* Completed Today */}
        <View className="gap-2">
          <Text className="font-medium text-xs text-light-on-surface-variant">
            COMPLETED TODAY
          </Text>
          <View className="gap-3">
            {completedBatches.map((batch) => (
              <View
                key={batch.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-2"
              >
                <View className="flex-row items-center justify-between">
                  <Text className="font-mono text-xs text-light-on-surface-variant">
                    {batch.code}
                  </Text>
                  <Text className="font-medium text-xs text-light-primary capitalize">
                    {batch.status}
                  </Text>
                </View>

                <Text className="font-medium text-base text-light-on-surface">{batch.name}</Text>
                <Text className="font-sans text-xs text-light-on-surface-variant">
                  {batch.parcelCount} parcels · {batch.imageCount} images · Closed{' '}
                  {batch.closedAt ? formatTimeHms(batch.closedAt).slice(0, 5) : '--:--'}
                </Text>

                <View className="flex-row justify-end pt-1">
                  <Pressable
                    onPress={() => handleExportBatch(batch.id, batch.code)}
                    className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-surface-container-low border border-light-outline-variant"
                  >
                    <MaterialIcons name="download" size={16} color="#0F172A" />
                    <Text className="font-medium text-xs text-light-on-surface">Export CSV</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
