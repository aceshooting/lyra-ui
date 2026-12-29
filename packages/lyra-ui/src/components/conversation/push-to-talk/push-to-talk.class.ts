export type {} from '../../utility/live-region/live-region.class.js';
import { tag } from '../../../internal/prefix.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { shouldIgnoreNavigationKey, isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { html, nothing, svg, type PropertyValues, type TemplateResult, type SVGTemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { iconFrame } from '../../../internal/icons.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { finiteDuration, MAX_TIMEOUT_MS } from '../../../internal/numbers.js';
import { formatMediaTime } from '../../../internal/media-time.js';
import { styles } from './push-to-talk.styles.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { OwnedFrame, OwnedInterval, OwnedTimeout } from '../../../internal/owned-timer.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_pushToTalkCancelled, LYRA_DEFAULT_pushToTalkDenied, LYRA_DEFAULT_pushToTalkError, LYRA_DEFAULT_pushToTalkHold, LYRA_DEFAULT_pushToTalkRequesting, LYRA_DEFAULT_pushToTalkStart, LYRA_DEFAULT_pushToTalkStarted, LYRA_DEFAULT_pushToTalkStop, LYRA_DEFAULT_pushToTalkStopped, LYRA_DEFAULT_pushToTalkUnsupported } from '../../../internal/default-strings/conversation.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type PushToTalkMode = 'hold' | 'toggle';
export type PushToTalkState = 'idle' | 'requesting' | 'denied' | 'recording' | 'error';
export type PushToTalkAudioConstraints = Omit<MediaTrackConstraints, 'deviceId'> & {
  readonly deviceId?: never;
};

const PUSH_TO_TALK_MODE = literalSetConverter<PushToTalkMode>(['hold', 'toggle'], 'hold');

const CANDIDATE_MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

type PushToTalkWindow = Window & {
  MediaRecorder: typeof MediaRecorder;
  Blob: typeof Blob;
  Uint8Array: Uint8ArrayConstructor;
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

/** A document/realm ownership snapshot. Browser media objects, timers, and promise continuations
 * cannot safely cross an adoption boundary, so window identity alone is not sufficient. */
interface CaptureOwner {
  readonly document: Document;
  readonly window: PushToTalkWindow;
  generation: number;
}

/** The current user or programmatic request to capture. A hold intent is live only while its
 * matching pointer/key is still held; a later hold may adopt a same-owner permission request. */
interface CaptureIntent {
  readonly id: number;
  readonly owner: CaptureOwner;
  readonly kind: 'hold' | 'programmatic';
  readonly source?: 'pointer' | 'keyboard';
  readonly pointerId?: number;
  readonly key?: string;
}

/** An in-flight permission prompt. It has its own owner and never receives authority merely
 * because a newer intent happens to exist on the component. */
interface PendingCaptureRequest {
  readonly id: number;
  readonly owner: CaptureOwner;
  intent: CaptureIntent;
  completion?: Promise<boolean>;
  invalidated: boolean;
  notifyCancellation: boolean;
  retiredAtIntentId?: number;
  retiredAtGeneration?: number;
  cancellationNotified: boolean;
}

/** A recorder session after a permission request has been admitted. Runtime fields stay on the
 * element for the public/test-facing lifecycle, while this identity prevents stale callbacks from
 * clearing a newer session. */
interface ActiveCapture {
  readonly id: number;
  readonly owner: CaptureOwner;
  readonly intent: CaptureIntent;
  notifyCancellation: boolean;
}

function isPushToTalkSupported(owner: Window | null): owner is PushToTalkWindow {
  const runtime = owner as PushToTalkWindow | null;
  return !!runtime?.MediaRecorder && typeof runtime.navigator.mediaDevices?.getUserMedia === 'function';
}

// One-off local glyphs, matching lr-attachment-trigger's convention of keeping single-use icons
// local to the component that uses them rather than adding them to the shared internal/icons.ts
// module, which is reserved for icons reused across several components.
function micIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3Z"></path>
    <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
    <line x1="12" y1="19" x2="12" y2="23"></line>
    <line x1="8" y1="23" x2="16" y2="23"></line>
  `);
}
function pulseGlyph(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="6"></circle>`);
}

export interface LyraPushToTalkEventMap {
  'lr-record-start': CustomEvent<{ stream: MediaStream }>;
  'lr-record-chunk': CustomEvent<{ blob: Blob }>;
  'lr-record-stop': CustomEvent<{ blob: Blob; durationMs: number }>;
  'lr-record-cancel': CustomEvent<null>;
  'lr-record-error': CustomEvent<{ error: DOMException | Error }>;
  'lr-level': CustomEvent<{ level: number }>;
  'lr-record-state-change': CustomEvent<{ state: PushToTalkState }>;
}

