import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Camera,
  CodeType,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import { ParcelListType, validateAndDetectPhCourier } from '@scantrack/shared';
import { normalizeVisionCameraCodeType } from '../../src/lib/barcodeEngine';
import { playSuccessBell } from '../../src/lib/sound';
import { useScannerStore } from '../../src/store/useScannerStore';
import { useNotificationStore } from '../../src/store/useNotificationStore';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';

const SAME_CODE_REARM_MS = 2500;
const IGNORED_NOTICE_THROTTLE_MS = 2200;

// Pass all 13 Android-supported ML Kit formats to prevent libbarhopper_v3.so
// aborting with "Check failed: recognition_options.HasBarcodeFormat(CODE_93)"
// (react-native-vision-camera#4049). Filter to waybill symbologies in JS below.
const MLKIT_SAFE_CODE_TYPES: CodeType[] = [
  'code-128',
  'code-39',
  'code-93',
  'codabar',
  'ean-13',
  'ean-8',
  'itf',
  'upc-e',
  'upc-a',
  'qr',
  'pdf-417',
  'aztec',
  'data-matrix',
];

const ALLOWED_WAYBILL_CODE_TYPES = new Set<string>([
  'qr',
  'code-128',
  'code-39',
  'code-93',
  'pdf-417',
  'data-matrix',
]);

interface ReticleBoxFeedback {
  key: number;
  type: 'success' | 'duplicate';
  courier: string;
  isRefund: boolean;
  duplicateSourceList?: ParcelListType | null;
}

