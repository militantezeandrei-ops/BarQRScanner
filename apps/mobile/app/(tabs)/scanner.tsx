import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Camera,
  CameraRuntimeError,
  CodeType,
  useCameraDevice,
  useCameraFormat,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import {
  CourierCode,
  COURIER_COLORS,
  evaluateCodeInReticle,
  evaluateScanConsensus,
  FrameDimensions,
  getFolderPathString,
  isFallbackSymbologyAllowed,
  ParcelListType,
  RectBox,
  ScanConsensusState,
  validateScanForAnyCourier,
  validateScanForSelectedCourier,
} from '@scantrack/shared';
import { normalizeVisionCameraCodeType } from '../../src/lib/barcodeEngine';
import { playDuplicateAlert, playSuccessBell } from '../../src/lib/sound';
import { useScannerStore } from '../../src/store/useScannerStore';
import { useNotificationStore } from '../../src/store/useNotificationStore';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';
import { CourierWheelPicker } from '../../src/components/CourierWheelPicker';
import { FolderPickerPopup } from '../../src/components/FolderPickerPopup';

const SAME_CODE_REARM_MS = 2500;
const IGNORED_NOTICE_THROTTLE_MS = 2200;
const WRONG_COURIER_THROTTLE_MS = 2200;
const RETICLE_ROI_MARGIN_PX = 36;
const MAX_CAMERA_AUTO_RECOVERIES = 3;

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
  type: 'success' | 'duplicate' | 'wrong_courier';
  courier: string;
  isRefund: boolean;
  folderName?: string | null;
  duplicateSourceList?: ParcelListType | null;
}

interface WrongCourierNotice {
  code: string;
  detectedCourier: CourierCode;
  selectedCourier: CourierCode;
}

