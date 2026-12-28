<!-- GENERATED from llms/media/lr-barcode-scanner.md -->

# `lr-barcode-scanner`

- **Import** `import '@aceshooting/lyra-ui/components/lr-barcode-scanner.js';` (stable alias, registers tag)
- **Class** `LyraBarcodeScanner`, unregistered from `@aceshooting/lyra-ui/components/media/barcode-scanner/barcode-scanner.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `experimental` since `unreleased` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 14 parts, 17 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-barcode-scanner`

Peer-free live camera and image-file barcode scanner (companion to `lr-barcode` and `lr-qr-code`).
Uses the native `BarcodeDetector` API when available (honoring `formats`) and accepts a pluggable
async `decoder` callback so consumers can wire any custom or WASM decoder without bundling a
third-party library. Includes a built-in image-file upload and drag-and-drop fallback that works
even when camera hardware is absent or permission is denied. Without `BarcodeDetector`, camera and
image files both need a `decoder`.

`pause()`, `stop()`, an error and disconnection release the camera tracks, timers and pending live
decodes. An image scan continues through `pause()`; `stop()` and disconnection cancel it.

**Properties:**

- `active: boolean = false` (attribute `active`, reflected) — starts or stops live camera scanning.
- `paused: boolean = false` (attribute `paused`, reflected) — pauses live scanning and releases active
  camera tracks until resumed.
- `facing: LyraBarcodeScannerFacing = 'environment'` (attribute `facing`, reflected) — preferred
  camera facing mode (`'environment' | 'user'`). Invalid values normalize to `'environment'`.
- `formats: readonly string[] = []` (attribute `formats`) — optional list of accepted barcode
  formats (array property or comma-separated attribute, e.g. `formats="qr_code,ean_13"`).
- `scanIntervalMs: number = 200` (attribute `scan-interval-ms`) — minimum interval in milliseconds
  between live frame decode attempts, clamped to `50`–`5000`. Blank attributes keep the default `200`.
- `cooldownMs: number = 1500` (attribute `cooldown-ms`) — deduplication window in milliseconds suppressing
  repeated live detections of the same `(format, value)` pair, clamped to `0`–`60000`. Set `0` to
  emit every detected frame. Blank attributes keep the default `1500`.
- `withoutTorch: boolean = false` (attribute `without-torch`, reflected) — hides the flashlight/torch
  toggle button even when the active camera track supports torch.
- `withoutCameraSwitch: boolean = false` (attribute `without-camera-switch`, reflected) — hides the
  camera switcher button and multi-camera selector.
- `withoutFileFallback: boolean = false` (attribute `without-file-fallback`, reflected) — hides the
  built-in image-file upload button and disables drag-and-drop image scanning.
- `withoutReticle: boolean = false` (attribute `without-reticle`, reflected) — hides the viewfinder
  scan reticle overlay.
- `size: LyraSize = 'm'` (attribute `size`, reflected) — shared size tier (`'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large'`).
- `label?: string` (attribute `label`) — accessible region label override; falls back to the
  localized default label when omitted. Host `aria-label` takes precedence.
- `decoder?: LyraBarcodeScannerDecoder` (property only) — pluggable sync/async decoder callback
  `(source, { formats, signal }) => detections` taking priority over native `BarcodeDetector`.

**Readonly state getters:**

- `state: LyraBarcodeScannerState` — `'idle' | 'starting' | 'scanning' | 'paused' | 'error'`.
- `errorCode: LyraBarcodeScannerErrorCode | null` — active error code, else `null`. A camera that is
  unplugged or loses its permission while scanning ends the session with `'camera-error'`. A code
  found in an uploaded image, or by the next live detection, clears the error.
- `torchEnabled: boolean` — whether the camera torch/flashlight is currently on.
- `torchSupported: boolean` — whether the active camera video track advertises torch capability.
- `devices: readonly LyraBarcodeScannerDevice[]` — frozen list of enumerated video input devices.
- `activeDeviceId: string` — active camera `deviceId`, or `''`.
- `lastDetection: LyraBarcodeScannerDetection | null` — most recent decoded barcode, or `null`.

