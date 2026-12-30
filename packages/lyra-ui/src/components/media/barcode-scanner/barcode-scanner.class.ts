import { html, nothing, svg, type PropertyValues, type SVGTemplateResult, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { iconFrame, pauseIcon, playIcon, regenerateIcon } from '../../../internal/icons.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import {
  BARCODE_SCANNER_FACINGS,
  BARCODE_SCANNER_STATES,
  DEFAULT_COOLDOWN_MS,
  DEFAULT_SCAN_INTERVAL_MS,
  EMPTY_DEVICES,
  EMPTY_FORMATS,
  MAX_COOLDOWN_MS,
  MAX_SCAN_INTERVAL_MS,
  MIN_SCAN_INTERVAL_MS,
  buildMediaConstraints,
  classifyCameraError,
  createNativeBarcodeDetector,
  formatsAttributeConverter,
  inferFacingFromTrackOrLabel,
  isNativeBarcodeDetectorSupported,
  isVideoFrameReady,
  loadImageFromBlob,
  normalizeDetections,
  normalizeFormatsInput,
  shouldEmitDetection,
  stopMediaStream,
  trackSupportsTorch,
  type LyraBarcodeScannerCameraChangeDetail,
  type LyraBarcodeScannerDecodeOptions,
  type LyraBarcodeScannerDecodeSource,
  type LyraBarcodeScannerDecoder,
  type LyraBarcodeScannerDetectDetail,
  type LyraBarcodeScannerDetection,
  type LyraBarcodeScannerDevice,
  type LyraBarcodeScannerErrorCode,
  type LyraBarcodeScannerErrorDetail,
  type LyraBarcodeScannerEventMap,
  type LyraBarcodeScannerFacing,
  type LyraBarcodeScannerPoint,
  type LyraBarcodeScannerState,
  type LyraBarcodeScannerStateChangeDetail,
  type NativeBarcodeDetectorLike,
} from './barcode-scanner-decoder.js';
import { styles } from './barcode-scanner.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_barcodeScannerCameraFallbackName, LYRA_DEFAULT_barcodeScannerCameraSelect, LYRA_DEFAULT_barcodeScannerControls, LYRA_DEFAULT_barcodeScannerDetected, LYRA_DEFAULT_barcodeScannerErrorCamera, LYRA_DEFAULT_barcodeScannerErrorDecodeFailed, LYRA_DEFAULT_barcodeScannerErrorDecoderUnavailable, LYRA_DEFAULT_barcodeScannerErrorImageLoadFailed, LYRA_DEFAULT_barcodeScannerErrorNotFound, LYRA_DEFAULT_barcodeScannerErrorNotReadable, LYRA_DEFAULT_barcodeScannerErrorOverconstrained, LYRA_DEFAULT_barcodeScannerErrorPermissionDenied, LYRA_DEFAULT_barcodeScannerErrorUnsupported, LYRA_DEFAULT_barcodeScannerIdle, LYRA_DEFAULT_barcodeScannerIdleNoFallback, LYRA_DEFAULT_barcodeScannerLabel, LYRA_DEFAULT_barcodeScannerNoBarcodeFound, LYRA_DEFAULT_barcodeScannerPause, LYRA_DEFAULT_barcodeScannerPaused, LYRA_DEFAULT_barcodeScannerResume, LYRA_DEFAULT_barcodeScannerScanning, LYRA_DEFAULT_barcodeScannerStart, LYRA_DEFAULT_barcodeScannerStarting, LYRA_DEFAULT_barcodeScannerStop, LYRA_DEFAULT_barcodeScannerSwitchCamera, LYRA_DEFAULT_barcodeScannerTorchOff, LYRA_DEFAULT_barcodeScannerTorchOn, LYRA_DEFAULT_barcodeScannerUploadImage } from '../../../internal/default-strings/media.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export {
  BARCODE_SCANNER_FACINGS,
  BARCODE_SCANNER_STATES,
  DEFAULT_COOLDOWN_MS,
  DEFAULT_SCAN_INTERVAL_MS,
  classifyCameraError,
  isNativeBarcodeDetectorSupported,
  normalizeDetections,
  normalizeFormatsInput,
};

export type {
  LyraBarcodeScannerCameraChangeDetail,
  LyraBarcodeScannerDecodeOptions,
  LyraBarcodeScannerDecodeSource,
  LyraBarcodeScannerDecoder,
  LyraBarcodeScannerDetectDetail,
  LyraBarcodeScannerDetection,
  LyraBarcodeScannerDevice,
  LyraBarcodeScannerErrorCode,
  LyraBarcodeScannerErrorDetail,
  LyraBarcodeScannerEventMap,
  LyraBarcodeScannerFacing,
  LyraBarcodeScannerPoint,
  LyraBarcodeScannerState,
  LyraBarcodeScannerStateChangeDetail,
};

const FACING_CONVERTER = literalSetConverter<LyraBarcodeScannerFacing>(
  BARCODE_SCANNER_FACINGS,
  'environment',
);

const EMPTY_DETECTIONS: readonly LyraBarcodeScannerDetection[] = Object.freeze([]);

/** A `Blob` or `File` of any window, which `instanceof` misses. */
function isBlob(value: unknown): value is Blob {
  return /^\[object (?:Blob|File)\]$/.test(Object.prototype.toString.call(value));
}

function cameraGlyph(): SVGTemplateResult {
  return iconFrame(svg`<path d="M21 18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-2.5h5L16 7h3a2 2 0 0 1 2 2Z"></path><circle cx="12" cy="13" r="3.5"></circle>`);
}

function stopGlyph(): SVGTemplateResult {
  return iconFrame(svg`<rect x="6" y="6" width="12" height="12" rx="1.5"></rect>`);
}

function torchGlyph(): SVGTemplateResult {
  return iconFrame(svg`<polygon points="13 3 5 14 12 14 11 21 19 10 12 10 13 3"></polygon>`);
}

function uploadImageGlyph(): SVGTemplateResult {
  return iconFrame(svg`<rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline>`);
}