export default function LiveScannerScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ captureForId?: string }>();
  const { hasPermission, requestPermission } = useCameraPermission();

  const cameraRef = useRef<Camera>(null);
  const activeFrameCodeRef = useRef<{
    value: string;
    listType: ParcelListType;
    lastSeenAt: number;
  }>({ value: '', listType: 'normal', lastSeenAt: 0 });
  const lastIgnoredRef = useRef<number>(0);
  const ignoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProcessingRef = useRef(false);

  const [isCapturingPhoto, setIsCapturingPhoto] = useState(false);
  const [ignoredNotice, setIgnoredNotice] = useState<string | null>(null);
  const [activeCaptureId, setActiveCaptureId] = useState<string | null>(null);
  const [boxFeedback, setBoxFeedback] = useState<ReticleBoxFeedback | null>(null);

  const totalCount = useScannerStore((s) => s.totalCount);
  const activeVerifiedCount = useScannerStore((s) =>
    s.activeListType === 'refund' ? s.verifiedRefundCount : s.verifiedNormalCount
  );
  const captureTargetParcel = useScannerStore((s) =>
    activeCaptureId ? s.getParcelById(activeCaptureId) : null
  );
  const isPaused = useScannerStore((s) => s.isPaused);
  const dropOffMode = useScannerStore((s) => s.dropOffMode);
  const activeListType = useScannerStore((s) => s.activeListType);
  const torchEnabled = useScannerStore((s) => s.torchEnabled);
  const zoomLevel = useScannerStore((s) => s.zoomLevel);
  const settings = useScannerStore((s) => s.settings);
  const lastFeedback = useScannerStore((s) => s.lastFeedback);

  const togglePause = useScannerStore((s) => s.togglePause);
  const toggleDropOffMode = useScannerStore((s) => s.toggleDropOffMode);
  const toggleRefundMode = useScannerStore((s) => s.toggleRefundMode);
  const updateSetting = useScannerStore((s) => s.updateSetting);
  const toggleTorch = useScannerStore((s) => s.toggleTorch);
  const cycleZoom = useScannerStore((s) => s.cycleZoom);
  const processScan = useScannerStore((s) => s.processScan);
  const attachLocalPhoto = useScannerStore((s) => s.attachLocalPhoto);

  // Prevent replaying an old scan animation when navigating back to the Scanner tab
  const lastSeenTimestampRef = useRef<number>(lastFeedback?.timestamp ?? 0);
  const boxAnimSeqRef = useRef<number>(0);
  const boxScale = useRef(new Animated.Value(0.4)).current;
  const boxOpacity = useRef(new Animated.Value(0)).current;
  const boxShakeX = useRef(new Animated.Value(0)).current;
  const activeBoxAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  // Refs avoid stale closures inside VisionCamera's native onCodeScanned callback
  const dropOffModeRef = useRef(dropOffMode);
  const isPausedRef = useRef(isPaused);
  const continuousAutoScanRef = useRef(settings.continuousAutoScan);
  const activeCaptureIdRef = useRef(activeCaptureId);
  const isCapturingPhotoRef = useRef(isCapturingPhoto);
  const activeListTypeRef = useRef(activeListType);
  dropOffModeRef.current = dropOffMode;
  isPausedRef.current = isPaused;
  continuousAutoScanRef.current = settings.continuousAutoScan;
  activeCaptureIdRef.current = activeCaptureId;
  isCapturingPhotoRef.current = isCapturingPhoto;
  activeListTypeRef.current = activeListType;

  useEffect(() => {
    if (params.captureForId) {
      setActiveCaptureId(params.captureForId);
    }
  }, [params.captureForId]);

  useEffect(() => {
    return () => {
      if (ignoredTimerRef.current) {
        clearTimeout(ignoredTimerRef.current);
      }
      activeBoxAnimRef.current?.stop();
    };
  }, []);

  // Animate crisp check (success) or X shake (duplicate) directly inside the camera reticle box
  useEffect(() => {
    if (!lastFeedback || lastFeedback.timestamp <= lastSeenTimestampRef.current) {
      return;
    }
    lastSeenTimestampRef.current = lastFeedback.timestamp;

    activeBoxAnimRef.current?.stop();
    const seq = ++boxAnimSeqRef.current;
    const isDuplicate = lastFeedback.type === 'duplicate';

    setBoxFeedback({
      key: seq,
      type: lastFeedback.type,
      courier: lastFeedback.parcel.courier,
      isRefund: lastFeedback.parcel.listType === 'refund',
      duplicateSourceList: lastFeedback.originalParcel?.listType ?? null,
    });

    boxScale.setValue(0.4);
    boxOpacity.setValue(0);
    boxShakeX.setValue(0);

    const enterAnimations: Animated.CompositeAnimation[] = [
      Animated.spring(boxScale, {
        toValue: 1,
        stiffness: 340,
        damping: 16,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.timing(boxOpacity, {
        toValue: 1,
        duration: 65,
        useNativeDriver: true,
      }),
    ];

    if (isDuplicate) {
      enterAnimations.push(
        Animated.sequence([
          Animated.timing(boxShakeX, { toValue: -9, duration: 45, useNativeDriver: true }),
          Animated.timing(boxShakeX, { toValue: 9, duration: 50, useNativeDriver: true }),
          Animated.timing(boxShakeX, { toValue: -6, duration: 45, useNativeDriver: true }),
          Animated.timing(boxShakeX, { toValue: 6, duration: 50, useNativeDriver: true }),
          Animated.timing(boxShakeX, { toValue: 0, duration: 50, useNativeDriver: true }),
        ])
      );
    }

    const anim = Animated.sequence([
      Animated.parallel(enterAnimations),
      Animated.delay(520),
      Animated.timing(boxOpacity, {
        toValue: 0,
        duration: 170,
        useNativeDriver: true,
      }),
    ]);

    activeBoxAnimRef.current = anim;
    anim.start(({ finished }) => {
      if (finished && boxAnimSeqRef.current === seq) {
        setBoxFeedback(null);
      }
    });
  }, [lastFeedback, boxOpacity, boxScale, boxShakeX]);

  // Rear camera only (front camera switch removed)
  const device = useCameraDevice('back');
  const cameraZoom = device
    ? Math.min(device.maxZoom, Math.max(device.minZoom, (device.neutralZoom ?? 1) * zoomLevel))
    : 1;

  const clearCaptureTarget = useCallback(() => {
    setActiveCaptureId(null);
    router.setParams({ captureForId: undefined });
  }, [router]);

  const showIgnoredNotice = useCallback((message: string) => {
    const now = Date.now();
    if (now - lastIgnoredRef.current < IGNORED_NOTICE_THROTTLE_MS) return;
    lastIgnoredRef.current = now;
    setIgnoredNotice(message);
    if (ignoredTimerRef.current) {
      clearTimeout(ignoredTimerRef.current);
    }
    ignoredTimerRef.current = setTimeout(() => {
      setIgnoredNotice(null);
      ignoredTimerRef.current = null;
    }, 2000);
  }, []);

  const handleBarcodeDetected = useCallback(
    async (normalizedValue: string, codeType?: string) => {
      if (
        !normalizedValue ||
        isPausedRef.current ||
        isCapturingPhotoRef.current ||
        Boolean(activeCaptureIdRef.current) ||
        isProcessingRef.current
      ) {
        return;
      }

      isProcessingRef.current = true;
      try {
        setIgnoredNotice(null);
        const detectedFormat = normalizeVisionCameraCodeType(codeType);
        await processScan({
          trackingNumber: normalizedValue,
          barcodeFormat: detectedFormat,
        });
      } finally {
        isProcessingRef.current = false;
      }
    },
    [processScan]
  );

  // Pass all Android ML Kit formats natively to avoid Barhopper's CODE_93 crash,
  // then filter strictly to shipping waybill symbologies in JS.
  const codeScanner = useCodeScanner({
    codeTypes: MLKIT_SAFE_CODE_TYPES,
    onCodeScanned: (codes) => {
      if (
        !continuousAutoScanRef.current ||
        isPausedRef.current ||
        isCapturingPhotoRef.current ||
        Boolean(activeCaptureIdRef.current) ||
        codes.length === 0
      ) {
        return;
      }

      let firstReason: string | null = null;
      for (const code of codes) {
        if (!code?.value || !ALLOWED_WAYBILL_CODE_TYPES.has(code.type)) continue;
        const result = validateAndDetectPhCourier(code.value, {
          dropOffMode: dropOffModeRef.current,
        });
        if (result.valid && result.courier) {
          const now = Date.now();
          const active = activeFrameCodeRef.current;
          // While the same barcode remains in view (or within 2.5s of last frame),
          // refresh lastSeenAt silently so holding/focusing never spams duplicates.
          if (
            active.value === result.normalizedCode &&
            active.listType === activeListTypeRef.current &&
            now - active.lastSeenAt < SAME_CODE_REARM_MS
          ) {
            active.lastSeenAt = now;
            return;
          }

          activeFrameCodeRef.current = {
            value: result.normalizedCode,
            listType: activeListTypeRef.current,
            lastSeenAt: now,
          };
          void handleBarcodeDetected(result.normalizedCode, code.type);
          return;
        }
        if (!firstReason && result.reason) {
          firstReason = result.reason;
        }
      }

      if (firstReason) {
        showIgnoredNotice(
          firstReason === 'Links excluded'
            ? 'Ignored · Links excluded'
            : 'Ignored · Not a PH courier format'
        );
      }
    },
  });

  const handleTapFocus = async () => {
    try {
      if (cameraRef.current && device?.supportsFocus) {
        await cameraRef.current.focus({ x: 0.5, y: 0.5 });
      }
    } catch {
      // Ignore focus failures on unsupported sensors
    }
  };

  const handleManualCapture = async () => {
    if (isCapturingPhotoRef.current || isCapturingPhoto) return;

    if (isPaused) {
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Scanner is paused',
        subtitle: 'Tap Resume to capture a photo',
      });
      return;
    }

    const target =
      captureTargetParcel ??
      (lastFeedback?.type === 'success'
        ? lastFeedback.parcel
        : lastFeedback?.originalParcel ?? useScannerStore.getState().parcels[0] ?? null);

    if (!target) {
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Scan a waybill first',
        subtitle: 'Then tap capture to attach a photo',
      });
      return;
    }

    if (!cameraRef.current || !device || !hasPermission) {
      useNotificationStore.getState().notify({
        type: 'error',
        title: 'Camera unavailable',
        subtitle: 'Grant camera permission to take a photo',
      });
      return;
    }

    isCapturingPhotoRef.current = true;
    setIsCapturingPhoto(true);
    try {
      const photo = await cameraRef.current.takePhoto({
        flash: torchEnabled && device.hasFlash ? 'on' : 'off',
        enableShutterSound: false,
      });
      await attachLocalPhoto(target.id, photo.path, photo.width, photo.height);
      // Seed active frame code so finishing capture doesn't immediately re-beep the same label
      activeFrameCodeRef.current = {
        value: target.trackingNumber,
        listType: activeListTypeRef.current,
        lastSeenAt: Date.now(),
      };
      if (activeCaptureId) {
        clearCaptureTarget();
      }
    } catch {
      useNotificationStore.getState().notify({
        type: 'error',
        title: 'Capture failed',
        subtitle: 'Please try again',
      });
    } finally {
      isCapturingPhotoRef.current = false;
      setIsCapturingPhoto(false);
    }
  };

  const anySoundEnabled = settings.successBellEnabled || settings.duplicateSoundEnabled;
  const handleToggleQuickSound = () => {
    const next = !anySoundEnabled;
    updateSetting('successBellEnabled', next);
    updateSetting('duplicateSoundEnabled', next);
    if (next) {
      void playSuccessBell(true).then((result) => {
        if (result.muted) {
          useNotificationStore.getState().notify({
            type: 'info',
            title: 'Phone Volume Muted',
            subtitle: 'Turn up Media or Notification volume',
            badge: 'VOL',
          });
        }
      });
    }
  };

  const isRefundMode = activeListType === 'refund';

  const reticleBorder = boxFeedback
    ? boxFeedback.type === 'duplicate'
      ? 'border-duplicate'
      : 'border-emerald'
    : ignoredNotice
    ? 'border-warning'
    : isRefundMode
    ? 'border-duplicate'
    : 'border-emerald';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-dark-surface">
      <StatusBar style="light" />

      {/* Full-Screen Live VisionCamera Background */}
      <View className="absolute inset-0 bg-dark-surface">
        {hasPermission && device ? (
          <Camera
            ref={cameraRef}
            style={{ flex: 1 }}
            device={device}
            isActive={isFocused && !isPaused}
            photo={true}
            torch={torchEnabled && device.hasTorch ? 'on' : 'off'}
            zoom={cameraZoom}
            codeScanner={codeScanner}
          />
        ) : (
          <View className="flex-1 items-center justify-center px-6 bg-dark-surface-container-lowest">
            <MaterialIcons name="videocam-off" size={44} color="#475569" />
            <Text className="font-medium text-base text-dark-on-surface mt-3 text-center">
              {!hasPermission ? 'Camera permission required' : 'Camera unavailable'}
            </Text>
            {!hasPermission ? (
              <Pressable
                onPress={requestPermission}
                className="mt-4 bg-emerald px-5 py-2.5 rounded-full"
              >
                <Text className="font-medium text-xs text-on-emerald">Grant Access</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        <View className="absolute inset-0 bg-dark-surface/25" pointerEvents="none" />
      </View>

      {/* Top HUD with Larger Readable Filter Chips */}
      <View className="px-3 pt-2 pb-2 gap-1.5">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-1.5 flex-wrap flex-1">
            <View
              className={`flex-row items-center gap-1 px-3 py-1.5 rounded-full ${
                isPaused ? 'bg-warning' : isRefundMode ? 'bg-duplicate' : 'bg-emerald'
              }`}
            >
              <Text
                className={`font-medium text-[13px] leading-[16px] ${
                  isRefundMode && !isPaused ? 'text-white' : 'text-on-emerald'
                }`}
              >
                {isPaused ? 'PAUSED' : isRefundMode ? 'REFUND' : 'AUTO'} · {activeVerifiedCount}
              </Text>
            </View>

            <Pressable
              onPress={toggleRefundMode}
              accessibilityLabel="Toggle Refund/Cancel scan mode"
              className={`flex-row items-center gap-1 px-3 py-1.5 rounded-full border ${
                isRefundMode
                  ? 'bg-duplicate border-duplicate'
                  : 'bg-dark-surface/80 border-dark-outline'
              }`}
            >
              <Text
                className={`font-medium text-[13px] leading-[16px] ${
                  isRefundMode ? 'text-white' : 'text-dark-on-surface'
                }`}
              >
                Refund/Cancel
              </Text>
            </Pressable>

            <Pressable
              onPress={toggleDropOffMode}
              className={`flex-row items-center gap-1 px-3 py-1.5 rounded-full border ${
                dropOffMode
                  ? 'bg-emerald border-emerald'
                  : 'bg-dark-surface/80 border-dark-outline'
              }`}
            >
              <Text
                className={`font-medium text-[13px] leading-[16px] ${
                  dropOffMode ? 'text-on-emerald' : 'text-dark-on-surface'
                }`}
              >
                Drop Off
              </Text>
            </Pressable>
          </View>

          <View className="flex-row items-center">
            <Pressable
              onPress={togglePause}
              className="flex-row items-center gap-1 px-3 py-1.5 rounded-full bg-dark-surface/80 border border-dark-outline"
            >
              <MaterialIcons
                name={isPaused ? 'play-arrow' : 'pause'}
                size={17}
                color="#F8FAFC"
              />
              <Text className="font-medium text-[13px] leading-[16px] text-dark-on-surface">
                {isPaused ? 'Resume' : 'Pause'}
              </Text>
            </Pressable>
          </View>
        </View>

        {isRefundMode ? (
          <View className="flex-row items-center justify-center gap-1.5 bg-duplicate/90 rounded-full px-3 py-1">
            <MaterialIcons name="assignment-return" size={14} color="#FFFFFF" />
            <Text className="font-medium text-xs text-white">
              Saving scans to Refund/Cancel table
            </Text>
          </View>
        ) : null}

        {captureTargetParcel ? (
          <View className="flex-row items-center justify-between bg-dark-surface/90 border border-emerald rounded-full px-3.5 py-1.5">
            <Text className="font-mono text-xs text-emerald flex-1" numberOfLines={1}>
              Photo target: {captureTargetParcel.trackingNumber}
            </Text>
            <Pressable onPress={clearCaptureTarget} hitSlop={8} className="pl-2">
              <MaterialIcons name="close" size={16} color="#F8FAFC" />
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Center Reticle with Animated Success Check / Duplicate X Inside the Box */}
      <View className="flex-1 items-center justify-center px-6 gap-4">
        <Pressable
          onPress={handleTapFocus}
          className={`w-full max-w-[290px] aspect-[4/3] rounded-xl border-[3px] ${reticleBorder} bg-transparent items-center justify-center overflow-hidden relative`}
        >
          {isCapturingPhoto ? (
            <ActivityIndicator color="#10B981" size="small" />
          ) : boxFeedback ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                opacity: boxOpacity,
                backgroundColor:
                  boxFeedback.type === 'duplicate'
                    ? 'rgba(239, 68, 68, 0.24)'
                    : 'rgba(16, 185, 129, 0.20)',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                paddingHorizontal: 16,
              }}
            >
              <Animated.View
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 36,
                  backgroundColor:
                    boxFeedback.type === 'duplicate' ? '#EF4444' : '#10B981',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: [{ scale: boxScale }, { translateX: boxShakeX }],
                }}
              >
                <MaterialIcons
                  name={boxFeedback.type === 'duplicate' ? 'close' : 'check'}
                  size={44}
                  color={boxFeedback.type === 'duplicate' ? '#FFFFFF' : '#002113'}
                />
              </Animated.View>

              <View
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor:
                    boxFeedback.type === 'duplicate' ? '#EF4444' : '#10B981',
                }}
              >
                <Text
                  numberOfLines={1}
                  className={`font-bold text-xs tracking-wide ${
                    boxFeedback.type === 'duplicate' ? 'text-white' : 'text-on-emerald'
                  }`}
                >
                  {boxFeedback.type === 'duplicate'
                    ? boxFeedback.duplicateSourceList &&
                      boxFeedback.duplicateSourceList !==
                        (boxFeedback.isRefund ? 'refund' : 'normal')
                      ? boxFeedback.duplicateSourceList === 'refund'
                        ? 'DUPLICATE · IN REFUND'
                        : 'DUPLICATE · IN SCANS'
                      : 'DUPLICATE · SKIPPED'
                    : `${boxFeedback.isRefund ? 'REFUND SAVED' : 'SAVED'} · ${boxFeedback.courier}`}
                </Text>
              </View>
            </Animated.View>
          ) : (
            <View
              className={`w-10 h-0.5 rounded-full ${
                isRefundMode ? 'bg-duplicate/70' : 'bg-emerald/60'
              }`}
            />
          )}

          {!boxFeedback && !isCapturingPhoto ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                bottom: 10,
                left: 10,
                right: 10,
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  backgroundColor: 'rgba(11, 15, 20, 0.78)',
                  borderWidth: 1,
                  borderColor: isRefundMode
                    ? 'rgba(239, 68, 68, 0.75)'
                    : 'rgba(16, 185, 129, 0.75)',
                }}
                className="flex-row items-center gap-1.5 rounded-full px-3 py-1"
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: isRefundMode ? '#EF4444' : '#10B981',
                  }}
                />
                <Text allowFontScaling={false} className="font-mono text-xs text-dark-on-surface">
                  {totalCount > activeVerifiedCount
                    ? `${isRefundMode ? 'REFUND' : 'SCANS'}: ${activeVerifiedCount} · TOTAL: ${totalCount}`
                    : `${isRefundMode ? 'REFUND TOTAL' : 'TOTAL ITEMS'}: ${activeVerifiedCount}`}
                </Text>
              </View>
            </View>
          ) : null}
        </Pressable>

        {ignoredNotice ? (
          <View className="px-3.5 py-2 rounded-full bg-dark-surface/90 border border-warning flex-row items-center gap-1.5">
            <MaterialIcons name="block" size={15} color="#F59E0B" />
            <Text className="font-medium text-xs text-dark-on-surface">{ignoredNotice}</Text>
          </View>
        ) : lastFeedback ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/parcel/[id]',
                params: { id: lastFeedback.originalParcel?.id ?? lastFeedback.parcel.id },
              })
            }
            className={`w-full max-w-[330px] rounded-xl px-3.5 py-2.5 flex-row items-center justify-between gap-2.5 ${
              lastFeedback.type === 'duplicate'
                ? 'bg-duplicate'
                : lastFeedback.parcel.listType === 'refund'
                ? 'bg-duplicate'
                : 'bg-emerald'
            }`}
          >
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <MaterialIcons
                name={
                  lastFeedback.type === 'duplicate'
                    ? 'error'
                    : lastFeedback.parcel.listType === 'refund'
                    ? 'assignment-return'
                    : 'check-circle'
                }
                size={20}
                color={
                  lastFeedback.type === 'duplicate' || lastFeedback.parcel.listType === 'refund'
                    ? '#FFFFFF'
                    : '#002113'
                }
              />
              <View className="flex-1 min-w-0">
                <Text
                  className={`font-mono text-sm ${
                    lastFeedback.type === 'duplicate' || lastFeedback.parcel.listType === 'refund'
                      ? 'text-white'
                      : 'text-on-emerald'
                  }`}
                  numberOfLines={1}
                >
                  {lastFeedback.parcel.trackingNumber}
                </Text>
                <Text
                  className={`font-medium text-[11px] ${
                    lastFeedback.type === 'duplicate' || lastFeedback.parcel.listType === 'refund'
                      ? 'text-white/90'
                      : 'text-on-emerald'
                  }`}
                  numberOfLines={1}
                >
                  {lastFeedback.type === 'duplicate'
                    ? lastFeedback.originalParcel &&
                      lastFeedback.originalParcel.listType !== lastFeedback.parcel.listType
                      ? `Already in ${
                          lastFeedback.originalParcel.listType === 'refund'
                            ? 'Refund/Cancel'
                            : 'Scans'
                        }`
                      : 'Duplicate skipped'
                    : lastFeedback.parcel.localImageUri
                    ? `${lastFeedback.parcel.courier}${
                        lastFeedback.parcel.listType === 'refund' ? ' · Refund' : ''
                      } · Photo saved`
                    : `${lastFeedback.parcel.courier}${
                        lastFeedback.parcel.listType === 'refund' ? ' · Refund' : ''
                      } · Tap camera to attach photo`}
                </Text>
              </View>
            </View>
            <ImageActionIcon
              parcelId={lastFeedback.originalParcel?.id ?? lastFeedback.parcel.id}
              hasImage={Boolean(
                lastFeedback.originalParcel?.localImageUri ?? lastFeedback.parcel.localImageUri
              )}
              variant="dark"
              size="sm"
            />
          </Pressable>
        ) : null}
      </View>

      {/* Bottom Camera Controls (Centered Shutter, Rear Camera Only, Manual Capture Only) */}
      <View className="w-full flex-row items-center px-5 pb-[88px]">
        {/* Left Controls */}
        <View className="flex-1 flex-row items-center justify-end gap-2.5 pr-4">
          <Pressable
            onPress={toggleTorch}
            accessibilityLabel="Toggle flashlight"
            className="w-11 h-11 rounded-full bg-dark-surface/85 border border-dark-outline-variant items-center justify-center active:opacity-80"
          >
            <MaterialIcons
              name={torchEnabled ? 'flashlight-on' : 'flashlight-off'}
              size={20}
              color={torchEnabled ? '#10B981' : '#F8FAFC'}
            />
          </Pressable>

          <Pressable
            onPress={cycleZoom}
            accessibilityLabel="Cycle zoom level"
            className="px-3 h-11 rounded-full bg-dark-surface/85 border border-dark-outline-variant items-center justify-center active:opacity-80"
          >
            <Text className="font-mono text-xs text-dark-on-surface">
              {zoomLevel.toFixed(1)}x
            </Text>
          </Pressable>
        </View>

        {/* Dead-Center Shutter / Capture Button */}
        <Pressable
          onPress={() => void handleManualCapture()}
          disabled={isCapturingPhoto}
          accessibilityLabel="Capture photo for scanned waybill"
          className="w-[68px] h-[68px] rounded-full border-[3px] border-white/90 bg-dark-surface/60 items-center justify-center active:opacity-85"
        >
          <View className="w-[54px] h-[54px] rounded-full bg-emerald items-center justify-center">
            {isCapturingPhoto ? (
              <ActivityIndicator color="#002113" size="small" />
            ) : (
              <MaterialIcons name="photo-camera" size={26} color="#002113" />
            )}
          </View>
        </Pressable>

        {/* Right Controls */}
        <View className="flex-1 flex-row items-center justify-start gap-2.5 pl-4">
          <Pressable
            onPress={handleTapFocus}
            accessibilityLabel="Tap to focus"
            className="w-11 h-11 rounded-full bg-dark-surface/85 border border-dark-outline-variant items-center justify-center active:opacity-80"
          >
            <MaterialIcons name="center-focus-strong" size={20} color="#F8FAFC" />
          </Pressable>

          <Pressable
            onPress={handleToggleQuickSound}
            accessibilityLabel={anySoundEnabled ? 'Mute scan sounds' : 'Enable scan sounds'}
            className={`w-11 h-11 rounded-full bg-dark-surface/85 border items-center justify-center active:opacity-80 ${
              anySoundEnabled ? 'border-emerald' : 'border-dark-outline-variant'
            }`}
          >
            <MaterialIcons
              name={anySoundEnabled ? 'volume-up' : 'volume-off'}
              size={20}
              color={anySoundEnabled ? '#10B981' : '#94A3B8'}
            />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
