import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  buildOrganizedImagePath,
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  getFolderPathString,
  ParcelListType,
} from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';
import { FolderPickerPopup } from '../../src/components/FolderPickerPopup';

export default function OrganizerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const parcel = useScannerStore((s) => (id ? s.getParcelById(id) : null));
  const folders = useScannerStore((s) => s.folders);
  const folderCounts = useScannerStore((s) => s.folderCounts);
  const createFolder = useScannerStore((s) => s.createFolder);
  const organizeParcel = useScannerStore((s) => s.organizeParcel);

  const [courier, setCourier] = useState<CourierCode>(parcel?.courier ?? 'SPX/Shopee');
  const [trackingId, setTrackingId] = useState(parcel?.trackingNumber ?? '');
  const [sku, setSku] = useState(parcel?.sku ?? '');
  const [folderId, setFolderId] = useState<string | null>(parcel?.folderId ?? null);
  const [targetListType, setTargetListType] = useState<ParcelListType>(parcel?.listType ?? 'normal');
  const [folderPopupOpen, setFolderPopupOpen] = useState(false);

  if (!parcel) {
    return (
      <SafeAreaView className="flex-1 bg-light-surface">
        <ScreenHeader title="Edit Scan" backLabel="Table" />
        <View className="flex-1 items-center justify-center">
          <Text className="font-medium text-sm text-light-on-surface-variant">
            Record not found
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const currentListType: ParcelListType = targetListType;
  const selectedFolder = folderId
    ? folders.find((f) => f.id === folderId) ?? null
    : null;
  const selectedFolderPath = folderId ? getFolderPathString(folders, folderId) : '';
  const existingExt = parcel.localImageUri
    ? (parcel.localImageUri.split('?')[0] ?? parcel.localImageUri).match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() ?? 'jpg'
    : 'heic';

  const previewPath = buildOrganizedImagePath(
    trackingId || parcel.trackingNumber,
    courier,
    parcel.scannedAt,
    selectedFolder?.name ?? null,
    existingExt
  ).fullRelativePath;

  const handleSave = async () => {
    await organizeParcel(parcel.id, {
      courier,
      batchCode: parcel.batchCode,
      trackingNumber: trackingId.trim() || parcel.trackingNumber,
      sku,
      folderId,
      listType: selectedFolder?.listType ?? targetListType,
    });
    router.back();
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(trackingId);
    Alert.alert('Copied', 'Tracking code copied.');
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader
        title="Edit Scan"
        backLabel="Back"
        rightSlot={
          <Pressable
            onPress={() => void handleSave()}
            className="px-3 py-1 rounded-full bg-light-primary"
          >
            <Text className="font-medium text-xs text-light-on-primary">Save</Text>
          </Pressable>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
          <View className="flex-row items-center justify-between gap-2">
            <TextInput
              value={trackingId}
              onChangeText={setTrackingId}
              autoCapitalize="characters"
              className="flex-1 bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2.5 font-mono text-sm text-light-on-surface"
            />
            <Pressable
              onPress={() => void handleCopy()}
              className="px-3 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant"
            >
              <MaterialIcons name="content-copy" size={18} color="#006C49" />
            </Pressable>
          </View>

          <View className="gap-1.5">
            <View className="flex-row items-center justify-between">
              <Text className="font-medium text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                SKU
              </Text>
              <Text className="font-sans text-[11px] text-light-on-surface-variant">
                Optional
              </Text>
            </View>
            <TextInput
              value={sku}
              onChangeText={setSku}
              placeholder="Optional SKU (leave empty if none)"
              placeholderTextColor="#94A3B8"
              maxLength={64}
              autoCapitalize="characters"
              autoCorrect={false}
              className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2 font-mono text-sm text-light-on-surface"
            />
          </View>

          <Pressable
            onPress={() => setFolderPopupOpen(true)}
            className="flex-row items-center justify-between bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2.5 active:opacity-85"
          >
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <MaterialIcons
                name={selectedFolder ? 'folder-open' : 'folder'}
                size={18}
                color={selectedFolder ? '#047857' : '#64748B'}
              />
              <View className="flex-1 min-w-0">
                <Text className="font-medium text-[10px] uppercase tracking-wider text-light-on-surface-variant">
                  Destination Folder
                </Text>
                <Text className="font-medium text-sm text-light-on-surface" numberOfLines={1}>
                  {selectedFolderPath ? `Home / ${selectedFolderPath}` : 'Unfiled (No folder)'}
                </Text>
              </View>
            </View>
            <MaterialIcons name="keyboard-arrow-down" size={20} color="#64748B" />
          </Pressable>

          <View className="flex-row flex-wrap gap-2">
            {COURIERS.map((c) => {
              const active = courier === c;
              const brand = COURIER_COLORS[c];
              return (
                <Pressable
                  key={c}
                  onPress={() => setCourier(c)}
                  style={{
                    backgroundColor: active ? brand.bg : brand.tintBg,
                    borderColor: active ? brand.bg : brand.tintBorder,
                    borderWidth: 1,
                  }}
                  className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full active:opacity-80"
                >
                  {!active ? (
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 3.5,
                        backgroundColor: brand.bg,
                      }}
                    />
                  ) : null}
                  <Text
                    style={{ color: active ? brand.text : brand.tintText }}
                    className="font-medium text-xs"
                  >
                    {c}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="bg-emerald-tint rounded-md px-3 py-2.5 flex-row items-center gap-2">
            <MaterialIcons name="folder" size={18} color="#065F46" />
            <Text className="font-mono text-xs text-on-emerald-tint flex-1" numberOfLines={1}>
              {previewPath}
            </Text>
          </View>
        </View>

        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex-row items-center justify-between">
          <ImageActionIcon
            parcelId={parcel.id}
            hasImage={Boolean(parcel.localImageUri)}
            showLabel
          />
          <Text className="font-sans text-xs text-light-on-surface-variant">
            {parcel.localImageUri ? 'Saved on phone' : 'Manual capture only'}
          </Text>
        </View>
      </ScrollView>

      <FolderPickerPopup
        visible={folderPopupOpen}
        title="Destination Folder"
        subtitle={trackingId || parcel.trackingNumber}
        listType={currentListType}
        allowCrossList={true}
        folders={folders}
        selectedFolderId={folderId}
        folderCounts={folderCounts}
        createParentId={folderId ?? null}
        rootLabel="Unfiled (No Folder)"
        rootSubtitle="Keep outside any folder"
        onClose={() => setFolderPopupOpen(false)}
        onSelect={(nextId, nextListType) => {
          setFolderId(nextId);
          setTargetListType(nextListType);
        }}
        onCreateFolder={async (name, anyCourier, parentId, nextListType) => {
          return createFolder(name, nextListType ?? currentListType, {
            parentId: parentId ?? null,
            anyCourier,
            setActive: false,
          });
        }}
      />
    </SafeAreaView>
  );
}