/**
 * `<lr-barcode-scanner>` — peer-free live camera and image-file barcode scanner, companion to
 * `<lr-barcode>` and `<lr-qr-code>`.
 *
 * Uses the native `BarcodeDetector` API when available (honoring the `formats` filter) and
 * accepts a pluggable `decoder` callback so applications can wire any custom or WASM decoder
 * without bundling a third-party dependency. A built-in image-file upload and drag-and-drop
 * fallback stays available whenever camera hardware is absent or permission is denied (unless
 * suppressed with `without-file-fallback`).
 *
 * `pause()`, `stop()`, an error and disconnection release the camera tracks, timers and pending live
 * decodes. An image scan continues through `pause()`; `stop()` and disconnection cancel it.
 *
 * @customElement lr-barcode-scanner
 * @slot overlay - Optional custom overlay layered inside the viewfinder above the video feed.
 * @slot controls - Optional extra action controls appended to the scanner toolbar.
 * @slot fallback - Optional custom fallback content shown inside the idle or error viewfinder overlay.
 * @event lr-detect - Fired when a barcode is decoded (subject to `cooldownMs` deduplication during live scanning). Detail carries `{ value, format, raw?, boundingBox?, cornerPoints? }`.
 * @event lr-error - Fired when camera initialization, decoding, or image loading fails. Detail carries `{ code, error? }`.
 * @event lr-state-change - Fired whenever the scanner transitions between `'idle'`, `'starting'`, `'scanning'`, `'paused'`, and `'error'`. Detail carries `{ state }`.
 * @event lr-camera-change - Fired when a live camera stream opens or switches devices. Detail carries `{ deviceId, label, facing }`.
 * @csspart base - Outer scanner container (`role="region"`).
 * @csspart viewport - Viewfinder stage containing the video feed, reticle, and state overlay.
 * @csspart video - Live `<video>` camera feed element.
 * @csspart reticle - Visual aiming reticle overlay inside the viewfinder (omitted with `without-reticle`).
 * @csspart scan-line - Animated scan line inside the reticle (stopped under reduced motion).
 * @csspart toolbar - Control bar containing camera and upload fallback controls.
 * @csspart start-button - Primary camera start/stop toggle button.
 * @csspart pause-button - Pause/resume scanning toggle button.
 * @csspart switch-camera-button - Camera facing/device switcher button (omitted with `without-camera-switch`).
 * @csspart camera-select - Native device `<select>` rendered when multiple cameras are detected (omitted with `without-camera-switch`).
 * @csspart torch-button - Flashlight/torch toggle button rendered when the active track supports torch (omitted with `without-torch`).
 * @csspart upload-button - Image-file upload fallback trigger button (omitted with `without-file-fallback`).
 * @csspart status - Visible localized status or latest detection summary.
 * @csspart error - Visible localized error message shown in the error state.
 * @cssstate scanning - Matches while actively scanning live video frames.
 * @cssstate paused - Matches while scanning is paused.
 * @cssstate error - Matches while the scanner is in an error state.
 * @cssstate torch - Matches while the camera torch/flashlight is enabled.
 * @cssstate dragging - Matches while an image file is dragged over the viewfinder.
 * @cssprop [--lr-barcode-scanner-aspect-ratio=4 / 3] - Aspect ratio of the camera viewfinder.
 * @cssprop [--lr-barcode-scanner-min-height=var(--lr-size-14rem)] - Minimum block size of the viewfinder.
 * @cssprop [--lr-barcode-scanner-radius=var(--lr-radius-container)] - Corner radius of the viewfinder.
 * @cssprop [--lr-barcode-scanner-bg=var(--lr-color-overlay-strong)] - Viewfinder background color.
 * @cssprop [--lr-barcode-scanner-reticle-color=var(--lr-color-brand)] - Reticle border and scan-line color.
 * @cssprop [--lr-barcode-scanner-reticle-size=min(68%, var(--lr-size-14rem))] - Inline size of the aiming reticle.
 * @cssprop [--lr-barcode-scanner-scan-duration=var(--lr-duration-ambient)] - Sweep duration of the reticle scan line.
 * @cssprop [--lr-icon-button-bg=var(--lr-color-surface)] - Resting background of the pause, switch-camera, and torch icon buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the pause, switch-camera, and torch icon buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the pause, switch-camera, and torch icon buttons.
 * @cssprop [--lr-icon-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Resting border of the pause, switch-camera, and torch icon buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the pause, switch-camera, and torch icon buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the pause, switch-camera, and torch icon buttons.
 * @cssprop [--lr-icon-button-color=var(--lr-color-text)] - Resting foreground color of the pause, switch-camera, and torch icon buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of the pause, switch-camera, and torch icon buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of the pause, switch-camera, and torch icon buttons.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Corner radius of the pause, switch-camera, and torch icon buttons.
 * @status experimental
 * @since unreleased
 */