/**
 * `<lr-push-to-talk>` — a mic capture button owning the full `getUserMedia` + `MediaRecorder`
 * lifecycle: permission request, recording, optional chunked streaming, teardown. The one place in
 * this library that touches the microphone — no SDK, no LiveKit/ElevenLabs import, native browser
 * APIs only.
 *
 * `mode="hold"` (the default) is a press-and-hold gesture: pointerdown/Enter-or-Space-keydown starts,
 * pointerup/keyup/blur stops. `mode="toggle"` is click-to-start/click-to-stop; its label names the
 * next action. Escape cancels the in-progress take in either mode (discarding it — `lr-record-cancel`,
 * never `lr-record-stop`); an idle Escape is left to enclosing overlays. `state` is a read-only
 * lifecycle reflected to the `data-state` attribute (not
 * `state`, avoiding any ambiguity with a native form-control `state`): `'idle' | 'requesting' |
 * 'denied' | 'recording' | 'error'`. A host-level `aria-label` (set on `<lr-push-to-talk>` itself)
 * overrides the computed trigger label by attribute presence, including an explicit empty value.
 *
 * @customElement lr-push-to-talk
 * @slot microphone-icon - Replaces the default mic glyph. Decorative: assigned content is inert
 *   and hidden from accessibility APIs because it is rendered inside the named trigger button.
 * @slot recording-icon - Replaces the default recording-state pulse glyph. Decorative and inert.
 * @event lr-record-start - Capture began. `detail: { stream: MediaStream }` — the same object the
 *   `stream` getter then returns for the duration of the take.
 * @event lr-record-chunk - A `timeslice-ms` slice was produced (fires with `stream-only` or `timeslice-ms > 0`,
 *   in order). `detail: { blob: Blob }` — a container fragment, decodable only once concatenated from
 *   the first chunk of the take.
 * @event lr-record-stop - The take finished normally. `detail: { blob: Blob; durationMs: number }`
 *   — `durationMs` excludes the `requesting` phase.
 * @event lr-record-cancel - The take was discarded via `cancel()`/Escape — no detail, and
 *   `lr-record-stop` never fires for this take.
 * @event lr-record-error - A permission request, recorder construction/start, or active recorder
 *   failed. `detail: { error: DOMException | Error }` — `NotAllowedError` transitions `state` to
 *   `'denied'`, anything else to `'error'`.
 * @event lr-level - `detail: { level: number }` (0-1 RMS amplitude), opt-in via `level-events`,
 *   rAF-throttled, only while `state === 'recording'`.
 * @event lr-record-state-change - `detail: { state: PushToTalkState }` — fires on every recording
 *   lifecycle transition.
 * @csspart trigger - The capture button.
 * @csspart icon - Wrapper around the `microphone-icon` slot and default mic glyph.
 * @csspart pulse - Wrapper around the `recording-icon` slot / default pulse glyph, rendered only
 *   while recording.
 * @csspart timer - The localized `M:SS` elapsed-time readout, rendered only while recording and
 *   `without-timer` is unset.
 * @csspart status - Visible status text for the `requesting`/`denied`/`error`/unsupported states.
 * @cssprop [--lr-push-to-talk-trigger-hover-bg=var(--lr-color-brand-quiet)] - Hovered trigger background.
 * @cssprop --lr-push-to-talk-trigger-active-bg - Pressed trigger background. Defaults to a mix from the hover fill.
 * @cssprop [--lr-push-to-talk-size=var(--lr-size-3rem)] - Preferred inline and block size of the
 *   circular `trigger` button; `--lr-icon-button-size` remains its minimum hit-area floor.
 * @cssprop [--lr-push-to-talk-recording-color=var(--lr-color-danger)] - Established aggregate
 *   fallback for the recording trigger border, trigger foreground, and pulse border. The three
 *   more-specific recording properties below win independently when set.
 * @cssprop [--lr-push-to-talk-trigger-recording-border-color=var(--lr-push-to-talk-recording-color, var(--lr-color-danger))] - Trigger border color while recording.
 * @cssprop [--lr-push-to-talk-trigger-recording-color=var(--lr-push-to-talk-recording-color, var(--lr-color-danger))] - Trigger foreground, including the default mic glyph, while recording.
 * @cssprop [--lr-push-to-talk-pulse-recording-border-color=var(--lr-push-to-talk-recording-color, var(--lr-color-danger))] - Recording pulse-ring border color.
 * @status stable
 * @since 4.0.0
 */
