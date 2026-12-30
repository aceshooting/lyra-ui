export type {} from '../audio-visualizer/audio-visualizer.class.js';
export type {} from '../push-to-talk/push-to-talk.class.js';
export type {} from '../transcript-feed/transcript-feed.class.js';
export type {} from '../../overlays/badge/badge.class.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { ref } from 'lit/directives/ref.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { collectionSupport, inputLimitCounts } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { live } from 'lit/directives/live.js';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteRange } from '../../../internal/numbers.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import type { LyraTranscriptFeed, LyraTranscriptEntry } from '../transcript-feed/transcript-feed.class.js';
import type { AudioVisualizerState } from '../audio-visualizer/audio-visualizer.class.js';
import type { LyraPushToTalk, LyraPushToTalkEventMap, PushToTalkAudioConstraints, PushToTalkMode } from '../push-to-talk/push-to-talk.class.js';
import type { BadgeVariant } from '../../overlays/badge/badge.class.js';
import { styles } from './realtime-session.styles.js';
import { activeFocusFromHost, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { containShadowChildEvents, stopChildEvent } from '../../../internal/child-event-containment.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_realtimeSessionConnect, LYRA_DEFAULT_realtimeSessionConnected, LYRA_DEFAULT_realtimeSessionConnecting, LYRA_DEFAULT_realtimeSessionConnectionFailed, LYRA_DEFAULT_realtimeSessionDisconnect, LYRA_DEFAULT_realtimeSessionDisconnected, LYRA_DEFAULT_realtimeSessionError, LYRA_DEFAULT_realtimeSessionInterrupt, LYRA_DEFAULT_realtimeSessionLabel, LYRA_DEFAULT_realtimeSessionMute, LYRA_DEFAULT_realtimeSessionReconnecting, LYRA_DEFAULT_realtimeSessionUnmute, LYRA_DEFAULT_transcriptFeedInputLimit } from '../../../internal/default-strings/conversation.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type RealtimeConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';
export interface LyraRealtimeSessionEventMap extends LyraPushToTalkEventMap {
  'lr-connect': CustomEvent<null>;
  'lr-disconnect': CustomEvent<null>;
  'lr-mute-change': CustomEvent<{ muted: boolean }>;
  'lr-interrupt': CustomEvent<null>;
}
const CONNECTION_STATE = literalSetConverter<RealtimeConnectionState>(
  ['disconnected', 'connecting', 'connected', 'reconnecting', 'error'],
  'disconnected'
);
const VOICE_STATE = literalSetConverter<AudioVisualizerState>(['idle', 'listening', 'thinking', 'speaking'], 'idle');
const STATE_VARIANT: Record<RealtimeConnectionState, BadgeVariant> = {
  disconnected: 'neutral',
  connecting: 'brand',
  connected: 'success',
  reconnecting: 'warning',
  error: 'danger',
};

interface ProjectedCaptureOptions {
  readonly mode: PushToTalkMode;
  readonly deviceId: string;
  readonly mimeType: string;
  readonly timesliceMs: number;
  readonly streamOnly: boolean;
  readonly levelEvents: boolean;
  readonly maxDurationMs: number;
  readonly withoutTimer: boolean;
  readonly audioConstraints: PushToTalkAudioConstraints | undefined;
}

interface ProjectedTranscriptOptions {
  readonly follow: boolean;
  readonly withTimestamps: boolean;
  readonly formatTimestamp: LyraTranscriptFeed['formatTimestamp'];
  readonly maxRenderedEntries: number;
}

const DEFAULT_CAPTURE_OPTIONS: ProjectedCaptureOptions = Object.freeze({
  mode: 'hold',
  deviceId: '',
  mimeType: '',
  timesliceMs: 0,
  streamOnly: false,
  levelEvents: true,
  maxDurationMs: 0,
  withoutTimer: false,
  audioConstraints: undefined,
});

const DEFAULT_TRANSCRIPT_OPTIONS: ProjectedTranscriptOptions = Object.freeze({
  follow: true,
  withTimestamps: false,
  formatTimestamp: undefined,
  maxRenderedEntries: 500,
});

function readOwnOption(source: Record<string, unknown>, key: string): unknown {
  const descriptor = getOwnDataDescriptor(source, key);
  if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
    return undefined;
  }
  return descriptor.value;
}

