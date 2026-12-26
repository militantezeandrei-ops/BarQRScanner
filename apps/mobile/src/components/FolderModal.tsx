import React, { useEffect, useRef, useState } from 'react';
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
import { FolderRecord, ParcelListType } from '@scantrack/shared';
import {
  DEFAULT_SHEET_TARGET,
  SheetInspectResult,
  SheetSyncFormatMode,
  SheetTargetConfig,
} from '../lib/sheetSync';
import { ToggleSwitch } from './ToggleSwitch';

interface FolderModalProps {
  visible: boolean;
  mode: 'create' | 'manage';
  listType: ParcelListType;
  folder?: FolderRecord | null;
  parentPath?: string;
  existingFolders?: FolderRecord[];
  activeFolderId?: string | null;
  folderCounts?: Record<string, number>;
  showQuickSelect?: boolean;
  sheetTarget?: SheetTargetConfig | null;
  hasMasterEndpoint?: boolean;
  onClose: () => void;
  onCreate?: (name: string, anyCourier: boolean) => Promise<FolderRecord>;
  onCreateAndScan?: (name: string, anyCourier: boolean) => Promise<FolderRecord>;
  onSelectFolder?: (folderId: string | null) => void;
  onRename?: (id: string, nextName: string) => Promise<void>;
  onToggleAnyCourier?: (id: string) => Promise<void>;
  onSaveSheetTarget?: (folderId: string, target: SheetTargetConfig | null) => Promise<void>;
  onTestSheetTarget?: (target: SheetTargetConfig) => Promise<SheetInspectResult>;
  onSyncFolderNow?: (folderId: string, target: SheetTargetConfig) => Promise<void>;
  onRequestMove?: (folder: FolderRecord) => void;
  onDelete?: (id: string) => void | Promise<void>;
}

const SHEET_FORMAT_OPTIONS: Array<{ value: SheetSyncFormatMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'courier_columns', label: '9-Col Matrix' },
  { value: 'tracking_sku', label: 'Track + SKU' },
];

