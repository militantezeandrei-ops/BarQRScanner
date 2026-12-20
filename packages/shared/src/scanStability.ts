export type ScanConsensusKind = 'exact' | 'wrong_courier' | 'fallback';

export interface ScanConsensusState {
  key: string;
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface ScanConsensusResult {
  confirmed: boolean;
  nextState: ScanConsensusState | null;
  requiredFrames: number;
  count: number;
}

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameDimensions {
  width: number;
  height: number;
}

export interface ReticleCheckResult {
  inside: boolean;
  distanceSq: number;
  bypassed: boolean;
}

const CHECKSUMMED_FALLBACK_SYMBOLOGIES = new Set<string>([
  'qr',
  'code-128',
  'code-93',
  'pdf-417',
  'data-matrix',
]);

/**
 * Only allow fallback (destroyed primary barcode) reads from symbologies that
 * carry a mandatory check digit or strong error correction. Code 39 has no
 * mandatory checksum and frequently hallucinates digits on blurry/moiré frames.
 */
export function isFallbackSymbologyAllowed(codeType?: string): boolean {
  if (!codeType) return false;
  return CHECKSUMMED_FALLBACK_SYMBOLOGIES.has(codeType.toLowerCase());
}

/**
 * Multi-frame consensus gate to suppress single-frame autofocus hallucinations
 * (e.g. "2136813176L" emitted mid-focus from "PH262136923176L").
 */
export function evaluateScanConsensus(
  prev: ScanConsensusState | null,
  input: {
    kind: ScanConsensusKind;
    normalizedCode: string;
    codeType?: string;
    now: number;
  }
): ScanConsensusResult {
  if (input.kind === 'fallback' && !isFallbackSymbologyAllowed(input.codeType)) {
    return {
      confirmed: false,
      nextState: prev,
      requiredFrames: Infinity,
      count: 0,
    };
  }

  let requiredFrames: number;
  let minSpanMs: number;
  let maxGapMs: number;

  if (input.kind === 'fallback') {
    requiredFrames = 4;
    minSpanMs = 180;
    maxGapMs = 1100;
  } else if (input.kind === 'exact' && input.codeType?.toLowerCase() === 'code-39') {
    requiredFrames = 4;
    minSpanMs = 150;
    maxGapMs = 900;
  } else {
    requiredFrames = 2;
    minSpanMs = 0;
    maxGapMs = 650;
  }

  const key = `${input.kind}::${input.normalizedCode}`;
  let nextState: ScanConsensusState;

  if (prev && prev.key === key && input.now - prev.lastSeenAt <= maxGapMs) {
    nextState = {
      key,
      count: prev.count + 1,
      firstSeenAt: prev.firstSeenAt,
      lastSeenAt: input.now,
    };
  } else {
    nextState = {
      key,
      count: 1,
      firstSeenAt: input.now,
      lastSeenAt: input.now,
    };
  }

  const confirmed =
    nextState.count >= requiredFrames && input.now - nextState.firstSeenAt >= minSpanMs;

  return {
    confirmed,
    nextState,
    requiredFrames,
    count: nextState.count,
  };
}

/**
 * Projects a detected barcode's bounding box from VisionCamera's analyzer frame
 * into PreviewView coordinates (ResizeMode.COVER) and verifies that its center
 * lies inside the reticle box (expanded by marginPx). Fails open if dimensions
 * or rects are missing or out-of-range so scanning never silently breaks.
 */
export function evaluateCodeInReticle(options: {
  codeFrame?: RectBox | null;
  scannerFrame?: FrameDimensions | null;
  previewSize?: FrameDimensions | null;
  reticleRect?: RectBox | null;
  isAndroid?: boolean;
  marginPx?: number;
}): ReticleCheckResult {
  const { codeFrame, scannerFrame, previewSize, reticleRect } = options;

  if (
    !codeFrame ||
    !scannerFrame ||
    !previewSize ||
    !reticleRect ||
    scannerFrame.width <= 0 ||
    scannerFrame.height <= 0 ||
    previewSize.width <= 0 ||
    previewSize.height <= 0 ||
    reticleRect.width <= 0 ||
    reticleRect.height <= 0
  ) {
    return { inside: true, distanceSq: 0, bypassed: true };
  }

  // On Android, VisionCamera's CodeScannerPipeline reports raw landscape InputImage
  // dimensions while ML Kit's boundingBox is rotated into upright portrait coordinates.
  let frameW = scannerFrame.width;
  let frameH = scannerFrame.height;
  if (
    options.isAndroid &&
    previewSize.height >= previewSize.width &&
    scannerFrame.width > scannerFrame.height
  ) {
    frameW = scannerFrame.height;
    frameH = scannerFrame.width;
  }

  const cx = codeFrame.x + codeFrame.width / 2;
  const cy = codeFrame.y + codeFrame.height / 2;

  if (cx < -frameW * 0.05 || cy < -frameH * 0.05 || cx > frameW * 1.05 || cy > frameH * 1.05) {
    return { inside: true, distanceSq: 0, bypassed: true };
  }

  const scale = Math.max(previewSize.width / frameW, previewSize.height / frameH);
  const offsetX = (previewSize.width - frameW * scale) / 2;
  const offsetY = (previewSize.height - frameH * scale) / 2;

  const px = cx * scale + offsetX;
  const py = cy * scale + offsetY;

  const margin = options.marginPx ?? 36;
  const minX = reticleRect.x - margin;
  const maxX = reticleRect.x + reticleRect.width + margin;
  const minY = reticleRect.y - margin;
  const maxY = reticleRect.y + reticleRect.height + margin;

  const reticleCenterX = reticleRect.x + reticleRect.width / 2;
  const reticleCenterY = reticleRect.y + reticleRect.height / 2;
  const dx = px - reticleCenterX;
  const dy = py - reticleCenterY;

  return {
    inside: px >= minX && px <= maxX && py >= minY && py <= maxY,
    distanceSq: dx * dx + dy * dy,
    bypassed: false,
  };
}