function projectAudioConstraints(raw: unknown): PushToTalkAudioConstraints | undefined {
  if (!isSafeNonArrayObject(raw)) return undefined;
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(raw);
  } catch {
    return undefined;
  }
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    if (typeof key !== 'string' || key === 'deviceId' || key === '__proto__') continue;
    const descriptor = getOwnDataDescriptor(raw, key);
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !descriptor.enumerable
    ) {
      continue;
    }
    Object.defineProperty(result, key, {
      value: descriptor.value,
      enumerable: true,
      writable: false,
      configurable: false,
    });
  }
  return Object.freeze(result) as PushToTalkAudioConstraints;
}

function projectCaptureOptions(raw: unknown): ProjectedCaptureOptions {
  if (!isSafeNonArrayObject(raw)) return DEFAULT_CAPTURE_OPTIONS;
  const mode = readOwnOption(raw, 'mode');
  const deviceId = readOwnOption(raw, 'deviceId');
  const mimeType = readOwnOption(raw, 'mimeType');
  const timesliceMs = readOwnOption(raw, 'timesliceMs');
  const streamOnly = readOwnOption(raw, 'streamOnly');
  const levelEvents = readOwnOption(raw, 'levelEvents');
  const maxDurationMs = readOwnOption(raw, 'maxDurationMs');
  const withoutTimer = readOwnOption(raw, 'withoutTimer');
  const audioConstraints = projectAudioConstraints(readOwnOption(raw, 'audioConstraints'));
  return Object.freeze({
    mode: mode === 'hold' || mode === 'toggle' ? mode : 'hold',
    deviceId: typeof deviceId === 'string' ? deviceId : '',
    mimeType: typeof mimeType === 'string' ? mimeType : '',
    timesliceMs: typeof timesliceMs === 'number' ? timesliceMs : 0,
    streamOnly: typeof streamOnly === 'boolean' ? streamOnly : false,
    levelEvents: typeof levelEvents === 'boolean' ? levelEvents : true,
    maxDurationMs: typeof maxDurationMs === 'number' ? maxDurationMs : 0,
    withoutTimer: typeof withoutTimer === 'boolean' ? withoutTimer : false,
    audioConstraints,
  });
}

function projectTranscriptOptions(raw: unknown): ProjectedTranscriptOptions {
  if (!isSafeNonArrayObject(raw)) return DEFAULT_TRANSCRIPT_OPTIONS;
  const follow = readOwnOption(raw, 'follow');
  const withTimestamps = readOwnOption(raw, 'withTimestamps');
  const formatTimestamp = readOwnOption(raw, 'formatTimestamp');
  const maxRenderedEntries = readOwnOption(raw, 'maxRenderedEntries');
  return Object.freeze({
    follow: typeof follow === 'boolean' ? follow : true,
    withTimestamps: typeof withTimestamps === 'boolean' ? withTimestamps : false,
    formatTimestamp:
      typeof formatTimestamp === 'function'
        ? (formatTimestamp as LyraTranscriptFeed['formatTimestamp'])
        : undefined,
    maxRenderedEntries: typeof maxRenderedEntries === 'number' ? maxRenderedEntries : 500,
  });
}

