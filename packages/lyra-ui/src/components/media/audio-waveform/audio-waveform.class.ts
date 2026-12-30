import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { ref } from 'lit/directives/ref.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi } from '../../../internal/bidi.js';
import { reportFailedSource } from '../../../internal/failed-source.js';
import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { DEFAULT_CANVAS_COLOR, resolveCanvasColor } from '../../../internal/canvas-color.js';
import { blankNumberConverter, literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { DocumentObjectUrl } from '../../../internal/document-object-url.js';
import { HeldPlayback } from '../../../internal/held-playback.js';
import { pauseIcon, playIcon } from '../../../internal/icons.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { NATIVE_MEDIA_RELAY_EVENTS, NativeMediaController } from '../../../internal/media-controller.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { formatMediaTimePrecise, mediaTimeFractionDigits } from '../../../internal/media-time.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver, VisibilityGate, watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { RangeDragController, rangeKeyAction, rangePointerRatio, type RangeDragState } from '../../../internal/range-drag.js';
import { DEFAULT_MAX_RESOURCE_BYTES, isAbortError, LyraResourceLimitError, resolveMaxResourceBytes } from '../../../internal/resource-loader.js';
import { clampSteppedValue } from '../../../internal/step-value.js';
import { styleMap } from '../../../internal/style-map.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { getLocalSourceBlob, ViewerSourceController } from '../../../internal/viewer-source-controller.js';
import { admitWaveformPeaks, paintWaveformBars, reduceWaveformPeaks } from '../../../internal/waveform-peaks.js';
import { decodeAudioPeaks, MAX_DECODE_SECONDS } from './audio-waveform-decode.js';
import { styles } from './audio-waveform.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_audioWaveformEmpty, LYRA_DEFAULT_audioWaveformLabel, LYRA_DEFAULT_audioWaveformSelection, LYRA_DEFAULT_audioWaveformTrimEnd, LYRA_DEFAULT_audioWaveformTrimStart, LYRA_DEFAULT_audioWaveformUnavailable, LYRA_DEFAULT_avPlayerFailedToLoad, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerTimeline, LYRA_DEFAULT_play } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_loading, LYRA_DEFAULT_pause } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** How much of the clip the browser fetches before playback. */
export type LyraAudioWaveformPreload = 'none' | 'metadata' | 'auto';
/** Which half of the component an `lr-render-error` describes. */
export type LyraAudioWaveformErrorSource = 'media' | 'waveform';
/** A selected time range in seconds; `start <= end`. */
export interface LyraAudioWaveformRange {
  readonly start: number;
  readonly end: number;
}

export interface LyraAudioWaveformEventMap {
  ended: Event;
  error: Event;
  loadedmetadata: Event;
  pause: Event;
  play: Event;
  timeupdate: Event;
  volumechange: Event;
  'lr-load': CustomEvent<{ duration: number }>;
  'lr-play': CustomEvent<null>;
  'lr-pause': CustomEvent<null>;
  'lr-seek-request': CustomEvent<{ currentTime: number }>;
  'lr-time-change': CustomEvent<{ currentTime: number }>;
  'lr-trim-input': CustomEvent<LyraAudioWaveformRange>;
  'lr-trim-change': CustomEvent<LyraAudioWaveformRange>;
  'lr-peaks-load': CustomEvent<{ peaks: readonly number[]; duration: number }>;
  'lr-render-error': CustomEvent<{ error: unknown; source: LyraAudioWaveformErrorSource }>;
}

type TrimHandle = 'start' | 'end';
type DragTarget = TrimHandle | 'seek';
type WaveformStatus = 'none' | 'loading' | 'error';
type DecodeState = 'idle' | 'loading' | 'ready' | 'error';

const PRELOAD = literalSetConverter<LyraAudioWaveformPreload>(['none', 'metadata', 'auto'], 'metadata');
const TIME_CHANGE_THROTTLE_MS = 250;
const MAX_CANVAS_DIMENSION = 4096;
const MAX_CANVAS_PIXELS = 8_388_608;
/** The local-data ceiling for playback alone; decoding applies the smaller `max-bytes`. */
const MAX_PLAYBACK_BYTES = 250 * 1024 * 1024;
const TIME_EPSILON = 1e-6;
/** Distance short of the media end that a native seek stops at (see `writeTime()`). */
const END_SEEK_GUARD = 0.001;
const EMPTY_PEAKS: readonly number[] = Object.freeze([]);
/** Decode ceiling while the media reports no finite duration (some recorder output). */
const UNKNOWN_DURATION_DECODE_BYTES = 4 * 1024 * 1024;
const EXTERNAL_MEDIA_EVENTS = [
  ...NATIVE_MEDIA_RELAY_EVENTS,
  'durationchange',
  'emptied',
  'seeked',
] as const;
const RELAY_EVENT_SET: ReadonlySet<string> = new Set(NATIVE_MEDIA_RELAY_EVENTS);

function dispatchRelayedEvent(host: EventTarget, media: HTMLMediaElement, type: string): void {
  const EventConstructor = media.ownerDocument?.defaultView?.Event ?? Event;
  host.dispatchEvent(new EventConstructor(type));
}

function isValidMediaElement(value: unknown): value is HTMLMediaElement {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as Partial<HTMLMediaElement>;
  return (
    typeof candidate.addEventListener === 'function' &&
    typeof candidate.removeEventListener === 'function' &&
    typeof candidate.play === 'function' &&
    typeof candidate.pause === 'function'
  );
}

/** Attribute text for a time: no binary noise such as `1.4000000000000001`. */
function timeAttribute(seconds: number): string {
  return String(Math.round(finiteNumber(seconds, 0) * 1e6) / 1e6);
}

function positive(value: number): number {
  const finite = finiteNumber(value, 1);
  return finite > 0 ? finite : 1;
}

/**
 * `<lr-audio-waveform>` — a compact player for one audio clip: its waveform, a play/pause button,
 * seeking along the waveform, and an optional trim selection whose range the host reads. Playback
 * runs on a native `<audio>` element without browser chrome, attaches to an external host-owned
 * `HTMLMediaElement` via `media`, or runs in controlled mode via `duration`, `currentTime` and
 * cancelable `lr-seek-request` (with `without-controls` to omit the built-in controls row). Nothing is
 * edited or exported: the selection is reported, and the host does the cutting.
 *
 * **External media & controlled mode.** Assigning `media` takes precedence over `src` and `data`
 * for playback without rendering an internal `<audio>` element. The host retains ownership of its
 * lifecycle and settings (`muted`, `loop`, `volume`, `playbackRate`); disconnecting, swapping or
 * clearing `media` only detaches listeners without pausing or reloading it. Without `media`, `src`
 * or `data`, supplying `duration` (and optionally `currentTime` / `peaks`) runs the waveform in
 * controlled mode: play controls stay inactive while seeking and trimming emit `lr-seek-request` and trim
 * events.
 *
 * **Waveform source.** Supply `peaks` (normalized `0..1` amplitudes spanning the whole clip) for an
 * immediate, network-free waveform. With `decode` set and no `peaks`, the component derives them in
 * the browser once the clip's metadata has loaded and the element is on screen: it reads the bytes
 * again (`data` directly, `src` through the shared safe-fetch gate under the `max-bytes` ceiling)
 * and decodes them in an `OfflineAudioContext`, which never produces sound. A clip longer than 15
 * minutes is not decoded, nor more than 4 MiB of a clip whose duration is unknown.
 * `lr-peaks-load` hands the result over so a host can cache it. Without
 * either, a plain rail stands in for the waveform.
 *
 * **Trim.** `trim` shows two handles. The range is `trimStart`..`trimEnd` (null means the end of the
 * clip), read back through `trimRange`. Handles move in `trim-step` increments and never cross; a
 * drag reports `lr-trim-input` live and `lr-trim-change` once on release, a keyboard change on key
 * release or blur. A cancelled pointer restores the range it started from. Programmatic writes are
 * silent. Changing the active clip resets the range unless the same update also writes it. A new
 * fallback `src` takes effect once local `data` is cleared.
 * While trimming, playback starts at the selection start when the playhead is outside it, stops at
 * the selection end, and with `loop` repeats the selection.
 *
 * **Time axis.** The waveform is a physical left-to-right time axis in every text direction, like
 * native media controls: ArrowLeft and ArrowRight move earlier and later under `dir="rtl"` too.
 * Seek arrows step a twentieth of the clip (at most five seconds), Page keys a tenth, Home and End
 * the ends; Space on the seek slider toggles playback.
 *
 * **Accessibility.** The group is named by a host `aria-label`, then `label`, then a localized
 * default. The seek slider and both trim handles are separate sliders with time `aria-valuetext`;
 * the visible position, duration and selection text form the text alternative. A media failure is
 * announced assertively once, a waveform failure politely; playback itself is never announced.
 * Under reduced motion the playhead steps with the media's time updates instead of every frame.
 *
 * A clip whose duration the browser reports as unknown (some streams and recorder output) keeps
 * seeking and trimming disabled until a finite duration arrives or a decode supplies one.
 *
 * @customElement lr-audio-waveform
 * @event ended - Relayed native media event; non-bubbling and non-composed.
 * @event error - Relayed native media event; non-bubbling and non-composed.
 * @event loadedmetadata - Relayed native media event; non-bubbling and non-composed.
 * @event pause - Relayed native media event; non-bubbling and non-composed.
 * @event play - Relayed native media event; non-bubbling and non-composed.
 * @event timeupdate - Relayed native media event; non-bubbling and non-composed.
 * @event volumechange - Relayed native media event; non-bubbling and non-composed.
 * @event lr-load - The clip's metadata loaded. `detail: { duration }` (0 while unknown).
 * @event lr-play - Playback started.
 * @event lr-pause - Playback paused, including at the end of a trim selection.
 * @event lr-seek-request - User or API requested a seek. Cancelable; `detail: { currentTime }`.
 *   Preventing it leaves the current position unchanged and suppresses `lr-time-change`.
 * @event lr-time-change - `detail: { currentTime }`, at most four per second while playing, plus one
 *   for every seek.
 * @event lr-trim-input - The selection changed during a drag or key press. `detail: { start, end }`.
 * @event lr-trim-change - A selection change was committed. `detail: { start, end }`.
 * @event lr-peaks-load - A decode finished. `detail: { peaks, duration }`, peaks frozen.
 * @event lr-render-error - The clip or its waveform failed. `detail: { error, source }`, `source`
 *   `'media'` or `'waveform'`.
 * @csspart base - The labelled group around the player.
 * @csspart track - The waveform area; a physical left-to-right time axis.
 * @csspart waveform - The canvas painting the unplayed waveform.
 * @csspart waveform-played - The canvas painting the played part of the waveform.
 * @csspart rail - The plain rail shown instead of a waveform.
 * @csspart rail-played - The played part of the rail.
 * @csspart selection - The highlighted trim selection.
 * @csspart playhead - The line marking the current position.
 * @csspart seek - The seek slider covering the track.
 * @csspart trim-start - The selection start handle (a slider).
 * @csspart trim-end - The selection end handle (a slider).
 * @csspart controls - The row holding the play button and time text.
 * @csspart play-button - The play/pause button.
 * @csspart time - The visible position and duration.
 * @csspart selection-text - The visible selection range, while trimming.
 * @csspart empty - The notice shown when there is no source.
 * @csspart error - The notice shown when the clip cannot be played.
 * @csspart waveform-status - Waveform loading or unavailable notice; playback is unaffected.
 * @cssprop [--lr-audio-waveform-height=var(--lr-size-4rem)] - Block size of the track.
 * @cssprop [--lr-audio-waveform-track-bg=var(--lr-color-surface-raised)] - Track background.
 * @cssprop [--lr-audio-waveform-wave-color=var(--lr-color-text-quiet)] - Unplayed waveform and rail color.
 * @cssprop [--lr-audio-waveform-played-color=var(--lr-color-brand)] - Played waveform and rail color.
 * @cssprop [--lr-audio-waveform-playhead-color=var(--lr-color-text)] - Playhead color.
 * @cssprop [--lr-audio-waveform-selection-bg=color-mix(in srgb, var(--lr-color-brand) 16%, transparent)] -
 *   Fill of the trim selection.
 * @cssprop [--lr-audio-waveform-handle-color=var(--lr-color-brand)] - Trim handle grip color.
 * @cssprop --lr-audio-waveform-handle-hover-color - Hovered trim handle grip. Defaults to a hover mix of
 *   the handle color.
 * @cssprop --lr-audio-waveform-handle-active-color - Pressed trim handle grip. Defaults to a press mix
 *   of the handle color.
 * @cssprop --lr-audio-waveform-seek-hover-bg - Wash over the hovered track. Defaults to a hover tint of
 *   the text color.
 * @cssprop --lr-audio-waveform-seek-active-bg - Wash over the pressed track. Defaults to a press tint of
 *   the text color.
 * @cssprop --lr-icon-button-bg - Resting background of the play button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the play button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the play button.
 * @cssprop --lr-icon-button-border - Resting border of the play button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the play button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the play button.
 * @cssprop --lr-icon-button-color - Resting foreground of the play button.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the play button.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the play button.
 * @cssprop --lr-icon-button-radius - Corner radius of the play button.
 * @status experimental
 * @since 36.2.0
 */
export class LyraAudioWaveform extends LyraElement<LyraAudioWaveformEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    audioWaveformEmpty: LYRA_DEFAULT_audioWaveformEmpty,
    audioWaveformLabel: LYRA_DEFAULT_audioWaveformLabel,
    audioWaveformSelection: LYRA_DEFAULT_audioWaveformSelection,
    audioWaveformTrimEnd: LYRA_DEFAULT_audioWaveformTrimEnd,
    audioWaveformTrimStart: LYRA_DEFAULT_audioWaveformTrimStart,
    audioWaveformUnavailable: LYRA_DEFAULT_audioWaveformUnavailable,
    avPlayerFailedToLoad: LYRA_DEFAULT_avPlayerFailedToLoad,
    avPlayerPosition: LYRA_DEFAULT_avPlayerPosition,
    avPlayerTimeline: LYRA_DEFAULT_avPlayerTimeline,
    loading: LYRA_DEFAULT_loading,
    pause: LYRA_DEFAULT_pause,
    play: LYRA_DEFAULT_play,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** The decoded peaks array crosses the event boundary as an immutable snapshot. */
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze(['lr-peaks-load']);

  /** Audio URL, validated before it reaches the `<audio>` element. Ignored while `data` is set. */
  @property({ useDefault: true }) src = '';
  /** Local audio bytes (a recording `Blob`, a `File` or an `ArrayBuffer`); takes precedence over `src`. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;
  /** Derive peaks by decoding the clip in the browser when `peaks` is empty. Off by default: it reads
   *  the bytes a second time and briefly holds the decoded audio. */
  @property({ type: Boolean }) decode = false;
  /** Byte ceiling for the decode read, from one byte to 250 MiB (default 25 MiB). Playback is not
   *  limited by it. */
  // numeric-guard-exempt: resolveMaxResourceBytes() clamps it to 1 byte–250 MiB before any read.
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' })
  maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;
  /** How much of the clip the browser fetches before playback: `none`, `metadata` (default) or `auto`. */
  @property({ converter: PRELOAD }) preload: LyraAudioWaveformPreload = 'metadata';
  /** Accessible name of the player group when the host has no `aria-label`. Omitted or blank uses
   *  the localized default; an empty string clears the name. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Show the trim selection handles. */
  @property({ type: Boolean, reflect: true }) trim = false;
  /** Selection start in seconds, clamped to the clip. */
  @property({ converter: blankNumberConverter(0), attribute: 'trim-start' }) trimStart = 0;
  /** Selection end in seconds; `null` means the end of the clip. */
  @property({ converter: blankNumberConverter(null), attribute: 'trim-end' }) trimEnd: number | null = null;
  /** Increment of handle moves, in seconds (default 0.1). The handles stay at least one step apart. */
  @property({ converter: blankNumberConverter(0.1), attribute: 'trim-step' }) trimStep = 0.1;
  /** Repeat the clip, or the selection while trimming. */
  @property({ type: Boolean }) loop = false;
  /** Mute the audio. */
  @property({ type: Boolean }) muted = false;
  /** Disable playback controls, seeking and trimming. Playback already running continues. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Omit the built-in controls row (play button, time text and selection text) so the host can
   *  render its own transport chrome. */
  @property({ type: Boolean, attribute: 'without-controls', reflect: true }) withoutControls = false;

  private externalMedia: HTMLMediaElement | null = null;
  private externalGeneration = 0;
  private readonly externalListeners = new Map<string, EventListener>();
  /** External host-owned `HTMLMediaElement` to observe and control. Takes precedence over `src`
   *  and `data` for playback without rendering an internal `<audio>` element. Invalid non-media
   *  values resolve to `null`.
   *  @default null */
  @property({ attribute: false })
  get media(): HTMLMediaElement | null {
    return this.externalMedia;
  }
  set media(value: HTMLMediaElement | null) {
    const next = isValidMediaElement(value) ? value : null;
    if (next === this.externalMedia) return;
    const previous = this.externalMedia;
    this.detachExternalMedia();
    this.externalMedia = next;
    if (next !== null) {
      this.mediaController.attach(undefined);
      if (this.isConnected) {
        this.bindExternalMedia(next);
        this.syncExternalMedia(next);
      }
    } else {
      this.resetMediaState();
    }
    this.requestUpdate('media', previous);
  }

  private hostDuration = 0;
  /** The requested controlled position; reads clamp it, and an update settles it on the clip. */
  private controlledTime = 0;
  /** The owned source of the last update. */
  private settledSrc: unknown;
  private settledData: unknown;
  private applyingUpdate = false;
  /** A position set for an owned source whose audio element is still to be rendered. */
  private sourceSeek: { readonly time: number; readonly src: unknown; readonly data: unknown } | null = null;

  private peaksInput: unknown = EMPTY_PEAKS;
  private _peaks: readonly number[] = EMPTY_PEAKS;
  @state() private peaksInvalid = false;
  /** Normalized `0..1` amplitudes spanning the whole clip, at most 65,536. Non-finite entries read
   *  as silence in place; a longer array is rejected and shown as unavailable. Assign a new array to
   *  change the waveform. Takes precedence over `decode`. */
  @property({ attribute: false })
  get peaks(): readonly number[] {
    return this._peaks;
  }
  set peaks(value: readonly number[]) {
    if (value === this.peaksInput) return;
    this.peaksInput = value;
    const previous = this._peaks;
    const admitted = admitWaveformPeaks(value);
    this._peaks = admitted.peaks;
    this.peaksInvalid = admitted.invalid;
    if (this.decodeState === 'loading' && (admitted.invalid || admitted.peaks.length > 0)) this.resetDecode();
    this.requestUpdate('peaks', previous);
  }

  @state() private metadataLoaded = false;
  @state() private mediaDuration = 0;
  @state() private currentTimeState = 0;
  @state() private playing = false;
  @state() private mediaError = false;
  @state() private decodeState: DecodeState = 'idle';
  @state() private decodedPeaks: readonly number[] = EMPTY_PEAKS;
  @state() private decodedDuration = 0;
  @state() private mediaUrl: string | null = null;
  @state() private sourceUnsafe = false;

  @query('[part="track"]') private trackEl?: HTMLElement;
  @query('[part="waveform"]') private waveformCanvas?: HTMLCanvasElement;
  @query('[part="waveform-played"]') private playedCanvas?: HTMLCanvasElement;

  private localBlob: Blob | null = null;
  private localBlobFailed = false;
  private readonly objectUrl = new DocumentObjectUrl();
  private pendingSourceError?: unknown;
  private pendingDecodeError?: unknown;
  private decodePending = false;
  private decodeTicket = 0;
  private lastTimeChangeAt = 0;
  private lastEmittedTime: number | null = null;
  private reducedMotion = false;
  private stopMotionWatch?: () => void;
  private stopDprWatch?: () => void;
  private paintDirty = true;
  private paintedPeaks?: readonly number[];
  private paintedSize = '';
  private hostDisconnecting = false;
  /** A `reload()` asked for while detached, replayed on the next connection. */
  private reloadOnConnect = false;
  private trimKeyboardChanged = false;
  private dragOrigin?: { start: number; end: number | null };
  /** Pixels between the grab point and the handle's own time, so a grab never moves the handle. */
  private dragOffset = 0;

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive', 'polite'] });
  private readonly frame = new OwnedFrame(this);
  private readonly detached = new DeferredTeardown(() => this.releaseConnection());
  private readonly mediaController = new NativeMediaController(this, {
    onEvent: (event) => this.onMediaEvent(event),
  });
  private readonly drags = new RangeDragController<DragTarget>(
    this,
    (event) => this.onDragMove(event),
    (event) => this.onDragEnd(event),
  );
  private readonly resizeObserver = new OwnedResizeObserver(this, () => this.paint());
  private readonly visibility = new VisibilityGate(this, {
    onVisible: (visible) => {
      if (!visible) return;
      if (this.paintDirty) this.paint();
      // A decode waits for the element to be on screen.
      this.requestUpdate();
    },
  });
  private readonly peakSource: ViewerSourceController;

  constructor() {
    super();
    const host = this;
    this.peakSource = new ViewerSourceController(this, {
      get maxBytes(): number {
        // Compressed bytes bound decoded memory only together with a known duration.
        const ceiling = resolveMaxResourceBytes(host.maxBytes);
        return host.mediaDuration > 0 ? ceiling : Math.min(ceiling, UNKNOWN_DURATION_DECODE_BYTES);
      },
      retainAcrossMove: () => true,
      load: async (response, token) => {
        const bytes = await this.peakSource.readArrayBuffer(response);
        if (this.peakSource.isStale(token)) return;
        const decoded = await decodeAudioPeaks(token.view, bytes, () => !this.peakSource.isStale(token));
        if (this.peakSource.isStale(token)) return;
        this.decodedPeaks = decoded.peaks;
        this.decodedDuration = decoded.duration;
        this.decodeState = 'ready';
        this.emit('lr-peaks-load', { peaks: decoded.peaks, duration: decoded.duration });
      },
      onError: (error) => this.failDecode(error),
    });
    new ThemeWatcher(this, () => this.paint(true));
  }

  /** Effective duration in seconds: the media's own when finite, else a decoded one, else the
   *  host-supplied `duration` (default `0`). Setting it enables controlled mode when no media
   *  duration is active.
   *  @default 0 */
  @property({ converter: blankNumberConverter(0) })
  get duration(): number {
    return this.mediaDuration > 0
      ? this.mediaDuration
      : (this.decodedDuration > 0 ? this.decodedDuration : this.hostDuration);
  }
  set duration(value: number) {
    const previous = this.hostDuration;
    const next = finiteRange(value, 0, 0);
    this.hostDuration = next;
    if (!this.hasMediaPlayback) {
      if (next <= 0 && previous > 0) this.controlledTime = 0;
      this.currentTimeState = this.readTime();
    }
    if (next !== previous) this.requestUpdate('duration', previous);
  }

  /** Whether playback is paused (true before the clip loads or in controlled mode). */
  get paused(): boolean {
    return this.activeMedia?.paused ?? true;
  }

  /** Playback position in seconds (attribute `current-time`, default `0`). Setting it seeks
   *  silently; `seek()` emits cancelable `lr-seek-request` and reports `lr-time-change`.
   *  @default 0 */
  @property({ converter: blankNumberConverter(0), attribute: 'current-time' })
  get currentTime(): number {
    return this.readTime();
  }
  set currentTime(value: number) {
    const previous = this.currentTimeState;
    this.writeTime(value);
    this.currentTimeState = this.readTime();
    if (this.currentTimeState !== previous) this.requestUpdate('currentTime', previous);
    else if (!this.hasMediaPlayback && this.controlledTime !== this.currentTimeState) this.requestUpdate();
  }

  /** The effective selection, clamped to the clip, whether or not `trim` is shown. */
  get trimRange(): LyraAudioWaveformRange {
    const duration = this.duration;
    const max = duration > 0 ? duration : Number.MAX_VALUE;
    const start = finiteRange(this.trimStart, 0, 0, max);
    const fallbackEnd = duration > 0 ? duration : start;
    const end = this.trimEnd == null ? fallbackEnd : finiteRange(this.trimEnd, fallbackEnd, 0, max);
    return Object.freeze({ start: Math.min(start, end), end: Math.max(start, end) });
  }

  /** Starts playback, from the selection start when trimming and the playhead is outside the
   *  selection. Resolves with the native promise; immediately when there is nothing to play or the
   *  host is detached. A server-rendered player that is still loading its code starts once it has
   *  hydrated. */
  play(): Promise<void> {
    const held = this.commitPendingSource();
    if (held) return this.heldPlay.after(held, () => this.play());
    if (!this.activeMedia || !this.canPlay) return Promise.resolve();
    if (this.selectionEnforced) {
      const { start, end } = this.trimRange;
      const time = this.readTime();
      if (time < start || time >= end) this.currentTime = start;
    }
    return this.playActiveMedia();
  }

  /** Pauses playback. */
  pause(): void {
    this.heldPlay.cancel();
    this.pauseActiveMedia();
  }

  /** Plays when paused, pauses when playing. A refused play is reported with `lr-render-error`. */
  toggle(): void {
    if (!this.isConnected) return;
    if (this.heldPlay.pending) return this.pause();
    // A clip that is being replaced says nothing about the new one, which is paused.
    const held = this.commitPendingSource();
    if (held) return void this.heldPlay.after(held, () => this.toggle());
    if (!this.paused) {
      this.pause();
      return;
    }
    if (!this.canPlay) return;
    const external = this.externalMedia;
    const externalGen = this.externalGeneration;
    const internalGen = this.mediaController.generation;
    this.play().catch((error: unknown) => {
      // Pausing or replacing the clip while a play is pending aborts that play; nothing failed.
      const stale = external !== null
        ? external !== this.externalMedia || externalGen !== this.externalGeneration
        : this.externalMedia !== null || !this.mediaController.isCurrentGeneration(internalGen);
      if (isAbortError(error) || !this.isConnected || stale) return;
      // A browser autoplay refusal is not a broken clip: report it without the failure state.
      this.emit('lr-render-error', { error, source: 'media' });
    });
  }

  /** Requests a seek to `seconds` (clamped to the clip) via cancelable `lr-seek-request`; unless prevented,
   *  writes the position and reports `lr-time-change`. */
  seek(seconds: number): void {
    this.requestSeek(seconds, true);
  }

  /** Retries a failed clip or waveform: reloads internal media from its start, stopped, and repeats
   *  a decode. With external `media`, re-syncs state without calling `media.load()`. A detached
   *  host defers the reload until it is connected again. */
  reload(): void {
    if (!this.isConnected) {
      this.reloadOnConnect = true;
      return;
    }
    this.reloadOnConnect = false;
    this.sourceSeek = null;
    this.resetDecode();
    if (this.externalMedia !== null) {
      this.syncExternalMedia(this.externalMedia);
      this.requestUpdate();
      return;
    }
    this.resetMediaState();
    this.refreshMediaSource();
    // An element still showing an outdated source (replaced, cleared, or a released local clip) is
    // replaced by the next render, and its replacement loads on its own.
    if (this.mediaUrl !== null && this.mediaController.element?.getAttribute('src') === this.mediaUrl) {
      this.mediaController.load();
    }
    this.requestUpdate();
  }

  private onPlayClick = (): void => {
    this.toggle();
  };

  /** Focuses the play button (the seek slider when the button is unavailable). */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const button = this.shadowRoot?.querySelector<HTMLButtonElement>('[part="play-button"]');
    if (button && !button.disabled) button.focus(options);
    else this.shadowRoot?.querySelector<HTMLElement>('[part="seek"]')?.focus(options);
  }

  /** Removes focus from whichever internal control holds it. */
  override blur(): void {
    const active = this.shadowRoot?.activeElement as HTMLElement | null | undefined;
    active?.blur();
  }

  /** Activates the play button, so a host `click()` toggles playback. */
  override click(): void {
    if (deferClick(this)) return;
    this.shadowRoot?.querySelector<HTMLButtonElement>('[part="play-button"]')?.click();
  }

  private get activeMedia(): HTMLMediaElement | undefined {
    return this.externalMedia ?? this.mediaController.element;
  }

  private get hasOwnedSource(): boolean {
    return this.data != null || (typeof this.src === 'string' && this.src.trim() !== '');
  }

  private get hasMediaPlayback(): boolean {
    return this.externalMedia !== null || this.hasOwnedSource;
  }

  private get isEmpty(): boolean {
    return (
      this.externalMedia === null &&
      !this.hasOwnedSource &&
      this._peaks.length === 0 &&
      !this.peaksInvalid &&
      this.hostDuration === 0
    );
  }

  private get mediaFailed(): boolean {
    return this.externalMedia !== null ? this.mediaError : (this.sourceUnsafe || this.mediaError);
  }

  private get canPlay(): boolean {
    return (
      this.isConnected &&
      !this.disabled &&
      !this.mediaFailed &&
      (this.externalMedia !== null || (this.hasOwnedSource && this.mediaUrl !== null))
    );
  }

  private get canSeek(): boolean {
    return !this.disabled && !this.mediaFailed && this.duration > 0;
  }

  private get trimShown(): boolean {
    return this.trim && this.duration > 0 && !this.mediaFailed;
  }

  private get selectionEnforced(): boolean {
    if (!this.trim || !(this.duration > 0)) return false;
    const { start, end } = this.trimRange;
    return end > start;
  }

  private get trimStepSeconds(): number {
    const step = finiteNumber(this.trimStep, 0.1);
    return step > 0 ? Math.max(0.001, step) : 0.1;
  }

  private get waveformPeaks(): readonly number[] {
    if (this.peaksInvalid) return EMPTY_PEAKS;
    return this._peaks.length ? this._peaks : this.decodedPeaks;
  }

  private get waveformStatus(): WaveformStatus {
    if (this.peaksInvalid) return 'error';
    if (this._peaks.length) return 'none';
    if (this.decodeState === 'loading') return 'loading';
    return this.decodeState === 'error' ? 'error' : 'none';
  }

  /** The selected recording may still need its first audio element or a replacement for the old one. */
  private get sourcePending(): boolean {
    return this.externalMedia === null && this.hasOwnedSource &&
      (!this.mediaController.element || this.data !== this.settledData || (this.data == null && this.src !== this.settledSrc));
  }

  private readonly heldPlay = new HeldPlayback(() => this.externalMedia ?? this.data ?? this.src);

  /** Attaches a source set in the caller's task, which keeps the user activation `play()` may need.
   *  Returns a promise only while the first render has to wait, for hydration code say. */
  private commitPendingSource(): Promise<unknown> | undefined {
    if (!this.isConnected || !this.isUpdatePending || this.applyingUpdate || !this.sourcePending) return undefined;
    if (this.hasUpdated) this.performUpdate();
    else if (!this.hasAttribute('defer-hydration')) {
      const held = this.scheduleUpdate();
      if (!this.hasUpdated && held) return held;
    }
    return undefined;
  }

  /** The waiting position, unless another source has replaced the one it was set for. */
  private get queuedSeek(): number | null {
    const seek = this.sourceSeek;
    return seek && this.externalMedia === null && seek.data === this.data && (this.data != null || seek.src === this.src)
      ? seek.time : null;
  }

  private clampTime(seconds: number): number {
    // The length of the previous clip says nothing about its replacement.
    const duration = this.sourcePending ? 0 : this.duration;
    return finiteRange(seconds, 0, 0, duration > 0 ? duration : Number.MAX_VALUE);
  }

  private playActiveMedia(): Promise<void> {
    if (this.externalMedia !== null) return this.externalMedia.play();
    return this.mediaController.play();
  }

  private pauseActiveMedia(): void {
    if (this.externalMedia !== null) this.externalMedia.pause();
    else this.mediaController.pause();
  }

  private readMediaDuration(): number {
    return this.externalMedia !== null
      ? finiteRange(this.externalMedia.duration, 0, 0)
      : this.mediaController.duration;
  }

  private requestSeek(seconds: number, forceTimeChange: boolean): boolean {
    const target = this.clampTime(seconds);
    const source = this.externalMedia ?? this.data ?? this.src;
    const connected = this.isConnected;
    const seekEvent = this.emit('lr-seek-request', { currentTime: target }, { cancelable: true });
    // The clip decides, not its audio element: `play()` in a listener can attach a new one for the same clip.
    if (seekEvent.defaultPrevented || (connected && !this.isConnected) ||
      source !== (this.externalMedia ?? this.data ?? this.src)) return false;
    this.currentTime = target;
    this.emitTimeChange(forceTimeChange);
    return true;
  }

  /** WebKit never completes a seek to exactly the media duration, and then reverts the next seek
   *  back to the end. Native writes therefore stop just short of the end; {@link readTime} snaps
   *  that position back so the end still reads as the end. */
  private writeTime(seconds: number): void {
    let time = this.clampTime(seconds);
    if (!this.hasMediaPlayback) {
      this.controlledTime = finiteRange(seconds, 0, 0);
      return;
    }
    if (this.externalMedia === null) this.controlledTime = 0;
    if (this.sourcePending || this.queuedSeek !== null) {
      this.sourceSeek = { time, src: this.src, data: this.data };
      return;
    }
    const end = this.mediaDuration;
    if (end > 0 && time > end - END_SEEK_GUARD) time = Math.max(0, end - END_SEEK_GUARD);
    if (this.externalMedia !== null) {
      try {
        this.externalMedia.currentTime = time;
      } catch {
        // A host-owned element that has not reached metadata can reject seeks.
      }
      return;
    }
    this.mediaController.currentTime = time;
  }

  private readTime(): number {
    if (!this.hasMediaPlayback) return this.clampTime(this.controlledTime);
    const queued = this.queuedSeek;
    if (queued !== null) return queued;
    const end = this.mediaDuration;
    const time = this.externalMedia !== null
      ? finiteRange(this.externalMedia.currentTime, 0, 0, end > 0 ? end : Number.POSITIVE_INFINITY)
      : this.mediaController.currentTime;
    return end > 0 && end - time <= END_SEEK_GUARD + TIME_EPSILON ? end : time;
  }

  // ---- lifecycle -------------------------------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback();
    this.reducedMotion = prefersReducedMotion(this);
    this.stopMotionWatch = observeReducedMotion(this, (reduced) => {
      this.reducedMotion = reduced;
      if (reduced) this.frame.cancel();
      else this.scheduleFrame();
    });
    this.stopDprWatch = watchDevicePixelRatio(this.ownerDocument.defaultView, () => this.paint(true));
    if (this.hasUpdated) this.resizeObserver.resume();
    this.paintDirty = true;
    // A same-task move keeps the clip loaded and playing; only the frame loop restarts.
    if (this.detached.cancel()) {
      if (this.externalMedia !== null && this.externalListeners.size === 0) {
        this.bindExternalMedia(this.externalMedia);
        this.syncExternalMedia(this.externalMedia);
      } else {
        this.scheduleFrame();
      }
      if (this.reloadOnConnect) this.reload();
      return;
    }
    this.mediaController.reconnect();
    if (this.externalMedia !== null) {
      this.bindExternalMedia(this.externalMedia);
      this.syncExternalMedia(this.externalMedia);
    }
    this.refreshMediaSource();
    if (this.reloadOnConnect) this.reload();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.hostDisconnecting = true;
    this.heldPlay.cancel();
    try {
      super.disconnectedCallback();
    } finally {
      this.hostDisconnecting = false;
    }
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    this.stopDprWatch?.();
    this.stopDprWatch = undefined;
    this.resizeObserver.disconnect();
    this.frame.cancel();
    this.abortGestures();
    this.detached.schedule();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    super.adoptedCallback();
    this.announcements.adopted();
  }

  private releaseConnection(): void {
    this.mediaController.disconnect();
    this.detachExternalMedia();
    this.peakSource.cancel();
    if (this.decodeState === 'loading') this.decodeState = 'idle';
    this.objectUrl.clear();
    this.playing = false;
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.trackEl) this.resizeObserver.observe(this.trackEl);
  }

  protected override performUpdate(): void {
    this.applyingUpdate = true;
    try {
      super.performUpdate();
    } finally {
      this.applyingUpdate = false;
    }
    this.reportMediaState();
  }

  /** Runs after the update, so that a listener can set another source and play it at once. */
  private reportMediaState(): void {
    let mediaFailed = this.mediaFailed;
    if (this.pendingSourceError !== undefined) {
      const error = this.pendingSourceError;
      this.pendingSourceError = undefined;
      const { data, src } = this;
      const source = (): boolean => this.externalMedia === null && this.data === data && (data != null || this.src === src);
      // A listener can also recover the same source with `reload()`.
      mediaFailed = reportFailedSource(this, source, () => this.emit('lr-render-error', { error, source: 'media' })) && this.mediaFailed;
    }
    this.announcements.transition(
      'media',
      mediaFailed ? 'error' : 'ok',
      mediaFailed ? this.localize('avPlayerFailedToLoad') : '',
      'assertive',
      true,
    );
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('preload')) this.preload = PRELOAD.normalize(this.preload);
    if (changed.has('data')) this.snapshotLocalData();
    const ownedChanged = changed.has('data') || (changed.has('src') && this.data == null);
    if (changed.has('media') || (this.externalMedia === null && ownedChanged)) {
      // A late pointer release from the previous clip cannot restore its trim range on this one.
      this.abortGestures('source-change');
      const queued = this.queuedSeek;
      this.sourceSeek = null;
      this.refreshMediaSource();
      if (queued !== null && this.hasOwnedSource && !this.sourceUnsafe) {
        // Applied by `mediaRef()`, unless the new source resolves to the clip that is already there.
        if (this.mediaUrl !== null && this.mediaController.element?.getAttribute('src') === this.mediaUrl) {
          this.mediaController.currentTime = queued;
        } else {
          this.sourceSeek = { time: queued, src: this.src, data: this.data };
        }
        this.currentTimeState = queued;
      } else if (this.externalMedia === null && this.hasOwnedSource && this.controlledTime > 0) {
        // `current-time` written before the source arrived is where that source starts.
        this.writeTime(this.controlledTime);
        this.currentTimeState = this.readTime();
      }
      if (this.hasUpdated) {
        this.resetDecode();
        if (!changed.has('trimStart') && !changed.has('trimEnd')) {
          this.trimStart = 0;
          this.trimEnd = null;
        }
        if (this.sourceUnsafe && this.isConnected) {
          this.pendingSourceError = new TypeError('The media source is unavailable.');
        }
      }
    } else if (this.hasUpdated && ownedChanged) {
      // Replacing the owned decode source while external media owns playback only resets decode.
      this.resetDecode();
    }
    this.settledSrc = this.src;
    this.settledData = this.data;
    if (!this.hasMediaPlayback) this.controlledTime = this.clampTime(this.controlledTime);
    if ((changed.has('decode') || changed.has('maxBytes')) && this.hasUpdated && this.decodeState !== 'ready') {
      this.resetDecode();
    }
    if (changed.has('decode') && !this.decode && this.decodeState !== 'idle') this.resetDecode();
    if (changed.has('disabled') && this.disabled) this.abortGestures();
    else if (changed.has('trim') && !this.trim) this.abortGestures('trim-off');
    this.planDecode();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('muted')) this.mediaController.muted = this.muted;
    const status = this.waveformStatus;
    this.announcements.transition(
      'waveform',
      status,
      status === 'error' ? this.localize('audioWaveformUnavailable') : '',
      'polite',
      true,
    );
    if (this.paintedPeaks !== this.waveformPeaks || this.paintDirty) this.paint();
    if (this.pendingDecodeError !== undefined) {
      const error = this.pendingDecodeError;
      this.pendingDecodeError = undefined;
      this.emit('lr-render-error', { error, source: 'waveform' });
    }
    if (this.decodePending) {
      this.decodePending = false;
      // The read can fail synchronously (a byte ceiling), and its failure writes state: start it
      // after this update rather than inside it. A reset before then retires the ticket.
      const ticket = this.decodeTicket;
      queueMicrotask(() => {
        if (ticket !== this.decodeTicket || this.decodeState !== 'loading' || !this.isConnected) return;
        void this.peakSource.begin(this.data == null ? this.src.trim() : undefined, this.localBlob);
      });
    }
  }

  // ---- sources -------------------------------------------------------------------------------

  private snapshotLocalData(): void {
    this.localBlob = null;
    this.localBlobFailed = false;
    if (this.data == null) return;
    try {
      this.localBlob = getLocalSourceBlob(this.data, MAX_PLAYBACK_BYTES);
    } catch {
      this.localBlobFailed = true;
    }
  }

  private refreshMediaSource(): void {
    if (this.externalMedia !== null) {
      this.objectUrl.clear();
      this.sourceUnsafe = false;
      this.mediaUrl = null;
      return;
    }
    let url: string | null = null;
    let unsafe = false;
    if (this.data != null) {
      unsafe = this.localBlobFailed;
      if (this.localBlob && this.isConnected) {
        try {
          url = this.objectUrl.get(this.ownerDocument.defaultView, this.localBlob) || null;
        } catch {
          url = null;
        }
        unsafe = url === null;
      }
    } else {
      const authored = typeof this.src === 'string' ? this.src.trim() : '';
      if (authored) {
        url = safeMediaSrcFor(this, authored);
        unsafe = url === null;
      }
      this.objectUrl.clear();
    }
    this.sourceUnsafe = unsafe;
    if (url !== this.mediaUrl) {
      this.mediaUrl = url;
      this.resetMediaState();
    }
  }

  private resetMediaState(): void {
    this.metadataLoaded = false;
    this.mediaDuration = 0;
    this.currentTimeState = this.hasMediaPlayback ? 0 : this.readTime();
    this.playing = false;
    this.mediaError = false;
    this.lastEmittedTime = null;
    this.lastTimeChangeAt = 0;
    this.frame.cancel();
  }

  private resetDecode(): void {
    this.decodeTicket += 1;
    this.decodePending = false;
    this.pendingDecodeError = undefined;
    this.peakSource.cancel();
    this.decodeState = 'idle';
    this.decodedPeaks = EMPTY_PEAKS;
    this.decodedDuration = 0;
  }

  /** Decides in `willUpdate()` whether a decode starts, so its loading state renders in the same
   *  update; `updated()` then begins the read. */
  private planDecode(): void {
    if (
      !this.decode || this._peaks.length > 0 || this.peaksInvalid || this.decodeState !== 'idle' ||
      !this.hasOwnedSource || this.mediaFailed || !this.metadataLoaded || !this.isConnected || !this.visibility.visible
    ) return;
    if (this.mediaDuration > MAX_DECODE_SECONDS) {
      this.decodeState = 'error';
      this.pendingDecodeError = new LyraResourceLimitError('The audio is too long to decode.');
      return;
    }
    this.decodeState = 'loading';
    this.decodePending = true;
  }

  private failDecode(error: unknown): void {
    this.decodeState = 'error';
    this.decodedPeaks = EMPTY_PEAKS;
    this.emit('lr-render-error', { error, source: 'waveform' });
  }

  // ---- media -----------------------------------------------------------------------------------

  private mediaRef = (element?: Element): void => {
    // A host disconnect also unsets the ref; the deferred teardown owns that release so a same-task
    // move keeps the element attached and playing.
    if (!element && this.hostDisconnecting) return;
    const queued = element ? this.queuedSeek : null;
    if (queued !== null) {
      this.sourceSeek = null;
      // Written while nothing is attached, the position waits for the metadata of the new clip.
      this.mediaController.attach(undefined);
      this.mediaController.currentTime = queued;
    }
    this.mediaController.attach(element?.localName === 'audio' ? (element as HTMLAudioElement) : undefined);
  };

  private bindExternalMedia(media: HTMLMediaElement): void {
    const generation = this.externalGeneration;
    for (const name of EXTERNAL_MEDIA_EVENTS) {
      const listener: EventListener = (event) => {
        if (generation !== this.externalGeneration || media !== this.externalMedia) return;
        this.onMediaEvent(event);
        if (
          generation === this.externalGeneration &&
          media === this.externalMedia &&
          RELAY_EVENT_SET.has(event.type)
        ) {
          dispatchRelayedEvent(this, media, event.type);
        }
      };
      media.addEventListener(name, listener);
      this.externalListeners.set(name, listener);
    }
  }

  private detachExternalMedia(): void {
    this.externalGeneration += 1;
    const media = this.externalMedia;
    if (media !== null && this.externalListeners.size > 0) {
      for (const [name, listener] of this.externalListeners) {
        media.removeEventListener(name, listener);
      }
    }
    this.externalListeners.clear();
  }

  private syncExternalMedia(media: HTMLMediaElement): void {
    const finiteDuration = finiteRange(media.duration, 0, 0);
    this.mediaDuration = finiteDuration;
    this.currentTimeState = this.readTime();
    this.playing = !media.paused && !media.ended;
    this.metadataLoaded = media.readyState >= 1 || finiteDuration > 0;
    this.mediaError = media.error != null;
    this.lastEmittedTime = null;
    this.lastTimeChangeAt = 0;
    this.frame.cancel();
    this.scheduleFrame();
  }

  private onMediaEvent(event: Event): void {
    switch (event.type) {
      case 'loadedmetadata':
        this.metadataLoaded = true;
        this.mediaError = false;
        this.mediaDuration = this.readMediaDuration();
        this.currentTimeState = this.readTime();
        this.emit('lr-load', { duration: this.duration });
        break;
      case 'durationchange':
        this.mediaDuration = this.readMediaDuration();
        break;
      case 'emptied':
        this.resetMediaState();
        break;
      case 'play':
        this.playing = true;
        this.emit('lr-play', null);
        this.scheduleFrame();
        break;
      case 'pause':
        this.playing = false;
        this.frame.cancel();
        this.currentTimeState = this.readTime();
        this.emit('lr-pause', null);
        break;
      case 'ended':
        this.playing = false;
        this.frame.cancel();
        if (this.loop && this.selectionEnforced) {
          this.currentTime = this.trimRange.start;
          void this.playActiveMedia().catch(() => undefined);
        }
        this.emitTimeChange(true);
        break;
      case 'timeupdate':
        this.currentTimeState = this.readTime();
        this.enforceSelection();
        this.emitTimeChange(false);
        break;
      case 'seeked':
        this.currentTimeState = this.readTime();
        break;
      case 'error':
        if (this.mediaError) break;
        this.mediaError = true;
        this.playing = false;
        this.frame.cancel();
        this.emit('lr-render-error', {
          error: this.activeMedia?.error ?? new Error('The media failed to load.'),
          source: 'media',
        });
        break;
      default:
        break;
    }
  }

  /** Stops (or loops) playback at the selection end. Runs per frame and on every time update, so a
   *  background tab whose frames are throttled still stops at the end. */
  private enforceSelection(): void {
    if (!this.selectionEnforced || this.paused) return;
    const { start, end } = this.trimRange;
    if (this.readTime() < end) return;
    if (this.loop) {
      this.writeTime(start);
    } else {
      this.pauseActiveMedia();
      this.writeTime(end);
    }
    this.currentTimeState = this.readTime();
    this.emitTimeChange(true);
  }

  private scheduleFrame(): void {
    if (this.reducedMotion || !this.playing || this.frame.pending) return;
    this.frame.schedule(() => {
      if (!this.playing) return;
      this.currentTimeState = this.readTime();
      this.enforceSelection();
      this.emitTimeChange(false);
      this.scheduleFrame();
    });
  }

  private emitTimeChange(force: boolean): void {
    const now = Date.now();
    const time = this.readTime();
    this.currentTimeState = time;
    if (!force && (now - this.lastTimeChangeAt < TIME_CHANGE_THROTTLE_MS || time === this.lastEmittedTime)) return;
    this.lastTimeChangeAt = now;
    this.lastEmittedTime = time;
    this.emit('lr-time-change', { currentTime: time });
  }

  // ---- trim ------------------------------------------------------------------------------------

  /** Writes one handle, snapped to the step and kept a step away from the other. A range already
   *  narrower than one step never pushes a handle backwards: it can only widen. The other handle's
   *  raw value is rewritten to the effective one it shows, so an inverted or out-of-range pair
   *  cannot make it jump when this handle moves. */
  private setTrim(handle: TrimHandle, seconds: number): boolean {
    const duration = this.duration;
    if (!(duration > 0)) return false;
    const step = this.trimStepSeconds;
    const gap = Math.min(step, duration);
    const { start, end } = this.trimRange;
    let next = clampSteppedValue(seconds, 0, duration, step);
    next = handle === 'start'
      ? Math.min(next, Math.max(0, end - gap, start))
      : Math.max(next, Math.min(duration, start + gap, end));
    next = Math.round(next * 1e6) / 1e6;
    // Snapping and the minimum gap never move a handle against (or without) the requested direction.
    const current = handle === 'start' ? start : end;
    if (next !== current && (seconds - current) * (next - current) <= 0) return false;
    if (handle === 'start') {
      if (next === start) return false;
      this.trimStart = next;
      if (this.trimEnd != null && this.trimEnd !== end) this.trimEnd = end;
    } else {
      if (next === end) return false;
      this.trimEnd = next;
      if (this.trimStart !== start) this.trimStart = start;
    }
    return true;
  }

  private emitTrim(type: 'lr-trim-input' | 'lr-trim-change'): void {
    this.emit(type, this.trimRange);
  }

  private onTrimKeyDown(handle: TrimHandle, event: KeyboardEvent): void {
    if (this.disabled || shouldIgnoreNavigationKey(event) || !(this.duration > 0)) return;
    // The time axis is physical: rangeKeyAction() without the RTL swap keeps ArrowRight later.
    const action = rangeKeyAction(event.key, false);
    if (action === undefined) return;
    event.preventDefault();
    const duration = this.duration;
    const gap = Math.min(this.trimStepSeconds, duration);
    const { start, end } = this.trimRange;
    let target: number;
    if (action === 'min') target = handle === 'start' ? 0 : Math.min(start + gap, end);
    else if (action === 'max') target = handle === 'start' ? Math.max(end - gap, start) : duration;
    else target = (handle === 'start' ? start : end) + action * this.trimStepSeconds;
    if (this.setTrim(handle, target)) {
      this.trimKeyboardChanged = true;
      this.emitTrim('lr-trim-input');
    }
  }

  private onTrimKeyUp = (event: KeyboardEvent): void => {
    if (rangeKeyAction(event.key, false) !== undefined) this.finishTrimKeyboard();
  };

  private onTrimBlur = (): void => {
    this.finishTrimKeyboard();
  };

  private finishTrimKeyboard(): void {
    if (!this.trimKeyboardChanged) return;
    this.trimKeyboardChanged = false;
    this.emitTrim('lr-trim-change');
  }

  // ---- pointer ---------------------------------------------------------------------------------

  /** Every drag this starts records its track box, so `rect` is always set on its state. */
  private beginDrag(target: DragTarget, event: PointerEvent): RangeDragState<DragTarget> | undefined {
    const track = this.trackEl;
    if (event.button !== 0 || !track || (target === 'seek' ? !this.canSeek : this.disabled || !(this.duration > 0))) return undefined;
    return this.drags.begin(event, {
      handle: target,
      changed: false,
      captureTarget: event.currentTarget as HTMLElement,
      rect: track.getBoundingClientRect(),
      rtl: false,
    });
  }

  private onSeekPointerDown = (event: PointerEvent): void => {
    const drag = this.beginDrag('seek', event);
    if (!drag) return;
    if (this.requestSeek(rangePointerRatio(event.clientX, 0, drag.rect!, false) * this.duration, true)) {
      drag.changed = true;
    }
    (event.currentTarget as HTMLElement).focus();
  };

  private onTrimPointerDown(handle: TrimHandle, event: PointerEvent): void {
    // One handle at a time: a second pointer would overwrite the range a cancel restores.
    if (this.dragOrigin) return;
    const drag = this.beginDrag(handle, event);
    if (!drag) return;
    this.dragOrigin = { start: this.trimStart, end: this.trimEnd };
    const rect = drag.rect!;
    this.dragOffset = event.clientX - (rect.left + (this.trimRange[handle] / this.duration) * rect.width);
  }

  // The drag controller reports only pointers beginDrag() started.
  private onDragMove(event: PointerEvent): void {
    const drag = this.drags.active.get(event.pointerId)!;
    if (this.disabled) {
      this.abortGestures();
      return;
    }
    const x = event.clientX - (drag.handle === 'seek' ? 0 : this.dragOffset);
    const seconds = rangePointerRatio(x, 0, drag.rect!, false) * this.duration;
    if (drag.handle === 'seek') {
      if (this.requestSeek(seconds, false)) drag.changed = true;
      return;
    }
    if (this.setTrim(drag.handle, seconds)) {
      drag.changed = true;
      this.emitTrim('lr-trim-input');
    }
  }

  private onDragEnd(event: PointerEvent): void {
    const drag = this.drags.end(event.pointerId)!;
    if (drag.handle === 'seek') {
      if (drag.changed) this.emitTimeChange(true);
      return;
    }
    const origin = this.dragOrigin;
    this.dragOrigin = undefined;
    if (event.type === 'pointerup') {
      if (drag.changed) this.emitTrim('lr-trim-change');
      return;
    }
    // An interrupted drag puts the range back where it began.
    if (drag.changed && origin) {
      this.trimStart = origin.start;
      this.trimEnd = origin.end;
      this.emitTrim('lr-trim-input');
    }
  }

  /** Retires input, restoring a trim preview only while its original clip still owns the range. */
  private abortGestures(reason: 'cancel' | 'source-change' | 'trim-off' = 'cancel'): void {
    this.trimKeyboardChanged = false;
    if (reason !== 'source-change' && this.dragOrigin) {
      this.trimStart = this.dragOrigin.start;
      this.trimEnd = this.dragOrigin.end;
    }
    this.dragOrigin = undefined;
    if (reason === 'trim-off') {
      // Removing the handles leaves the independent seek slider available.
      for (const [pointerId, drag] of this.drags.active) {
        if (drag.handle !== 'seek') this.drags.end(pointerId);
      }
    } else this.drags.abort();
  }

  private onSeekKeyDown = (event: KeyboardEvent): void => {
    if (this.disabled || shouldIgnoreNavigationKey(event)) return;
    if (event.key === ' ') {
      event.preventDefault();
      if (!isRepeatedActivationKey(event) && this.canPlay) this.toggle();
      return;
    }
    if (!this.canSeek) return;
    const duration = this.duration;
    const step = Math.min(5, Math.max(0.1, duration / 20));
    const page = Math.max(step, duration / 10);
    const now = this.currentTime;
    let target: number;
    switch (event.key) {
      // policy-allow(rtl-arrow-keys): the time axis is pinned left-to-right like native media
      // controls (direction: ltr on [part='track']), so arrows follow the physical strip.
      case 'ArrowRight':
      case 'ArrowUp':
        target = now + step;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        target = now - step;
        break;
      case 'PageUp':
        target = now + page;
        break;
      case 'PageDown':
        target = now - page;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = duration;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.seek(target);
  };

  // ---- painting --------------------------------------------------------------------------------

  /** Paints both waveform canvases. Only data, size, theme and pixel-ratio changes repaint; the
   *  played portion is a clip of the second canvas, so playback never repaints. */
  private paint(force = false): void {
    const peaks = this.waveformPeaks;
    const base = this.waveformCanvas;
    const played = this.playedCanvas;
    if (!peaks.length || !base || !played) {
      this.paintedPeaks = peaks;
      this.paintDirty = false;
      return;
    }
    const view = this.ownerDocument.defaultView;
    if (!this.isConnected || !view || !this.visibility.visible) {
      this.paintDirty = true;
      return;
    }
    const width = positive(base.clientWidth);
    const height = positive(base.clientHeight);
    const dpr = positive(view.devicePixelRatio);
    const size = `${width}x${height}@${dpr}`;
    if (!force && !this.paintDirty && this.paintedPeaks === peaks && this.paintedSize === size) return;
    this.paintDirty = false;
    this.paintedPeaks = peaks;
    this.paintedSize = size;
    const allocation = resolveBoundedCanvasAllocation({
      cssWidth: width,
      cssHeight: height,
      desiredScale: dpr,
      maxDimension: MAX_CANVAS_DIMENSION,
      maxPixels: MAX_CANVAS_PIXELS,
    });
    const fallback = view.getComputedStyle(this).color || DEFAULT_CANVAS_COLOR;
    const colors = [
      resolveCanvasColor(this, 'var(--lr-audio-waveform-wave-color, var(--lr-color-text-quiet))', fallback),
      resolveCanvasColor(this, 'var(--lr-audio-waveform-played-color, var(--lr-color-brand))', fallback),
    ];
    const bars = reduceWaveformPeaks(peaks, allocation.pixelWidth);
    [base, played].forEach((canvas, index) => {
      canvas.width = allocation.pixelWidth;
      canvas.height = allocation.pixelHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = colors[index]!;
      paintWaveformBars(ctx, bars, width, height, allocation.scaleX);
    });
  }

  // ---- rendering -------------------------------------------------------------------------------

  /** The visible position text. A clip whose keyboard step is under a second shows tenths, so every
   *  step changes both the text and what a screen reader says. */
  private positionText(current: number): string {
    const duration = this.duration;
    const digits = duration > 0 && duration < 20 ? 1 : 0;
    const format = (seconds: number): string => formatMediaTimePrecise(seconds, this.effectiveLocale, digits);
    return this.localize('avPlayerPosition', undefined, { current: format(current), duration: format(duration) });
  }

  private formatTrimTime(seconds: number): string {
    return formatMediaTimePrecise(seconds, this.effectiveLocale, mediaTimeFractionDigits(this.trimStepSeconds));
  }

  private renderHandle(handle: TrimHandle, range: LyraAudioWaveformRange): TemplateResult {
    const duration = this.duration;
    const gap = Math.min(this.trimStepSeconds, duration);
    const value = handle === 'start' ? range.start : range.end;
    // A range narrower than one step keeps each handle's value inside its own bounds.
    const min = handle === 'start' ? 0 : Math.min(duration, range.start + gap, value);
    const max = handle === 'start' ? Math.max(0, range.end - gap, value) : duration;
    const interactive = !this.disabled;
    const label = this.localize(handle === 'start' ? 'audioWaveformTrimStart' : 'audioWaveformTrimEnd');
    const ratio = value / duration;
    const onPointerDown = (event: PointerEvent): void => this.onTrimPointerDown(handle, event);
    const onKeyDown = (event: KeyboardEvent): void => this.onTrimKeyDown(handle, event);
    // Literal part names, one template per handle, so the static part inventory can see both.
    return handle === 'start'
      ? html`<div
          part="trim-start"
          ?data-front=${ratio > 0.5}
          role="slider"
          tabindex=${interactive ? '0' : '-1'}
          aria-label=${label}
          aria-disabled=${interactive ? 'false' : 'true'}
          aria-valuemin=${timeAttribute(min)}
          aria-valuemax=${timeAttribute(max)}
          aria-valuenow=${timeAttribute(value)}
          aria-valuetext=${this.formatTrimTime(value)}
          style=${styleMap({ '--_lr-audio-waveform-handle-ratio': String(ratio) })}
          @pointerdown=${onPointerDown}
          @keydown=${onKeyDown}
          @keyup=${this.onTrimKeyUp}
          @blur=${this.onTrimBlur}
        ></div>`
      : html`<div
          part="trim-end"
          role="slider"
          tabindex=${interactive ? '0' : '-1'}
          aria-label=${label}
          aria-disabled=${interactive ? 'false' : 'true'}
          aria-valuemin=${timeAttribute(min)}
          aria-valuemax=${timeAttribute(max)}
          aria-valuenow=${timeAttribute(value)}
          aria-valuetext=${this.formatTrimTime(value)}
          style=${styleMap({ '--_lr-audio-waveform-handle-ratio': String(ratio) })}
          @pointerdown=${onPointerDown}
          @keydown=${onKeyDown}
          @keyup=${this.onTrimKeyUp}
          @blur=${this.onTrimBlur}
        ></div>`;
  }

  private renderTrack(): TemplateResult {
    const duration = this.duration;
    const peaks = this.waveformPeaks;
    const progress = duration > 0 ? finiteRange((this.currentTimeState / duration) * 100, 0, 0, 100) : 0;
    const range = this.trimRange;
    const trimShown = this.trimShown;
    const interactive = this.canSeek;
    const rawNow = this.playing ? Math.floor(this.currentTimeState) : this.currentTimeState;
    const nowValue = duration > 0 ? finiteRange(rawNow, 0, 0, duration) : 0;
    return html`<div part="track" style=${styleMap({ '--_lr-audio-waveform-progress': `${progress}%` })}>
      ${peaks.length
        ? html`<canvas part="waveform" aria-hidden="true"></canvas><canvas part="waveform-played" aria-hidden="true"></canvas>`
        : html`<div part="rail" aria-hidden="true"><div part="rail-played"></div></div>`}
      ${trimShown
        ? html`<div
            part="selection"
            aria-hidden="true"
            style=${styleMap({
              '--_lr-audio-waveform-selection-start': `${(range.start / duration) * 100}%`,
              '--_lr-audio-waveform-selection-size': `${((range.end - range.start) / duration) * 100}%`,
            })}
          ></div>`
        : nothing}
      ${duration > 0 ? html`<div part="playhead" aria-hidden="true"></div>` : nothing}
      <div
        part="seek"
        role="slider"
        tabindex=${interactive ? '0' : '-1'}
        aria-label=${this.localize('avPlayerTimeline')}
        aria-disabled=${interactive ? 'false' : 'true'}
        aria-valuemin="0"
        aria-valuemax=${timeAttribute(duration)}
        aria-valuenow=${timeAttribute(nowValue)}
        aria-valuetext=${this.positionText(nowValue)}
        @pointerdown=${this.onSeekPointerDown}
        @keydown=${this.onSeekKeyDown}
      ></div>
      ${trimShown ? html`${this.renderHandle('start', range)}${this.renderHandle('end', range)}` : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    const explicit = hostAriaLabel(this);
    const groupName = explicit ?? (this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('audioWaveformLabel'));
    const range = this.trimRange;
    const status = this.waveformStatus;
    const preload = PRELOAD.normalize(this.preload);
    return html`<div part="base" role="group" aria-label=${groupName}>
      ${this.externalMedia === null && this.mediaUrl !== null
        ? keyed(this.mediaUrl, html`<audio
            src=${this.mediaUrl}
            preload=${preload}
            .muted=${booleanProperty(this.muted)}
            .loop=${booleanProperty(this.loop && !this.selectionEnforced)}
            ${ref(this.mediaRef)}
          ></audio>`)
        : nothing}
      ${this.renderTrack()}
      ${this.withoutControls
        ? nothing
        : html`<div part="controls">
            <button
              part="play-button"
              type="button"
              ?disabled=${!this.canPlay}
              aria-label=${this.localize(this.playing ? 'pause' : 'play')}
              @click=${this.onPlayClick}
            >${this.playing ? pauseIcon() : playIcon()}</button>
            <span part="time">${bdi(this.positionText(this.currentTimeState))}</span>
            ${this.trimShown
              ? html`<span part="selection-text">${this.localize('audioWaveformSelection', undefined, {
                  start: this.formatTrimTime(range.start),
                  end: this.formatTrimTime(range.end),
                })}</span>`
              : nothing}
          </div>`}
      ${this.isEmpty ? html`<p part="empty">${this.localize('audioWaveformEmpty')}</p>` : nothing}
      ${this.mediaFailed ? html`<p part="error">${this.localize('avPlayerFailedToLoad')}</p>` : nothing}
      ${status !== 'none' && !this.mediaFailed
        ? html`<p part="waveform-status">${this.localize(status === 'loading' ? 'loading' : 'audioWaveformUnavailable')}</p>`
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-audio-waveform': LyraAudioWaveform;
  }
}