export class LyraPushToTalk extends LyraElement<LyraPushToTalkEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    pushToTalkCancelled: LYRA_DEFAULT_pushToTalkCancelled,
    pushToTalkDenied: LYRA_DEFAULT_pushToTalkDenied,
    pushToTalkError: LYRA_DEFAULT_pushToTalkError,
    pushToTalkHold: LYRA_DEFAULT_pushToTalkHold,
    pushToTalkRequesting: LYRA_DEFAULT_pushToTalkRequesting,
    pushToTalkStart: LYRA_DEFAULT_pushToTalkStart,
    pushToTalkStarted: LYRA_DEFAULT_pushToTalkStarted,
    pushToTalkStop: LYRA_DEFAULT_pushToTalkStop,
    pushToTalkStopped: LYRA_DEFAULT_pushToTalkStopped,
    pushToTalkUnsupported: LYRA_DEFAULT_pushToTalkUnsupported,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Interaction model: `hold` records while pressed, `toggle` starts and stops on successive presses; unrecognized values fall back to `hold`. Reflects to the `mode` attribute. */
  @property({ reflect: true, converter: PUSH_TO_TALK_MODE })
  mode: PushToTalkMode = 'hold';
  /** `> 0` requests periodic `lr-record-chunk` slices from `MediaRecorder` every this-many
   *  milliseconds; `0` requests one slice at stop, or one-second slices in stream-only mode. Clamped to
   *  `[1, MAX_TIMEOUT_MS]` at the point it's handed to `MediaRecorder.start()` -- see `start()` --
   *  so a non-finite/oversized value can't reach that native API unsanitized. */
  @property({ converter: blankNumberConverter(0), attribute: 'timeslice-ms' }) timesliceMs = 0;
  /** Emit chunks without retaining a final recording. The stop event carries an empty Blob.
   * A stream-only take requests one-second chunks unless timeslice-ms specifies a positive interval. */
  @property({ type: Boolean, attribute: 'stream-only' }) streamOnly = false;
  /** Recording MIME type passed to `MediaRecorder`; empty picks the first supported of WebM/Opus, WebM or MP4. */
  @property({ attribute: 'mime-type', converter: declaredDefaultConverter('') }) mimeType = '';
  /** Input device id requested exactly from `getUserMedia`; empty uses the browser's default microphone. */
  @property({ attribute: 'device-id', converter: declaredDefaultConverter('') }) deviceId = '';
  /** Additional audio constraints (`echoCancellation`, …). `deviceId` has one authority: the
   *  top-level `deviceId` property. */
  @property({ attribute: false }) audioConstraints?: PushToTalkAudioConstraints;
  /** Enables `lr-level` sampling. Changes take effect immediately during an active recording.
   *  If audio analysis cannot initialize, recording continues without level events. */
  @property({ type: Boolean, attribute: 'level-events' }) levelEvents = false;
  /** `> 0` auto-stops the take at this many milliseconds (a stuck-key guard); `0` (the default)
   *  never auto-stops. Clamped to `[1, MAX_TIMEOUT_MS]` at the point it's handed to `setTimeout()`
   *  -- see `start()` -- the browser timer ceiling, matching
   *  `lr-sequence-playback`'s `interval-ms`
   *  handling of its own duration-like property. Changes during recording reschedule the deadline
   *  relative to the original recording start; setting `0` cancels it. */
  @property({ converter: blankNumberConverter(0), attribute: 'max-duration-ms' }) maxDurationMs = 0;
  /** Hides the elapsed timer and stops sampling it. Changes take effect immediately while
   *  recording. */
  @property({ type: Boolean, attribute: 'without-timer' }) withoutTimer = false;
  /** Hides the visible status line below the trigger (`requesting`/`denied`/`error`/unsupported);
   *  screen-reader announcements through the internal live region continue unchanged. */
  @property({ type: Boolean, attribute: 'without-status' }) withoutStatus = false;

  /** Disables capture, cancelling a take in progress and blocking new ones. Reflects to the `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  @state() private elapsedMs = 0;
  /** The server-safe first-render answer is unsupported. A browser-only mount seeds its owner
   *  realm before rendering; hydration keeps the server answer for one update, then corrects it. */
  @state() private captureSupported = false;

  private _state: PushToTalkState = 'idle';
  /** Read-only recording lifecycle, reflected to the `data-state` attribute. Drive it via
   *  `start()`/`stop()`/`cancel()`, never by assignment. */
  get state(): PushToTalkState {
    return this._state;
  }

  private _stream: MediaStream | null = null;
  /** The active `MediaStream` — the same object `lr-record-start` carries. `null` outside an
   *  active take. */
  get stream(): MediaStream | null {
    return this._stream;
  }

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  @query('[part="trigger"]') private trigger?: HTMLButtonElement;
  private readonly hostDescription = new HostDescriptionController(this, () => this.trigger ?? null);

  private recorder?: MediaRecorder;
  private chunks: Blob[] = [];
  private recordingStartedAt = 0;
  /** Window that granted the active capture. Native objects and scheduled work for a take stay
   *  bound to this realm even if the custom element is adopted before the recorder stops. */
  private captureWindow?: PushToTalkWindow;
  private activeCapture?: ActiveCapture;
  private pendingRequest?: PendingCaptureRequest;
  private captureIntent?: CaptureIntent;
  private queuedIntent?: CaptureIntent;
  private lifecycleGeneration = 0;
  private captureSequence = 0;
  private intentSequence = 0;
  private cancelRequested = false;
  private recorderStopRequested = false;
  private recorderFailed = false;
  private holdGesture?: CaptureIntent;
  private heldKeyboardKey?: string;
  private endPointerHold?: () => void;
  private readonly tickTimer = new OwnedInterval(this);
  private readonly maxDurationTimer = new OwnedTimeout(this);
  private audioCtx?: AudioContext;
  private analyser?: AnalyserNode;
  private levelData?: Uint8Array<ArrayBuffer>;
  private readonly levelFrame = new OwnedFrame(this);
  /** Pending for the rest of the task in which a hold gesture's keyup released the trigger. */
  private readonly keyboardClickSuppression = new OwnedTimeout(this);

  /** Lit's server DOM intentionally gives custom elements no browser-owned document. */
  private get ownerWindow(): Window | null {
    return (this.ownerDocument as Document | undefined)?.defaultView ?? null;
  }

  private get captureOwner(): CaptureOwner | undefined {
    const owner = this.ownerWindow;
    if (!isPushToTalkSupported(owner)) return undefined;
    return {
      document: this.ownerDocument,
      window: owner,
      generation: this.lifecycleGeneration,
    };
  }

  private ownsCurrentLifecycle(owner: CaptureOwner): boolean {
    return (
      this.isConnected &&
      this.isCurrentRealm(owner) &&
      this.lifecycleGeneration === owner.generation
    );
  }

  private isCurrentRealm(owner: CaptureOwner): boolean {
    return this.ownerDocument === owner.document && this.ownerWindow === owner.window;
  }

  private rebaseCurrentRealmOwner(owner: CaptureOwner): void {
    if (this.isCurrentRealm(owner)) owner.generation = this.lifecycleGeneration;
  }

  private createIntent(
    kind: CaptureIntent['kind'],
    details: Pick<CaptureIntent, 'source' | 'pointerId' | 'key'> = {}
  ): CaptureIntent | undefined {
    const owner = this.captureOwner;
    if (!owner) return undefined;
    const intent: CaptureIntent = {
      id: ++this.intentSequence,
      owner,
      kind,
      ...details,
    };
    this.captureIntent = intent;
    return intent;
  }

  private isLiveIntent(intent: CaptureIntent): boolean {
    return (
      this.captureIntent === intent &&
      !this.disabled &&
      this.ownsCurrentLifecycle(intent.owner) &&
      (intent.kind !== 'hold' || this.holdGesture === intent)
    );
  }

  private clearHoldGesture(): void {
    this.holdGesture = undefined;
    this.endPointerHold?.();
    this.endPointerHold = undefined;
  }

  private clearIntent(intent: CaptureIntent): void {
    if (this.captureIntent === intent) this.captureIntent = undefined;
    if (this.holdGesture === intent) this.clearHoldGesture();
    if (this.queuedIntent === intent) this.queuedIntent = undefined;
  }

  /** Makes a request incapable of mutating a later lifecycle. A native permission prompt cannot
   * be aborted, so its eventual stream is stopped in its own continuation rather than being
   * allowed to re-enter the component's current state. */
  private retirePendingRequest(request: PendingCaptureRequest, notifyCancellation: boolean): void {
    request.invalidated = true;
    request.notifyCancellation ||= notifyCancellation;
    request.retiredAtIntentId = this.intentSequence;
    request.retiredAtGeneration = this.lifecycleGeneration;
    if (this.pendingRequest === request) this.pendingRequest = undefined;
    this.clearIntent(request.intent);
    if (this._state === 'requesting' && !this.activeCapture) this.setState('idle');
  }

  /** Disconnect, adoption, and disablement revoke both the physical intent and request authority
   * before any release handler can turn an involuntary teardown into a normal `lr-record-stop`. */
  private invalidateLifecycle(notifyCancellation: boolean, retainCurrentRealmIntents = false): void {
    this.lifecycleGeneration += 1;
    if (this.captureIntent && retainCurrentRealmIntents && this.isCurrentRealm(this.captureIntent.owner)) {
      this.rebaseCurrentRealmOwner(this.captureIntent.owner);
    } else {
      this.captureIntent = undefined;
    }
    if (this.holdGesture && retainCurrentRealmIntents && this.isCurrentRealm(this.holdGesture.owner)) {
      this.rebaseCurrentRealmOwner(this.holdGesture.owner);
    } else {
      this.clearHoldGesture();
    }
    if (this.queuedIntent && retainCurrentRealmIntents && this.isCurrentRealm(this.queuedIntent.owner)) {
      this.rebaseCurrentRealmOwner(this.queuedIntent.owner);
    } else {
      this.queuedIntent = undefined;
    }
    const request = this.pendingRequest;
    if (request) {
      // A pending request never coexists with an active take, and every adoption or disconnect
      // that keeps current-realm intents is triggered by an active take of another realm, so a
      // pending request is always retired here.
      this.retirePendingRequest(request, notifyCancellation);
    }
    const active = this.activeCapture;
    if (active) {
      active.notifyCancellation &&= notifyCancellation;
      this.requestRecorderStop(true);
    }
  }

  private canAdoptRequest(request: PendingCaptureRequest, intent: CaptureIntent): boolean {
    return (
      this.pendingRequest === request &&
      !request.invalidated &&
      this._state === 'requesting' &&
      this.ownsCurrentLifecycle(request.owner) &&
      this.isLiveIntent(intent) &&
      request.owner.document === intent.owner.document &&
      request.owner.window === intent.owner.window &&
      request.owner.generation === intent.owner.generation
    );
  }

  private canStartRequest(request: PendingCaptureRequest): boolean {
    return this.canAdoptRequest(request, request.intent);
  }

  private notifyCancellation(): void {
    this.emit('lr-record-cancel', null);
    if (this.isConnected) this.announce(this.localize('pushToTalkCancelled'));
  }

  /** A physical B press can land after A has requested recorder stop but before `onstop` runs.
   * Queue only that still-held intent, so B cannot be lost or create a concurrent recorder. */
  private resumeQueuedIntent(): void {
    const intent = this.queuedIntent;
    this.queuedIntent = undefined;
    if (!intent || !this.isLiveIntent(intent)) return;
    if (intent.source === 'pointer' && !this.focusPressedTrigger()) {
      this.clearIntent(intent);
      return;
    }
    void this.startForIntent(intent);
  }

  private finishRetiredRequest(request: PendingCaptureRequest): void {
    if (
      request.notifyCancellation &&
      !request.cancellationNotified &&
      request.retiredAtIntentId === this.intentSequence &&
      request.retiredAtGeneration === this.lifecycleGeneration &&
      !this.pendingRequest &&
      !this.activeCapture &&
      !this.captureIntent
    ) {
      request.cancellationNotified = true;
      this.notifyCancellation();
    }
  }

  private finishUnusableRequest(request: PendingCaptureRequest): void {
    if (request.invalidated) {
      this.finishRetiredRequest(request);
      return;
    }
    if (this.pendingRequest === request) this.pendingRequest = undefined;
    this.clearIntent(request.intent);
    if (this._state === 'requesting' && !this.activeCapture) this.setState('idle');
    this.notifyCancellation();
  }

  private syncCaptureSupport(): void {
    this.captureSupported = isPushToTalkSupported(this.ownerWindow);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate('mode');
    if (!this.hasAttribute('data-state')) this.setAttribute('data-state', this._state);
  }

  override disconnectedCallback(): void {
    const previousOwner = this.activeCapture?.owner ?? this.pendingRequest?.owner;
    this.invalidateLifecycle(false, !!previousOwner && !this.isCurrentRealm(previousOwner));
    this.heldKeyboardKey = undefined;
    this.keyboardClickSuppression.cancel();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.invalidateLifecycle(false, true);
    this.heldKeyboardKey = undefined;
    this.keyboardClickSuppression.cancel();
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.syncCaptureSupport();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (this.hasUpdated) this.syncCaptureSupport();
    else this.seedFirstRenderState(() => this.syncCaptureSupport());
    if (changed.has('mode') && changed.get('mode') !== undefined && this.holdGesture) {
      this.releaseHoldGesture(true);
    }
    if (changed.has('disabled') && this.disabled) {
      this.heldKeyboardKey = undefined;
      this.keyboardClickSuppression.cancel();
      this.invalidateLifecycle(true);
    }
    const owner = this.captureWindow;
    if (this._state !== 'recording' || this.recorderStopRequested || !owner) return;
    if (changed.has('withoutTimer')) this.syncElapsedTimer(owner);
    if (changed.has('maxDurationMs')) this.syncMaxDurationTimer(owner);
    if (changed.has('levelEvents')) this.syncLevelMeter(owner);
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.trigger?.focus(options);
  }

  override blur(): void {
    this.trigger?.blur();
  }

  /** Programmatically starts/stops a take using the component's configured interaction mode. */
  override click(): void {
    if (this.disabled || !isPushToTalkSupported(this.ownerWindow) || deferClick(this)) return;
    if (this.mode === 'toggle') {
      this.trigger?.click();
    } else if (this._state === 'recording') {
      this.stop();
    } else {
      void this.start();
    }
  }

  private resolveMimeType(owner: PushToTalkWindow): string {
    if (this.mimeType) return this.mimeType;
    for (const candidate of CANDIDATE_MIME_TYPES) {
      if (owner.MediaRecorder.isTypeSupported?.(candidate)) return candidate;
    }
    return '';
  }

  private setState(next: PushToTalkState): void {
    if (this._state === next) return;
    const old = this._state;
    this._state = next;
    this.setAttribute('data-state', next);
    this.requestUpdate('state', old);
    this.emit('lr-record-state-change', { state: next });
  }

  private announce(text: string): void {
    const region = this.liveRegion;
    if (!region) return;
    region.mode = 'polite';
    region.announce(text, { force: true });
  }

  /** Begins a take. A public call creates a programmatic intent; a same-owner physical B press
   * can instead attach its live intent to A's one pending browser permission request. */
  async start(): Promise<boolean> {
    if (this.disabled || this._state === 'recording') return false;
    const intent = this.createIntent('programmatic');
    if (!intent) return false;
    return this.startForIntent(intent);
  }

  private startForIntent(intent: CaptureIntent): Promise<boolean> {
    const pending = this.pendingRequest;
    if (pending) {
      // A pending request is always owned by the current lifecycle (any teardown that would
      // change that retires it first) and a freshly created intent shares its owner, so the new
      // intent can always take it over.
      pending.intent = intent;
      return pending.completion ?? Promise.resolve(false);
    }
    if (this._state === 'recording') {
      if (
        intent.kind === 'hold' &&
        this.activeCapture &&
        this.recorderStopRequested &&
        this.isLiveIntent(intent)
      ) {
        this.queuedIntent = intent;
        return Promise.resolve(false);
      }
      this.clearIntent(intent);
      return Promise.resolve(false);
    }
    if (!this.isLiveIntent(intent)) {
      this.clearIntent(intent);
      return Promise.resolve(false);
    }

    const request: PendingCaptureRequest = {
      id: ++this.captureSequence,
      owner: intent.owner,
      intent,
      invalidated: false,
      notifyCancellation: false,
      cancellationNotified: false,
    };
    this.pendingRequest = request;
    this.setState('requesting');
    const completion = this.requestPermission(request);
    request.completion = completion;
    return completion;
  }

  private captureConstraints(): MediaStreamConstraints {
    const additionalConstraints = {
      ...(this.audioConstraints ?? {}),
    } as MediaTrackConstraints;
    delete additionalConstraints.deviceId;
    return {
      audio: {
        ...additionalConstraints,
        ...(this.deviceId ? { deviceId: { exact: this.deviceId } } : {}),
      },
    };
  }

  private async requestPermission(request: PendingCaptureRequest): Promise<boolean> {
    if (!this.canStartRequest(request)) {
      this.finishUnusableRequest(request);
      return false;
    }
    try {
      const stream = await request.owner.window.navigator.mediaDevices.getUserMedia(this.captureConstraints());
      if (!this.canStartRequest(request)) {
        for (const track of stream.getTracks()) track.stop();
        this.finishUnusableRequest(request);
        return false;
      }
      this.pendingRequest = undefined;
      return this.startRecorder(request, stream);
    } catch (error) {
      if (!this.canStartRequest(request)) {
        this.finishUnusableRequest(request);
        return false;
      }
      this.pendingRequest = undefined;
      this.clearIntent(request.intent);
      const denied =
        typeof error === 'object' && error !== null && 'name' in error && error.name === 'NotAllowedError';
      this.setState(denied ? 'denied' : 'error');
      this.emit('lr-record-error', { error: error as DOMException | Error });
      this.announce(this.localize(denied ? 'pushToTalkDenied' : 'pushToTalkError'));
      return false;
    }
  }

  private startRecorder(request: PendingCaptureRequest, stream: MediaStream): boolean {
    const owner = request.owner.window;
    const active: ActiveCapture = {
      id: request.id,
      owner: request.owner,
      intent: request.intent,
      notifyCancellation: true,
    };
    this.activeCapture = active;
    this.captureWindow = owner;
    this._stream = stream;
    this.cancelRequested = false;
    this.recorderStopRequested = false;
    this.recorderFailed = false;
    this.chunks = [];
    try {
      const mimeType = this.resolveMimeType(owner);
      const recorder = new owner.MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      this.recorder = recorder;
      const streamOnly = this.streamOnly;
      const interval = this.timesliceMs > 0 ? this.timesliceMs : streamOnly ? 1000 : 0;
      const timeslice = interval > 0 ? finiteDuration(interval, MAX_TIMEOUT_MS, 1, MAX_TIMEOUT_MS) : undefined;
      const emitChunksForTake = timeslice !== undefined;
      recorder.ondataavailable = (event: BlobEvent) => {
        if (this.recorder !== recorder || this.activeCapture !== active) return;
        // The recorder delivers its last audio after stop(), also when the take was discarded.
        if (this.cancelRequested || this.disabled) return;
        if (!event.data || event.data.size === 0) return;
        if (!streamOnly) this.chunks.push(event.data);
        if (emitChunksForTake) this.emit('lr-record-chunk', { blob: event.data });
      };
      recorder.onstop = () => this.finalizeStop(recorder, active);
      recorder.onerror = (event: Event) =>
        this.failRecorder(
          recorder,
          active,
          (event as Event & { error?: DOMException }).error ?? new Error('MediaRecorder failed')
        );
      // Both duration-like properties are clamped right here, at the point they reach a native
      // timer/API, rather than by normalizing the public property itself -- same convention as
      // lr-sequence-playback's scheduleTick() for interval-ms. `> 0` already excludes
      // NaN/negative (both fail that comparison), but not Infinity or an oversized finite value
      // that would otherwise overflow setTimeout's 32-bit delay or fail MediaRecorder.start().
      recorder.start(timeslice);
      this.recordingStartedAt = owner.performance.now();
      this.elapsedMs = 0;
      this.setState('recording');
      // Native recording began even if a state listener has already retired this take.
      if (
        this.activeCapture !== active ||
        !this.ownsCurrentLifecycle(active.owner) ||
        this.recorderStopRequested
      ) return true;
      this.emit('lr-record-start', { stream });
      // An lr-record-start listener may retire this take; then nothing further is armed.
      if (
        this.activeCapture !== active ||
        !this.ownsCurrentLifecycle(active.owner) ||
        this.recorderStopRequested
      ) return true;
      this.announce(this.localize('pushToTalkStarted'));
      this.syncLevelMeter(owner);
      this.syncMaxDurationTimer(owner, true);
      this.syncElapsedTimer(owner, true);
      return true;
    } catch (error) {
      if (this.activeCapture !== active) {
        for (const track of stream.getTracks()) track.stop();
        return false;
      }
      this.teardownStream(active);
      this.clearIntent(active.intent);
      this.setState('error');
      this.emit('lr-record-error', { error: error as DOMException | Error });
      this.announce(this.localize('pushToTalkError'));
      return false;
    }
  }

  /** Stops the active take, finalizing it via `lr-record-stop`. No-op unless `state === 'recording'`. */
  stop(): void {
    this.requestRecorderStop(false);
  }

  /** Discards the active or pending take: fires `lr-record-cancel`, never `lr-record-stop`. */
  cancel(): void {
    const pending = this.pendingRequest;
    if (pending && this._state === 'requesting') {
      this.retirePendingRequest(pending, true);
      return;
    }
    if (this._state !== 'recording') return;
    this.requestRecorderStop(true);
  }

  private requestRecorderStop(cancelled: boolean): void {
    const active = this.activeCapture;
    if (this._state !== 'recording' || !active) return;
    if (cancelled) this.cancelRequested = true;
    if (this.recorderStopRequested) return;
    this.recorderStopRequested = true;
    this.stopRuntimeLoops();
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') return;
    try {
      recorder.stop();
    } catch (error) {
      // A stop() that throws never delivers its stop event. Settle the take here so the tracks are
      // released and a lifecycle callback that requested the stop still reaches its super call.
      if (this.recorder !== recorder || this.activeCapture !== active || this.recorderFailed) return;
      if (this.cancelRequested) this.settleCancelledTake(active);
      else this.failRecorder(recorder, active, error as DOMException | Error);
    }
  }

  private finalizeStop(recorder: MediaRecorder, active: ActiveCapture): void {
    if (this.recorder !== recorder || this.activeCapture !== active || this.recorderFailed) return;
    if (this.cancelRequested) {
      this.settleCancelledTake(active);
      return;
    }
    const owner = active.owner.window;
    const durationMs = Math.round(owner.performance.now() - this.recordingStartedAt);
    const mimeType = recorder.mimeType || this.resolveMimeType(owner) || 'audio/webm';
    const blob = new owner.Blob(this.chunks, { type: mimeType });
    this.teardownStream(active);
    this.clearIntent(active.intent);
    this.setState('idle');
    this.emit('lr-record-stop', { blob, durationMs });
    this.announce(this.localize('pushToTalkStopped'));
    this.cancelRequested = false;
    this.resumeQueuedIntent();
  }

  /** Discards a take whose cancellation was requested; no recording is assembled. */
  private settleCancelledTake(active: ActiveCapture): void {
    this.teardownStream(active);
    this.clearIntent(active.intent);
    this.setState('idle');
    if (active.notifyCancellation) this.notifyCancellation();
    this.cancelRequested = false;
    this.resumeQueuedIntent();
  }

  private failRecorder(recorder: MediaRecorder, active: ActiveCapture, error: DOMException | Error): void {
    // Cancellation owns the terminal outcome. MediaRecorder may report an asynchronous error
    // between cancel() calling stop() and the corresponding stop event; allowing that callback to
    // clear the flag would turn the promised cancel event into a spurious recorder error.
    if (
      this.recorder !== recorder ||
      this.activeCapture !== active ||
      this.recorderFailed ||
      this.cancelRequested
    ) return;
    this.recorderFailed = true;
    this.cancelRequested = false;
    this.teardownStream(active);
    this.clearIntent(active.intent);
    this.setState('error');
    this.emit('lr-record-error', { error });
    this.announce(this.localize('pushToTalkError'));
    this.resumeQueuedIntent();
  }

  private teardownStream(active = this.activeCapture): void {
    if (!active || this.activeCapture !== active) return;
    for (const track of this._stream?.getTracks() ?? []) track.stop();
    this._stream = null;
    if (this.recorder) {
      this.recorder.ondataavailable = null;
      this.recorder.onstop = null;
      this.recorder.onerror = null;
    }
    this.recorder = undefined;
    this.recorderStopRequested = false;
    this.chunks = [];
    this.stopRuntimeLoops();
    this.captureWindow = undefined;
    this.activeCapture = undefined;
  }

  private stopRuntimeLoops(): void {
    this.tickTimer.cancel();
    this.maxDurationTimer.cancel();
    this.stopLevelMeter();
  }

  private syncElapsedTimer(owner: PushToTalkWindow, initial = false): void {
    this.tickTimer.cancel();
    const active = this.activeCapture;
    if (
      this.withoutTimer ||
      this._state !== 'recording' ||
      this.recorderStopRequested ||
      !active ||
      active.owner.window !== owner ||
      !this.ownsCurrentLifecycle(active.owner)
    ) {
      return;
    }
    if (!initial) this.elapsedMs = owner.performance.now() - this.recordingStartedAt;
    this.tickTimer.schedule(1000, () => {
      // Ending the take, requesting its stop or losing its lifecycle cancels this timer.
      this.elapsedMs = owner.performance.now() - this.recordingStartedAt;
    });
  }

  private syncMaxDurationTimer(owner: PushToTalkWindow, initial = false): void {
    this.maxDurationTimer.cancel();
    const active = this.activeCapture;
    if (
      !(this.maxDurationMs > 0) ||
      this._state !== 'recording' ||
      this.recorderStopRequested ||
      !active ||
      active.owner.window !== owner ||
      !this.ownsCurrentLifecycle(active.owner)
    ) {
      return;
    }
    const duration = finiteDuration(this.maxDurationMs, MAX_TIMEOUT_MS, 1, MAX_TIMEOUT_MS);
    const elapsed = initial ? 0 : Math.max(0, owner.performance.now() - this.recordingStartedAt);
    this.maxDurationTimer.schedule(Math.max(0, duration - elapsed), () => {
      this.stop();
    });
  }

  private syncLevelMeter(owner: PushToTalkWindow): void {
    const active = this.activeCapture;
    if (
      !this.levelEvents ||
      this._state !== 'recording' ||
      this.recorderStopRequested ||
      !active ||
      active.owner.window !== owner ||
      !this.ownsCurrentLifecycle(active.owner) ||
      !this._stream
    ) {
      this.stopLevelMeter();
      return;
    }
    if (!this.audioCtx) this.startLevelMeter(this._stream, owner);
  }

  private startLevelMeter(stream: MediaStream, owner: PushToTalkWindow): void {
    const AudioCtxCtor = owner.AudioContext ?? owner.webkitAudioContext;
    if (!AudioCtxCtor) return;
    try {
      const audioCtx = new AudioCtxCtor();
      this.audioCtx = audioCtx;
      void audioCtx.resume().catch(() => {});
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      this.analyser = analyser;
      analyser.fftSize = 256;
      source.connect(analyser);
      this.levelData = new owner.Uint8Array(analyser.frequencyBinCount);
      this.sampleLevel(owner);
    } catch {
      // Optional analysis must not interrupt capture or retain a partially initialized context.
      this.stopLevelMeter();
    }
  }

  private sampleLevel(owner: PushToTalkWindow): void {
    const active = this.activeCapture;
    if (
      !this.analyser ||
      !this.levelData ||
      this._state !== 'recording' ||
      this.recorderStopRequested ||
      !active ||
      active.owner.window !== owner ||
      !this.ownsCurrentLifecycle(active.owner)
    ) {
      return;
    }
    this.analyser.getByteTimeDomainData(this.levelData);
    let sumSquares = 0;
    for (const v of this.levelData) {
      const norm = (v - 128) / 128;
      sumSquares += norm * norm;
    }
    const rms = this.levelData.length > 0 ? Math.sqrt(sumSquares / this.levelData.length) : 0;
    this.emit('lr-level', { level: Math.min(1, rms) });
    if (
      !this.analyser ||
      this.activeCapture !== active ||
      this.recorderStopRequested ||
      !this.ownsCurrentLifecycle(active.owner)
    ) {
      return;
    }
    this.levelFrame.schedule(() => {
      if (this.activeCapture !== active || this.recorderStopRequested) return;
      if (!this.ownsCurrentLifecycle(active.owner)) return;
      this.sampleLevel(owner);
    });
  }

  private stopLevelMeter(): void {
    this.levelFrame.cancel();
    this.analyser = undefined;
    this.levelData = undefined;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = undefined;
    }
  }

  private formatElapsed(ms: number): string {
    return formatMediaTime(ms / 1000, this.effectiveLocale);
  }

  // -- Pointer (hold mode) ----------------------------------------------
  /** Moves focus to the trigger, which hears Escape. Returns false when a focus handler retired or
   * superseded the press, or moved the focus on. */
  private focusPressedTrigger(): boolean {
    const button = this.trigger;
    const { holdGesture, lifecycleGeneration, intentSequence } = this;
    button?.focus({ preventScroll: true });
    return !!button && button.isConnected && !button.disabled && this.shadowRoot?.activeElement === button &&
      !this.disabled && this.mode === 'hold' && this.holdGesture === holdGesture &&
      this.lifecycleGeneration === lifecycleGeneration && this.intentSequence === intentSequence;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'hold' || this.disabled || e.button !== 0 || this.holdGesture) return;
    e.preventDefault();
    // Preventing the compatibility mousedown also suppresses its focus transfer. A press that waits
    // for the recorder of the previous document takes the focus when it starts: until then it has to
    // outlive another move of the element, which would blur the trigger and end the hold.
    if ((!this.activeCapture || this.isCurrentRealm(this.activeCapture.owner)) && !this.focusPressedTrigger()) return;
    const button = e.currentTarget as HTMLButtonElement;
    const intent = this.createIntent('hold', {
      source: 'pointer',
      pointerId: e.pointerId,
    });
    if (!intent) return;
    const id = e.pointerId;
    const captured = capturePointer(button, id);
    const unbind = captured ? undefined : listenUntilPointerEnd(this.ownerDocument, this.onPointerUp, { capture: true });
    this.endPointerHold = () => {
      unbind?.();
      releasePointer(button, id);
    };
    this.holdGesture = intent;
    void this.startForIntent(intent);
  };
  private onPointerUp = (event: PointerEvent): void => {
    if (this.holdGesture?.source !== 'pointer' || this.holdGesture.pointerId !== event.pointerId) return;
    this.releaseHoldGesture();
  };
  /** Releasing A only clears A's physical intent. Its browser permission prompt stays available
   * for a same-owner B press; an explicit mode/lifecycle change retires it instead. */
  private releaseHoldGesture(retirePending = false): void {
    const intent = this.holdGesture;
    if (!intent) return;
    this.clearHoldGesture();
    if (this.captureIntent === intent) this.captureIntent = undefined;
    if (this.queuedIntent === intent) this.queuedIntent = undefined;
    const pending = this.pendingRequest;
    if (pending?.intent === intent) {
      if (retirePending) this.retirePendingRequest(pending, true);
      return;
    }
    if (this.activeCapture?.intent === intent) this.requestRecorderStop(false);
  }

  // -- Keyboard -----------------------------------------------------------
  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.disabled || shouldIgnoreNavigationKey(e)) return;
    if (e.key === 'Escape') {
      if (this._state !== 'requesting' && this._state !== 'recording') return;
      e.preventDefault();
      this.cancel();
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (isRepeatedActivationKey(e)) {
      e.preventDefault();
      return;
    }
    if (this.mode !== 'hold') return;
    e.preventDefault();
    if (this.holdGesture) return;
    const intent = this.createIntent('hold', {
      source: 'keyboard',
      key: e.key,
    });
    if (!intent) return;
    this.heldKeyboardKey = e.key;
    this.holdGesture = intent;
    void this.startForIntent(intent);
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const matchesHoldGesture = this.holdGesture?.source === 'keyboard' && this.holdGesture.key === e.key;
    if (this.heldKeyboardKey !== e.key && !matchesHoldGesture) return;
    this.heldKeyboardKey = undefined;
    // Some engines still synthesize the button's click on Space keyup after a cancelled keydown;
    // that click belongs to the hold gesture being released, so cancel it and ignore any that
    // arrives in the same task.
    e.preventDefault();
    this.keyboardClickSuppression.schedule(0, () => {});
    if (matchesHoldGesture) this.releaseHoldGesture();
  };
  private onBlur = (): void => {
    this.heldKeyboardKey = undefined;
    this.releaseHoldGesture();
  };

  // -- Toggle mode ----------------------------------------------------------
  private onClick = (event: MouseEvent): void => {
    if (
      this.disabled ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      this.keyboardClickSuppression.pending
    ) return;
    if (this.mode === 'hold' && (event.detail !== 0 || this.holdGesture)) return;
    if (this._state === 'recording') this.stop();
    else void this.start();
  };

  private get triggerLabel(): string {
    // A host-level `aria-label` (set directly on `<lr-push-to-talk>`, not the shadow-DOM button
    // that actually owns the button role) wins over the computed default: the host itself carries no
    // role, so its `aria-label` is otherwise inert, but a caller supplying one clearly intends it to
    // name the interactive control inside. A whitespace-only value names nothing and is ignored.
    const override = hostAriaLabel(this);
    if (override !== null) return override;
    if (this.mode === 'hold') return this.localize('pushToTalkHold');
    return this._state === 'recording' ? this.localize('pushToTalkStop') : this.localize('pushToTalkStart');
  }

  private get statusText(): string {
    if (!this.captureSupported) return this.localize('pushToTalkUnsupported');
    switch (this._state) {
      case 'requesting':
        return this.localize('pushToTalkRequesting');
      case 'denied':
        return this.localize('pushToTalkDenied');
      case 'error':
        return this.localize('pushToTalkError');
      default:
        return '';
    }
  }

  override render(): TemplateResult {
    const supported = this.captureSupported;
    const recording = this._state === 'recording';
    const status = this.statusText;
    return html`
      <button
        part="trigger"
        type="button"
        aria-label=${this.triggerLabel}
        ?disabled=${this.disabled || !supported}
        @pointerdown=${this.onPointerDown}
        @pointerup=${this.onPointerUp}
        @pointercancel=${this.onPointerUp}
        @lostpointercapture=${this.onPointerUp}
        @keydown=${this.onKeyDown}
        @keyup=${this.onKeyUp}
        @blur=${this.onBlur}
        @click=${this.onClick}
      >
        <span part="icon" aria-hidden="true" inert><slot name="microphone-icon">${micIcon()}</slot></span>
        ${recording
          ? html`<span part="pulse" aria-hidden="true" inert><slot name="recording-icon">${pulseGlyph()}</slot></span>`
          : nothing}
      </button>
      ${status && !this.withoutStatus ? html`<span part="status">${status}</span>` : nothing}
      ${recording && !this.withoutTimer
        ? html`<span part="timer" aria-hidden="true">${this.formatElapsed(this.elapsedMs)}</span>`
        : nothing}
      <lr-live-region></lr-live-region>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-push-to-talk': LyraPushToTalk;
  }
}