/**
 * `<lr-realtime-session>` — a provider-neutral voice-session shell composing connection status,
 * live activity, transcript, native capture, mute, interruption, and connect/disconnect intents.
 * Transport, authentication, audio playback, and SDK ownership remain with the host.
 * State transitions transfer focus from a disappearing session action to the replacement
 * connect/disconnect action. Hiding the public capture surface does the same only when capture
 * owned focus; surviving or foreign focus is never moved.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Original input omissions are disclosed in input-limit before forwarding the retained collection.
 *
 * @customElement lr-realtime-session
 * @slot controls - Additional provider-specific controls.
 * @event lr-connect - Connection was requested.
 * @event lr-disconnect - Disconnection was requested.
 * @event lr-mute-change - A controlled microphone mute change was requested.
 * @event lr-interrupt - Interruption of the current response was requested.
 * @event lr-record-start - Passthrough from capture. `detail: { stream: MediaStream }`.
 * @event lr-record-chunk - Passthrough from capture. `detail: { blob: Blob }`.
 * @event lr-record-stop - Passthrough from capture. `detail: { blob: Blob; durationMs: number }`.
 * @event lr-record-cancel - Passthrough from capture with no detail.
 * @event lr-record-error - Passthrough from capture. `detail: { error: DOMException | Error }`.
 * @event lr-level - Passthrough from capture. `detail: { level: number }`.
 * @event lr-record-state-change - Passthrough from capture. `detail: { state: PushToTalkState }`.
 * @csspart input-limit - Original collection admission-loss notice.
 * @csspart base - The named session region.
 * @csspart header - Status and session controls.
 * @csspart status - Connection status badge.
 * @csspart activity - Voice activity visualization.
 * @csspart controls - Built-in and slotted controls.
 * @csspart connect - Connect action.
 * @csspart disconnect - Disconnect action.
 * @csspart mute - Controlled mute action.
 * @csspart interrupt - Response interruption action.
 * @csspart capture - Native push-to-talk capture.
 * @csspart transcript - Live transcript.
 * @csspart error - Localized connection error.
 * @status stable
 * @since 7.0.0
 */