export function FolderModal({
  visible,
  mode,
  listType,
  folder,
  parentPath,
  existingFolders = [],
  activeFolderId = null,
  folderCounts = {},
  showQuickSelect = false,
  sheetTarget = null,
  hasMasterEndpoint = false,
  onClose,
  onCreate,
  onCreateAndScan,
  onSelectFolder,
  onRename,
  onToggleAnyCourier,
  onSaveSheetTarget,
  onTestSheetTarget,
  onSyncFolderNow,
  onRequestMove,
  onDelete,
}: FolderModalProps) {
  const [rendered, setRendered] = useState(visible);
  const [nameInput, setNameInput] = useState('');
  const [anyCourier, setAnyCourier] = useState(true);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [sheetTabInput, setSheetTabInput] = useState('');
  const [sheetFormat, setSheetFormat] = useState<SheetSyncFormatMode>('auto');
  const [testingSheet, setTestingSheet] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetStatus, setSheetStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.92)).current;
  const cardTranslateY = useRef(new Animated.Value(16)).current;
  const isClosingRef = useRef(false);

  const isRefund = listType === 'refund';
  const accentBg = isRefund ? '#1D4ED8' : '#10B981';
  const accentText = isRefund ? '#FFFFFF' : '#002113';

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      setRendered(true);
      if (mode === 'manage' && folder) {
        setNameInput(folder.name);
        setAnyCourier(folder.anyCourier);
        setSheetUrlInput(sheetTarget?.spreadsheetUrl ?? '');
        setSheetTabInput(sheetTarget?.sheetName ?? '');
        setSheetFormat(sheetTarget?.formatMode ?? 'auto');
      } else {
        setNameInput('');
        setAnyCourier(true);
        setSheetUrlInput('');
        setSheetTabInput('');
        setSheetFormat('auto');
      }
      setSheetStatus(null);
      setTestingSheet(false);
      setSyncingSheet(false);
      setError(null);
      setSubmitting(false);

      backdropOpacity.setValue(0);
      cardScale.setValue(0.92);
      cardTranslateY.setValue(16);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 170,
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
          duration: 190,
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
  }, [visible, rendered, mode, folder, sheetTarget, backdropOpacity, cardScale, cardTranslateY]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!submitting) {
        onClose();
      }
      return true;
    });
    return () => sub.remove();
  }, [visible, submitting, onClose]);

  if (!rendered) return null;

  const buildDraftTarget = (): SheetTargetConfig => ({
    spreadsheetUrl: sheetUrlInput.trim(),
    sheetName: sheetTabInput.trim(),
    formatMode: sheetFormat,
  });

  const handleCreate = async (openScanner: boolean) => {
    if (submitting || (!onCreate && !onCreateAndScan)) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Enter a folder name.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (openScanner && onCreateAndScan) {
        await onCreateAndScan(trimmed, anyCourier);
      } else if (onCreate) {
        await onCreate(trimmed, anyCourier);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create folder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = async () => {
    if (submitting || !folder) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Enter a folder name.');
      return;
    }
    const cleanUrl = sheetUrlInput.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      setError('Sheet link must start with https://');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (onRename && trimmed !== folder.name) {
        await onRename(folder.id, trimmed);
      }
      if (onSaveSheetTarget) {
        const draft = buildDraftTarget();
        const isEmpty =
          !draft.spreadsheetUrl && !draft.sheetName && draft.formatMode === DEFAULT_SHEET_TARGET.formatMode;
        await onSaveSheetTarget(folder.id, isEmpty ? null : draft);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save folder settings.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestSheet = async () => {
    if (!onTestSheetTarget || testingSheet) return;
    const draft = buildDraftTarget();
    if (draft.spreadsheetUrl && !/^https?:\/\//i.test(draft.spreadsheetUrl)) {
      setSheetStatus({ ok: false, text: 'Sheet link must start with https://' });
      return;
    }
    setTestingSheet(true);
    setSheetStatus(null);
    try {
      const res = await onTestSheetTarget(draft);
      if (!res.ok) {
        setSheetStatus({ ok: false, text: res.error ?? 'Connection failed.' });
      } else if (res.detectedMode === 'empty') {
        setSheetStatus({
          ok: true,
          text: `Tab "${res.sheetName ?? 'Sheet1'}" is empty (headers auto-create on sync)`,
        });
      } else if (res.detectedMode === 'courier_columns') {
        const matched = res.matchedCouriers?.length ?? 0;
        if (matched === 0) {
          setSheetStatus({
            ok: false,
            text: `Tab "${res.sheetName ?? 'Sheet'}": No courier headers found in rows 1–100. Move headers to Row 1 or check tab name.`,
          });
        } else {
          setSheetStatus({
            ok: true,
            text: `Tab "${res.sheetName ?? 'Sheet'}" · 9-Col (${matched}/9 couriers, Row ${res.headerRow ?? 1})`,
          });
        }
      } else {
        const tCol = res.matchedColumns?.trackingCol ?? 0;
        const sCol = res.matchedColumns?.skuCol ?? 0;
        if (tCol === 0) {
          setSheetStatus({
            ok: false,
            text: `Tab "${res.sheetName ?? 'Sheet'}": No matching headers found in rows 1–100 (expected 9 couriers or Tracking Number + SKU).`,
          });
        } else {
          setSheetStatus({
            ok: true,
            text: `Tab "${res.sheetName ?? 'Sheet'}" · Track col ${tCol}, SKU col ${sCol || 'none'}`,
          });
        }
      }
    } finally {
      setTestingSheet(false);
    }
  };

  const handleSyncNow = async () => {
    if (!folder || !onSyncFolderNow || syncingSheet) return;
    const draft = buildDraftTarget();
    if (draft.spreadsheetUrl && !/^https?:\/\//i.test(draft.spreadsheetUrl)) {
      setSheetStatus({ ok: false, text: 'Sheet link must start with https://' });
      return;
    }
    setSyncingSheet(true);
    try {
      if (onSaveSheetTarget) {
        const isEmpty = !draft.spreadsheetUrl && !draft.sheetName && draft.formatMode === 'auto';
        await onSaveSheetTarget(folder.id, isEmpty ? null : draft);
      }
      await onSyncFolderNow(folder.id, draft);
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleToggleManagedAnyCourier = async () => {
    if (submitting || !folder || !onToggleAnyCourier) return;
    setSubmitting(true);
    try {
      await onToggleAnyCourier(folder.id);
      setAnyCourier((prev) => !prev);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (submitting || !folder || !onDelete) return;
    setSubmitting(true);
    try {
      await onDelete(folder.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete folder.');
      setSubmitting(false);
    }
  };

  const listLabel = isRefund ? 'Refund/Cancel' : 'Scans';
  const showSheetSyncSection = mode === 'manage' && Boolean(folder) && Boolean(onSaveSheetTarget);

  return (
    <View style={styles.backdrop} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View
        style={[
          styles.backdropTap,
          { backgroundColor: 'rgba(11, 15, 20, 0.62)', opacity: backdropOpacity },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!submitting) onClose();
          }}
        />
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
          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <View
                style={[
                  styles.iconCircle,
                  { backgroundColor: isRefund ? '#EFF6FF' : '#ECFDF5' },
                ]}
              >
                <MaterialIcons
                  name={mode === 'create' ? 'create-new-folder' : 'folder'}
                  size={20}
                  color={isRefund ? '#1E3A8A' : '#006C49'}
                />
              </View>
              <View style={styles.titleTextCol}>
                <Text style={styles.title}>
                  {mode === 'create' ? `New ${listLabel} Folder` : 'Manage Folder'}
                </Text>
                <Text style={styles.subtitle}>
                  {mode === 'create'
                    ? parentPath
                      ? `Inside Home / ${parentPath}`
                      : `Inside Home (${listLabel})`
                    : `${folderCounts[folder?.id ?? ''] ?? 0} scan${
                        (folderCounts[folder?.id ?? ''] ?? 0) === 1 ? '' : 's'
                      } in ${listLabel}`}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                if (!submitting) onClose();
              }}
              hitSlop={8}
              accessibilityLabel="Close folder dialog"
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={18} color="#475569" />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {/* Name Input */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>FOLDER NAME</Text>
              <TextInput
                value={nameInput}
                onChangeText={(text) => {
                  setNameInput(text);
                  if (error) setError(null);
                }}
                placeholder={isRefund ? 'e.g. Refund Bin A, RTS Dec 21' : 'e.g. Morning Batch, Drop Box'}
                placeholderTextColor="#94A3B8"
                maxLength={40}
                autoFocus={mode === 'create'}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (mode === 'create') {
                    void handleCreate(false);
                  } else {
                    void handleSave();
                  }
                }}
                style={styles.input}
              />
            </View>

            {/* Any Courier Toggle */}
            <View style={styles.toggleBox}>
              <View style={styles.toggleTextCol}>
                <Text style={styles.toggleTitle}>Accept Any Courier (Rapid Scan)</Text>
                <Text style={styles.toggleDesc}>
                  Keeps all couriers inside this folder without auto-sorting or wrong-courier alerts.
                </Text>
              </View>
              <ToggleSwitch
                value={anyCourier}
                accessibilityLabel="Accept any courier rapid scan"
                onValueChange={() => {
                  if (submitting) return;
                  if (mode === 'manage') {
                    void handleToggleManagedAnyCourier();
                  } else {
                    setAnyCourier((prev) => !prev);
                  }
                }}
              />
            </View>

            {/* Per-Folder Google Sheet Sync */}
            {showSheetSyncSection ? (
              <View
                style={[
                  styles.sheetBox,
                  {
                    backgroundColor: isRefund ? '#EFF6FF' : '#F8FAFC',
                    borderColor: isRefund ? '#BFDBFE' : '#CBD5E1',
                  },
                ]}
              >
                <View style={styles.sheetHeaderRow}>
                  <MaterialIcons
                    name="table-chart"
                    size={15}
                    color={isRefund ? '#1D4ED8' : '#006C49'}
                  />
                  <Text
                    style={[
                      styles.sheetTitle,
                      { color: isRefund ? '#0F294D' : '#0F172A' },
                    ]}
                  >
                    Google Sheet Sync (This Folder)
                  </Text>
                </View>

                <Text style={styles.sheetHint}>
                  {hasMasterEndpoint
                    ? 'Optional override — append-only, never overwrites existing data. Leave blank to use default.'
                    : 'Set your Master Apps Script /exec URL in Settings → Google Sheets & Sync first.'}
                </Text>

                <TextInput
                  value={sheetUrlInput}
                  onChangeText={setSheetUrlInput}
                  placeholder="Paste daily Google Sheet link (#gid=...)"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={styles.sheetInput}
                />

                <TextInput
                  value={sheetTabInput}
                  onChangeText={setSheetTabInput}
                  placeholder="Tab name (optional, e.g. Dec 26)"
                  placeholderTextColor="#94A3B8"
                  autoCorrect={false}
                  style={styles.sheetInput}
                />

                <View style={styles.formatPillRow}>
                  {SHEET_FORMAT_OPTIONS.map((opt) => {
                    const active = sheetFormat === opt.value;
                    const activeFill = isRefund ? '#1D4ED8' : '#006C49';
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setSheetFormat(opt.value)}
                        style={[
                          styles.formatPill,
                          active
                            ? { backgroundColor: activeFill, borderColor: activeFill }
                            : styles.formatPillIdle,
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.formatPillText,
                            active ? styles.formatPillTextActive : styles.formatPillTextIdle,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.sheetBtnRow}>
                  {onTestSheetTarget ? (
                    <Pressable
                      onPress={() => void handleTestSheet()}
                      disabled={testingSheet}
                      style={styles.sheetTestBtn}
                    >
                      {testingSheet ? (
                        <ActivityIndicator
                          size="small"
                          color={isRefund ? '#1D4ED8' : '#006C49'}
                        />
                      ) : (
                        <MaterialIcons
                          name="fact-check"
                          size={14}
                          color={isRefund ? '#1D4ED8' : '#006C49'}
                        />
                      )}
                      <Text
                        style={[
                          styles.sheetTestBtnText,
                          { color: isRefund ? '#1D4ED8' : '#006C49' },
                        ]}
                      >
                        Test &amp; Detect
                      </Text>
                    </Pressable>
                  ) : null}

                  {onSyncFolderNow ? (
                    <Pressable
                      onPress={() => void handleSyncNow()}
                      disabled={syncingSheet}
                      style={[
                        styles.sheetSyncBtn,
                        { backgroundColor: isRefund ? '#1D4ED8' : '#006C49' },
                      ]}
                    >
                      {syncingSheet ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name="cloud-upload" size={14} color="#FFFFFF" />
                      )}
                      <Text style={styles.sheetSyncBtnText}>Sync Folder</Text>
                    </Pressable>
                  ) : null}
                </View>

                {sheetStatus ? (
                  <View
                    style={[
                      styles.sheetStatusBox,
                      sheetStatus.ok ? styles.sheetStatusOk : styles.sheetStatusErr,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetStatusText,
                        { color: sheetStatus.ok ? '#065F46' : '#991B1B' },
                      ]}
                    >
                      {sheetStatus.ok ? '✓ ' : '✕ '}
                      {sheetStatus.text}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <MaterialIcons name="error-outline" size={16} color="#DC2626" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Action Buttons */}
            {mode === 'create' ? (
              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => void handleCreate(false)}
                  disabled={submitting}
                  style={[
                    styles.secondaryActionBtn,
                    !onCreateAndScan && { backgroundColor: accentBg, borderColor: accentBg },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator
                      size="small"
                      color={!onCreateAndScan ? accentText : '#0F172A'}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.secondaryActionText,
                        !onCreateAndScan && { color: accentText },
                      ]}
                    >
                      Create
                    </Text>
                  )}
                </Pressable>

                {onCreateAndScan ? (
                  <Pressable
                    onPress={() => void handleCreate(true)}
                    disabled={submitting}
                    style={[styles.primaryActionBtn, { backgroundColor: accentBg }]}
                  >
                    <MaterialIcons name="qr-code-scanner" size={16} color={accentText} />
                    <Text style={[styles.primaryActionText, { color: accentText }]}>
                      Create &amp; Scan
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <View style={styles.manageActionsCol}>
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={() => {
                      if (!submitting) onClose();
                    }}
                    style={styles.secondaryActionBtn}
                  >
                    <Text style={styles.secondaryActionText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleSave()}
                    disabled={submitting}
                    style={[styles.primaryActionBtn, { backgroundColor: accentBg }]}
                  >
                    {submitting ? (
                      <ActivityIndicator size="small" color={accentText} />
                    ) : (
                      <>
                        <MaterialIcons name="check" size={16} color={accentText} />
                        <Text style={[styles.primaryActionText, { color: accentText }]}>
                          Save
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>

                {onRequestMove && folder ? (
                  <Pressable
                    onPress={() => {
                      const target = folder;
                      onClose();
                      onRequestMove(target);
                    }}
                    disabled={submitting}
                    style={styles.moveBtn}
                  >
                    <MaterialIcons name="drive-file-move" size={16} color="#0F172A" />
                    <Text style={styles.moveBtnText}>Move Folder</Text>
                  </Pressable>
                ) : null}

                {onDelete ? (
                  <Pressable
                    onPress={() => void handleDelete()}
                    disabled={submitting}
                    style={styles.deleteBtn}
                  >
                    <MaterialIcons name="delete-outline" size={16} color="#DC2626" />
                    <Text style={styles.deleteBtnText}>Delete Folder...</Text>
                  </Pressable>
                ) : null}
              </View>
            )}

            {/* Optional Quick-Select Existing Folders (for Scanner) */}
            {showQuickSelect && mode === 'create' && onSelectFolder ? (
              <View style={styles.quickSelectSection}>
                <Text style={styles.label}>
                  {existingFolders.length > 0
                    ? `SWITCH ${listLabel.toUpperCase()} FOLDER`
                    : 'NO FOLDERS YET'}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.quickChipRow}
                >
                  <Pressable
                    onPress={() => {
                      onSelectFolder(null);
                      onClose();
                    }}
                    style={[
                      styles.quickChip,
                      activeFolderId === null
                        ? styles.quickChipSelectedDark
                        : styles.quickChipUnselected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        activeFolderId === null
                          ? styles.quickChipTextLight
                          : styles.quickChipTextDark,
                      ]}
                    >
                      None (Courier Wheel)
                    </Text>
                  </Pressable>

                  {existingFolders.map((item) => {
                    const selected = activeFolderId === item.id;
                    const count = folderCounts[item.id] ?? 0;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          onSelectFolder(item.id);
                          onClose();
                        }}
                        style={[
                          styles.quickChip,
                          selected
                            ? { backgroundColor: accentBg, borderColor: accentBg }
                            : styles.quickChipUnselected,
                        ]}
                      >
                        <MaterialIcons
                          name="folder"
                          size={14}
                          color={selected ? accentText : isRefund ? '#1E3A8A' : '#006C49'}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.quickChipText,
                            selected ? { color: accentText } : styles.quickChipTextDark,
                          ]}
                        >
                          {count > 0 ? `${item.name} ${count}` : item.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  backdropTap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  keyboardWrap: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    gap: 12,
    maxHeight: '100%',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 20,
  },
  scrollBody: {
    gap: 12,
    paddingBottom: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleTextCol: {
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
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 0.5,
    color: '#64748B',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: '#0F172A',
  },
  toggleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  toggleTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  toggleTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    color: '#0F172A',
  },
  toggleDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    lineHeight: 15,
    color: '#64748B',
  },
  sheetBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    gap: 8,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
  },
  sheetHint: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10.5,
    lineHeight: 14,
    color: '#475569',
  },
  sheetInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11,
    color: '#0F172A',
  },
  formatPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  formatPill: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  formatPillIdle: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
  },
  formatPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
  },
  formatPillTextActive: {
    color: '#FFFFFF',
  },
  formatPillTextIdle: {
    color: '#334155',
  },
  sheetBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetTestBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sheetTestBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
  },
  sheetSyncBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sheetSyncBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: '#FFFFFF',
  },
  sheetStatusBox: {
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sheetStatusOk: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  sheetStatusErr: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  sheetStatusText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 10.5,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#DC2626',
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manageActionsCol: {
    gap: 8,
  },
  secondaryActionBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#0F172A',
  },
  primaryActionBtn: {
    flex: 1.25,
    height: 42,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryActionText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
  },
  moveBtn: {
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  moveBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#0F172A',
  },
  deleteBtn: {
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deleteBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#DC2626',
  },
  quickSelectSection: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
    gap: 8,
  },
  quickChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  quickChipSelectedDark: {
    backgroundColor: '#1E293B',
    borderColor: '#1E293B',
  },
  quickChipUnselected: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  quickChipText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
  },
  quickChipTextLight: {
    color: '#FFFFFF',
  },
  quickChipTextDark: {
    color: '#0F172A',
  },
});