**Methods:**

- `start(deviceId?: string): Promise<boolean>` — starts live camera scanning, optionally selecting a
  specific video input `deviceId`.
- `stop(): void` — stops live scanning and releases all tracks, timers, animation frames, and object URLs.
  Called from an event listener it takes effect at once: no further code of the same frame or image is
  reported, and during `starting` no camera is opened. The same holds for `pause()` and for removing
  the element, except that `pause()` does not end `scanImage()`.
- `pause(): void` — pauses live scanning and releases active camera tracks until resumed.
- `resume(): Promise<boolean>` — resumes live scanning after `pause()`.
- `switchCamera(deviceId?: string): Promise<boolean>` — switches to `deviceId`, cycles enumerated
  cameras when multiple exist, or toggles `facing` between `'environment'` and `'user'`.
- `setTorch(enabled: boolean): Promise<boolean>` — enables or disables the active track's torch when supported.
- `toggleTorch(): Promise<boolean>` — toggles the active track's torch when supported.
- `scanImage(source: Blob | File | LyraBarcodeScannerDecodeSource): Promise<readonly LyraBarcodeScannerDetection[]>` —
  decodes a static image file, `Blob`, `HTMLImageElement`, `HTMLCanvasElement`, `ImageBitmap`, or `HTMLVideoElement`.
  Resolves with an empty list when `stop()`, removal or another `scanImage()` ends the scan, also from
  an `lr-detect` listener.

**Types** (import from `@aceshooting/lyra-ui/components/lr-barcode-scanner.js`):

`type LyraBarcodeScannerFacing = 'environment' | 'user'`

`type LyraBarcodeScannerState = 'idle' | 'starting' | 'scanning' | 'paused' | 'error'`

`type LyraBarcodeScannerErrorCode = 'permission-denied' | 'not-found' | 'not-readable' | 'overconstrained' | 'unsupported' | 'decoder-unavailable' | 'decode-failed' | 'image-load-failed' | 'camera-error'`

`LyraBarcodeScannerPoint {
  readonly x: number;
  readonly y: number;
}`

`LyraBarcodeScannerDetection {
  readonly value: string;
  readonly format: string;
  readonly raw?: unknown;
  readonly boundingBox?: DOMRectReadOnly;
  readonly cornerPoints?: readonly LyraBarcodeScannerPoint[];
}`

`LyraBarcodeScannerDecodeOptions {
  readonly formats?: readonly string[] | undefined;
  readonly signal: AbortSignal;
}`

`LyraBarcodeScannerDevice {
  readonly deviceId: string;
  readonly label: string;
  readonly facing?: LyraBarcodeScannerFacing;
}`

`LyraBarcodeScannerErrorDetail {
  readonly code: LyraBarcodeScannerErrorCode;
  readonly error?: unknown;
}`

`LyraBarcodeScannerStateChangeDetail {
  readonly state: LyraBarcodeScannerState;
}`

`LyraBarcodeScannerCameraChangeDetail {
  readonly deviceId: string;
  readonly label: string;
  readonly facing: LyraBarcodeScannerFacing;
}`

**Pure helpers (granular import from `@aceshooting/lyra-ui/components/lr-barcode-scanner.js`):**

- `isNativeBarcodeDetectorSupported(win?: (Window & { BarcodeDetector?: unknown }) | typeof globalThis | null): boolean`
- `normalizeFormatsInput(input: unknown): readonly string[]`
- `normalizeDetections(raw: unknown, allowedFormats: readonly string[]): readonly LyraBarcodeScannerDetection[]`
- `classifyCameraError(error: unknown): LyraBarcodeScannerErrorCode`
- `BARCODE_SCANNER_FACINGS`, `BARCODE_SCANNER_STATES`, `DEFAULT_SCAN_INTERVAL_MS`, `DEFAULT_COOLDOWN_MS`

