import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  CourierCode,
  COURIER_COLORS,
  COURIERS,
  formatBytes,
  formatDateTime12h,
  getFolderPathString,
  ParcelListType,
} from '@scantrack/shared';
import { useScannerStore } from '../../src/store/useScannerStore';
import { useNotificationStore } from '../../src/store/useNotificationStore';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { StatusBadge } from '../../src/components/StatusBadge';
import { FolderPickerPopup } from '../../src/components/FolderPickerPopup';

export default function ParcelDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const parcel = useScannerStore((s) => (id ? s.getParcelById(id) : null));
  const folders = useScannerStore((s) => s.folders);
  const removeParcel = useScannerStore((s) => s.removeParcel);
  const organizeParcel = useScannerStore((s) => s.organizeParcel);
  const moveParcelListType = useScannerStore((s) => s.moveParcelListType);
  const assignParcelFolder = useScannerStore((s) => s.assignParcelFolder);
  const updateParcelSku = useScannerStore((s) => s.updateParcelSku);
  const createFolder = useScannerStore((s) => s.createFolder);
  const folderCounts = useScannerStore((s) => s.folderCounts);

  const [savingCourier, setSavingCourier] = useState(false);
  const [savingList, setSavingList] = useState(false);
  const [savingSku, setSavingSku] = useState(false);
  const [skuDraft, setSkuDraft] = useState(parcel?.sku ?? '');
  const [folderPopupOpen, setFolderPopupOpen] = useState(false);

  useEffect(() => {
    setSkuDraft(parcel?.sku ?? '');
  }, [parcel?.sku]);

  if (!parcel) {
    return (
      <SafeAreaView className="flex-1 bg-light-surface">
        <ScreenHeader title="Scan Details" backLabel="Back" />
        <View className="flex-1 items-center justify-center px-6 gap-2">
          <MaterialIcons name="search-off" size={40} color="#94A3B8" />
          <Text className="font-medium text-base text-light-on-surface">Record not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  const hasPhoto = Boolean(parcel.localImageUri);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(parcel.trackingNumber);
    useNotificationStore.getState().notify({
      type: 'info',
      title: 'Copied',
      subtitle: parcel.trackingNumber,
      badge: 'COPY',
    });
  };

  const handleChangeCourier = async (nextCourier: CourierCode) => {
    if (nextCourier === parcel.courier || savingCourier) return;
    setSavingCourier(true);
    try {
      await organizeParcel(parcel.id, {
        courier: nextCourier,
        batchCode: parcel.batchCode,
        trackingNumber: parcel.trackingNumber,
      });
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Courier Updated',
        subtitle: nextCourier,
      });
    } finally {
      setSavingCourier(false);
    }
  };

  const handleMoveList = async (nextListType: ParcelListType) => {
    const currentList = parcel.listType ?? 'normal';
    if (currentList === nextListType || savingList) return;
    setSavingList(true);
    try {
      await moveParcelListType(parcel.id, nextListType);
    } finally {
      setSavingList(false);
    }
  };

  const handlePhotoAction = () => {
    if (hasPhoto) {
      router.push({ pathname: '/viewer/[id]', params: { id: parcel.id } });
    } else {
      router.navigate({ pathname: '/(tabs)/scanner', params: { captureForId: parcel.id } });
    }
  };

  const handleDelete = () => {
    Alert.alert('Delete record', `Remove ${parcel.trackingNumber}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await removeParcel(parcel.id);
          router.back();
        },
      },
    ]);
  };

  const currentListType: ParcelListType = parcel.listType ?? 'normal';
  const currentFolderPath = parcel.folderId
    ? getFolderPathString(folders, parcel.folderId)
    : '';

  const handleAssignFolder = async (
    nextFolderId: string | null,
    targetListType?: ParcelListType
  ) => {
    const resolvedList = targetListType ?? currentListType;
    if ((parcel.folderId ?? null) === nextFolderId && currentListType === resolvedList) return;
    await assignParcelFolder(parcel.id, nextFolderId, resolvedList);
  };

  const handleSaveSku = async () => {
    if (savingSku) return;
    setSavingSku(true);
    try {
      await updateParcelSku(parcel.id, skuDraft);
    } finally {
      setSavingSku(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-light-surface">
      <StatusBar style="dark" />
      <ScreenHeader
        title="Scan Details"
        backLabel="Back"
        rightSlot={
          <Pressable
            onPress={() => router.push({ pathname: '/organizer/[id]', params: { id: parcel.id } })}
            className="flex-row items-center gap-1 px-3 py-1 rounded-full bg-light-primary"
          >
            <MaterialIcons name="edit" size={13} color="#FFFFFF" />
            <Text className="font-medium text-xs text-light-on-primary">Edit</Text>
          </Pressable>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {/* Tracking Code Card */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3.5">
          <View className="flex-row items-center justify-between">
            <StatusBadge status={parcel.status} syncStatus={parcel.syncStatus} />
            <Text className="font-mono text-xs text-light-on-surface-variant">
              {parcel.barcodeFormat === 'QR_CODE' ? 'QR' : parcel.barcodeFormat}
            </Text>
          </View>

          <View className="flex-row items-center justify-between bg-light-surface-container-low rounded-md px-3 py-2.5 border border-light-outline-variant gap-2">
            <Text className="font-mono-bold text-base text-light-on-surface flex-1" selectable>
              {parcel.trackingNumber}
            </Text>
            <Pressable
              onPress={() => void handleCopy()}
              accessibilityLabel="Copy tracking number"
              className="p-1"
            >
              <MaterialIcons name="content-copy" size={20} color="#006C49" />
            </Pressable>
          </View>

          <View className="flex-row items-center justify-between pt-1">
            <Text className="font-medium text-xs text-light-on-surface-variant">Date &amp; Time</Text>
            <Text className="font-mono text-xs text-light-on-surface">
              {formatDateTime12h(parcel.scannedAt)}
            </Text>
          </View>
        </View>

        {/* Table Switcher (Scans vs Refund/Cancel) */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3 flex-row items-center justify-between gap-3">
          <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
            Table
          </Text>
          <View className="flex-row items-center gap-2">
            <Pressable
              disabled={savingList}
              onPress={() => void handleMoveList('normal')}
              className={`px-3 py-1.5 rounded-full ${
                currentListType === 'normal'
                  ? 'bg-emerald'
                  : 'bg-light-surface-container-low border border-light-outline-variant'
              }`}
            >
              <Text
                className={`font-medium text-xs ${
                  currentListType === 'normal' ? 'text-on-emerald' : 'text-light-on-surface'
                }`}
              >
                Scans
              </Text>
            </Pressable>
            <Pressable
              disabled={savingList}
              onPress={() => void handleMoveList('refund')}
              style={currentListType === 'refund' ? { backgroundColor: '#1D4ED8' } : undefined}
              className={`px-3 py-1.5 rounded-full ${
                currentListType === 'refund'
                  ? ''
                  : 'bg-light-surface-container-low border border-light-outline-variant'
              }`}
            >
              <Text
                className={`font-medium text-xs ${
                  currentListType === 'refund' ? 'text-white' : 'text-light-on-surface'
                }`}
              >
                Refund/Cancel
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Optional SKU Field */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-2.5">
          <View className="flex-row items-center justify-between">
            <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
              SKU
            </Text>
            <Text className="font-sans text-[11px] text-light-on-surface-variant">
              Optional
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <TextInput
              value={skuDraft}
              onChangeText={setSkuDraft}
              placeholder="Enter SKU (leave empty if none)"
              placeholderTextColor="#94A3B8"
              maxLength={64}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => void handleSaveSku()}
              className="flex-1 bg-light-surface-container-low border border-light-outline-variant rounded-md px-3 py-2 font-mono text-sm text-light-on-surface"
            />
            <Pressable
              disabled={savingSku}
              onPress={() => void handleSaveSku()}
              className="px-3.5 py-2.5 rounded-md bg-light-primary active:opacity-90"
            >
              <Text className="font-medium text-xs text-light-on-primary">
                {savingSku ? 'Saving...' : 'Save'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Simplified Organize Button (opens centered folder popup) */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3 flex-row items-center justify-between gap-3">
          <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
            <MaterialIcons
              name={parcel.folderName ? 'folder-open' : 'folder'}
              size={20}
              color={
                parcel.folderName
                  ? currentListType === 'refund'
                    ? '#1E3A8A'
                    : '#047857'
                  : '#64748B'
              }
            />
            <View className="flex-1 min-w-0">
              <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
                Folder
              </Text>
              <Text className="font-medium text-sm text-light-on-surface" numberOfLines={1}>
                {currentFolderPath
                  ? `${currentListType === 'refund' ? 'Refund' : 'Scans'} · ${currentFolderPath}`
                  : `${currentListType === 'refund' ? 'Refund/Cancel' : 'Scans'} · Unfiled`}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => setFolderPopupOpen(true)}
            className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-full bg-light-secondary active:opacity-90"
          >
            <MaterialIcons name="drive-file-move" size={16} color="#FFFFFF" />
            <Text className="font-medium text-xs text-light-on-secondary">Organize</Text>
          </Pressable>
        </View>

        {/* Courier Picker */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 gap-3">
          <Text className="font-medium text-xs uppercase tracking-wider text-light-on-surface-variant">
            Courier
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {COURIERS.map((c) => {
              const active = parcel.courier === c;
              const brand = COURIER_COLORS[c];
              return (
                <Pressable
                  key={c}
                  disabled={savingCourier}
                  onPress={() => void handleChangeCourier(c)}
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
        </View>

        {/* Local Photo Card */}
        <View className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex-row items-center justify-between gap-3">
          <View className="flex-row items-center gap-3 flex-1 min-w-0">
            <View
              className={`w-11 h-11 rounded-md items-center justify-center ${
                hasPhoto
                  ? 'bg-emerald-tint border border-emerald/30'
                  : 'bg-light-surface-container-low border border-light-outline-variant'
              }`}
            >
              <MaterialIcons
                name={hasPhoto ? 'image' : 'add-a-photo'}
                size={22}
                color={hasPhoto ? '#006C49' : '#64748B'}
              />
            </View>
            <View className="flex-1 min-w-0">
              <Text className="font-medium text-sm text-light-on-surface">
                {hasPhoto ? 'Local photo saved' : 'No photo yet'}
              </Text>
              <Text className="font-mono text-xs text-light-on-surface-variant" numberOfLines={1}>
                {hasPhoto ? formatBytes(parcel.imageSizeBytes) : 'Manual capture only'}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={handlePhotoAction}
            className="px-3.5 py-2 rounded-md bg-light-primary active:opacity-90"
          >
            <Text className="font-medium text-xs text-light-on-primary">
              {hasPhoto ? 'View Photo' : 'Capture Photo'}
            </Text>
          </Pressable>
        </View>

        {/* Delete Action */}
        <Pressable
          onPress={handleDelete}
          className="flex-row items-center justify-center gap-1.5 bg-light-surface-container-lowest border border-light-error/40 px-3 py-3.5 rounded-md active:bg-duplicate-tint"
        >
          <MaterialIcons name="delete" size={18} color="#DC2626" />
          <Text className="font-medium text-xs text-light-error">Delete</Text>
        </Pressable>
      </ScrollView>

      <FolderPickerPopup
        visible={folderPopupOpen}
        title="Organize to Folder"
        subtitle={parcel.trackingNumber}
        listType={currentListType}
        allowCrossList={true}
        folders={folders}
        selectedFolderId={parcel.folderId ?? null}
        folderCounts={folderCounts}
        createParentId={parcel.folderId ?? null}
        rootLabel="Unfiled (No Folder)"
        rootSubtitle="Keep outside any folder"
        onClose={() => setFolderPopupOpen(false)}
        onSelect={handleAssignFolder}
        onCreateFolder={async (name, anyCourier, parentId, targetListType) => {
          return createFolder(name, targetListType ?? currentListType, {
            parentId: parentId ?? null,
            anyCourier,
            setActive: false,
          });
        }}
      />
    </SafeAreaView>
  );
}
