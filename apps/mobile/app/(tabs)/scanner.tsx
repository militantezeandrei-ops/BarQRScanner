import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import { formatTimeHms } from '@scantrack/shared';
import {
  normalizeVisionCameraCodeType,
  scanBarcodeFromImageUri,
} from '../../src/lib/barcodeEngine';
import { useScannerStore } from '../../src/store/useScannerStore';
import { ImageActionIcon } from '../../src/components/ImageActionIcon';

const SCAN_DEBOUNCE_MS = 1600;

export default function LiveScannerScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { hasPermission, requestPermission } = useCameraPermission();

  const cameraRef = useRef<Camera>(null);
  const lastScannedRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const isProcessingRef = useRef(false);

  const [afStatus, setAfStatus] = useState<'AF LOCKED' | 'FOCUSING'>('AF LOCKED');
  const [isCapturing, setIsCapturing] = useState(false);

  const parcels = useScannerStore((s) => s.parcels);
  const activeBatch = useScannerStore((s) => s.activeBatch);
  const isPaused = useScannerStore((s) => s.isPaused);
  const torchEnabled = useScannerStore((s) => s.torchEnabled);
  const zoomLevel = useScannerStore((s) => s.zoomLevel);
  const cameraPosition = useScannerStore((s) => s.cameraPosition);
  const settings = useScannerStore((s) => s.settings);
  const lastFeedback = useScannerStore((s) => s.lastFeedback);

  const togglePause = useScannerStore((s) => s.togglePause);
  const toggleTorch = useScannerStore((s) => s.toggleTorch);
  const cycleZoom = useScannerStore((s) => s.cycleZoom);
  const flipCamera = useScannerStore((s) => s.flipCamera);
  const processScan = useScannerStore((s) => s.processScan);

  const device = useCameraDevice(cameraPosition);

  const handleBarcodeDetected = useCallback(
    async (rawValue: string, codeType?: string) => {
      const value = rawValue.trim();
      if (!value || isPaused || isProcessingRef.current) return;

      const now = Date.now();
      if (
        lastScannedRef.current.value === value &&
        now - lastScannedRef.current.time < SCAN_DEBOUNCE_MS
      ) {
        return;
      }

      isProcessingRef.current = true;
      lastScannedRef.current = { value, time: now };
      setIsCapturing(true);

      try {
        let photoPath: string | null = null;
        let photoWidth = 1600;
        let photoHeight = 1200;
        let detectedFormat = normalizeVisionCameraCodeType(codeType);

        if (settings.autoCapturePhoto && cameraRef.current) {
          try {
            const photo = await cameraRef.current.takePhoto({
              flash: torchEnabled ? 'on' : 'off',
              enableShutterSound: false,
            });
            photoPath = photo.path;
            photoWidth = photo.width;
            photoHeight = photo.height;

            // Optional ML Kit verification pass on captured still photo
            const mlkitCheck = await scanBarcodeFromImageUri(photo.path);
            if (mlkitCheck?.format && mlkitCheck.format !== 'UNKNOWN') {
              detectedFormat = mlkitCheck.format;
            }
          } catch {
            // Continue recording tracking number even if photo capture fails
          }
        }

        await processScan({
          trackingNumber: value,
          barcodeFormat: detectedFormat,
          capturedPhotoPath: photoPath,
          imageWidth: photoWidth,
          imageHeight: photoHeight,
        });
      } finally {
        setIsCapturing(false);
        isProcessingRef.current = false;
      }
    },
    [isPaused, settings.autoCapturePhoto, torchEnabled, processScan]
  );

  // VisionCamera native ML Kit / Apple Vision live code scanner
  const codeScanner = useCodeScanner({
    codeTypes: [
      'qr',
      'code-128',
      'code-39',
      'ean-13',
      'upc-a',
      'pdf-417',
      'data-matrix',
    ],
    onCodeScanned: (codes) => {
      if (!settings.continuousAutoScan || isPaused) return;
      const first = codes[0];
      if (first?.value) {
        handleBarcodeDetected(first.value, first.type);
      }
    },
  });

  const handleTapFocus = async () => {
    setAfStatus('FOCUSING');
    try {
      if (cameraRef.current && device?.supportsFocus) {
        await cameraRef.current.focus({ x: 0.5, y: 0.5 });
      }
    } catch {
      // Ignore focus failures on unsupported sensors
    } finally {
      setTimeout(() => setAfStatus('AF LOCKED'), 350);
    }
  };

  const handleManualCaptureOrSimulate = async () => {
    if (cameraRef.current && device && hasPermission) {
      try {
        const photo = await cameraRef.current.takePhoto({ enableShutterSound: false });
        const mlkitResult = await scanBarcodeFromImageUri(photo.path);
        if (mlkitResult?.value) {
          await processScan({
            trackingNumber: mlkitResult.value,
            barcodeFormat: mlkitResult.format,
            capturedPhotoPath: photo.path,
            imageWidth: photo.width,
            imageHeight: photo.height,
          });
          return;
        }
      } catch {
        // Fall back to sample scan below on simulator
      }
    }
    const sampleCodes = [
      '1Z999AA10198765432',
      '794698712345',
      'JD0146000099112233',
      '94001118992238479999',
    ];
    const randomCode = sampleCodes[Math.floor(Math.random() * sampleCodes.length)];
    await handleBarcodeDetected(randomCode, 'code-128');
  };

  const verifiedCount = parcels.filter((p) => p.status === 'verified').length;
  const dupCount = parcels.filter((p) => p.status === 'duplicate').length;
  const recentTwo = parcels.slice(0, 2);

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
            zoom={zoomLevel}
            codeScanner={codeScanner}
          />
        ) : (
          <View className="flex-1 items-center justify-center px-6 bg-dark-surface-container-lowest">
            <MaterialIcons name="videocam-off" size={44} color="#475569" />
            <Text className="font-medium text-base text-dark-on-surface mt-3 text-center">
              {!hasPermission ? 'Camera permission required' : 'Camera hardware unavailable'}
            </Text>
            <Text className="font-sans text-xs text-dark-on-surface-variant mt-1 text-center">
              Grant VisionCamera access to scan live QR/barcodes via ML Kit, or tap Capture below to test.
            </Text>
            {!hasPermission ? (
              <Pressable
                onPress={requestPermission}
                className="mt-4 bg-emerald px-5 py-2.5 rounded-full"
              >
                <Text className="font-medium text-xs text-on-emerald">Grant Camera Access</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        <View className="absolute inset-0 bg-dark-surface/40" pointerEvents="none" />
      </View>

      {/* Top Scanner HUD */}
      <View className="px-4 pt-2 pb-3 gap-2.5 bg-dark-surface/85 border-b border-dark-outline-variant">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <View
              className={`flex-row items-center gap-1.5 px-2.5 py-1 rounded-full ${
                isPaused ? 'bg-warning' : 'bg-emerald'
              }`}
            >
              <View className="w-2 h-2 rounded-full bg-on-emerald" />
              <Text className="font-medium text-xs text-on-emerald">
                {isPaused ? 'PAUSED' : 'AUTO SCAN'}
              </Text>
            </View>
            <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-dark-surface-container">
              <MaterialIcons
                name={settings.successBellEnabled ? 'notifications-active' : 'notifications-off'}
                size={14}
                color={settings.successBellEnabled ? '#10B981' : '#94A3B8'}
              />
              <Text className="font-medium text-xs text-dark-on-surface">
                {settings.successBellEnabled ? 'Bell ON' : 'Muted'}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={togglePause}
              className="flex-row items-center gap-1 px-3 py-1.5 rounded-full bg-dark-surface-container-high border border-dark-outline"
            >
              <MaterialIcons
                name={isPaused ? 'play-arrow' : 'pause'}
                size={16}
                color="#F8FAFC"
              />
              <Text className="font-medium text-xs text-dark-on-surface">
                {isPaused ? 'Resume' : 'Pause'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityLabel="Scanner settings"
              className="w-9 h-9 rounded-full bg-dark-surface-container items-center justify-center border border-dark-outline-variant"
            >
              <MaterialIcons name="tune" size={18} color="#F8FAFC" />
            </Pressable>
          </View>
        </View>

        {/* Prominent Scan Counter Row */}
        <View className="flex-row items-center justify-between bg-dark-surface-container-low rounded-md px-3 py-2 border border-dark-outline-variant">
          <View className="flex-row items-baseline gap-2">
            <Text className="font-bold text-2xl text-emerald">
              {verifiedCount.toLocaleString()}
            </Text>
            <Text className="font-medium text-xs text-dark-on-surface-variant">
              SCANNED · BATCH {activeBatch?.code ?? '#B-402'}
            </Text>
          </View>
          <Text className="font-medium text-xs text-dark-error">{dupCount} DUP</Text>
        </View>
      </View>

      {/* Center Reticle & Controls */}
      <View className="flex-1 items-center justify-center px-4 gap-4">
        <Pressable
          onPress={handleTapFocus}
          className={`w-full max-w-[300px] aspect-[4/3] rounded-lg border-2 ${
            lastFeedback?.type === 'duplicate' ? 'border-duplicate' : 'border-emerald'
          } bg-dark-surface/10 justify-between items-center p-3`}
        >
          <View className="w-full flex-row items-center justify-between">
            <View className="px-2 py-1 rounded-sm bg-dark-surface/85">
              <Text className="font-mono text-xs text-emerald">{afStatus}</Text>
            </View>
            <View className="px-2 py-1 rounded-sm bg-dark-surface/85">
              <Text className="font-mono text-xs text-dark-on-surface">FULL LABEL</Text>
            </View>
          </View>

          {isCapturing ? (
            <ActivityIndicator color="#10B981" size="small" />
          ) : (
            <View className="w-12 h-0.5 bg-emerald/80 rounded-full" />
          )}

          <View className="px-2.5 py-1 rounded-sm bg-dark-surface/85">
            <Text className="font-medium text-xs text-dark-on-surface">
              Point at barcode or QR — auto-captures
            </Text>
          </View>
        </Pressable>

        {/* Immediate Detection Banner */}
        {lastFeedback ? (
          <Pressable
            onPress={() => router.push('/scan-feedback')}
            className={`w-full rounded-md px-3 py-2.5 flex-row items-center justify-between gap-2 ${
              lastFeedback.type === 'duplicate' ? 'bg-duplicate' : 'bg-emerald'
            }`}
          >
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <MaterialIcons
                name={lastFeedback.type === 'duplicate' ? 'error' : 'check-circle'}
                size={22}
                color={lastFeedback.type === 'duplicate' ? '#FFFFFF' : '#002113'}
              />
              <View className="flex-1 min-w-0">
                <Text
                  className={`font-mono text-sm ${
                    lastFeedback.type === 'duplicate' ? 'text-white' : 'text-on-emerald'
                  }`}
                  numberOfLines={1}
                >
                  {lastFeedback.parcel.trackingNumber}
                </Text>
                <Text
                  className={`font-medium text-xs ${
                    lastFeedback.type === 'duplicate' ? 'text-white/90' : 'text-on-emerald'
                  }`}
                  numberOfLines={1}
                >
                  {lastFeedback.type === 'duplicate'
                    ? 'Duplicate blocked · Warning tone sounded'
                    : `${lastFeedback.parcel.courier} · Label saved · Bell sounded`}
                </Text>
              </View>
            </View>
            <ImageActionIcon
              parcelId={lastFeedback.originalParcel?.id ?? lastFeedback.parcel.id}
              variant="dark"
              size="sm"
            />
          </Pressable>
        ) : null}

        {/* Camera Hardware Controls */}
        <View className="flex-row items-center gap-3 bg-dark-surface-container-low/95 border border-dark-outline-variant rounded-full px-4 py-2">
          <Pressable
            onPress={toggleTorch}
            accessibilityLabel="Toggle flashlight"
            className="w-10 h-10 rounded-full bg-dark-surface-container items-center justify-center"
          >
            <MaterialIcons
              name={torchEnabled ? 'flashlight-on' : 'flashlight-off'}
              size={20}
              color={torchEnabled ? '#10B981' : '#F8FAFC'}
            />
          </Pressable>

          <Pressable
            onPress={cycleZoom}
            className="px-3 h-10 rounded-full bg-dark-surface-container items-center justify-center"
          >
            <Text className="font-mono text-xs text-dark-on-surface">
              {zoomLevel.toFixed(1)}x
            </Text>
          </Pressable>

          <Pressable
            onPress={handleTapFocus}
            accessibilityLabel="Tap to autofocus"
            className="w-10 h-10 rounded-full bg-dark-surface-container items-center justify-center"
          >
            <MaterialIcons name="center-focus-strong" size={20} color="#F8FAFC" />
          </Pressable>

          <Pressable
            onPress={flipCamera}
            accessibilityLabel="Switch camera"
            className="w-10 h-10 rounded-full bg-dark-surface-container items-center justify-center"
          >
            <MaterialIcons name="cameraswitch" size={20} color="#F8FAFC" />
          </Pressable>

          <Pressable
            onPress={handleManualCaptureOrSimulate}
            accessibilityLabel="Capture or test scan"
            className="w-10 h-10 rounded-full bg-emerald items-center justify-center"
          >
            <MaterialIcons name="photo-camera" size={20} color="#002113" />
          </Pressable>
        </View>
      </View>

      {/* Non-Obstructing Recent Scans Strip */}
      <View className="px-4 pb-24">
        <View className="bg-dark-surface-container-low/95 border border-dark-outline-variant rounded-md p-2.5 gap-1.5">
          <View className="flex-row items-center justify-between px-1">
            <Text className="font-medium text-xs text-dark-on-surface-variant">
              RECENT SCANS
            </Text>
            <Pressable onPress={() => router.push('/(tabs)/parcels')}>
              <Text className="font-medium text-xs text-emerald">View list</Text>
            </Pressable>
          </View>
          {recentTwo.map((item) => (
            <View
              key={item.id}
              className="flex-row items-center justify-between gap-2 px-2 py-1.5 rounded-sm bg-dark-surface-container"
            >
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/parcel/[id]', params: { id: item.id } })
                }
                className="flex-row items-center gap-2 flex-1 min-w-0"
              >
                <View
                  className={`w-2 h-2 rounded-full ${
                    item.status === 'duplicate' ? 'bg-duplicate' : 'bg-emerald'
                  }`}
                />
                <Text
                  className={`font-mono text-xs flex-1 ${
                    item.status === 'duplicate'
                      ? 'text-dark-error'
                      : 'text-dark-on-surface'
                  }`}
                  numberOfLines={1}
                >
                  {item.trackingNumber}
                </Text>
              </Pressable>

              <View className="flex-row items-center gap-2">
                <Text
                  className={`font-medium text-xs ${
                    item.status === 'duplicate'
                      ? 'text-dark-error'
                      : 'text-dark-on-surface-variant'
                  }`}
                >
                  {item.status === 'duplicate' ? 'DUP' : item.courier} ·{' '}
                  {formatTimeHms(item.scannedAt)}
                </Text>
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/viewer/[id]', params: { id: item.id } })
                  }
                  accessibilityLabel={`View image for ${item.trackingNumber}`}
                  className="p-1"
                >
                  <MaterialIcons name="image" size={16} color="#10B981" />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}
