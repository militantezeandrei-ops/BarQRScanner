import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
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
import { MaterialIcons } from '@expo/vector-icons';
import {
  computeFolderTreeStats,
  flattenFoldersForTree,
  FolderRecord,
  ParcelListType,
} from '@scantrack/shared';
import { ToggleSwitch } from './ToggleSwitch';

interface FolderPickerPopupProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  listType: ParcelListType;
  folders: FolderRecord[];
  selectedFolderId: string | null;
  folderCounts?: Record<string, number>;
  excludeFolderIds?: Set<string>;
  rootLabel?: string;
  rootSubtitle?: string;
  createParentId?: string | null;
  showAnyCourierToggle?: boolean;
  onSelect: (folderId: string | null) => void | Promise<void>;
  onCreateFolder?: (
    name: string,
    anyCourier: boolean,
    parentId?: string | null
  ) => Promise<FolderRecord>;
  onToggleAnyCourier?: (folderId: string) => Promise<void>;
  onClose: () => void;
}

export function FolderPickerPopup({
  visible,
  title = 'Select Folder',
  subtitle,
  listType,
  folders,
  selectedFolderId,
  folderCounts = {},
  excludeFolderIds,
  rootLabel = 'Home (Main Directory)',
  rootSubtitle,
  createParentId = null,
  showAnyCourierToggle = false,
  onSelect,
  onCreateFolder,
  onToggleAnyCourier,
  onClose,
}: FolderPickerPopupProps) {
  const [rendered, setRendered] = useState(visible);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAnyCourier, setNewAnyCourier] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.92)).current;
  const cardTranslateY = useRef(new Animated.Value(16)).current;
  const isClosingRef = useRef(false);

  const isRefund = listType === 'refund';
  const accentBg = isRefund ? '#EF4444' : '#10B981';
  const accentText = isRefund ? '#FFFFFF' : '#002113';
  const accentTintBg = isRefund ? '#FEF2F2' : '#ECFDF5';
  const accentTintBorder = isRefund ? '#FECACA' : '#A7F3D0';
  const accentIconColor = isRefund ? '#DC2626' : '#047857';

  const activeFolder = selectedFolderId
    ? folders.find((f) => f.id === selectedFolderId) ?? null
    : null;

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      setRendered(true);
      setCreating(false);
      setNewName('');
      setNewAnyCourier(true);
      setError(null);
      setSubmitting(false);

      backdropOpacity.setValue(0);
      cardScale.setValue(0.92);
      cardTranslateY.setValue(16);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(cardScale, {
          toValue: 1,
          stiffness: 360,
          damping: 26,
          mass: 0.75,
          useNativeDriver: true,
        }),
        Animated.timing(cardTranslateY, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered && !isClosingRef.current) {
      isClosingRef.current = true;
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(cardScale, {
          toValue: 0.94,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(cardTranslateY, {
          toValue: 10,
          duration: 140,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setRendered(false);
          isClosingRef.current = false;
        }
      });
    }
  }, [visible, rendered, backdropOpacity, cardScale, cardTranslateY]);

  const requestClose = useCallback(() => {
    if (submitting) return;
    onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      requestClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, requestClose]);

  if (!rendered) return null;

  const handleSelectItem = async (folderId: string | null) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSelect(folderId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSubmit = async () => {
    if (submitting || !onCreateFolder) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Enter a folder name.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const created = await onCreateFolder(trimmed, newAnyCourier, createParentId);
      await onSelect(created.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create folder.');
    } finally {
      setSubmitting(false);
    }
  };

  const listLabel = isRefund ? 'Refund/Cancel' : 'Scans';
  const treeNodes = flattenFoldersForTree(folders, listType, excludeFolderIds);
  const treeStats = computeFolderTreeStats(
    folders.filter((f) => f.listType === listType),
    folderCounts
  );

  return (
    <View style={styles.overlay} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardWrap}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[
            styles.card,
            {
              opacity: backdropOpacity,
              transform: [{ scale: cardScale }, { translateY: cardTranslateY }],
            },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={[styles.headerIcon, { backgroundColor: accentTintBg }]}>
                <MaterialIcons name="folder-open" size={19} color={accentIconColor} />
              </View>
              <View style={styles.headerTextCol}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {subtitle ?? `${listLabel} · ${folders.length} folder${folders.length === 1 ? '' : 's'}`}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={requestClose}
              hitSlop={8}
              accessibilityLabel="Close folder selector"
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={18} color="#475569" />
            </Pressable>
          </View>

          {/* Any Courier toggle for active folder (when enabled in Live Camera) */}
          {showAnyCourierToggle && activeFolder && onToggleAnyCourier ? (
            <View style={styles.modeRow}>
              <View style={styles.modeTextCol}>
                <Text style={styles.modeTitle}>Any Courier Rapid Scan</Text>
                <Text style={styles.modeDesc} numberOfLines={1}>
                  Keep all couriers in {activeFolder.name}
                </Text>
              </View>
              <ToggleSwitch
                value={activeFolder.anyCourier}
                accessibilityLabel="Toggle any courier rapid scan"
                onValueChange={() => {
                  if (!submitting) {
                    void onToggleAnyCourier(activeFolder.id);
                  }
                }}
              />
            </View>
          ) : null}

          {/* Available Folders List */}
          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Default / No Folder option */}
            <Pressable
              onPress={() => void handleSelectItem(null)}
              disabled={submitting}
              style={[
                styles.optionRow,
                selectedFolderId === null
                  ? styles.optionRowSelectedDark
                  : styles.optionRowDefault,
              ]}
            >
              <View style={styles.optionLeft}>
                <MaterialIcons
                  name="layers-clear"
                  size={18}
                  color={selectedFolderId === null ? '#FFFFFF' : '#64748B'}
                />
                <View style={styles.optionTextCol}>
                  <Text
                    style={[
                      styles.optionTitle,
                      selectedFolderId === null && { color: '#FFFFFF' },
                    ]}
                    numberOfLines={1}
                  >
                    {rootLabel}
                  </Text>
                  <Text
                    style={[
                      styles.optionMeta,
                      selectedFolderId === null && { color: 'rgba(255,255,255,0.75)' },
                    ]}
                    numberOfLines={1}
                  >
                    {rootSubtitle ??
                      (showAnyCourierToggle ? 'Uses courier wheel lock' : 'Unfiled / root level')}
                  </Text>
                </View>
              </View>
              {selectedFolderId === null ? (
                <MaterialIcons name="check-circle" size={19} color="#10B981" />
              ) : null}
            </Pressable>

            {treeNodes.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialIcons name="create-new-folder" size={26} color="#94A3B8" />
                <Text style={styles.emptyText}>No folders in {listLabel} yet</Text>
              </View>
            ) : (
              treeNodes.map(({ folder, depth }) => {
                const isSelected = selectedFolderId === folder.id;
                const totalCount = treeStats.totalCounts[folder.id] ?? 0;
                const subCount = treeStats.subfolderCounts[folder.id] ?? 0;
                return (
                  <Pressable
                    key={folder.id}
                    onPress={() => void handleSelectItem(folder.id)}
                    disabled={submitting}
                    style={[
                      styles.optionRow,
                      depth > 0 && { marginLeft: Math.min(depth, 5) * 14 },
                      isSelected
                        ? { backgroundColor: accentTintBg, borderColor: accentBg }
                        : styles.optionRowDefault,
                    ]}
                  >
                    <View style={styles.optionLeft}>
                      <MaterialIcons
                        name={isSelected ? 'folder-open' : 'folder'}
                        size={19}
                        color={isSelected ? accentIconColor : '#64748B'}
                      />
                      <View style={styles.optionTextCol}>
                        <Text
                          style={[
                            styles.optionTitle,
                            isSelected && { color: accentIconColor },
                          ]}
                          numberOfLines={1}
                        >
                          {folder.name}
                        </Text>
                        <Text style={styles.optionMeta} numberOfLines={1}>
                          {subCount > 0 ? `${subCount} subfolder${subCount === 1 ? '' : 's'} · ` : ''}
                          {totalCount} item{totalCount === 1 ? '' : 's'} ·{' '}
                          {folder.anyCourier ? 'Any Courier' : 'Courier Lock'}
                        </Text>
                      </View>
                    </View>
                    {isSelected ? (
                      <MaterialIcons name="check-circle" size={19} color={accentBg} />
                    ) : (
                      <MaterialIcons name="chevron-right" size={18} color="#94A3B8" />
                    )}
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          {/* Optional inline New Folder creation */}
          {onCreateFolder ? (
            <View style={styles.createSection}>
              {creating ? (
                <View style={styles.createForm}>
                  <TextInput
                    value={newName}
                    onChangeText={(text) => {
                      setNewName(text);
                      if (error) setError(null);
                    }}
                    placeholder={`New ${listLabel} folder name...`}
                    placeholderTextColor="#94A3B8"
                    maxLength={40}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={() => void handleCreateSubmit()}
                    style={styles.input}
                  />
                  <View style={styles.inlineToggleRow}>
                    <Text style={styles.inlineToggleLabel}>Any Courier Rapid Scan</Text>
                    <ToggleSwitch
                      value={newAnyCourier}
                      accessibilityLabel="Accept any courier in new folder"
                      onValueChange={() => setNewAnyCourier((v) => !v)}
                    />
                  </View>
                  {error ? <Text style={styles.errorText}>{error}</Text> : null}
                  <View style={styles.createBtnRow}>
                    <Pressable
                      onPress={() => {
                        setCreating(false);
                        setError(null);
                      }}
                      style={styles.cancelInlineBtn}
                    >
                      <Text style={styles.cancelInlineText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleCreateSubmit()}
                      disabled={submitting}
                      style={[styles.confirmInlineBtn, { backgroundColor: accentBg }]}
                    >
                      {submitting ? (
                        <ActivityIndicator size="small" color={accentText} />
                      ) : (
                        <>
                          <MaterialIcons name="add" size={16} color={accentText} />
                          <Text style={[styles.confirmInlineText, { color: accentText }]}>
                            Create &amp; Select
                          </Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={() => setCreating(true)}
                  style={[
                    styles.newFolderTrigger,
                    { backgroundColor: accentTintBg, borderColor: accentTintBorder },
                  ]}
                >
                  <MaterialIcons name="create-new-folder" size={17} color={accentIconColor} />
                  <Text style={[styles.newFolderTriggerText, { color: accentIconColor }]}>
                    New {listLabel} Folder
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 120,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 15, 20, 0.62)',
  },
  keyboardWrap: {
    width: '100%',
    maxWidth: 380,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 15,
    gap: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.28,
    shadowRadius: 26,
    elevation: 22,
    maxHeight: '82%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
    color: '#0F172A',
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  modeTextCol: {
    flex: 1,
    minWidth: 0,
  },
  modeTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#0F172A',
  },
  modeDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10.5,
    color: '#64748B',
  },
  listScroll: {
    maxHeight: 270,
  },
  listContent: {
    gap: 7,
    paddingVertical: 2,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  optionRowDefault: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  optionRowSelectedDark: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  optionTextCol: {
    flex: 1,
    minWidth: 0,
  },
  optionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#0F172A',
  },
  optionMeta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 6,
  },
  emptyText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: '#64748B',
  },
  createSection: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
  },
  newFolderTrigger: {
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  newFolderTriggerText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
  },
  createForm: {
    gap: 8,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    color: '#0F172A',
  },
  inlineToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inlineToggleLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: '#334155',
  },
  errorText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    color: '#DC2626',
  },
  createBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cancelInlineBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelInlineText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    color: '#334155',
  },
  confirmInlineBtn: {
    flex: 1.4,
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  confirmInlineText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
  },
});
