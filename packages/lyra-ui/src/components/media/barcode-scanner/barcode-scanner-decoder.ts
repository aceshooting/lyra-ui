import type { ComplexAttributeConverter } from 'lit';
import { projectStringList } from '../../../internal/data-descriptors.js';

export const BARCODE_SCANNER_FACINGS = ['environment', 'user'] as const;
export type LyraBarcodeScannerFacing = (typeof BARCODE_SCANNER_FACINGS)[number];

export const BARCODE_SCANNER_STATES = ['idle', 'starting', 'scanning', 'paused', 'error'] as const;
export type LyraBarcodeScannerState = (typeof BARCODE_SCANNER_STATES)[number];

export type LyraBarcodeScannerErrorCode =
  | 'permission-denied'
  | 'not-found'
  | 'not-readable'
  | 'overconstrained'
  | 'unsupported'
  | 'decoder-unavailable'
  | 'decode-failed'
  | 'image-load-failed'
  | 'camera-error';

export interface LyraBarcodeScannerPoint {
  readonly x: number;
  readonly y: number;
}

export interface LyraBarcodeScannerDetection {
  readonly value: string;
  readonly format: string;
  readonly raw?: unknown;
  readonly boundingBox?: DOMRectReadOnly;
  readonly cornerPoints?: readonly LyraBarcodeScannerPoint[];
}

export type LyraBarcodeScannerDecodeSource =
  | ImageBitmapSource
  | HTMLVideoElement
  | HTMLCanvasElement;

export interface LyraBarcodeScannerDecodeOptions {
  readonly formats?: readonly string[] | undefined;
  readonly signal: AbortSignal;
}

export type LyraBarcodeScannerDecoder = (
  source: LyraBarcodeScannerDecodeSource,
  options: LyraBarcodeScannerDecodeOptions,
) => Promise<readonly LyraBarcodeScannerDetection[]> | readonly LyraBarcodeScannerDetection[];

export type LyraBarcodeScannerDetectDetail = LyraBarcodeScannerDetection;

export interface LyraBarcodeScannerErrorDetail {
  readonly code: LyraBarcodeScannerErrorCode;
  readonly error?: unknown;
}

export interface LyraBarcodeScannerStateChangeDetail {
  readonly state: LyraBarcodeScannerState;
}

export interface LyraBarcodeScannerCameraChangeDetail {
  readonly deviceId: string;
  readonly label: string;
  readonly facing: LyraBarcodeScannerFacing;
}

export interface LyraBarcodeScannerDevice {
  readonly deviceId: string;
  readonly label: string;
  readonly facing?: LyraBarcodeScannerFacing;
}

export interface LyraBarcodeScannerEventMap {
  'lr-detect': CustomEvent<LyraBarcodeScannerDetectDetail>;
  'lr-error': CustomEvent<LyraBarcodeScannerErrorDetail>;
  'lr-state-change': CustomEvent<LyraBarcodeScannerStateChangeDetail>;
  'lr-camera-change': CustomEvent<LyraBarcodeScannerCameraChangeDetail>;
}

/** Structural subset of the platform Shape Detection `DetectedBarcode` object. */
interface NativeBarcodeDetectionLike {
  readonly rawValue?: unknown;
  readonly format?: unknown;
  readonly boundingBox?: DOMRectReadOnly;
  readonly cornerPoints?: ReadonlyArray<{ readonly x: number; readonly y: number }>;
}

/** Structural subset of the platform `BarcodeDetector` instance. */
export interface NativeBarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<readonly NativeBarcodeDetectionLike[]>;
}