export class LyraBarcodeScanner extends LyraElement<LyraBarcodeScannerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    barcodeScannerCameraFallbackName: LYRA_DEFAULT_barcodeScannerCameraFallbackName,
    barcodeScannerCameraSelect: LYRA_DEFAULT_barcodeScannerCameraSelect,
    barcodeScannerControls: LYRA_DEFAULT_barcodeScannerControls,
    barcodeScannerDetected: LYRA_DEFAULT_barcodeScannerDetected,
    barcodeScannerErrorCamera: LYRA_DEFAULT_barcodeScannerErrorCamera,
    barcodeScannerErrorDecodeFailed: LYRA_DEFAULT_barcodeScannerErrorDecodeFailed,
    barcodeScannerErrorDecoderUnavailable: LYRA_DEFAULT_barcodeScannerErrorDecoderUnavailable,
    barcodeScannerErrorImageLoadFailed: LYRA_DEFAULT_barcodeScannerErrorImageLoadFailed,
    barcodeScannerErrorNotFound: LYRA_DEFAULT_barcodeScannerErrorNotFound,
    barcodeScannerErrorNotReadable: LYRA_DEFAULT_barcodeScannerErrorNotReadable,
    barcodeScannerErrorOverconstrained: LYRA_DEFAULT_barcodeScannerErrorOverconstrained,
    barcodeScannerErrorPermissionDenied: LYRA_DEFAULT_barcodeScannerErrorPermissionDenied,
    barcodeScannerErrorUnsupported: LYRA_DEFAULT_barcodeScannerErrorUnsupported,
    barcodeScannerIdle: LYRA_DEFAULT_barcodeScannerIdle,
    barcodeScannerIdleNoFallback: LYRA_DEFAULT_barcodeScannerIdleNoFallback,
    barcodeScannerLabel: LYRA_DEFAULT_barcodeScannerLabel,
    barcodeScannerNoBarcodeFound: LYRA_DEFAULT_barcodeScannerNoBarcodeFound,
    barcodeScannerPause: LYRA_DEFAULT_barcodeScannerPause,
    barcodeScannerPaused: LYRA_DEFAULT_barcodeScannerPaused,
    barcodeScannerResume: LYRA_DEFAULT_barcodeScannerResume,
    barcodeScannerScanning: LYRA_DEFAULT_barcodeScannerScanning,
    barcodeScannerStart: LYRA_DEFAULT_barcodeScannerStart,
    barcodeScannerStarting: LYRA_DEFAULT_barcodeScannerStarting,
    barcodeScannerStop: LYRA_DEFAULT_barcodeScannerStop,
    barcodeScannerSwitchCamera: LYRA_DEFAULT_barcodeScannerSwitchCamera,
    barcodeScannerTorchOff: LYRA_DEFAULT_barcodeScannerTorchOff,
    barcodeScannerTorchOn: LYRA_DEFAULT_barcodeScannerTorchOn,
    barcodeScannerUploadImage: LYRA_DEFAULT_barcodeScannerUploadImage,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-detect',
  ]);

  protected static override readonly identityEventDetailProperties = Object.freeze({
    // `raw` preserves the opaque native `DetectedBarcode` or custom decoder payload by identity.
    'lr-detect': Object.freeze(['raw']),
  });

  static override styles = [LyraElement.styles, sizes, styles];

  /** Whether live camera scanning is active. Setting `active` starts or stops the camera session. */
  @property({ type: Boolean, reflect: true }) active = false;

  /** Whether live scanning is paused. Pausing releases all active camera tracks until resumed. */
  @property({ type: Boolean, reflect: true }) paused = false;

  /** Preferred camera facing mode (`'environment'` or `'user'`). Invalid writes normalize to `'environment'`. */
  @property({ reflect: true, converter: FACING_CONVERTER })
  facing: LyraBarcodeScannerFacing = 'environment';

  private _formats: readonly string[] = EMPTY_FORMATS;

  /** Optional list of accepted barcode formats (e.g. `['qr_code', 'ean_13']` or `"qr_code,ean_13"`).
   * @default [] */
  @property({ converter: formatsAttributeConverter })
  get formats(): readonly string[] {
    return this._formats;
  }

  set formats(value: readonly string[] | string | null | undefined) {
    const oldValue = this._formats;
    this._formats = normalizeFormatsInput(value);
    this.cachedDetector = null;
    this.cachedDetectorKey = '';
    this.requestUpdate('formats', oldValue);
  }

  private _scanIntervalMs = DEFAULT_SCAN_INTERVAL_MS;

  /** Minimum interval in milliseconds between live frame decode attempts, clamped to `[50, 5000]`.
   * @default 200 */
  @property({ attribute: 'scan-interval-ms', converter: blankNumberConverter(DEFAULT_SCAN_INTERVAL_MS) })
  get scanIntervalMs(): number {
    return this._scanIntervalMs;
  }

  set scanIntervalMs(value: number) {
    const oldValue = this._scanIntervalMs;
    this._scanIntervalMs = finiteDuration(
      value,
      DEFAULT_SCAN_INTERVAL_MS,
      MIN_SCAN_INTERVAL_MS,
      MAX_SCAN_INTERVAL_MS,
    );
    this.requestUpdate('scanIntervalMs', oldValue);
  }

  private _cooldownMs = DEFAULT_COOLDOWN_MS;

  /** Deduplication cooldown in milliseconds for repeated live detections of the same value, clamped to `[0, 60000]`.
   * @default 1500 */
  @property({ attribute: 'cooldown-ms', converter: blankNumberConverter(DEFAULT_COOLDOWN_MS) })
  get cooldownMs(): number {
    return this._cooldownMs;
  }

  set cooldownMs(value: number) {
    const oldValue = this._cooldownMs;
    this._cooldownMs = finiteDuration(value, DEFAULT_COOLDOWN_MS, 0, MAX_COOLDOWN_MS);
    this.requestUpdate('cooldownMs', oldValue);
  }

  /** Hides the flashlight/torch toggle button even when the active camera track supports torch. */
  @property({ type: Boolean, reflect: true, attribute: 'without-torch' }) withoutTorch = false;

  /** Hides the camera switcher button and multi-camera selector. */
  @property({ type: Boolean, reflect: true, attribute: 'without-camera-switch' }) withoutCameraSwitch = false;

  /** Hides the image-file upload and drag-and-drop fallback. */
  @property({ type: Boolean, reflect: true, attribute: 'without-file-fallback' }) withoutFileFallback = false;

  /** Hides the viewfinder scan reticle overlay. */
  @property({ type: Boolean, reflect: true, attribute: 'without-reticle' }) withoutReticle = false;

  /** Shared Lyra size tier controlling toolbar and viewfinder proportions. */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Accessible region label override. When omitted, uses the localized default label. */
  @property({ converter: { fromAttribute: (value) => value ?? undefined } }) label?: string;

  /** Optional pluggable barcode decoder callback taking priority over native `BarcodeDetector`. */
  @property({ attribute: false }) decoder?: LyraBarcodeScannerDecoder;

  @state() private scannerState: LyraBarcodeScannerState = 'idle';
  @state() private currentErrorCode: LyraBarcodeScannerErrorCode | null = null;
  @state() private isTorchEnabled = false;
  @state() private isTorchSupported = false;
  @state() private availableDevices: readonly LyraBarcodeScannerDevice[] = EMPTY_DEVICES;
  @state() private currentDeviceId = '';
  @state() private latestDetection: LyraBarcodeScannerDetection | null = null;
  @state() private noBarcodeFoundNotice = false;
  @state() private isDraggingFile = false;

  private readonly internals: ElementInternals;
  private readonly announcements = new AnnouncementSinkController(this);
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"][role="region"]') ?? null,
  );

  private activeStream: MediaStream | null = null;
  private activeVideoTrack: MediaStreamTrack | null = null;
  private stopTrackWatch: (() => void) | null = null;
  private streamBoundToVideo = false;
  private cameraGeneration = 0;
  private torchRequests = 0;
  /** The latest torch request that the camera carried out. */
  private torchApplied = 0;
  private imageGeneration = 0;
  private scanTimerId: number | undefined;
  private scanRafId: number | undefined;
  private timerHost: Window | typeof globalThis = globalThis;
  private activeDecodeController: AbortController | null = null;
  private activeImageController: AbortController | null = null;
  private readonly pendingObjectUrlRevokers = new Set<() => void>();
  private readonly recentDetections = new Map<string, number>();
  private cachedDetector: NativeBarcodeDetectorLike | null = null;
  private cachedDetectorKey = '';
  private hasCompletedInitialUpdate = false;
  private lastSyncedFacing: LyraBarcodeScannerFacing = 'environment';
  private dragDepth = 0;

  /** Current scanner lifecycle state. */
  get state(): LyraBarcodeScannerState {
    return this.scannerState;
  }

  /** Active error code while `state === 'error'`, otherwise `null`. */
  get errorCode(): LyraBarcodeScannerErrorCode | null {
    return this.currentErrorCode;
  }

  /** Whether the camera torch/flashlight is currently on. */
  get torchEnabled(): boolean {
    return this.isTorchEnabled;
  }

  /** Whether the active camera track supports torch control. */
  get torchSupported(): boolean {
    return this.isTorchSupported;
  }

  /** Frozen list of enumerated video input devices discovered during camera sessions. */
  get devices(): readonly LyraBarcodeScannerDevice[] {
    return this.availableDevices;
  }

  /** Active camera `deviceId`, or `''` when no camera session is active. */
  get activeDeviceId(): string {
    // Kept without a session, to reopen the same camera.
    return this.activeStream ? this.currentDeviceId : '';
  }

  /** Most recent decoded barcode detection, or `null` before detection or after `stop()`. */
  get lastDetection(): LyraBarcodeScannerDetection | null {
    return this.latestDetection;
  }

  constructor() {
    super();
    this.internals = attachInternalsSafely(this);
  }

  /** The camera to reopen, forgotten once the host asks for another `facing`. */
  private rememberedDeviceId(): string | undefined {
    if (this.facing !== this.lastSyncedFacing) this.currentDeviceId = '';
    return this.currentDeviceId || undefined;
  }

  private ownerWindow(): Window | typeof globalThis {
    return this.ownerDocument.defaultView ?? globalThis;
  }

  private announce(politeness: 'polite' | 'assertive', message: string): void {
    if (!this.hasCompletedInitialUpdate || !this.isConnected) return;
    if (politeness === 'polite') this.announcements.announcePolite(message);
    else this.announcements.announceAssertive(message);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.timerHost = this.ownerWindow();
    this.announcements.current('polite');
    this.announcements.current('assertive');
    if (this.hasUpdated && this.active && !this.paused && this.scannerState === 'idle') {
      void this.startCameraSession(this.rememberedDeviceId());
    }
  }

  override disconnectedCallback(): void {
    this.teardownResources(true);
    this.scannerState = 'idle';
    this.currentErrorCode = null;
    this.availableDevices = EMPTY_DEVICES;
    this.currentDeviceId = '';
    this.latestDetection = null;
    this.noBarcodeFoundNotice = false;
    this.isDraggingFile = false;
    this.dragDepth = 0;
    this.recentDetections.clear();
    this.syncCustomStates();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cancelScanLoop();
    this.timerHost = this.ownerWindow();
    // A detector belongs to the window that created it.
    this.cachedDetector = null;
    this.cachedDetectorKey = '';
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('withoutFileFallback') && this.withoutFileFallback) {
      this.isDraggingFile = false;
      this.dragDepth = 0;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const isInitialUpdate = !this.hasCompletedInitialUpdate;
    this.hasCompletedInitialUpdate = true;

    this.syncCustomStates();
    if (!this.isConnected) return;

    if (changed.has('active')) {
      if (this.active && !this.paused && this.scannerState !== 'scanning' && this.scannerState !== 'starting') {
        this.scheduleAfterUpdate(() => {
          if (this.isConnected && this.active && !this.paused && this.scannerState !== 'scanning' && this.scannerState !== 'starting') {
            void this.startCameraSession(this.rememberedDeviceId());
          }
        });
      } else if (!this.active && this.scannerState !== 'idle' && this.scannerState !== 'error') {
        this.scheduleAfterUpdate(() => {
          if (!this.active) this.stop();
        });
      }
      // A pause set together with a start still has to stop the camera.
      if (!(this.active && this.paused && changed.has('paused'))) return;
    }

    if (changed.has('paused') && !isInitialUpdate) {
      if (this.paused && (this.scannerState === 'scanning' || this.scannerState === 'starting')) {
        this.scheduleAfterUpdate(() => {
          if (this.paused) this.pause();
        });
      } else if (!this.paused && this.active && (this.scannerState === 'paused' || this.scannerState === 'idle')) {
        this.scheduleAfterUpdate(() => {
          if (this.isConnected && this.active && !this.paused) {
            void this.startCameraSession(this.rememberedDeviceId());
          }
        });
      }
      return;
    }

    if (changed.has('facing')) {
      // While stopped or paused the difference is kept: the next start reads it.
      if (
        this.facing !== this.lastSyncedFacing &&
        !isInitialUpdate &&
        (this.scannerState === 'scanning' || this.scannerState === 'starting')
      ) {
        this.lastSyncedFacing = this.facing;
        this.scheduleAfterUpdate(() => {
          if (this.isConnected && (this.scannerState === 'scanning' || this.scannerState === 'starting')) {
            this.currentDeviceId = '';
            void this.startCameraSession(undefined);
          }
        });
      }
    }
  }

  /** Starts live camera scanning, optionally targeting a specific `deviceId`. */
  async start(deviceId?: string): Promise<boolean> {
    if (deviceId !== undefined) {
      this.currentDeviceId = deviceId;
    }
    this.paused = false;
    this.active = true;
    return this.startCameraSession(deviceId ?? this.rememberedDeviceId());
  }

  /** Stops the camera session and releases every media track, timer, animation frame, and object URL. */
  stop(): void {
    this.teardownResources(true);
    this.active = false;
    this.paused = false;
    this.currentErrorCode = null;
    this.noBarcodeFoundNotice = false;
    this.latestDetection = null;
    this.recentDetections.clear();
    this.setScannerState('idle');
  }

  /** Pauses live scanning and releases all active camera tracks and scheduled timers until resumed. */
  pause(): void {
    if (this.scannerState !== 'scanning' && this.scannerState !== 'starting') {
      return;
    }
    this.teardownResources(false);
    this.paused = true;
    this.setScannerState('paused');
    // A listener of the state change may have stopped or resumed the scanner.
    if ((this.scannerState as LyraBarcodeScannerState) === 'paused') this.announce('polite', this.localize('barcodeScannerPaused'));
  }

  /** Resumes live camera scanning after `pause()`. */
  async resume(): Promise<boolean> {
    this.paused = false;
    this.active = true;
    return this.startCameraSession(this.rememberedDeviceId());
  }

  /**
   * Switches to a specific `deviceId`, cycles to the next enumerated camera when multiple cameras
   * are present, or toggles `facing` between `'environment'` and `'user'`.
   */
  async switchCamera(deviceId?: string): Promise<boolean> {
    let targetDeviceId: string | undefined;
    if (typeof deviceId === 'string' && deviceId.trim() !== '') {
      targetDeviceId = deviceId.trim();
      this.currentDeviceId = targetDeviceId;
      this.lastSyncedFacing = this.facing;
    } else if (this.availableDevices.length > 1) {
      const currentIndex = this.availableDevices.findIndex((d) => d.deviceId === this.currentDeviceId);
      const nextIndex = (currentIndex + 1) % this.availableDevices.length;
      targetDeviceId = this.availableDevices[nextIndex]!.deviceId;
      this.currentDeviceId = targetDeviceId;
      this.lastSyncedFacing = this.facing;
    } else {
      const nextFacing: LyraBarcodeScannerFacing = this.facing === 'environment' ? 'user' : 'environment';
      this.lastSyncedFacing = nextFacing;
      this.facing = nextFacing;
      this.currentDeviceId = '';
    }

    if (this.scannerState === 'scanning' || this.scannerState === 'starting') {
      return this.startCameraSession(targetDeviceId);
    }
    return true;
  }

  /** Enables or disables the active camera track's torch/flashlight when supported. */
  async setTorch(enabled: boolean): Promise<boolean> {
    const track = this.activeVideoTrack;
    if (!track || !this.isTorchSupported || typeof track.applyConstraints !== 'function') {
      return false;
    }
    const generation = this.cameraGeneration;
    const request = ++this.torchRequests;
    try {
      await track.applyConstraints({
        advanced: [{ torch: enabled } as MediaTrackConstraintSet],
      });
      if (generation !== this.cameraGeneration || !this.isConnected || request < this.torchApplied) return false;
      this.torchApplied = request;
      this.isTorchEnabled = enabled;
      this.syncCustomStates();
      return true;
    } catch {
      return false;
    }
  }

  /** Toggles the active camera torch/flashlight when supported. */
  async toggleTorch(): Promise<boolean> {
    return this.setTorch(!this.isTorchEnabled);
  }

  /**
   * Decodes a static image (`Blob`, `File`, `HTMLImageElement`, `HTMLCanvasElement`, `ImageBitmap`,
   * or `HTMLVideoElement`) through the configured `decoder` or native `BarcodeDetector`. Resolves
   * with an empty list when `stop()`, removal or another `scanImage()` ends the scan, also from an
   * event listener; the remaining codes of the image are then not reported.
   */
  async scanImage(
    source: Blob | File | LyraBarcodeScannerDecodeSource,
  ): Promise<readonly LyraBarcodeScannerDetection[]> {
    const generation = ++this.imageGeneration;
    this.activeImageController?.abort();
    const controller = new AbortController();
    this.activeImageController = controller;
    const isCurrent = (): boolean =>
      generation === this.imageGeneration && this.isConnected && !controller.signal.aborted;
    this.noBarcodeFoundNotice = false;

    let decodeTarget: LyraBarcodeScannerDecodeSource;
    let revokeUrl: (() => void) | undefined;

    try {
      if (!this.decoder && !isNativeBarcodeDetectorSupported(this.ownerDocument.defaultView)) {
        this.reportError('decoder-unavailable', undefined, false);
        return EMPTY_DETECTIONS;
      }

      if (isBlob(source)) {
        const loaded = await loadImageFromBlob(source, this.ownerDocument, controller.signal);
        revokeUrl = loaded.revoke;
        if (!isCurrent()) return EMPTY_DETECTIONS;
        this.pendingObjectUrlRevokers.add(revokeUrl);
        decodeTarget = loaded.image;
      } else {
        decodeTarget = source as LyraBarcodeScannerDecodeSource;
      }

      const detections = await this.decodeSource(decodeTarget, controller.signal);
      if (!isCurrent()) return EMPTY_DETECTIONS;

      // The image was read, so an earlier failure is over whatever the image holds.
      this.currentErrorCode = null;
      if (this.scannerState === 'error') this.setScannerState('idle');
      if (!isCurrent()) return EMPTY_DETECTIONS;
      if (detections.length === 0) {
        this.noBarcodeFoundNotice = true;
        this.announce('polite', this.localize('barcodeScannerNoBarcodeFound'));
        return detections;
      }

      this.noBarcodeFoundNotice = false;
      for (const detection of detections) {
        this.publishDetection(detection);
        if (!isCurrent()) return EMPTY_DETECTIONS;
      }
      return detections;
    } catch (error) {
      if (isCurrent()) {
        const code: LyraBarcodeScannerErrorCode =
          isBlob(source) && !revokeUrl ? 'image-load-failed' : 'decode-failed';
        this.reportError(code, error, false);
      }
    } finally {
      if (revokeUrl) {
        this.pendingObjectUrlRevokers.delete(revokeUrl);
        revokeUrl();
      }
      if (this.activeImageController === controller) {
        this.activeImageController = null;
      }
    }
    return EMPTY_DETECTIONS;
  }

  /** Whether the session `generation` still runs after an event or a wait. A change of `active` or
   *  `paused` is served here: the update that applies those properties comes too late for the caller. */
  private ownsCamera(generation: number): boolean {
    if (generation !== this.cameraGeneration || !this.isConnected) return false;
    if (!this.active) {
      this.stop();
      return false;
    }
    if (this.paused) {
      this.pause();
      return false;
    }
    return true;
  }

  private async startCameraSession(deviceId?: string): Promise<boolean> {
    if (!this.isConnected) return false;
    const ownerWin = this.ownerDocument.defaultView;
    // A windowless document cannot open a camera yet; adoption into a live one starts the session.
    if (!ownerWin) return false;
    const generation = ++this.cameraGeneration;
    this.teardownCameraHandles();
    this.lastSyncedFacing = this.facing;
    this.currentErrorCode = null;
    this.noBarcodeFoundNotice = false;

    const mediaDevices = ownerWin.navigator?.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      this.active = false;
      this.reportError('unsupported', undefined, true);
      return false;
    }

    if (!this.decoder && !isNativeBarcodeDetectorSupported(ownerWin)) {
      this.active = false;
      this.reportError('decoder-unavailable', undefined, true);
      return false;
    }

    this.setScannerState('starting');
    if (!this.ownsCamera(generation)) return false;

    let stream: MediaStream;
    try {
      stream = await mediaDevices.getUserMedia(buildMediaConstraints(this.facing, deviceId));
    } catch (error) {
      if (!this.ownsCamera(generation)) return false;
      this.active = false;
      this.reportError(classifyCameraError(error), error, true);
      return false;
    }

    if (!this.ownsCamera(generation)) {
      stopMediaStream(stream);
      return false;
    }

    this.activeStream = stream;
    const videoTrack = (stream.getVideoTracks?.() ?? stream.getTracks?.() ?? [])[0] ?? null;
    this.activeVideoTrack = videoTrack;
    this.isTorchSupported = trackSupportsTorch(videoTrack);
    this.watchTrackEnd(videoTrack);

    await this.updateComplete;
    if (!this.ownsCamera(generation)) {
      // Whatever replaced this session owns the shared handles by now.
      stopMediaStream(stream);
      return false;
    }

    const video = this.renderRoot.querySelector<HTMLVideoElement>('[part="video"]');
    this.streamBoundToVideo = false;
    if (video) {
      try {
        video.srcObject = stream;
        this.streamBoundToVideo = video.srcObject === stream;
      } catch {
        this.streamBoundToVideo = false;
      }
      try {
        void video.play?.()?.catch?.(() => {});
      } catch {
        // Ignore autoplay rejection on headless or policy-restricted hosts.
      }
    }

    await this.refreshVideoDevices(mediaDevices, generation);
    if (!this.ownsCamera(generation)) {
      stopMediaStream(stream);
      return false;
    }

    const trackSettingsDeviceId = this.readTrackDeviceId(videoTrack);
    const resolvedDeviceId = trackSettingsDeviceId || deviceId || this.currentDeviceId || '';
    const resolvedLabel = videoTrack?.label || this.availableDevices.find((d) => d.deviceId === resolvedDeviceId)?.label || '';
    const resolvedFacing = inferFacingFromTrackOrLabel(videoTrack, resolvedLabel, this.facing);
    this.currentDeviceId = resolvedDeviceId;

    this.lastSyncedFacing = resolvedFacing;
    this.facing = resolvedFacing;

    this.setScannerState('scanning');
    if (!this.ownsCamera(generation)) return false;
    this.emit('lr-camera-change', {
      deviceId: resolvedDeviceId,
      label: resolvedLabel,
      facing: resolvedFacing,
    });
    if (!this.ownsCamera(generation)) return false;
    this.announce('polite', this.localize('barcodeScannerScanning'));

    this.scheduleScanTick();
    return true;
  }

  /** Ends the session when the camera itself stops: unplugged, or its permission withdrawn. */
  private watchTrackEnd(track: MediaStreamTrack | null): void {
    if (typeof track?.addEventListener !== 'function') return;
    const onEnded = (): void => {
      this.teardownResources(false);
      this.active = false;
      this.currentDeviceId = '';
      this.reportError('camera-error', undefined, true);
    };
    track.addEventListener('ended', onEnded, { once: true });
    this.stopTrackWatch = () => track.removeEventListener('ended', onEnded);
  }

  private readTrackDeviceId(track: MediaStreamTrack | null): string {
    if (!track || typeof track.getSettings !== 'function') return '';
    try {
      const id = track.getSettings().deviceId;
      return typeof id === 'string' ? id : '';
    } catch {
      return '';
    }
  }

  private async refreshVideoDevices(
    mediaDevices: MediaDevices,
    generation: number,
  ): Promise<void> {
    if (typeof mediaDevices.enumerateDevices !== 'function') return;
    try {
      const list = await mediaDevices.enumerateDevices();
      if (generation !== this.cameraGeneration || !this.isConnected) return;
      const videoInputs: LyraBarcodeScannerDevice[] = [];
      for (const device of list) {
        if (device.kind !== 'videoinput') continue;
        const label = device.label || '';
        videoInputs.push(
          Object.freeze({
            deviceId: device.deviceId || '',
            label,
            facing: inferFacingFromTrackOrLabel(null, label, this.facing),
          }),
        );
      }
      this.availableDevices = Object.freeze(videoInputs);
    } catch {
      // Device enumeration is optional; leave the previous device list intact.
    }
  }

  private scheduleScanTick(): void {
    this.cancelScanLoop();
    const generation = this.cameraGeneration;
    const runFrame = (): void => {
      this.scanRafId = undefined;
      void this.runLiveScanIteration(generation);
    };

    const raf = this.timerHost.requestAnimationFrame;
    if (typeof raf === 'function') {
      this.scanRafId = raf.call(this.timerHost, runFrame);
    } else {
      this.scanTimerId = this.timerHost.setTimeout(runFrame, 0) as unknown as number;
    }
  }

  private async runLiveScanIteration(generation: number): Promise<void> {
    const startMs = Date.now();
    const video = this.renderRoot.querySelector<HTMLVideoElement>('[part="video"]');
    if (!video || generation !== this.cameraGeneration || this.scannerState !== 'scanning') return;

    const frameReady = isVideoFrameReady(video);
    // When a real MediaStream is bound to <video>, wait until the stream delivers its first frame
    // before passing the video element to the decoder: it has no size and no pixels until then.
    if (this.streamBoundToVideo && !frameReady) {
      this.scheduleNextIntervalTick(startMs);
      return;
    }

    const controller = new AbortController();
    this.activeDecodeController = controller;

    try {
      const detections = await this.decodeSource(video, controller.signal);
      if (generation !== this.cameraGeneration || this.scannerState !== 'scanning' || !this.isConnected) {
        return;
      }
      const nowMs = Date.now();
      const cooldownMs = finiteDuration(this._cooldownMs, DEFAULT_COOLDOWN_MS, 0, MAX_COOLDOWN_MS);
      for (const detection of detections) {
        this.currentErrorCode = null;
        if (shouldEmitDetection(this.recentDetections, detection, nowMs, cooldownMs)) {
          this.publishDetection(detection);
          if (!this.ownsCamera(generation)) return;
        }
      }
    } catch (error) {
      if (controller.signal.aborted || generation !== this.cameraGeneration || !this.isConnected) {
        return;
      }
      if (!frameReady && (error as { name?: unknown } | null)?.name === 'InvalidStateError') {
        this.scheduleNextIntervalTick(startMs);
        return;
      }
      this.active = false;
      this.teardownResources(false);
      this.reportError('decode-failed', error, true);
      return;
    } finally {
      if (this.activeDecodeController === controller) {
        this.activeDecodeController = null;
      }
    }

    this.scheduleNextIntervalTick(startMs);
  }

  private scheduleNextIntervalTick(startedAtMs: number): void {
    const elapsed = Math.max(0, Date.now() - startedAtMs);
    const intervalMs = finiteDuration(
      this._scanIntervalMs,
      DEFAULT_SCAN_INTERVAL_MS,
      MIN_SCAN_INTERVAL_MS,
      MAX_SCAN_INTERVAL_MS,
    );
    const remaining = Math.max(0, intervalMs - elapsed);
    this.cancelScanLoop();
    this.scanTimerId = this.timerHost.setTimeout(() => {
      this.scanTimerId = undefined;
      this.scheduleScanTick();
    }, remaining) as unknown as number;
  }

  private async decodeSource(
    source: LyraBarcodeScannerDecodeSource,
    signal: AbortSignal,
  ): Promise<readonly LyraBarcodeScannerDetection[]> {
    if (signal.aborted) return EMPTY_DETECTIONS;
    const formats = this._formats;
    let raw: unknown;
    if (this.decoder) {
      raw = await this.decoder(source, {
        ...(formats.length > 0 ? { formats } : {}),
        signal,
      });
    } else {
      const detector = await this.ensureNativeDetector(formats);
      if (signal.aborted) return EMPTY_DETECTIONS;
      raw = await detector!.detect(source as ImageBitmapSource);
    }
    return signal.aborted ? EMPTY_DETECTIONS : normalizeDetections(raw, formats);
  }

  private async ensureNativeDetector(formats: readonly string[]): Promise<NativeBarcodeDetectorLike | null> {
    const key = formats.join(',');
    if (this.cachedDetector && this.cachedDetectorKey === key) {
      return this.cachedDetector;
    }
    const ownerWin = this.ownerDocument.defaultView;
    const detector = await createNativeBarcodeDetector(formats, ownerWin);
    // Moved to another window meanwhile: the next scan needs a detector of that window.
    if (this.ownerDocument.defaultView !== ownerWin) return detector;
    this.cachedDetector = detector;
    this.cachedDetectorKey = key;
    return detector;
  }

  private publishDetection(detection: LyraBarcodeScannerDetection): void {
    this.latestDetection = detection;
    this.noBarcodeFoundNotice = false;
    this.emit('lr-detect', detection);
    this.announce(
      'polite',
      this.localize('barcodeScannerDetected', undefined, {
        format: detection.format,
        value: detection.value,
      }),
    );
  }

  private reportError(
    code: LyraBarcodeScannerErrorCode,
    error: unknown,
    enterErrorState: boolean,
  ): void {
    this.currentErrorCode = code;
    if (enterErrorState || this.scannerState === 'idle') {
      this.setScannerState('error');
    }
    const detail: LyraBarcodeScannerErrorDetail =
      error === undefined ? { code } : { code, error };
    this.emit('lr-error', detail);
    // A listener may have started a new session, which is not in error.
    if (this.currentErrorCode === code) this.announce('assertive', this.localizedError(code));
  }

  private setScannerState(next: LyraBarcodeScannerState): void {
    if (this.scannerState === next) return;
    this.scannerState = next;
    this.syncCustomStates();
    this.emit('lr-state-change', { state: next });
  }

  private syncCustomStates(): void {
    setCustomState(this.internals, 'scanning', this.scannerState === 'scanning');
    setCustomState(this.internals, 'paused', this.scannerState === 'paused');
    setCustomState(this.internals, 'error', this.scannerState === 'error');
    setCustomState(this.internals, 'torch', this.isTorchEnabled);
    setCustomState(this.internals, 'dragging', this.isDraggingFile);
  }

  private cancelScanLoop(): void {
    if (this.scanTimerId !== undefined) {
      this.timerHost?.clearTimeout(this.scanTimerId);
      this.scanTimerId = undefined;
    }
    if (this.scanRafId !== undefined) {
      this.timerHost?.cancelAnimationFrame?.(this.scanRafId);
      this.scanRafId = undefined;
    }
  }

  private teardownCameraHandles(): void {
    this.cancelScanLoop();
    this.activeDecodeController?.abort();
    this.activeDecodeController = null;
    this.stopTrackWatch?.();
    this.stopTrackWatch = null;
    stopMediaStream(this.activeStream);
    this.activeStream = null;
    this.activeVideoTrack = null;
    this.isTorchEnabled = false;
    this.isTorchSupported = false;
    this.streamBoundToVideo = false;
    const video = this.renderRoot?.querySelector<HTMLVideoElement>('[part="video"]');
    if (video) {
      try {
        video.pause?.();
        video.srcObject = null;
      } catch {
        // Ignore teardown errors on detached or partial video shims.
      }
    }
  }

  private teardownResources(includeImages: boolean): void {
    this.cameraGeneration += 1;
    this.teardownCameraHandles();
    if (includeImages) {
      this.imageGeneration += 1;
      this.activeImageController?.abort();
      this.activeImageController = null;
      for (const revoke of [...this.pendingObjectUrlRevokers]) {
        revoke();
      }
      this.pendingObjectUrlRevokers.clear();
    }
  }

  private resolvedLabel(): string {
    const authored = hostAriaLabel(this);
    if (authored !== null && authored.trim() !== '') return authored.trim();
    return this.label?.trim() ? this.label : this.localize('barcodeScannerLabel');
  }

  private localizedError(code: LyraBarcodeScannerErrorCode): string {
    switch (code) {
      case 'permission-denied':
        return this.localize('barcodeScannerErrorPermissionDenied');
      case 'not-found':
        return this.localize('barcodeScannerErrorNotFound');
      case 'not-readable':
        return this.localize('barcodeScannerErrorNotReadable');
      case 'overconstrained':
        return this.localize('barcodeScannerErrorOverconstrained');
      case 'unsupported':
        return this.localize('barcodeScannerErrorUnsupported');
      case 'decoder-unavailable':
        return this.localize('barcodeScannerErrorDecoderUnavailable');
      case 'decode-failed':
        return this.localize('barcodeScannerErrorDecodeFailed');
      case 'image-load-failed':
        return this.localize('barcodeScannerErrorImageLoadFailed');
      case 'camera-error':
        return this.localize('barcodeScannerErrorCamera');
    }
  }

  private localizedStatusText(): string {
    if (this.noBarcodeFoundNotice) {
      return this.localize('barcodeScannerNoBarcodeFound');
    }
    if (this.latestDetection) {
      return this.localize('barcodeScannerDetected', undefined, {
        format: this.latestDetection.format,
        value: this.latestDetection.value,
      });
    }
    switch (this.scannerState) {
      case 'starting':
        return this.localize('barcodeScannerStarting');
      case 'scanning':
        return this.localize('barcodeScannerScanning');
      case 'paused':
        return this.localize('barcodeScannerPaused');
      case 'error':
        return this.localizedError(this.currentErrorCode!);
      case 'idle':
        return this.withoutFileFallback
          ? this.localize('barcodeScannerIdleNoFallback')
          : this.localize('barcodeScannerIdle');
    }
  }

  private handleStartStopClick = (): void => {
    if (this.scannerState === 'scanning' || this.scannerState === 'starting' || this.scannerState === 'paused') {
      this.stop();
    } else {
      void this.start();
    }
  };

  private handlePauseResumeClick = (): void => {
    if (this.scannerState === 'paused') {
      void this.resume();
    } else {
      this.pause();
    }
  };

  private handleSwitchCameraClick = (): void => {
    void this.switchCamera();
  };

  private handleCameraSelectChange = (event: Event): void => {
    const select = event.currentTarget as HTMLSelectElement;
    if (!select.value) return;
    void this.switchCamera(select.value);
  };

  private handleTorchClick = (): void => {
    void this.toggleTorch();
  };

  private handleUploadClick = (): void => {
    this.renderRoot.querySelector<HTMLInputElement>('input[type="file"]')!.click();
  };

  private handleFileChange = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void this.scanImage(file);
  };

  private hasDraggedFiles(event: DragEvent): boolean {
    const types = event.dataTransfer?.types;
    return Boolean(types && Array.from(types).includes('Files'));
  }

  private handleDragEnter = (event: DragEvent): void => {
    if (this.withoutFileFallback || !this.hasDraggedFiles(event)) return;
    event.preventDefault();
    this.dragDepth += 1;
    this.isDraggingFile = true;
    this.syncCustomStates();
  };

  private handleDragOver = (event: DragEvent): void => {
    if (this.withoutFileFallback || !this.hasDraggedFiles(event)) return;
    event.preventDefault();
  };

  private handleDragLeave = (event: DragEvent): void => {
    if (!this.isDraggingFile) return;
    event.preventDefault();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) {
      this.isDraggingFile = false;
      this.syncCustomStates();
    }
  };

  private handleDrop = (event: DragEvent): void => {
    if (this.withoutFileFallback && !this.isDraggingFile) return;
    const file = this.withoutFileFallback ? undefined : event.dataTransfer?.files?.[0];
    if (!file) {
      this.dragDepth = 0;
      this.isDraggingFile = false;
      this.syncCustomStates();
      return;
    }
    event.preventDefault();
    this.dragDepth = 0;
    this.isDraggingFile = false;
    this.syncCustomStates();
    void this.scanImage(file);
  };

  override render(): TemplateResult {
    const isRunning =
      this.scannerState === 'scanning' ||
      this.scannerState === 'starting' ||
      this.scannerState === 'paused';
    const isScanning = this.scannerState === 'scanning';
    const isPaused = this.scannerState === 'paused';
    const showReticle = !this.withoutReticle;
    const showViewportMessage = !isScanning;
    const startLabel = isRunning
      ? this.localize('barcodeScannerStop')
      : this.localize('barcodeScannerStart');
    const pauseLabel = isPaused
      ? this.localize('barcodeScannerResume')
      : this.localize('barcodeScannerPause');
    const torchLabel = this.isTorchEnabled
      ? this.localize('barcodeScannerTorchOff')
      : this.localize('barcodeScannerTorchOn');
    const switchLabel = this.localize('barcodeScannerSwitchCamera');
    const uploadLabel = this.localize('barcodeScannerUploadImage');
    const showCameraSelect = !this.withoutCameraSwitch && this.availableDevices.length > 1;

    return html`<div part="base" role="region" aria-label=${this.resolvedLabel()}><div
        part="viewport"
        data-state=${this.scannerState}
        ?data-dragging=${this.isDraggingFile}
        @dragenter=${this.handleDragEnter}
        @dragover=${this.handleDragOver}
        @dragleave=${this.handleDragLeave}
        @drop=${this.handleDrop}
      ><video part="video" autoplay muted playsinline ?hidden=${!isScanning}></video>${showReticle
        ? html`<div part="reticle" aria-hidden="true"><div part="scan-line"></div></div>`
        : nothing}${showViewportMessage
        ? html`<div class="viewport-message"><span>${this.localizedStatusText()}</span><slot name="fallback"></slot></div>`
        : nothing}<div class="overlay-slot"><slot name="overlay"></slot></div></div><div
        part="toolbar"
        role="group"
        aria-label=${this.localize('barcodeScannerControls')}
      ><button
          part="start-button"
          type="button"
          @click=${this.handleStartStopClick}
        ><span class="button-icon">${isRunning ? stopGlyph() : cameraGlyph()}</span><span>${startLabel}</span></button>${isRunning
        ? html`<button
            part="pause-button"
            type="button"
            aria-label=${pauseLabel}
            aria-pressed=${isPaused ? 'true' : 'false'}
            title=${pauseLabel}
            @click=${this.handlePauseResumeClick}
          >${isPaused ? playIcon() : pauseIcon()}</button>`
        : nothing}${!this.withoutCameraSwitch
        ? html`<button
            part="switch-camera-button"
            type="button"
            aria-label=${switchLabel}
            title=${switchLabel}
            @click=${this.handleSwitchCameraClick}
          >${regenerateIcon()}</button>`
        : nothing}${showCameraSelect
        ? html`<select
            part="camera-select"
            aria-label=${this.localize('barcodeScannerCameraSelect')}
            .value=${live(this.currentDeviceId)}
            @change=${this.handleCameraSelectChange}
          >${this.availableDevices.map(
            (device, index) => html`<option
              value=${device.deviceId}
              ?selected=${device.deviceId === this.currentDeviceId}
            >${device.label || this.localize('barcodeScannerCameraFallbackName', undefined, {
              index: getPlainNumberFormat(this.effectiveLocale, { maximumFractionDigits: 0 }).format(index + 1),
            })}</option>`,
          )}</select>`
        : nothing}${!this.withoutTorch && this.isTorchSupported
        ? html`<button
            part="torch-button"
            type="button"
            aria-label=${torchLabel}
            aria-pressed=${this.isTorchEnabled ? 'true' : 'false'}
            title=${torchLabel}
            @click=${this.handleTorchClick}
          >${torchGlyph()}</button>`
        : nothing}${!this.withoutFileFallback
        ? html`<button
            part="upload-button"
            type="button"
            @click=${this.handleUploadClick}
          ><span class="button-icon">${uploadImageGlyph()}</span><span>${uploadLabel}</span></button><input
            type="file"
            accept="image/*"
            hidden
            @input=${(event: Event) => event.stopPropagation()}
            @change=${this.handleFileChange}
          />`
        : nothing}<slot name="controls"></slot></div>${this.currentErrorCode !== null
        ? html`<div part="error">${this.localizedError(this.currentErrorCode)}</div>`
        : html`<div part="status">${this.localizedStatusText()}</div>`}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-barcode-scanner': LyraBarcodeScanner;
  }
}