export default function LiveScannerScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ captureForId?: string }>();
  const { hasPermission, requestPermission } = useCameraPermission();

  const cameraRef = useRef<Camera>(null);
  const cameraContainerRef = useRef<View>(null);
  const reticleBoxRef = useRef<View>(null);
  const previewSizeRef = useRef<FrameDimensions | null>(null);
  const reticleRectRef = useRef<RectBox | null>(null);
  const consensusRef = useRef<ScanConsensusState | null>(null);
  const cameraRecoveryCountRef = useRef<number>(0);
  const cameraStartedRef = useRef(false);
  const wasFocusedRef = useRef(false);
  const focusCameraTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraWatchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reticleMeasureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeFrameCodeRef = useRef<{
    value: string;
    listType: ParcelListType;
    folderId: string | null;
    courier: CourierCode;
    lastSeenAt: number;
  }>({ value: '', listType: 'normal', folderId: null, courier: 'LEX/Lazada', lastSeenAt: 0 });
  const lastIgnoredRef = useRef<number>(0);
  const lastWrongRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const ignoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrongTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProcessingRef = useRef(false);

  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const [cameraMounted, setCameraMounted] = useState(false);
  const [cameraSessionKey, setCameraSessionKey] = useState(0);
  const [isCapturingPhoto, setIsCapturingPhoto] = useState(false);
  const [ignoredNotice, setIgnoredNotice] = useState<string | null>(null);
  const [wrongCourierNotice, setWrongCourierNotice] = useState<WrongCourierNotice | null>(null);
  const [activeCaptureId, setActiveCaptureId] = useState<string | null>(null);
  const [boxFeedback, setBoxFeedback] = useState<ReticleBoxFeedback | null>(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [reticleMaskRect, setReticleMaskRect] = useState<RectBox | null>(null);

  const selectedCourierCount = useScannerStore((s) =>
    s.activeListType === 'refund'
      ? s.refundCourierCounts[s.selectedScannerCourier] ?? 0
      : s.normalCourierCounts[s.selectedScannerCourier] ?? 0
  );
  const captureTargetParcel = useScannerStore((s) =>
    activeCaptureId ? s.getParcelById(activeCaptureId) : null
  );
  const isPaused = useScannerStore((s) => s.isPaused);
  const selectedScannerCourier = useScannerStore((s) => s.selectedScannerCourier);
  const activeListType = useScannerStore((s) => s.activeListType);
  const folders = useScannerStore((s) => s.folders);
  const folderCounts = useScannerStore((s) => s.folderCounts);
  const activeNormalFolderId = useScannerStore((s) => s.activeNormalFolderId);
  const activeRefundFolderId = useScannerStore((s) => s.activeRefundFolderId);
  const setActiveFolder = useScannerStore((s) => s.setActiveFolder);
  const createFolder = useScannerStore((s) => s.createFolder);
  const toggleFolderAnyCourier = useScannerStore((s) => s.toggleFolderAnyCourier);
  const torchEnabled = useScannerStore((s) => s.torchEnabled);
  const zoomLevel = useScannerStore((s) => s.zoomLevel);
  const settings = useScannerStore((s) => s.settings);
  const lastFeedback = useScannerStore((s) => s.lastFeedback);

  const listFolders = folders.filter((f) => f.listType === activeListType);
  const activeFolderId =
    activeListType === 'refund' ? activeRefundFolderId : activeNormalFolderId;
  const activeFolder = listFolders.find((f) => f.id === activeFolderId) ?? null;
  const activeFolderCount = activeFolder ? folderCounts[activeFolder.id] ?? 0 : 0;
  const activeFolderPath = activeFolder
    ? getFolderPathString(listFolders, activeFolder.id)
    : '';
  const isAnyCourierFolder = Boolean(activeFolder?.anyCourier);

  const togglePause = useScannerStore((s) => s.togglePause);
  const setSelectedScannerCourier = useScannerStore((s) => s.setSelectedScannerCourier);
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
  const cameraPreviewOpacity = useRef(new Animated.Value(0)).current;
  const activeBoxAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  // Refs avoid stale closures inside VisionCamera's native onCodeScanned callback
  const selectedCourierRef = useRef(selectedScannerCourier);
  const isPausedRef = useRef(isPaused);
  const isFocusedRef = useRef(isFocused);
  const isAppActiveRef = useRef(isAppActive);
  const continuousAutoScanRef = useRef(settings.continuousAutoScan);
  const duplicateSoundEnabledRef = useRef(settings.duplicateSoundEnabled);
  const hasActiveCaptureTarget = Boolean(activeCaptureId && captureTargetParcel);
  const activeCaptureIdRef = useRef(activeCaptureId);
  const hasActiveCaptureTargetRef = useRef(hasActiveCaptureTarget);
  const isCapturingPhotoRef = useRef(isCapturingPhoto);
  const activeListTypeRef = useRef(activeListType);
  const activeFolderRef = useRef(activeFolder);
  const isAnyCourierFolderRef = useRef(isAnyCourierFolder);
  const folderModalOpenRef = useRef(folderModalOpen);
  selectedCourierRef.current = selectedScannerCourier;
  isPausedRef.current = isPaused;
  isFocusedRef.current = isFocused;
  isAppActiveRef.current = isAppActive;
  continuousAutoScanRef.current = settings.continuousAutoScan;
  duplicateSoundEnabledRef.current = settings.duplicateSoundEnabled;
  activeCaptureIdRef.current = activeCaptureId;
  hasActiveCaptureTargetRef.current = hasActiveCaptureTarget;
  isCapturingPhotoRef.current = isCapturingPhoto;
  activeListTypeRef.current = activeListType;
  activeFolderRef.current = activeFolder;
  isAnyCourierFolderRef.current = isAnyCourierFolder;
  folderModalOpenRef.current = folderModalOpen;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setIsAppActive(nextState === 'active');
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (isFocused && isAppActive) {
      cameraRecoveryCountRef.current = 0;
    }
  }, [isFocused, isAppActive]);

  useEffect(() => {
    if (params.captureForId) {
      setActiveCaptureId(params.captureForId);
    }
  }, [params.captureForId]);

  useEffect(() => {
    if (activeCaptureId && !captureTargetParcel) {
      setActiveCaptureId(null);
      router.setParams({ captureForId: undefined });
    }
  }, [activeCaptureId, captureTargetParcel, router]);

  useEffect(() => {
    const wasFocused = wasFocusedRef.current;
    wasFocusedRef.current = isFocused;
    if (wasFocused && !isFocused) {
      setFolderModalOpen(false);
      if (activeCaptureIdRef.current) {
        setActiveCaptureId(null);
        router.setParams({ captureForId: undefined });
      }
    }
  }, [isFocused, router]);

  useEffect(() => {
    return () => {
      if (ignoredTimerRef.current) {
        clearTimeout(ignoredTimerRef.current);
      }
      if (wrongTimerRef.current) {
        clearTimeout(wrongTimerRef.current);
      }
      if (focusCameraTimerRef.current) {
        clearTimeout(focusCameraTimerRef.current);
      }
      if (cameraWatchdogTimerRef.current) {
        clearTimeout(cameraWatchdogTimerRef.current);
      }
      if (reticleMeasureTimerRef.current) {
        clearTimeout(reticleMeasureTimerRef.current);
      }
      activeBoxAnimRef.current?.stop();
    };
  }, []);

  const triggerBoxFeedback = useCallback(
    (feedback: Omit<ReticleBoxFeedback, 'key'>) => {
      activeBoxAnimRef.current?.stop();
      const seq = ++boxAnimSeqRef.current;
      const shouldShake = feedback.type === 'duplicate' || feedback.type === 'wrong_courier';

      setBoxFeedback({
        ...feedback,
        key: seq,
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

      if (shouldShake) {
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
    },
    [boxOpacity, boxScale, boxShakeX]
  );

  // Animate crisp check (success) or X shake (duplicate) directly inside the camera reticle box
  useEffect(() => {
    if (!lastFeedback || lastFeedback.timestamp <= lastSeenTimestampRef.current) {
      return;
    }
    lastSeenTimestampRef.current = lastFeedback.timestamp;
    triggerBoxFeedback({
      type: lastFeedback.type,
      courier: lastFeedback.parcel.courier,
      isRefund: lastFeedback.parcel.listType === 'refund',
      folderName: lastFeedback.parcel.folderName ?? null,
      duplicateSourceList: lastFeedback.originalParcel?.listType ?? null,
    });
  }, [lastFeedback, triggerBoxFeedback]);

  // Rear camera only (front camera switch removed)
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const reticleSize = Math.min(screenWidth - 64, screenHeight < 740 ? 216 : 256);
  const device = useCameraDevice('back');
  const cameraFormat = useCameraFormat(device, [
    { videoResolution: { width: 1280, height: 720 } },
    { photoResolution: { width: 1440, height: 1440 } },
    { photoAspectRatio: 1 },
  ]);
  const shouldRunCamera = hasPermission && Boolean(device) && isFocused && isAppActive;
  const cameraZoom = device
    ? Math.min(device.maxZoom, Math.max(device.minZoom, (device.neutralZoom ?? 1) * zoomLevel))
    : 1;

  const clearCaptureTarget = useCallback(() => {
    setActiveCaptureId(null);
    router.setParams({ captureForId: undefined });
  }, [router]);

  const resetScannerRuntimeGuards = useCallback((nextCourier?: CourierCode) => {
    consensusRef.current = null;
    setWrongCourierNotice(null);
    setIgnoredNotice(null);
    if (wrongTimerRef.current) {
      clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
    if (ignoredTimerRef.current) {
      clearTimeout(ignoredTimerRef.current);
      ignoredTimerRef.current = null;
    }
    activeFrameCodeRef.current = {
      value: '',
      listType: activeListTypeRef.current,
      folderId: activeFolderRef.current?.id ?? null,
      courier: nextCourier ?? selectedCourierRef.current,
      lastSeenAt: 0,
    };
    lastWrongRef.current = { key: '', at: 0 };
  }, []);

  const restartCameraSession = useCallback(() => {
    if (focusCameraTimerRef.current) {
      clearTimeout(focusCameraTimerRef.current);
      focusCameraTimerRef.current = null;
    }
    if (cameraWatchdogTimerRef.current) {
      clearTimeout(cameraWatchdogTimerRef.current);
      cameraWatchdogTimerRef.current = null;
    }
    cameraStartedRef.current = false;
    cameraPreviewOpacity.setValue(0);
    isProcessingRef.current = false;
    isCapturingPhotoRef.current = false;
    setIsCapturingPhoto(false);
    resetScannerRuntimeGuards();
    setCameraMounted(false);

    focusCameraTimerRef.current = setTimeout(() => {
      focusCameraTimerRef.current = null;
      if (!isFocusedRef.current || !isAppActiveRef.current) return;
      setCameraSessionKey((k) => k + 1);
      setCameraMounted(true);
    }, 120);
  }, [resetScannerRuntimeGuards, cameraPreviewOpacity]);

  useEffect(() => {
    if (focusCameraTimerRef.current) {
      clearTimeout(focusCameraTimerRef.current);
      focusCameraTimerRef.current = null;
    }
    if (cameraWatchdogTimerRef.current) {
      clearTimeout(cameraWatchdogTimerRef.current);
      cameraWatchdogTimerRef.current = null;
    }

    if (!shouldRunCamera) {
      cameraStartedRef.current = false;
      cameraPreviewOpacity.setValue(0);
      isProcessingRef.current = false;
      isCapturingPhotoRef.current = false;
      setIsCapturingPhoto(false);
      setCameraMounted(false);
      return;
    }

    cameraRecoveryCountRef.current = 0;
    cameraStartedRef.current = false;
    cameraPreviewOpacity.setValue(0);
    isProcessingRef.current = false;
    isCapturingPhotoRef.current = false;
    setIsCapturingPhoto(false);
    resetScannerRuntimeGuards();

    focusCameraTimerRef.current = setTimeout(() => {
      focusCameraTimerRef.current = null;
      setCameraSessionKey((k) => k + 1);
      setCameraMounted(true);
    }, 90);

    return () => {
      if (focusCameraTimerRef.current) {
        clearTimeout(focusCameraTimerRef.current);
        focusCameraTimerRef.current = null;
      }
    };
  }, [shouldRunCamera, resetScannerRuntimeGuards, cameraPreviewOpacity]);

  useEffect(() => {
    if (!cameraMounted || !shouldRunCamera) {
      return;
    }
    cameraWatchdogTimerRef.current = setTimeout(() => {
      cameraWatchdogTimerRef.current = null;
      if (
        !cameraStartedRef.current &&
        isFocusedRef.current &&
        isAppActiveRef.current &&
        cameraRecoveryCountRef.current < MAX_CAMERA_AUTO_RECOVERIES
      ) {
        cameraRecoveryCountRef.current += 1;
        restartCameraSession();
      }
    }, 2600);

    return () => {
      if (cameraWatchdogTimerRef.current) {
        clearTimeout(cameraWatchdogTimerRef.current);
        cameraWatchdogTimerRef.current = null;
      }
    };
  }, [cameraMounted, cameraSessionKey, shouldRunCamera, restartCameraSession]);

  useEffect(() => {
    if (!isPaused && isFocused) {
      resetScannerRuntimeGuards();
    }
  }, [isPaused, isFocused, activeListType, activeFolderId, isAnyCourierFolder, resetScannerRuntimeGuards]);

  const measureReticleBounds = useCallback(() => {
    requestAnimationFrame(() => {
      if (!cameraContainerRef.current || !reticleBoxRef.current) return;
      cameraContainerRef.current.measureInWindow((camX, camY, camW, camH) => {
        if (camW > 0 && camH > 0) {
          previewSizeRef.current = { width: camW, height: camH };
        }
        reticleBoxRef.current?.measureInWindow((retX, retY, retW, retH) => {
          if (retW > 0 && retH > 0 && camW > 0 && camH > 0) {
            const relX = retX - camX;
            const relY = retY - camY;
            if (
              relX < -4 ||
              relY < -4 ||
              relX + retW > camW + 8 ||
              relY + retH > camH + 8
            ) {
              return;
            }
            const nextRect: RectBox = {
              x: Math.round(relX),
              y: Math.round(relY),
              width: Math.round(retW),
              height: Math.round(retH),
            };
            reticleRectRef.current = nextRect;
            setReticleMaskRect((prev) =>
              prev &&
              prev.x === nextRect.x &&
              prev.y === nextRect.y &&
              prev.width === nextRect.width &&
              prev.height === nextRect.height
                ? prev
                : nextRect
            );
          }
        });
      });
    });
  }, []);

  useEffect(() => {
    if (!isFocused) return;
    measureReticleBounds();
    if (reticleMeasureTimerRef.current) {
      clearTimeout(reticleMeasureTimerRef.current);
    }
    reticleMeasureTimerRef.current = setTimeout(() => {
      reticleMeasureTimerRef.current = null;
      measureReticleBounds();
    }, 220);

    return () => {
      if (reticleMeasureTimerRef.current) {
        clearTimeout(reticleMeasureTimerRef.current);
        reticleMeasureTimerRef.current = null;
      }
    };
  }, [isFocused, measureReticleBounds]);

  const handleCameraError = useCallback(
    (error: CameraRuntimeError) => {
      if (error.code === 'permission/camera-permission-denied') return;
      if (
        isFocusedRef.current &&
        isAppActiveRef.current &&
        cameraRecoveryCountRef.current < MAX_CAMERA_AUTO_RECOVERIES
      ) {
        cameraRecoveryCountRef.current += 1;
        restartCameraSession();
      }
    },
    [restartCameraSession]
  );

  const handleTogglePause = useCallback(() => {
    resetScannerRuntimeGuards();
    togglePause();
  }, [resetScannerRuntimeGuards, togglePause]);

  const handleToggleRefundMode = useCallback(() => {
    resetScannerRuntimeGuards();
    toggleRefundMode();
  }, [resetScannerRuntimeGuards, toggleRefundMode]);

  const handleSelectCourier = useCallback(
    (courier: CourierCode) => {
      setSelectedScannerCourier(courier);
      resetScannerRuntimeGuards(courier);
    },
    [setSelectedScannerCourier, resetScannerRuntimeGuards]
  );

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

  const showWrongCourierAlert = useCallback(
    (normalizedCode: string, detectedCourier: CourierCode, selectedCourier: CourierCode) => {
      const now = Date.now();
      const throttleKey = `${normalizedCode}::${selectedCourier}::${detectedCourier}`;
      if (
        lastWrongRef.current.key === throttleKey &&
        now - lastWrongRef.current.at < WRONG_COURIER_THROTTLE_MS
      ) {
        lastWrongRef.current.at = now;
        return;
      }
      lastWrongRef.current = { key: throttleKey, at: now };

      setIgnoredNotice(null);
      setWrongCourierNotice({
        code: normalizedCode,
        detectedCourier,
        selectedCourier,
      });
      if (wrongTimerRef.current) {
        clearTimeout(wrongTimerRef.current);
      }
      wrongTimerRef.current = setTimeout(() => {
        setWrongCourierNotice(null);
        wrongTimerRef.current = null;
      }, 2600);

      void playDuplicateAlert(duplicateSoundEnabledRef.current);
      triggerBoxFeedback({
        type: 'wrong_courier',
        courier: detectedCourier,
        isRefund: activeListTypeRef.current === 'refund',
      });
      useNotificationStore.getState().notify({
        type: 'error',
        title: `Wrong Courier · ${detectedCourier}`,
        subtitle: `Selected: ${selectedCourier} · ${normalizedCode}`,
        badge: 'WRONG',
      });
    },
    [triggerBoxFeedback]
  );

  const handleBarcodeDetected = useCallback(
    async (normalizedValue: string, codeType?: string, courier?: CourierCode) => {
      if (
        !normalizedValue ||
        isPausedRef.current ||
        folderModalOpenRef.current ||
        isCapturingPhotoRef.current ||
        hasActiveCaptureTargetRef.current ||
        isProcessingRef.current
      ) {
        return;
      }

      isProcessingRef.current = true;
      try {
        setIgnoredNotice(null);
        setWrongCourierNotice(null);
        if (wrongTimerRef.current) {
          clearTimeout(wrongTimerRef.current);
          wrongTimerRef.current = null;
        }
        const detectedFormat = normalizeVisionCameraCodeType(codeType);
        await processScan({
          trackingNumber: normalizedValue,
          barcodeFormat: detectedFormat,
          courierOverride: courier,
          anyCourierMode: isAnyCourierFolderRef.current,
        });
      } finally {
        isProcessingRef.current = false;
      }
    },
    [processScan]
  );

  // Pass all Android ML Kit formats natively to avoid Barhopper's CODE_93 crash,
  // then apply reticle ROI filtering, 4-pass manual courier validation (NO auto-sort),
  // code-39 fallback exclusion, and multi-frame consensus before committing.
  const codeScanner = useCodeScanner({
    codeTypes: MLKIT_SAFE_CODE_TYPES,
    onCodeScanned: (codes, frame) => {
      if (
        !continuousAutoScanRef.current ||
        isPausedRef.current ||
        folderModalOpenRef.current ||
        isCapturingPhotoRef.current ||
        hasActiveCaptureTargetRef.current ||
        codes.length === 0
      ) {
        return;
      }

      const selectedCourier = selectedCourierRef.current;
      const anyCourierMode = isAnyCourierFolderRef.current;
      const currentFolderId = activeFolderRef.current?.id ?? null;
      const now = Date.now();
      const active = activeFrameCodeRef.current;

      const reticleCandidates: Array<{ code: (typeof codes)[number]; distanceSq: number }> = [];
      for (const code of codes) {
        if (!code?.value || !ALLOWED_WAYBILL_CODE_TYPES.has(code.type)) continue;
        const roi = evaluateCodeInReticle({
          codeFrame: code.frame,
          scannerFrame: frame,
          previewSize: previewSizeRef.current,
          reticleRect: reticleRectRef.current,
          isAndroid: Platform.OS === 'android',
          marginPx: RETICLE_ROI_MARGIN_PX,
        });
        if (roi.inside) {
          reticleCandidates.push({ code, distanceSq: roi.distanceSq });
        }
      }

      if (reticleCandidates.length === 0) {
        return;
      }

      reticleCandidates.sort((a, b) => a.distanceSq - b.distanceSq);

      let exactMatch: {
        normalizedCode: string;
        type?: string;
        courier: CourierCode;
      } | null = null;
      let wrongMatch: {
        normalizedCode: string;
        detectedCourier: CourierCode;
        type?: string;
      } | null = null;
      let fallbackMatch: {
        normalizedCode: string;
        type?: string;
        courier: CourierCode;
      } | null = null;
      let firstReason: string | null = null;

      for (const { code } of reticleCandidates) {
        const result = anyCourierMode
          ? validateScanForAnyCourier(code.value!, selectedCourier)
          : validateScanForSelectedCourier(code.value!, selectedCourier);
        if (result.valid && !result.isFallbackCode && result.courier) {
          exactMatch = {
            normalizedCode: result.normalizedCode,
            type: code.type,
            courier: result.courier,
          };
          break;
        }
        if (result.mismatch && result.detectedCourier && !wrongMatch) {
          wrongMatch = {
            normalizedCode: result.normalizedCode,
            detectedCourier: result.detectedCourier,
            type: code.type,
          };
        } else if (
          result.valid &&
          result.isFallbackCode &&
          isFallbackSymbologyAllowed(code.type) &&
          result.courier &&
          !fallbackMatch
        ) {
          fallbackMatch = {
            normalizedCode: result.normalizedCode,
            type: code.type,
            courier: result.courier,
          };
        } else if (!firstReason && result.reason) {
          firstReason = result.reason;
        }
      }

      const tryCommitWithConsensus = (
        kind: 'exact' | 'fallback',
        candidate: { normalizedCode: string; type?: string; courier: CourierCode }
      ) => {
        if (
          active.value === candidate.normalizedCode &&
          active.listType === activeListTypeRef.current &&
          active.folderId === currentFolderId &&
          (anyCourierMode || active.courier === selectedCourier) &&
          now - active.lastSeenAt < SAME_CODE_REARM_MS
        ) {
          active.lastSeenAt = now;
          consensusRef.current = null;
          return;
        }

        const consensus = evaluateScanConsensus(consensusRef.current, {
          kind,
          normalizedCode: candidate.normalizedCode,
          codeType: candidate.type,
          now,
        });
        consensusRef.current = consensus.nextState;
        if (!consensus.confirmed) {
          return;
        }

        consensusRef.current = null;
        activeFrameCodeRef.current = {
          value: candidate.normalizedCode,
          listType: activeListTypeRef.current,
          folderId: currentFolderId,
          courier: candidate.courier,
          lastSeenAt: now,
        };
        void handleBarcodeDetected(
          candidate.normalizedCode,
          candidate.type,
          candidate.courier
        );
      };

      // Pass 1: Exact tracking match for the selected courier
      if (exactMatch) {
        tryCommitWithConsensus('exact', exactMatch);
        return;
      }

      // Pass 2: Wrong courier detected — NEVER auto-sort, warn user after consensus
      if (wrongMatch) {
        const consensus = evaluateScanConsensus(consensusRef.current, {
          kind: 'wrong_courier',
          normalizedCode: wrongMatch.normalizedCode,
          codeType: wrongMatch.type,
          now,
        });
        consensusRef.current = consensus.nextState;
        if (!consensus.confirmed) {
          return;
        }
        consensusRef.current = null;
        showWrongCourierAlert(
          wrongMatch.normalizedCode,
          wrongMatch.detectedCourier,
          selectedCourier
        );
        return;
      }

      // Pass 3: Destroyed main barcode fallback — checksummed symbologies only, strict multi-frame consensus
      if (fallbackMatch) {
        tryCommitWithConsensus('fallback', fallbackMatch);
        return;
      }

      // Pass 4: Links / invalid / sort codes
      if (firstReason) {
        showIgnoredNotice(
          firstReason === 'Links excluded'
            ? 'Ignored · Links excluded'
            : 'Ignored · Not a valid barcode'
        );
      }
    },
  });

  const handleTapFocus = async () => {
    if (!cameraStartedRef.current && shouldRunCamera) {
      restartCameraSession();
      return;
    }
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

    const rawTarget =
      captureTargetParcel ??
      (lastFeedback?.type === 'success'
        ? lastFeedback.parcel
        : lastFeedback?.originalParcel ?? useScannerStore.getState().parcels[0] ?? null);
    const liveTarget = rawTarget
      ? useScannerStore.getState().getParcelById(rawTarget.id) ?? rawTarget
      : null;

    if (!liveTarget) {
      useNotificationStore.getState().notify({
        type: 'info',
        title: 'Scan a waybill first',
        subtitle: 'Then tap capture to attach a photo',
      });
      return;
    }

    if (!cameraMounted || !cameraRef.current || !device || !hasPermission) {
      useNotificationStore.getState().notify({
        type: 'error',
        title: 'Camera unavailable',
        subtitle: 'Grant camera permission to take a photo',
      });
      return;
    }

    isCapturingPhotoRef.current = true;
    setIsCapturingPhoto(true);
    let captureTimeout: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        captureTimeout = setTimeout(() => {
          reject(new Error('Capture timed out'));
        }, 12000);
      });
      const photo = await Promise.race([
        cameraRef.current.takePhoto({
          flash: torchEnabled && device.hasFlash ? 'on' : 'off',
          enableShutterSound: false,
        }),
        timeoutPromise,
      ]);
      if (captureTimeout) {
        clearTimeout(captureTimeout);
        captureTimeout = null;
      }
      await attachLocalPhoto(liveTarget.id, photo.path, photo.width, photo.height);
      // Seed active frame code so finishing capture doesn't immediately re-beep the same label
      activeFrameCodeRef.current = {
        value: liveTarget.trackingNumber,
        listType: activeListTypeRef.current,
        folderId: activeFolderRef.current?.id ?? null,
        courier: selectedCourierRef.current,
        lastSeenAt: Date.now(),
      };
      if (activeCaptureId) {
        clearCaptureTarget();
      }
    } catch {
      useNotificationStore.getState().notify({
        type: 'error',
        title: 'Capture failed',
        subtitle: 'Restarting camera, please try again',
      });
      restartCameraSession();
    } finally {
      if (captureTimeout) {
        clearTimeout(captureTimeout);
      }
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
  const activeBrand = COURIER_COLORS[selectedScannerCourier];

  const reticleBorderColor = boxFeedback
    ? boxFeedback.type === 'duplicate'
      ? '#EF4444'
      : boxFeedback.type === 'wrong_courier'
      ? '#F59E0B'
      : '#10B981'
    : wrongCourierNotice || ignoredNotice
    ? '#F59E0B'
    : isRefundMode
    ? '#3B82F6'
    : activeBrand.bg;

  const badgeBgColor = isPaused
    ? '#F59E0B'
    : isRefundMode
    ? '#1D4ED8'
    : activeBrand.bg;
  const badgeTextColor = isPaused
    ? '#1C1917'
    : isRefundMode
    ? '#FFFFFF'
    : activeBrand.text;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-dark-surface">
      <StatusBar style="light" />

      {/* Full-Screen Live VisionCamera Background (stays active across Pause/Resume to avoid Android CameraX stalls) */}
      <View
        ref={cameraContainerRef}
        onLayout={measureReticleBounds}
        className="absolute inset-0 bg-dark-surface"
      >
        {hasPermission && device ? (
          cameraMounted ? (
            <Animated.View style={{ flex: 1, opacity: cameraPreviewOpacity }}>
              <Camera
                key={cameraSessionKey}
                ref={cameraRef}
                style={{ flex: 1 }}
                device={device}
                format={cameraFormat}
                photoQualityBalance="speed"
                androidPreviewViewType="texture-view"
                isActive={isFocused && isAppActive}
                photo={true}
                torch={torchEnabled && device.hasTorch ? 'on' : 'off'}
                zoom={cameraZoom}
                codeScanner={codeScanner}
                onStarted={() => {
                  cameraStartedRef.current = true;
                  cameraRecoveryCountRef.current = 0;
                  if (cameraWatchdogTimerRef.current) {
                    clearTimeout(cameraWatchdogTimerRef.current);
                    cameraWatchdogTimerRef.current = null;
                  }
                  Animated.timing(cameraPreviewOpacity, {
                    toValue: 1,
                    duration: 110,
                    useNativeDriver: true,
                  }).start();
                }}
                onPreviewStarted={() => {
                  cameraStartedRef.current = true;
                  if (cameraWatchdogTimerRef.current) {
                    clearTimeout(cameraWatchdogTimerRef.current);
                    cameraWatchdogTimerRef.current = null;
                  }
                  Animated.timing(cameraPreviewOpacity, {
                    toValue: 1,
                    duration: 110,
                    useNativeDriver: true,
                  }).start();
                }}
                onStopped={() => {
                  cameraStartedRef.current = false;
                  cameraPreviewOpacity.setValue(0);
                }}
                onError={handleCameraError}
              />
            </Animated.View>
          ) : (
            <View className="flex-1 bg-dark-surface" />
          )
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
        {/* Dark Translucent Cutout Overlay — leaves the 4:3 scan reticle bright and unobstructed */}
        {reticleMaskRect ? (
          <View className="absolute inset-0" pointerEvents="none">
            <View
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: Math.max(0, reticleMaskRect.y),
                backgroundColor: 'rgba(11, 15, 20, 0.66)',
              }}
            />
            <View
              style={{
                position: 'absolute',
                top: reticleMaskRect.y,
                left: 0,
                width: Math.max(0, reticleMaskRect.x),
                height: reticleMaskRect.height,
                backgroundColor: 'rgba(11, 15, 20, 0.66)',
              }}
            />
            <View
              style={{
                position: 'absolute',
                top: reticleMaskRect.y,
                left: reticleMaskRect.x + reticleMaskRect.width,
                right: 0,
                height: reticleMaskRect.height,
                backgroundColor: 'rgba(11, 15, 20, 0.66)',
              }}
            />
            <View
              style={{
                position: 'absolute',
                top: reticleMaskRect.y + reticleMaskRect.height,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'rgba(11, 15, 20, 0.66)',
              }}
            />
          </View>
        ) : (
          <View
            style={{ backgroundColor: 'rgba(11, 15, 20, 0.45)' }}
            className="absolute inset-0"
            pointerEvents="none"
          />
        )}
      </View>

      {/* Top HUD */}
      <View className="px-3 pt-2 pb-1 gap-1.5">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-1.5 flex-wrap flex-1">
            <View
              style={{ backgroundColor: badgeBgColor }}
              className="flex-row items-center gap-1 px-3 py-1.5 rounded-full"
            >
              <Text
                allowFontScaling={false}
                style={{ color: badgeTextColor }}
                className="font-medium text-[13px] leading-[16px]"
              >
                {isPaused
                  ? activeFolder
                    ? `PAUSED · ${activeFolder.name} ${activeFolderCount}`
                    : `PAUSED · ${selectedScannerCourier} ${selectedCourierCount}`
                  : activeFolder
                  ? `📁 ${activeFolder.name} ${activeFolderCount}`
                  : `${selectedScannerCourier} ${selectedCourierCount}`}
              </Text>
            </View>

            <Pressable
              onPress={handleToggleRefundMode}
              accessibilityLabel="Toggle Refund/Cancel scan mode"
              style={
                isRefundMode
                  ? { backgroundColor: '#1D4ED8', borderColor: '#3B82F6' }
                  : undefined
              }
              className={`flex-row items-center gap-1 px-3 py-1.5 rounded-full border ${
                isRefundMode
                  ? ''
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
          </View>

          <View className="flex-row items-center">
            <Pressable
              onPress={handleTogglePause}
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

        {/* Compact Single Folder Selector Button (opens centered animated popup) */}
        <View className="flex-row items-center gap-1.5">
          <Pressable
            onPress={() => setFolderModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={
              activeFolder
                ? `Destination folder ${activeFolder.name}. Tap to change.`
                : 'Select destination folder'
            }
            style={{
              backgroundColor: activeFolder
                ? isRefundMode
                  ? 'rgba(29, 78, 216, 0.92)'
                  : 'rgba(16, 185, 129, 0.92)'
                : 'rgba(11, 15, 20, 0.78)',
              borderColor: activeFolder
                ? isRefundMode
                  ? '#93C5FD'
                  : '#6EE7B7'
                : 'rgba(148, 163, 184, 0.45)',
            }}
            className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full border max-w-[240px] active:opacity-85"
          >
            <MaterialIcons
              name={activeFolder ? 'folder-open' : 'folder'}
              size={14}
              color={activeFolder ? (isRefundMode ? '#FFFFFF' : '#002113') : '#E2E8F0'}
            />
            <Text
              numberOfLines={1}
              style={{
                color: activeFolder ? (isRefundMode ? '#FFFFFF' : '#002113') : '#F8FAFC',
              }}
              className="font-semibold text-[12px] leading-[15px]"
            >
              {activeFolder ? activeFolder.name : 'Folder'}
            </Text>
            <MaterialIcons
              name="keyboard-arrow-down"
              size={15}
              color={activeFolder ? (isRefundMode ? '#FFFFFF' : '#002113') : '#CBD5E1'}
            />
          </Pressable>

          {activeFolder && isAnyCourierFolder ? (
            <View
              style={{
                backgroundColor: 'rgba(11, 15, 20, 0.78)',
                borderColor: isRefundMode ? 'rgba(59, 130, 246, 0.70)' : 'rgba(16, 185, 129, 0.6)',
              }}
              className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full border"
            >
              <MaterialIcons
                name="all-inclusive"
                size={12}
                color={isRefundMode ? '#93C5FD' : '#6EE7B7'}
              />
              <Text className="font-semibold text-[10.5px] leading-[13px] text-dark-on-surface">
                Any Courier
              </Text>
            </View>
          ) : null}
        </View>

        {isRefundMode ? (
          <View
            style={{ backgroundColor: 'rgba(30, 58, 138, 0.94)' }}
            className="flex-row items-center justify-center gap-1.5 rounded-full px-3 py-1"
          >
            <MaterialIcons name="assignment-return" size={14} color="#FFFFFF" />
            <Text className="font-medium text-xs text-white" numberOfLines={1}>
              {activeFolder
                ? `Saving ${isAnyCourierFolder ? 'any courier' : selectedScannerCourier} into Refund · ${activeFolder.name}`
                : 'Saving scans to Refund/Cancel table'}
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

      {/* Non-overlapping Center Stack: Reticle -> 3-Item Courier Wheel -> Feedback Banner */}
      <View className="flex-1 items-center justify-center px-4 gap-2.5">
        <View
          ref={reticleBoxRef}
          onLayout={measureReticleBounds}
          collapsable={false}
          style={{ width: reticleSize, height: reticleSize }}
        >
          <Pressable
            onPress={isPaused ? handleTogglePause : handleTapFocus}
            accessibilityLabel={isPaused ? 'Resume scanning' : 'Tap to focus camera'}
            style={{ borderColor: isPaused ? '#F59E0B' : reticleBorderColor }}
            className="w-full h-full rounded-xl border-[3px] bg-transparent items-center justify-center overflow-hidden relative"
          >
            {!boxFeedback && !isCapturingPhoto && !isPaused ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 8,
                  right: 8,
                  backgroundColor: 'rgba(11, 15, 20, 0.72)',
                  borderWidth: 1,
                  borderColor: 'rgba(148, 163, 184, 0.35)',
                  borderRadius: 999,
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                }}
              >
                <Text
                  allowFontScaling={false}
                  style={{ fontSize: 10, color: '#E2E8F0' }}
                  className="font-mono"
                >
                  1:1 · HEIC
                </Text>
              </View>
            ) : null}
            {isCapturingPhoto ? (
              <ActivityIndicator color="#10B981" size="small" />
            ) : isPaused ? (
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  backgroundColor: 'rgba(11, 15, 20, 0.58)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    backgroundColor: '#F59E0B',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <MaterialIcons name="play-arrow" size={30} color="#1C1917" />
                </View>
                <Text allowFontScaling={false} className="font-bold text-xs tracking-wider text-warning">
                  PAUSED
                </Text>
                <Text allowFontScaling={false} className="font-medium text-[11px] text-dark-on-surface/90">
                  Tap Resume to scan
                </Text>
              </View>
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
                      : boxFeedback.type === 'wrong_courier'
                      ? 'rgba(245, 158, 11, 0.26)'
                      : 'rgba(16, 185, 129, 0.20)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  paddingHorizontal: 16,
                }}
              >
                <Animated.View
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 34,
                    backgroundColor:
                      boxFeedback.type === 'duplicate'
                        ? '#EF4444'
                        : boxFeedback.type === 'wrong_courier'
                        ? '#F59E0B'
                        : '#10B981',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transform: [{ scale: boxScale }, { translateX: boxShakeX }],
                  }}
                >
                  <MaterialIcons
                    name={
                      boxFeedback.type === 'duplicate'
                        ? 'close'
                        : boxFeedback.type === 'wrong_courier'
                        ? 'swap-horiz'
                        : 'check'
                    }
                    size={40}
                    color={boxFeedback.type === 'duplicate' ? '#FFFFFF' : '#1C1917'}
                  />
                </Animated.View>

                <View
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor:
                      boxFeedback.type === 'duplicate'
                        ? '#EF4444'
                        : boxFeedback.type === 'wrong_courier'
                        ? '#F59E0B'
                        : '#10B981',
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: boxFeedback.type === 'duplicate' ? '#FFFFFF' : '#002113',
                    }}
                    className="font-bold text-xs tracking-wide"
                  >
                    {boxFeedback.type === 'duplicate'
                      ? boxFeedback.duplicateSourceList &&
                        boxFeedback.duplicateSourceList !==
                          (boxFeedback.isRefund ? 'refund' : 'normal')
                        ? boxFeedback.duplicateSourceList === 'refund'
                          ? 'DUPLICATE · IN REFUND'
                          : 'DUPLICATE · IN SCANS'
                        : 'DUPLICATE · SKIPPED'
                      : boxFeedback.type === 'wrong_courier'
                      ? `WRONG · ${boxFeedback.courier}`
                      : boxFeedback.folderName
                      ? `${boxFeedback.isRefund ? 'REFUND' : 'SAVED'} · ${boxFeedback.folderName}`
                      : `${boxFeedback.isRefund ? 'REFUND SAVED' : 'SAVED'} · ${boxFeedback.courier}`}
                  </Text>
                </View>
              </Animated.View>
            ) : (
              <View
                style={{
                  backgroundColor: isRefundMode ? 'rgba(59, 130, 246, 0.88)' : activeBrand.bg,
                  opacity: 0.7,
                }}
                className="w-10 h-0.5 rounded-full"
              />
            )}

            {!boxFeedback && !isCapturingPhoto && !isPaused ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  bottom: 8,
                  left: 10,
                  right: 10,
                  alignItems: 'center',
                }}
              >
                <View
                  style={{
                    backgroundColor: 'rgba(11, 15, 20, 0.84)',
                    borderWidth: 1,
                    borderColor: isRefundMode ? 'rgba(59, 130, 246, 0.85)' : activeBrand.bg,
                  }}
                  className="flex-row items-center gap-1.5 rounded-full px-3 py-1"
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: isRefundMode ? '#3B82F6' : activeBrand.bg,
                    }}
                  />
                  <Text allowFontScaling={false} className="font-mono text-xs text-dark-on-surface" numberOfLines={1}>
                    {activeFolder
                      ? `${isRefundMode ? 'REFUND · ' : ''}📁 ${activeFolder.name} ${activeFolderCount}`
                      : isRefundMode
                      ? `REFUND · ${selectedScannerCourier} ${selectedCourierCount}`
                      : `${selectedScannerCourier} ${selectedCourierCount}`}
                  </Text>
                </View>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* Game-Style 3-Item Courier Wheel OR Any-Courier Rapid Scan Banner */}
        {isAnyCourierFolder && activeFolder ? (
          <Pressable
            onPress={() => setFolderModalOpen(true)}
            style={{
              backgroundColor: 'rgba(11, 15, 20, 0.86)',
              borderColor: isRefundMode ? 'rgba(59, 130, 246, 0.85)' : 'rgba(16, 185, 129, 0.75)',
            }}
            className="w-full max-w-[320px] rounded-full border px-4 py-2.5 flex-row items-center justify-center gap-2"
          >
            <MaterialIcons
              name="bolt"
              size={18}
              color={isRefundMode ? '#93C5FD' : '#6EE7B7'}
            />
            <View className="flex-1 min-w-0">
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                className="font-bold text-xs text-dark-on-surface text-center"
              >
                Any Courier Rapid Scan · No Auto-Sort
              </Text>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                className="font-medium text-[10.5px] text-dark-on-surface/80 text-center"
              >
                Keeping all scans in 📁 {activeFolder.name}
              </Text>
            </View>
          </Pressable>
        ) : (
          <CourierWheelPicker
            selectedCourier={selectedScannerCourier}
            onSelect={handleSelectCourier}
          />
        )}

        {/* Feedback Banner Slot cleanly below the wheel */}
        {wrongCourierNotice ? (
          <View className="w-full max-w-[330px] rounded-xl px-3.5 py-2.5 bg-warning flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <MaterialIcons name="swap-horiz" size={20} color="#1C1917" />
              <View className="flex-1 min-w-0">
                <Text className="font-bold text-xs text-on-warning" numberOfLines={1}>
                  Belongs to {wrongCourierNotice.detectedCourier}
                </Text>
                <Text className="font-mono text-[11px] text-on-warning" numberOfLines={1}>
                  Selected: {wrongCourierNotice.selectedCourier} · {wrongCourierNotice.code}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => handleSelectCourier(wrongCourierNotice.detectedCourier)}
              className="px-2.5 py-1 rounded-full bg-dark-surface/90 active:opacity-80"
            >
              <Text className="font-medium text-[11px] text-dark-on-surface">Switch</Text>
            </Pressable>
          </View>
        ) : ignoredNotice ? (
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
            style={
              lastFeedback.type !== 'duplicate' && lastFeedback.parcel.listType === 'refund'
                ? { backgroundColor: '#1D4ED8' }
                : undefined
            }
            className={`w-full max-w-[330px] rounded-xl px-3.5 py-2.5 flex-row items-center justify-between gap-2.5 ${
              lastFeedback.type === 'duplicate'
                ? 'bg-duplicate'
                : lastFeedback.parcel.listType === 'refund'
                ? ''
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
                    : `${lastFeedback.parcel.courier}${
                        lastFeedback.parcel.folderName
                          ? ` · ${lastFeedback.parcel.folderName}`
                          : lastFeedback.parcel.listType === 'refund'
                          ? ' · Refund'
                          : ''
                      } · ${
                        lastFeedback.parcel.localImageUri
                          ? 'Photo saved'
                          : 'Tap camera to attach photo'
                      }`}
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

      <FolderPickerPopup
        visible={folderModalOpen}
        title="Destination Folder"
        subtitle={
          activeFolderPath
            ? `Home / ${activeFolderPath}`
            : isRefundMode
            ? 'Save Refund/Cancel scans into a folder'
            : 'Save scanned waybills into a folder'
        }
        listType={activeListType}
        folders={folders}
        selectedFolderId={activeFolderId}
        folderCounts={folderCounts}
        createParentId={activeFolderId ?? null}
        rootLabel="Unfiled (Default)"
        rootSubtitle="Uses courier wheel lock"
        showAnyCourierToggle={true}
        onClose={() => setFolderModalOpen(false)}
        onSelect={(folderId) => {
          setActiveFolder(activeListType, folderId);
          resetScannerRuntimeGuards();
        }}
        onCreateFolder={async (name, anyCourier, parentId) => {
          const created = await createFolder(name, activeListType, {
            parentId: parentId ?? null,
            anyCourier,
            setActive: true,
          });
          resetScannerRuntimeGuards();
          return created;
        }}
        onToggleAnyCourier={async (folderId) => {
          await toggleFolderAnyCourier(folderId);
          resetScannerRuntimeGuards();
        }}
      />
    </SafeAreaView>
  );
}