/** @internal Structural subset of the platform `BarcodeDetector` constructor. */
export interface NativeBarcodeDetectorConstructorLike {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

export const DEFAULT_SCAN_INTERVAL_MS = 200;
export const MIN_SCAN_INTERVAL_MS = 50;
export const MAX_SCAN_INTERVAL_MS = 5_000;

export const DEFAULT_COOLDOWN_MS = 1_500;
export const MAX_COOLDOWN_MS = 60_000;

const MAX_COOLDOWN_ENTRIES = 128;

/** Far above the number of barcode formats any detector knows. */
const MAX_FORMATS = 256;

export const EMPTY_FORMATS: readonly string[] = Object.freeze([]);
export const EMPTY_DEVICES: readonly LyraBarcodeScannerDevice[] = Object.freeze([]);

/**
 * Normalizes a `formats` property or attribute into a deduplicated, lowercased, frozen string
 * list. Accepts a string array or a comma/whitespace-separated string.
 */
export function normalizeFormatsInput(input: unknown): readonly string[] {
  if (input == null) return EMPTY_FORMATS;
  const rawTokens =
    typeof input === 'string'
      ? input.split(/[\s,]+/)
      : projectStringList(input, MAX_FORMATS) ?? [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of rawTokens) {
    const token = item.trim().toLowerCase();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    normalized.push(token);
  }
  return normalized.length === 0 ? EMPTY_FORMATS : Object.freeze(normalized);
}

/** Attribute converter allowing comma-separated barcode format lists in HTML markup. */
export const formatsAttributeConverter: ComplexAttributeConverter<readonly string[]> = {
  fromAttribute: (value) => normalizeFormatsInput(value),
  toAttribute: (value) => {
    const normalized = normalizeFormatsInput(value);
    return normalized.length === 0 ? null : normalized.join(',');
  },
};

/** @internal Returns the platform `BarcodeDetector` constructor from `win` (or `globalThis`), if available. */
export function getNativeBarcodeDetectorCtor(
  win: (Window & { BarcodeDetector?: unknown }) | typeof globalThis | null = globalThis,
): NativeBarcodeDetectorConstructorLike | null {
  if (!win) return null;
  const candidate = (win as { BarcodeDetector?: unknown }).BarcodeDetector;
  return typeof candidate === 'function' ? (candidate as NativeBarcodeDetectorConstructorLike) : null;
}

/** Whether the native `BarcodeDetector` API is present in the given window/global realm. */
export function isNativeBarcodeDetectorSupported(
  win: (Window & { BarcodeDetector?: unknown }) | typeof globalThis | null = globalThis,
): boolean {
  return getNativeBarcodeDetectorCtor(win) !== null;
}

/**
 * Instantiates the native `BarcodeDetector` for `formats`, intersecting against
 * `getSupportedFormats()` when exposed by the browser so unsupported requested formats do not
 * reject construction unnecessarily.
 */
export async function createNativeBarcodeDetector(
  formats: readonly string[],
  win: (Window & { BarcodeDetector?: unknown }) | typeof globalThis | null = globalThis,
): Promise<NativeBarcodeDetectorLike | null> {
  const Ctor = getNativeBarcodeDetectorCtor(win);
  if (!Ctor) return null;
  if (formats.length === 0) {
    return new Ctor();
  }
  let targetFormats = [...formats];
  if (typeof Ctor.getSupportedFormats === 'function') {
    try {
      const supported = await Ctor.getSupportedFormats();
      if (Array.isArray(supported) && supported.length > 0) {
        const supportedSet = new Set(supported.map((f) => String(f).toLowerCase()));
        const filtered = targetFormats.filter((f) => supportedSet.has(f));
        if (filtered.length > 0) targetFormats = filtered;
      }
    } catch {
      // Fall through to constructing with the requested formats directly.
    }
  }
  return new Ctor({ formats: targetFormats });
}

function normalizeCornerPoints(raw: unknown): readonly LyraBarcodeScannerPoint[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const points: LyraBarcodeScannerPoint[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const x = (entry as { x?: unknown }).x;
    const y = (entry as { y?: unknown }).y;
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      points.push(Object.freeze({ x, y }));
    }
  }
  return points.length > 0 ? Object.freeze(points) : undefined;
}

function normalizeBoundingBox(raw: unknown): DOMRectReadOnly | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<DOMRectReadOnly>;
  if (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y) &&
    typeof candidate.width === 'number' &&
    Number.isFinite(candidate.width) &&
    typeof candidate.height === 'number' &&
    Number.isFinite(candidate.height)
  ) {
    return candidate as DOMRectReadOnly;
  }
  return undefined;
}

/**
 * Validates and freezes detections from either a custom `decoder` (`value`) or the native
 * `BarcodeDetector` (`rawValue`), filtering against `allowedFormats` when non-empty.
 */
export function normalizeDetections(
  raw: unknown,
  allowedFormats: readonly string[],
): readonly LyraBarcodeScannerDetection[] {
  if (!Array.isArray(raw) || raw.length === 0) return Object.freeze([]);
  const formatFilter = allowedFormats.length > 0 ? new Set(allowedFormats) : null;
  const results: LyraBarcodeScannerDetection[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as {
      value?: unknown;
      rawValue?: unknown;
      format?: unknown;
      raw?: unknown;
      boundingBox?: unknown;
      cornerPoints?: unknown;
    };
    const rawText = typeof record.value === 'string'
      ? record.value
      : typeof record.rawValue === 'string'
        ? record.rawValue
        : '';
    if (!rawText) continue;

    const rawFormat = typeof record.format === 'string' && record.format.trim()
      ? record.format.trim().toLowerCase()
      : 'unknown';
    if (formatFilter && !formatFilter.has(rawFormat)) continue;

    const boundingBox = normalizeBoundingBox(record.boundingBox);
    const cornerPoints = normalizeCornerPoints(record.cornerPoints);
    const detection: LyraBarcodeScannerDetection = Object.freeze({
      value: rawText,
      format: rawFormat,
      ...(record.raw !== undefined ? { raw: record.raw } : { raw: item }),
      ...(boundingBox ? { boundingBox } : {}),
      ...(cornerPoints ? { cornerPoints } : {}),
    });
    results.push(detection);
  }
  return Object.freeze(results);
}

/** Maps a `getUserMedia` rejection error to a canonical `LyraBarcodeScannerErrorCode`. */
export function classifyCameraError(error: unknown): LyraBarcodeScannerErrorCode {
  const name = error && typeof error === 'object' && 'name' in error
    ? String((error as { name?: unknown }).name ?? '')
    : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'permission-denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'not-found';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'not-readable';
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'overconstrained';
    default:
      return 'camera-error';
  }
}