**Events:**

- `lr-detect` (`CustomEvent<LyraBarcodeScannerDetectDetail>`) — bubbles and composes (non-cancelable);
  carries `{ value, format, raw?, boundingBox?, cornerPoints? }`.
- `lr-error` (`CustomEvent<LyraBarcodeScannerErrorDetail>`) — bubbles and composes (non-cancelable);
  carries `{ code, error? }`. Raw `error.message` values are never rendered into the DOM; localized
  copy is displayed and announced instead.
- `lr-state-change` (`CustomEvent<LyraBarcodeScannerStateChangeDetail>`) — bubbles and composes
  (non-cancelable); carries `{ state }`.
- `lr-camera-change` (`CustomEvent<LyraBarcodeScannerCameraChangeDetail>`) — bubbles and composes
  (non-cancelable); carries `{ deviceId, label, facing }`.

**Slots:** `overlay`, `controls`, `fallback`.

**CSS parts:** `base`, `viewport`, `video`, `reticle`, `scan-line`, `toolbar`, `start-button`,
`pause-button`, `switch-camera-button`, `camera-select`, `torch-button`, `upload-button`, `status`,
`error`.

**CSS states:** `:state(scanning)`, `:state(paused)`, `:state(error)`, `:state(torch)`,
`:state(dragging)`.

**CSS custom properties:** `--lr-barcode-scanner-aspect-ratio` (`4 / 3`),
`--lr-barcode-scanner-min-height` (`var(--lr-size-14rem)`),
`--lr-barcode-scanner-radius` (`var(--lr-radius-container)`),
`--lr-barcode-scanner-bg` (`var(--lr-color-overlay-strong)`),
`--lr-barcode-scanner-reticle-color` (`var(--lr-color-brand)`),
`--lr-barcode-scanner-reticle-size` (`min(68%, var(--lr-size-14rem))`),
`--lr-barcode-scanner-scan-duration` (`var(--lr-duration-ambient)`). Toolbar icon actions also
follow the shared `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
and `--lr-icon-button-radius` hooks.

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-barcode-scanner.js';
</script>

<lr-barcode-scanner formats="qr_code,ean_13" facing="environment"></lr-barcode-scanner>
```

**Pluggable decoder example:**

```ts
import '@aceshooting/lyra-ui/components/lr-barcode-scanner.js';
import type { LyraBarcodeScanner } from '@aceshooting/lyra-ui/components/lr-barcode-scanner.js';

const scanner = document.querySelector<LyraBarcodeScanner>('lr-barcode-scanner')!;
scanner.decoder = async (source, { formats, signal }) => {
  // Delegate to any WASM or JS barcode library while respecting `signal`.
  return decodeWithCustomEngine(source, { formats, signal });
};
scanner.addEventListener('lr-detect', (event) => {
  console.log(event.detail.format, event.detail.value);
});
```

**Known gotchas:**

- **Camera permissions & secure contexts:** `navigator.mediaDevices.getUserMedia` requires HTTPS
  (or `localhost`). When camera hardware is unavailable or permission is denied, the built-in
  image-file upload fallback remains usable unless `without-file-fallback` is set.
- **Browser `BarcodeDetector` support:** Native `BarcodeDetector` is not available in every browser
  or platform. Supply a custom `decoder` callback for cross-browser production deployments; without
  either, scanning fails closed with `code: 'decoder-unavailable'`.
- **Track release on pause and disconnect:** Calling `pause()`, `stop()`, or removing the element
  from the DOM immediately stops all active `MediaStreamTrack`s so the camera indicator turns off.
- **Reduced motion:** `[part="scan-line"]` honors both OS `prefers-reduced-motion: reduce` and
  scoped `[data-lr-motion="reduce"]`, stopping the sweep animation cleanly.