export class LyraRealtimeSession extends LyraElement<LyraRealtimeSessionEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    realtimeSessionConnect: LYRA_DEFAULT_realtimeSessionConnect,
    realtimeSessionConnected: LYRA_DEFAULT_realtimeSessionConnected,
    realtimeSessionConnecting: LYRA_DEFAULT_realtimeSessionConnecting,
    realtimeSessionConnectionFailed: LYRA_DEFAULT_realtimeSessionConnectionFailed,
    realtimeSessionDisconnect: LYRA_DEFAULT_realtimeSessionDisconnect,
    realtimeSessionDisconnected: LYRA_DEFAULT_realtimeSessionDisconnected,
    realtimeSessionError: LYRA_DEFAULT_realtimeSessionError,
    realtimeSessionInterrupt: LYRA_DEFAULT_realtimeSessionInterrupt,
    realtimeSessionLabel: LYRA_DEFAULT_realtimeSessionLabel,
    realtimeSessionMute: LYRA_DEFAULT_realtimeSessionMute,
    realtimeSessionReconnecting: LYRA_DEFAULT_realtimeSessionReconnecting,
    realtimeSessionUnmute: LYRA_DEFAULT_realtimeSessionUnmute,
    transcriptFeedInputLimit: LYRA_DEFAULT_transcriptFeedInputLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  private regionLabel?: ResolvedAriaRelationshipLease;
  private readonly labelRegion = (target?: Element): void => {
    this.regionLabel?.release();
    this.regionLabel = target ? acquireResolvedAriaRelationship(this, target as HTMLElement, 'aria-labelledby') : undefined;
  };
  private readonly hostDescription = new HostDescriptionController(this, () => this.shadowRoot?.querySelector('[part="base"]') ?? null);
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['entries']);
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['entries']);

  static override styles = [LyraElement.styles, styles];

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, ['input', 'change']);
    return root;
  }

  /** Connection state shown by the status badge and gating the connect/disconnect actions; unrecognized values fall back to `disconnected`. Reflects to the `state` attribute. */
  @property({ reflect: true, converter: CONNECTION_STATE })
  state: RealtimeConnectionState = 'disconnected';

  private _voiceState: AudioVisualizerState = 'idle';
  /** Assistant activity (`idle`, `listening`, `thinking`, `speaking`) forwarded to the activity visualizer; unrecognized values fall back to `idle`. */
  @property({ attribute: 'voice-state', converter: VOICE_STATE })
  get voiceState(): AudioVisualizerState {
    return this._voiceState;
  }
  set voiceState(next: AudioVisualizerState) {
    const normalized = VOICE_STATE.normalize(next);
    const old = this._voiceState;
    if (old === normalized) return;
    this._voiceState = normalized;
    this.requestUpdate('voiceState', old);
  }
  /** Externally computed amplitude in `[0, 1]` forwarded to the visualizer; `null` (the default) means no external level. */
  @property({ converter: blankNumberConverter(null) }) level: number | null = null;
  /** Live `MediaStream` forwarded to the activity visualizer; `null` (the default) means no stream. */
  @property({ attribute: false }) stream: MediaStream | null = null;
  /** Disables the built-in session actions and microphone capture. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Options for the built-in recorder. Assign a new object to change recording configuration.
   *  `streamOnly` emits chunks without retaining the take (the stop event carries an empty Blob);
   *  `levelEvents` defaults to `true` here so the session indicator can follow the input level. */
  @property({ attribute: false }) captureOptions?: Readonly<Partial<Pick<LyraPushToTalk,
    'mode' | 'deviceId' | 'mimeType' | 'timesliceMs' | 'streamOnly' | 'levelEvents' | 'maxDurationMs' |
    'withoutTimer' | 'audioConstraints'>>> | undefined;
  /** Options for transcript following, timestamps and the number of mounted entries. */
  @property({ attribute: false }) transcriptOptions?: Readonly<Partial<Pick<LyraTranscriptFeed,
    'follow' | 'withTimestamps' | 'formatTimestamp' | 'maxRenderedEntries'>>> | undefined;

  /** Stable identity forwarded to the transcript feed. Changing it resets finalized-entry
   *  announcement history so reused entry ids in a new session remain unambiguous. */
  @property({ attribute: 'session-id', converter: declaredDefaultConverter('') }) sessionId = '';
  /** Transcript entries forwarded to the transcript feed. */
  @property({ attribute: false }) entries: readonly LyraTranscriptEntry[] = [];
  /** Mutes microphone capture and shows the unmute action; the host is told through `lr-mute-change`. Reflects to the `muted` attribute. */
  @property({ type: Boolean, reflect: true }) muted = false;
  /** Hides native push-to-talk capture, cancelling a take in progress (`lr-record-cancel`). Hiding a
   *  focused capture transfers focus to the current connect/disconnect action; hiding it while
   *  another control owns focus leaves that focus alone. */
  @property({ type: Boolean, attribute: 'without-capture', reflect: true }) withoutCapture = false;

  /** Accessible name for the session shell. Omitting it localizes the default
   *  `realtimeSessionLabel` message; an explicit empty string (`label=""` or `.label = ''`)
   *  suppresses that default and renders no label. A host `aria-label` wins over both. */
  @property({ converter: optionalStringConverter }) label?: string;
  private transferActionFocus?: {
    target: 'connection' | 'mute';
    origin: Element;
  };
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private suppressNextStateAnnouncement = true;

  constructor() {
    super();
    // Schedule the closed-set default so invalid pre-upgrade attributes are normalized through
    // the same converter path as later attribute/property writes.
    this.requestUpdate('voiceState', undefined);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      // The state visible when a session reconnects is context, even if its write was queued while
      // detached and Lit has not processed that update yet.
      this.suppressNextStateAnnouncement = true;
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.suppressNextStateAnnouncement = true;
    this.inputNoticeMounted = false;
    this.transferActionFocus = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.transferActionFocus = undefined;
    this.hostDescription.adopted();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    this.transferActionFocus = undefined;
    this.inputNotice = this.inputLimitMessage();
    const stateChanged = changed.has('state');
    const captureHidden =
      changed.has('withoutCapture') && changed.get('withoutCapture') === false && this.withoutCapture;
    const captureDisabled = changed.has('muted') && changed.get('muted') === false && this.muted;
    if (!stateChanged && !captureHidden && !captureDisabled) return;
    const focused = (this.shadowRoot ? shadowFocusTarget(this) : activeFocusFromHost(this));
    if (!focused) return;
    const focusedPart = focused.getAttribute('part');
    if (!stateChanged) {
      if (focusedPart === 'capture') {
        this.transferActionFocus = {
          target: captureHidden || this.state !== 'connected' ? 'connection' : 'mute',
          origin: focused,
        };
      }
      return;
    }
    const shouldTransfer =
      focused.closest('[part="controls"]') !== null ||
      focusedPart === 'connect' ||
      focusedPart === 'disconnect' ||
      focusedPart === 'mute' ||
      focusedPart === 'interrupt' ||
      focusedPart === 'capture';
    if (shouldTransfer) this.transferActionFocus = { target: 'connection', origin: focused };
  }

  private lastInputNotice = '';
  /** The admission-loss notice resolved once per update for both the render and its announcement. */
  private inputNotice = '';
  private inputNoticeMounted = false;
  private inputLimitMessage(): string {
    const counts = inputLimitCounts(this, 'entries');
    return counts ? this.localize('transcriptFeedInputLimit', undefined, counts) : '';
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const notice = this.inputNotice;
    if (this.inputNoticeMounted && notice && notice !== this.lastInputNotice) this.announcements.announcePolite(notice);
    this.lastInputNotice = notice;
    this.inputNoticeMounted = true;
    const stateChanged = changed.has('state');
    if (stateChanged && !this.suppressNextStateAnnouncement) {
      // A state supplied at mount is context. Later error transitions use only the assertive sink;
      // ordinary connection lifecycle transitions use only the polite sink, so no change is spoken
      // twice and no shadow-root live region is involved.
      if (this.state === 'error') {
        this.announcements.announceAssertive(this.localize('realtimeSessionConnectionFailed'));
      } else {
        this.announcements.announcePolite(this.stateLabel());
      }
    }
    const pending = this.transferActionFocus;
    this.transferActionFocus = undefined;
    if (
      pending &&
      this.isConnected &&
      pending.origin.ownerDocument === this.ownerDocument &&
      (stateChanged || changed.has('withoutCapture') || changed.has('muted')) &&
      mayRestoreHostFocus(this, pending.origin)
    ) {
      const selector = pending.target === 'mute' ? '[part="mute"]' : '[part="connect"], [part="disconnect"]';
      (this.renderRoot.querySelector(selector) as HTMLElement | null)?.focus();
    }
    this.suppressNextStateAnnouncement = false;
  }

  private stateLabel(): string {
    switch (this.state) {
      case 'disconnected':
        return this.localize('realtimeSessionDisconnected');
      case 'connecting':
        return this.localize('realtimeSessionConnecting');
      case 'connected':
        return this.localize('realtimeSessionConnected');
      case 'reconnecting':
        return this.localize('realtimeSessionReconnecting');
      case 'error':
        return this.localize('realtimeSessionError');
    }
  }

  private captureOptionsMemo?: { readonly source: unknown; readonly value: ProjectedCaptureOptions };
  private transcriptOptionsMemo?: { readonly source: unknown; readonly value: ProjectedTranscriptOptions };

  private get projectedCaptureOptions(): ProjectedCaptureOptions {
    const source = this.captureOptions;
    const memo = this.captureOptionsMemo;
    if (memo && Object.is(memo.source, source)) return memo.value;
    const value = projectCaptureOptions(source);
    this.captureOptionsMemo = { source, value };
    return value;
  }

  private get projectedTranscriptOptions(): ProjectedTranscriptOptions {
    const source = this.transcriptOptions;
    const memo = this.transcriptOptionsMemo;
    if (memo && Object.is(memo.source, source)) return memo.value;
    const value = projectTranscriptOptions(source);
    this.transcriptOptionsMemo = { source, value };
    return value;
  }

  private get canConnect(): boolean {
    return this.state === 'disconnected' || this.state === 'error';
  }

  override render(): TemplateResult {
    const hostLabel = this.getAttribute('aria-label');
    const label = hostLabel === '' ? '' : normalizeLabel(hostLabel) ??
      (this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('realtimeSessionLabel'));
    const active = this.state === 'connected';
    const muted = this.muted;
    const safeLevel = this.level == null ? null : finiteRange(this.level, 0, 0, 1);
    const capture = this.projectedCaptureOptions;
    const transcript = this.projectedTranscriptOptions;
    // The feed manages follow while reading. Reapply it only when the host replaces its options.
    return html`
      <section
        ${ref(this.labelRegion)} part="base"
        aria-label=${label}
        aria-busy=${this.state === 'connecting' || this.state === 'reconnecting' ? 'true' : 'false'}
      >
        <header part="header">
          <lr-badge part="status" variant=${STATE_VARIANT[this.state]}>${this.stateLabel()}</lr-badge>
          <lr-audio-visualizer .strings=${this.strings}
            part="activity"
            .state=${this.voiceState}
            .level=${safeLevel}
            .stream=${this.stream}
          ></lr-audio-visualizer>
          <div part="controls">
            ${this.canConnect
              ? html`<button part="connect" type="button" ?disabled=${this.disabled} @click=${() => {
                    if (this.isConnected && !this.disabled && this.canConnect) this.emit('lr-connect', null);
                  }}>
                  ${this.localize('realtimeSessionConnect')}
                </button>`
              : html`<button part="disconnect" type="button" ?disabled=${this.disabled} @click=${() => {
                    if (this.isConnected && !this.disabled && !this.canConnect) this.emit('lr-disconnect', null);
                  }}>
                  ${this.localize('realtimeSessionDisconnect')}
                </button>`}
            ${active
              ? html`
                  <button
                    part="mute"
                    type="button" ?disabled=${this.disabled}
                    @click=${() => {
                      if (this.isConnected && !this.disabled && this.state === 'connected' && this.muted === muted) {
                        this.emit('lr-mute-change', { muted: !muted });
                      }
                    }}
                  >
                    ${this.localize(muted ? 'realtimeSessionUnmute' : 'realtimeSessionMute')}
                  </button>
                  <button part="interrupt" type="button" ?disabled=${this.disabled} @click=${() => {
                    if (this.isConnected && !this.disabled && this.state === 'connected') this.emit('lr-interrupt', null);
                  }}>
                    ${this.localize('realtimeSessionInterrupt')}
                  </button>
                `
              : nothing}
            <slot name="controls"></slot>
          </div>
        </header>
        ${this.state === 'error'
          ? html`<p part="error">${this.localize('realtimeSessionConnectionFailed')}</p>`
          : nothing}
        <lr-push-to-talk .strings=${this.strings}
          part="capture"
          ?hidden=${this.withoutCapture}
          .disabled=${this.disabled || !active || this.muted || this.withoutCapture}
          .mode=${capture.mode}
          .deviceId=${capture.deviceId}
          .mimeType=${capture.mimeType}
          .timesliceMs=${capture.timesliceMs}
          .streamOnly=${capture.streamOnly}
          .levelEvents=${capture.levelEvents}
          .maxDurationMs=${capture.maxDurationMs}
          .withoutTimer=${capture.withoutTimer}
          .audioConstraints=${capture.audioConstraints}
        ></lr-push-to-talk>
        ${this.inputNotice ? html`<p part="input-limit" role="note">${this.inputNotice}</p>` : nothing}
        <lr-transcript-feed .strings=${this.strings}
          part="transcript"
          .follow=${guard([this.transcriptOptions], () => live(transcript.follow))}
          .withTimestamps=${transcript.withTimestamps}
          .formatTimestamp=${transcript.formatTimestamp}
          .maxRenderedEntries=${transcript.maxRenderedEntries}
          .sessionId=${this.sessionId}
          .entries=${this.entries}
          @lr-follow-change=${stopChildEvent}
        ></lr-transcript-feed>
      </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-realtime-session': LyraRealtimeSession;
  }
}