/** Whether a thrown error represents an intentional `AbortSignal` cancellation. */
export function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'name' in error &&
      String((error as { name?: unknown }).name) === 'AbortError',
  );
}

/** Infers camera facing mode from track settings first, then device label heuristics. */
export function inferFacingFromTrackOrLabel(
  track: MediaStreamTrack | null | undefined,
  label: string,
  fallback: LyraBarcodeScannerFacing,
): LyraBarcodeScannerFacing {
  if (track && typeof track.getSettings === 'function') {
    try {
      const mode = track.getSettings().facingMode;
      if (mode === 'user' || mode === 'environment') return mode;
    } catch {
      // Ignore track settings access errors on restricted implementations.
    }
  }
  if (/\b(?:front|user|selfie|facetime)\b/i.test(label)) return 'user';
  if (/\b(?:back|rear|environment|world)\b/i.test(label)) return 'environment';
  return fallback;
}

/** Safely inspects whether a video `MediaStreamTrack` advertises torch capability. */
export function trackSupportsTorch(track: MediaStreamTrack | null | undefined): boolean {
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const capabilities = track.getCapabilities() as { torch?: unknown } | null | undefined;
    return capabilities?.torch === true;
  } catch {
    return false;
  }
}

/** Unconditionally stops every track on a `MediaStream`, tolerating partial/mock streams. */
export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    if (!track || typeof track.stop !== 'function') continue;
    try {
      track.stop();
    } catch {
      // Track stop errors must never block remaining track cleanup.
    }
  }
}

/** Builds `getUserMedia` video constraints for a specific `deviceId` or preferred `facing`. */
export function buildMediaConstraints(
  facing: LyraBarcodeScannerFacing,
  deviceId?: string,
): MediaStreamConstraints {
  if (deviceId) {
    return {
      audio: false,
      video: { deviceId: { exact: deviceId } },
    };
  }
  return {
    audio: false,
    video: { facingMode: { ideal: facing } },
  };
}

/**
 * Checks whether `detection` should emit under the active `cooldownMs` deduplication window,
 * recording its timestamp when accepted and bounding the tracking map size.
 */
export function shouldEmitDetection(
  lastSeen: Map<string, number>,
  detection: LyraBarcodeScannerDetection,
  nowMs: number,
  cooldownMs: number,
): boolean {
  if (cooldownMs <= 0) return true;
  const key = `${detection.format}\u0000${detection.value}`;
  const previous = lastSeen.get(key);
  if (previous !== undefined && nowMs - previous < cooldownMs) {
    return false;
  }
  lastSeen.delete(key);
  lastSeen.set(key, nowMs);
  while (lastSeen.size > MAX_COOLDOWN_ENTRIES) {
    lastSeen.delete(lastSeen.keys().next().value!);
  }
  return true;
}

/** Whether a live `<video>` element currently holds a decoded frame with non-zero dimensions. */
export function isVideoFrameReady(video: HTMLVideoElement | null | undefined): boolean {
  return Boolean(video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0);
}

/**
 * Loads a `Blob` or `File` into an `HTMLImageElement` via a temporary `ObjectURL`, returning a
 * guaranteed idempotent `revoke()` handle and auto-revoking on load error or abort.
 */
export function loadImageFromBlob(
  blob: Blob,
  doc: Document,
  signal?: AbortSignal,
): Promise<{ readonly image: HTMLImageElement; readonly revoke: () => void }> {
  const win = doc.defaultView;
  const urlApi = win?.URL;
  const ImageCtor = win?.Image;
  if (!urlApi || typeof urlApi.createObjectURL !== 'function' || !ImageCtor) {
    return Promise.reject(new Error('Image decoding is unavailable in this environment.'));
  }

  let objectUrl: string | null = urlApi.createObjectURL(blob);
  const revoke = (): void => {
    if (objectUrl === null) return;
    const toRevoke = objectUrl;
    objectUrl = null;
    try {
      urlApi.revokeObjectURL(toRevoke);
    } catch {
      // Ignore cleanup errors on already-revoked or torn-down realms.
    }
  };

  if (signal?.aborted) {
    revoke();
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }

  return new Promise((resolve, reject) => {
    const image = new ImageCtor();
    image.decoding = 'async';

    const detach = (): void => {
      image.removeEventListener('load', onLoad);
      image.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    const onLoad = (): void => {
      detach();
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        resolve({ image, revoke });
      } else {
        revoke();
        reject(new Error('Loaded image has zero dimensions.'));
      }
    };

    const onError = (): void => {
      detach();
      revoke();
      reject(new Error('Image failed to decode.'));
    };

    const onAbort = (): void => {
      detach();
      revoke();
      image.removeAttribute('src');
      reject(new DOMException('Aborted', 'AbortError'));
    };

    image.addEventListener('load', onLoad);
    image.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort, { once: true });
    image.src = objectUrl!;
  });
}
