import { html, nothing, svg, type PropertyValues, type SVGTemplateResult, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import {
  blankNumberConverter,
  literalSetConverter,
  repairReflectedNumber,
} from '../../../internal/converters.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import {
  chevronIcon,
  closeIcon,
  downloadIcon,
  iconFrame,
  pauseIcon,
  playIcon,
  retryIcon,
  rotateIcon,
} from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  MAX_NATIVE_PLAYBACK_RATE,
  MIN_NATIVE_PLAYBACK_RATE,
} from '../../../internal/media-controller.js';
import {
  MediaSessionController,
  type LyraMediaSessionConfig,
  type LyraMediaSessionInput,
} from '../../../internal/media-session.js';
export type {
  LyraMediaSessionArtwork,
  LyraMediaSessionConfig,
  LyraMediaSessionInput,
} from '../../../internal/media-session.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { clampIndex, finiteDuration, finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { safeDownloadHref, safeMediaSrcFor } from '../../../internal/safe-url.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  frameConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraSize,
} from '../../../internal/variants.js';
import {
  AUDIO_PLAYER_PRELOADS,
  AUDIO_PLAYER_REPEATS,
  cloneFrozenAudioItem,
  DEFAULT_PLAYBACK_RATES,
  DEFAULT_SKIP_BACKWARD_SECONDS,
  DEFAULT_SKIP_FORWARD_SECONDS,
  EMPTY_AUDIO_ITEMS,
  finitePositiveDuration,
  formatTrackSubtitle,
  isAbortError,
  MAX_AUDIO_PLAYER_ITEMS,
  MAX_SKIP_SECONDS,
  MIN_SKIP_SECONDS,
  normalizePlaybackRates,
  resolveAdjacentTrackIndex,
  resolveEndedTransition,
  snapshotAudioPlayerItems,
  type LyraAudioPlayerEndedTransition,
  type LyraAudioPlayerErrorCode,
  type LyraAudioPlayerErrorDetail,
  type LyraAudioPlayerEventMap,
  type LyraAudioPlayerItem,
  type LyraAudioPlayerPreload,
  type LyraAudioPlayerRateChangeDetail,
  type LyraAudioPlayerRepeat,
  type LyraAudioPlayerSeekDetail,
  type LyraAudioPlayerTimeChangeDetail,
  type LyraAudioPlayerTrackChangeDetail,
} from './audio-player-model.js';
import { styles } from './audio-player.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_audioPlayerControls, LYRA_DEFAULT_audioPlayerEmpty, LYRA_DEFAULT_audioPlayerErrorLoad, LYRA_DEFAULT_audioPlayerErrorPlayback, LYRA_DEFAULT_audioPlayerLabel, LYRA_DEFAULT_audioPlayerMute, LYRA_DEFAULT_audioPlayerNextTrack, LYRA_DEFAULT_audioPlayerNowPlaying, LYRA_DEFAULT_audioPlayerPlaybackRate, LYRA_DEFAULT_audioPlayerPlaylist, LYRA_DEFAULT_audioPlayerPreviousTrack, LYRA_DEFAULT_audioPlayerRateOption, LYRA_DEFAULT_audioPlayerSeek, LYRA_DEFAULT_audioPlayerSkipBackward, LYRA_DEFAULT_audioPlayerSkipForward, LYRA_DEFAULT_audioPlayerTimePosition, LYRA_DEFAULT_audioPlayerUnmute, LYRA_DEFAULT_audioPlayerUntitledTrack, LYRA_DEFAULT_audioPlayerVolume, LYRA_DEFAULT_play } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_close, LYRA_DEFAULT_download, LYRA_DEFAULT_pause } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export {
  AUDIO_PLAYER_PRELOADS,
  AUDIO_PLAYER_REPEATS,
  DEFAULT_PLAYBACK_RATES,
  DEFAULT_SKIP_BACKWARD_SECONDS,
  DEFAULT_SKIP_FORWARD_SECONDS,
  normalizePlaybackRates,
  resolveAdjacentTrackIndex,
  resolveEndedTransition,
  snapshotAudioPlayerItems,
};

export type {
  LyraAudioPlayerEndedTransition,
  LyraAudioPlayerErrorCode,
  LyraAudioPlayerErrorDetail,
  LyraAudioPlayerEventMap,
  LyraAudioPlayerItem,
  LyraAudioPlayerPreload,
  LyraAudioPlayerRateChangeDetail,
  LyraAudioPlayerRepeat,
  LyraAudioPlayerSeekDetail,
  LyraAudioPlayerTimeChangeDetail,
  LyraAudioPlayerTrackChangeDetail,
};

const REPEAT_CONVERTER = literalSetConverter<LyraAudioPlayerRepeat>(AUDIO_PLAYER_REPEATS, 'none');
const PRELOAD_CONVERTER = literalSetConverter<LyraAudioPlayerPreload>(AUDIO_PLAYER_PRELOADS, 'metadata');

function previousTrackGlyph(): SVGTemplateResult {
  return iconFrame(svg`<line x1="5" y1="5" x2="5" y2="19"></line><polygon points="19 5 9 12 19 19 19 5"></polygon>`);
}

function nextTrackGlyph(): SVGTemplateResult {
  return iconFrame(svg`<polygon points="5 5 15 12 5 19 5 5"></polygon><line x1="19" y1="5" x2="19" y2="19"></line>`);
}

function volumeGlyph(): SVGTemplateResult {
  return iconFrame(svg`<polygon points="4 9 9 9 14 5 14 19 9 15 4 15 4 9"></polygon><path d="M17.5 8.5a5 5 0 0 1 0 7"></path><path d="M20 6a8.5 8.5 0 0 1 0 12"></path>`);
}

function volumeMutedGlyph(): SVGTemplateResult {
  return iconFrame(svg`<polygon points="4 9 9 9 14 5 14 19 9 15 4 15 4 9"></polygon><line x1="17" y1="9" x2="20" y2="15"></line><line x1="20" y1="9" x2="17" y2="15"></line>`);
}

/**
 * `<lr-audio-player>` — peer-free accessible audio player with custom Lyra controls and built-in
 * playlist support for audiobooks, podcasts, courses, and spoken chapters.
 *
 * Renders consistent custom controls across every browser with zero native browser chrome: play/pause,
 * configurable skip-backward and skip-forward buttons, playlist previous/next navigation, an accessible
 * seek slider with localized elapsed/total time, a playback-rate selector, volume/mute controls, and
 * optional download and close buttons.
 *
 * Supports both single-track mode (`src`, `heading`, `subtitle`) and playlist mode (`items`,
 * `activeIndex`, `repeat`, `withoutAutoAdvance`, `withoutPlaylist`). When the active track ends and
 * automatic advancement is enabled, the next track's validated `src` is assigned directly onto the
 * native `<audio>` element and `play()` is invoked synchronously inside the native `ended` event
 * handler so locked mobile browsers preserve continuous playback.
 *
 * In `compact` mode, the player switches to a streamlined docked bar layout that adapts cleanly down
 * to 320px via container queries without rendering the inline track list, while keeping previous/next
 * playlist navigation functional.
 *
 * **RTL behavior:** headers, transport chrome, and playlist rows mirror logically under `dir="rtl"`,
 * while `[part="progress"]` (the elapsed-time scrubber) and `[part="rate-select"]` remain physically
 * left-to-right to match native media timing and multiplier conventions.
 *
 * @customElement lr-audio-player
 * @slot header - Optional leading header content such as cover artwork beside the track title.
 * @slot actions - Optional extra action controls rendered beside the download and close buttons.
 * @event lr-play - Fired when playback starts on the native `<audio>` element.
 * @event lr-pause - Fired when playback pauses, or ends because its source was cleared or replaced.
 * @event lr-ended - Fired when the active track finishes playback.
 * @event lr-time-change - Fired when playback position updates. Detail carries `{ currentTime, duration }`.
 * @event lr-seek - Fired when the user scrubs or invokes `seek()`, `skipBackward()`, or `skipForward()`. Detail carries `{ currentTime }`.
 * @event lr-rate-change - Fired when the playback rate changes via the rate selector, `setPlaybackRate()`, or native rate change. Detail carries `{ rate }`.
 * @event lr-track-change - Fired when playlist selection changes via `goTo()`, `next()`, `previous()`, clicking a playlist row, or automatic advancement. Detail carries `{ previousIndex, currentIndex, item }` where `item` is a frozen detached snapshot or `null`.
 * @event lr-playlist-end - Fired when the final track in a playlist ends with `repeat="none"` and auto-advance enabled.
 * @event lr-close - Fired when the optional close button (`with-close`) is activated.
 * @event lr-render-error - Fired when a source URL is rejected, audio fails to load, or playback cannot start. Detail carries `{ error, code }`; raw `error.message` text is never rendered into the DOM.
 * @csspart base - Outer player region (`role="region"`).
 * @csspart audio - Hidden native `<audio>` element.
 * @csspart header - Track metadata and utility actions row.
 * @csspart title - Active track title.
 * @csspart subtitle - Active track secondary metadata (subtitle or artist/album).
 * @csspart controls - Transport, scrubber, playback rate, and volume controls group.
 * @csspart transport - Primary transport button cluster.
 * @csspart play-button - Play/pause toggle button.
 * @csspart skip-backward-button - Skip-backward button displaying the configured interval.
 * @csspart skip-forward-button - Skip-forward button displaying the configured interval.
 * @csspart previous-button - Previous-track button (rendered in playlist mode).
 * @csspart next-button - Next-track button (rendered in playlist mode).
 * @csspart progress - Scrubber row holding elapsed time, seek range input, and duration.
 * @csspart seek - Accessible `<input type="range">` timeline scrubber.
 * @csspart time-current - Localized elapsed playback time.
 * @csspart time-duration - Localized total track duration.
 * @csspart rate-select - Playback-rate `<select>` control.
 * @csspart volume-control - Volume button and slider container.
 * @csspart mute-button - Mute/unmute toggle button.
 * @csspart volume - Accessible `<input type="range">` volume slider.
 * @csspart download-button - Optional safe download anchor (`with-download`).
 * @csspart close-button - Optional close button (`with-close`).
 * @csspart empty - Localized empty notice shown when no `src` or `items` are provided.
 * @csspart error - Localized error notice shown when audio fails to load or start.
 * @csspart playlist - Playlist track list (`<ul>`, omitted in compact mode or with `without-playlist`).
 * @csspart playlist-item - Individual selectable track button.
 * @csspart playlist-index - Localized 1-based track index in a playlist row.
 * @csspart playlist-title - Track title inside a playlist row.
 * @csspart playlist-meta - Secondary artist/album text inside a playlist row.
 * @csspart playlist-duration - Localized track duration inside a playlist row.
 * @cssstate playing - Matches while audio is actively playing.
 * @cssstate muted - Matches while audio is muted.
 * @cssstate error - Matches while the player has an active error.
 * @cssstate empty - Matches when no audio source or playlist items are configured.
 * @cssstate compact - Matches while `compact` docked-bar mode is active.
 * @cssprop [--lr-audio-player-bg=var(--lr-color-surface)] - Card background of `[part="base"]`.
 * @cssprop [--lr-audio-player-border-color=var(--lr-color-border)] - Border color of `[part="base"]`.
 * @cssprop [--lr-audio-player-radius=var(--lr-radius-container)] - Corner radius of `[part="base"]`.
 * @cssprop [--lr-audio-player-padding=var(--lr-space-m)] - Padding of `[part="base"]`.
 * @cssprop [--lr-audio-player-accent=var(--lr-color-brand)] - Accent color for play button and range sliders.
 * @cssprop [--lr-audio-player-playlist-max-height=var(--lr-size-18rem)] - Maximum block size of `[part="playlist"]`.
 * @cssprop [--lr-audio-player-item-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover background of an inactive playlist row.
 * @cssprop [--lr-audio-player-item-active-bg=color-mix(in oklab, var(--lr-audio-player-item-hover-bg, var(--lr-color-surface)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of an inactive playlist row.
 * @cssprop [--lr-audio-player-item-current-bg=var(--lr-color-brand-fill-quiet)] - Background of the active playlist row.
 * @cssprop [--lr-audio-player-item-current-border-color=var(--lr-color-brand)] - Border color of the active playlist row.
 * @cssprop [--lr-icon-button-bg=var(--lr-color-surface)] - Resting background of transport and utility icon buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of icon buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of icon buttons.
 * @cssprop [--lr-icon-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Resting border of secondary icon buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of icon buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of icon buttons.
 * @cssprop [--lr-icon-button-color=var(--lr-color-text)] - Resting foreground color of secondary icon buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of icon buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of icon buttons.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Corner radius of icon buttons (play button defaults to pill).
 * @status experimental
 * @since unreleased
 */
export class LyraAudioPlayer extends LyraElement<LyraAudioPlayerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    audioPlayerControls: LYRA_DEFAULT_audioPlayerControls,
    audioPlayerEmpty: LYRA_DEFAULT_audioPlayerEmpty,
    audioPlayerErrorLoad: LYRA_DEFAULT_audioPlayerErrorLoad,
    audioPlayerErrorPlayback: LYRA_DEFAULT_audioPlayerErrorPlayback,
    audioPlayerLabel: LYRA_DEFAULT_audioPlayerLabel,
    audioPlayerMute: LYRA_DEFAULT_audioPlayerMute,
    audioPlayerNextTrack: LYRA_DEFAULT_audioPlayerNextTrack,
    audioPlayerNowPlaying: LYRA_DEFAULT_audioPlayerNowPlaying,
    audioPlayerPlaybackRate: LYRA_DEFAULT_audioPlayerPlaybackRate,
    audioPlayerPlaylist: LYRA_DEFAULT_audioPlayerPlaylist,
    audioPlayerPreviousTrack: LYRA_DEFAULT_audioPlayerPreviousTrack,
    audioPlayerRateOption: LYRA_DEFAULT_audioPlayerRateOption,
    audioPlayerSeek: LYRA_DEFAULT_audioPlayerSeek,
    audioPlayerSkipBackward: LYRA_DEFAULT_audioPlayerSkipBackward,
    audioPlayerSkipForward: LYRA_DEFAULT_audioPlayerSkipForward,
    audioPlayerTimePosition: LYRA_DEFAULT_audioPlayerTimePosition,
    audioPlayerUnmute: LYRA_DEFAULT_audioPlayerUnmute,
    audioPlayerUntitledTrack: LYRA_DEFAULT_audioPlayerUntitledTrack,
    audioPlayerVolume: LYRA_DEFAULT_audioPlayerVolume,
    close: LYRA_DEFAULT_close,
    download: LYRA_DEFAULT_download,
    pause: LYRA_DEFAULT_pause,
    play: LYRA_DEFAULT_play,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-track-change',
  ]);

  static override styles = [LyraElement.styles, sizes, styles];

  /** Direct audio URL for single-track mode; ignored when `items` is non-empty. */
  @property({ useDefault: true }) src = '';

  /** Track title for single-track mode. */
  @property({ useDefault: true }) heading = '';

  /** Secondary track metadata (for example author or podcast name) in single-track mode. */
  @property({ useDefault: true }) subtitle = '';

  private readonly itemsStore = new SnapshotProperty<readonly LyraAudioPlayerItem[]>(
    EMPTY_AUDIO_ITEMS,
    snapshotAudioPlayerItems,
  );

  /** Playlist tracks; assigning copies up to 10,000 plain records into a frozen snapshot.
   * @default [] */
  @property({ attribute: false })
  get items(): readonly LyraAudioPlayerItem[] {
    return this.itemsStore.read();
  }

  set items(value: readonly LyraAudioPlayerItem[]) {
    if (!this.itemsStore.assign(this, 'items', value)) return;
    // A longer list may still follow in this batch; `willUpdate()` clamps to the final one.
    if (this.items.length === 0) this._activeIndex = 0;
  }

  private _activeIndex = 0;

  /** Zero-based index of the active track in `items`. Clamped to the available playlist bounds.
   * @default 0 */
  @property({ attribute: 'active-index', converter: blankNumberConverter(0) })
  get activeIndex(): number {
    const count = this.items.length;
    return count > 0 ? clampIndex(this._activeIndex, count) : this._activeIndex;
  }

  set activeIndex(value: number) {
    const old = this.activeIndex;
    // `items` may follow in the same batch, so the bounds of the current list apply on update.
    this._activeIndex = finiteInteger(value, 0, 0, MAX_AUDIO_PLAYER_ITEMS - 1);
    this.requestUpdate('activeIndex', old);
    if (this._activeIndex !== this.activeIndex) this.requestUpdate();
  }

  /** Repeat mode (`'none'`, `'one'`, or `'all'`). Invalid writes normalize to `'none'`. */
  @property({ reflect: true, converter: REPEAT_CONVERTER })
  repeat: LyraAudioPlayerRepeat = 'none';

  /** Disables automatic advancement and repeat restart when the active track ends. */
  @property({ type: Boolean, reflect: true, attribute: 'without-auto-advance' })
  withoutAutoAdvance = false;

  /** Hides the inline playlist track list while keeping previous/next navigation active. */
  @property({ type: Boolean, reflect: true, attribute: 'without-playlist' })
  withoutPlaylist = false;

  /** Enables the streamlined docked compact-bar layout (320px+ container-responsive). */
  @property({ type: Boolean, reflect: true })
  compact = false;

  private _currentTime = 0;

  /** Playback or resume position in seconds. Applied immediately when metadata is ready or deferred until `loadedmetadata`.
   * @default 0 */
  @property({ attribute: 'current-time', converter: blankNumberConverter(0) })
  get currentTime(): number {
    return this._currentTime;
  }

  set currentTime(value: number) {
    const old = this._currentTime;
    this.moveTo(value, this._duration > 0 ? this._duration : Number.POSITIVE_INFINITY);
    this.requestUpdate('currentTime', old);
  }

  private _skipBackwardSeconds = DEFAULT_SKIP_BACKWARD_SECONDS;

  /** Interval in seconds for the skip-backward button and default `skipBackward()`, clamped to `[1, 300]`.
   * @default 15 */
  @property({
    attribute: 'skip-backward-seconds',
    converter: blankNumberConverter(DEFAULT_SKIP_BACKWARD_SECONDS),
  })
  get skipBackwardSeconds(): number {
    return this._skipBackwardSeconds;
  }

  set skipBackwardSeconds(value: number) {
    const old = this._skipBackwardSeconds;
    this._skipBackwardSeconds = finiteDuration(
      value,
      DEFAULT_SKIP_BACKWARD_SECONDS,
      MIN_SKIP_SECONDS,
      MAX_SKIP_SECONDS,
    );
    this.requestUpdate('skipBackwardSeconds', old);
  }

  private _skipForwardSeconds = DEFAULT_SKIP_FORWARD_SECONDS;

  /** Interval in seconds for the skip-forward button and default `skipForward()`, clamped to `[1, 300]`.
   * @default 30 */
  @property({
    attribute: 'skip-forward-seconds',
    converter: blankNumberConverter(DEFAULT_SKIP_FORWARD_SECONDS),
  })
  get skipForwardSeconds(): number {
    return this._skipForwardSeconds;
  }

  set skipForwardSeconds(value: number) {
    const old = this._skipForwardSeconds;
    this._skipForwardSeconds = finiteDuration(
      value,
      DEFAULT_SKIP_FORWARD_SECONDS,
      MIN_SKIP_SECONDS,
      MAX_SKIP_SECONDS,
    );
    this.requestUpdate('skipForwardSeconds', old);
  }

  private readonly ratesStore = new SnapshotProperty<readonly number[]>(
    DEFAULT_PLAYBACK_RATES,
    normalizePlaybackRates,
  );

  /** Selectable playback rates in the order they are offered. `playbackRate` is added when it is missing,
   *  so an empty array offers only that one.
   * @default [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] */
  @property({ attribute: false })
  get rates(): readonly number[] {
    return this.ratesStore.read();
  }

  set rates(value: readonly number[]) {
    this.ratesStore.assign(this, 'rates', value);
  }

  private _playbackRate = 1;

  /** Playback speed multiplier, clamped to `[0.0625, 16]` and synced to the native `<audio>` element.
   * @default 1 */
  @property({ attribute: 'playback-rate', reflect: true, converter: blankNumberConverter(1) })
  get playbackRate(): number {
    return this._playbackRate;
  }

  set playbackRate(value: number) {
    const old = this._playbackRate;
    const next = finiteRange(value, 1, MIN_NATIVE_PLAYBACK_RATE, MAX_NATIVE_PLAYBACK_RATE);
    this._playbackRate = next;
    repairReflectedNumber(this, 'playback-rate', next);
    const audio = this.getAudioElement();
    if (audio && audio.playbackRate !== next) {
      audio.playbackRate = next;
    }
    this.requestUpdate('playbackRate', old);
  }

  private _volume = 1;

  /** Output volume on the canonical `0..1` scale, synced to the native `<audio>` element.
   * @default 1 */
  @property({ reflect: true, converter: blankNumberConverter(1) })
  get volume(): number {
    return this._volume;
  }

  set volume(value: number) {
    const old = this._volume;
    const next = finiteRange(value, 1, 0, 1);
    this._volume = next;
    repairReflectedNumber(this, 'volume', next);
    const audio = this.getAudioElement();
    if (audio && audio.volume !== next) {
      audio.volume = next;
    }
    this.requestUpdate('volume', old);
  }

  /** Mutes audio output. */
  @property({ type: Boolean, reflect: true }) muted = false;

  /** Requests automatic playback when a valid source loads (subject to browser autoplay policy). */
  @property({ type: Boolean }) autoplay = false;

  /** Preload hint forwarded to the native `<audio>` element (`'none'`, `'metadata'`, or `'auto'`). */
  @property({ reflect: true, converter: PRELOAD_CONVERTER })
  preload: LyraAudioPlayerPreload = 'metadata';

  /** Renders a safe download link when the active track has an allowlisted download URL. */
  @property({ type: Boolean, reflect: true, attribute: 'with-download' })
  withDownload = false;

  /** Renders a close button that emits `lr-close` when activated. */
  @property({ type: Boolean, reflect: true, attribute: 'with-close' })
  withClose = false;

  /** Shared Lyra size tier controlling spacing and proportions. */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Outer container treatment (`'card'` or `'plain'`). */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  /** Accessible region label override. Host `aria-label` takes precedence; omitted/blank falls back to localized default. */
  @property({ useDefault: true }) label = '';

  /** Opt-in Media Session API integration; `true` uses active track or `heading`/`subtitle`/host
   *  `aria-label` fallbacks and `skipBackwardSeconds`, an object supplies explicit metadata
   *  overrides and skip step, and `false` or `null` disables all `navigator.mediaSession` writes. */
  @property({ attribute: false }) mediaSession: LyraMediaSessionInput = null;

  @state() private isPlaying = false;
  @state() private _duration = 0;
  @state() private errorCode: LyraAudioPlayerErrorCode | null = null;

  private readonly internals: ElementInternals;
  private readonly announcements = new AnnouncementSinkController(this);
  private readonly detached = new DeferredTeardown(() => this.releaseConnection());
  private readonly mediaSessionController = new MediaSessionController(this, {
    getConfig: () => this.resolveMediaSessionFallback(),
    getTrackMetadata: () => ({ config: this.mediaSession }),
    getMedia: () => this.audioEl,
    getState: () => ({
      playing: this.isPlaying,
      currentTime: this._currentTime,
      duration: this.duration,
      playbackRate: this._playbackRate,
    }),
    play: () => {
      void this.playReported();
    },
    pause: () => this.pause(),
    seek: (seconds) => this.seek(seconds),
    onPreviousTrack: () => this.previous(),
    onNextTrack: () => this.next(),
    canPreviousTrack: () =>
      resolveAdjacentTrackIndex(this.items.length, this.activeIndex, 'previous', this.repeat) >= 0,
    canNextTrack: () =>
      resolveAdjacentTrackIndex(this.items.length, this.activeIndex, 'next', this.repeat) >= 0,
  });

  private audioEl: HTMLAudioElement | undefined;

  private resolvedSafeSrc: string | null = null;
  private appliedAudioSrc: string | null = null;
  private pendingResumeTime: number | null = null;
  /** Set when `pendingResumeTime` belongs to a source the next update still has to apply. */
  private resumesNextSource = false;
  private sourceGeneration = 0;
  /** The source generation whose load failure a rejected `play()` reported before the error event. */
  private loadFailureFromPlay = -1;
  private heldPlay?: Promise<unknown>;
  private hasCompletedInitialUpdate = false;
  private applyingUpdate = false;
  /** The list whose rows are on screen. */
  private renderedItems: readonly LyraAudioPlayerItem[] = EMPTY_AUDIO_ITEMS;
  /** Events an update has to report. They wait until it is applied: a source that a listener sets
   *  while Lit collects changes would never reach the audio element. */
  private readonly updateNotices: (() => void)[] = [];

  /** True while the active track is currently playing. */
  get playing(): boolean {
    return this.isPlaying;
  }

  /** Active track duration in seconds (`0` while unknown): the audio's own, else the playlist's hint. */
  get duration(): number {
    if (this._duration > 0) return this._duration;
    return finitePositiveDuration(this.activeItem?.duration);
  }

  /** Active frozen playlist item, or `null` in single-track mode. */
  get activeItem(): LyraAudioPlayerItem | null {
    const list = this.items;
    return list.length === 0 ? null : list[this.activeIndex]!;
  }

  constructor() {
    super();
    this.internals = attachInternalsSafely(this);
    // Previous and Next are disabled at the ends of the playlist.
    repairControlFocusOnUpdate(this);
  }

  private get activeRawSrc(): string {
    const item = this.activeItem;
    return item ? item.src : this.src;
  }

  /** Whether `src`, `items` or `activeIndex` names a source the audio element does not hold yet. */
  private get sourceChangePending(): boolean {
    if (!this.hasCompletedInitialUpdate || !this.isUpdatePending) return false;
    const raw = this.activeRawSrc.trim();
    return (raw === '' ? null : safeMediaSrcFor(this, raw)) !== this.appliedAudioSrc;
  }

  private get isEmpty(): boolean {
    return this.items.length === 0 && this.src.trim() === '';
  }

  private get canPlay(): boolean {
    return this.resolvedSafeSrc !== null && this.errorCode !== 'unsafe-src';
  }

  private announce(politeness: 'polite' | 'assertive', message: string): void {
    if (!this.hasCompletedInitialUpdate) return;
    if (politeness === 'polite') this.announcements.announcePolite(message);
    else this.announcements.announceAssertive(message);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.detached.cancel()) return;
    this.announcements.current('polite');
    this.announcements.current('assertive');
  }

  override disconnectedCallback(): void {
    this.heldPlay = undefined;
    super.disconnectedCallback();
    this.detached.schedule();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    super.adoptedCallback();
    this.announcements.adopted();
    this.validateActiveSource(false);
    this.prepareAudioSourceState(false);
    const audio = this.getAudioElement();
    if (audio) this.syncAudioElementSource(audio);
    this.syncCustomStates();
  }

  private releaseConnection(): void {
    this.mediaSessionController.release();
    this.sourceGeneration += 1;
    const audio = this.getAudioElement();
    audio?.pause();
    this.isPlaying = false;
    this.syncCustomStates();
  }

  protected override performUpdate(): void {
    this.applyingUpdate = true;
    try {
      super.performUpdate();
    } finally {
      this.applyingUpdate = false;
    }
    for (const notice of this.updateNotices.splice(0)) notice();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this._activeIndex = this.activeIndex;
    const isInitial = !this.hasCompletedInitialUpdate;
    if (isInitial || changed.has('src') || changed.has('items') || changed.has('activeIndex')) {
      this.validateActiveSource(!isInitial);
      const keepPendingResume = isInitial || changed.has('currentTime') || this.resumesNextSource;
      this.resumesNextSource = false;
      this.prepareAudioSourceState(keepPendingResume);
    }
    this.syncCustomStates();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const isInitial = !this.hasCompletedInitialUpdate;
    this.hasCompletedInitialUpdate = true;

    const audio = this.getAudioElement()!;
    this.audioEl = audio;
    this.renderedItems = this.items;

    if (isInitial || changed.has('src') || changed.has('items') || changed.has('activeIndex')) {
      this.syncAudioElementSource(audio);
    }

    if (changed.has('muted') || changed.has('volume') || changed.has('playbackRate') || isInitial) {
      this.applyAudioPreferences(audio);
    }

    if (changed.has('playbackRate') || changed.has('currentTime')) {
      this.mediaSessionController.syncPositionState();
    }

    if (changed.has('mediaSession')) {
      this.mediaSessionController.syncConfig();
    } else if (
      changed.has('items') ||
      changed.has('activeIndex') ||
      changed.has('repeat') ||
      changed.has('src')
    ) {
      if (this.isEmpty) {
        this.mediaSessionController.release();
      } else {
        if (!this.isPlaying) this.mediaSessionController.handlePause();
        this.mediaSessionController.syncTrack();
      }
    } else {
      this.mediaSessionController.syncMetadata();
    }
  }

  /** Returns the shadow-DOM native `<audio>` element, or `null` before first render. */
  getAudioElement(): HTMLAudioElement | null {
    return this.shadowRoot?.querySelector<HTMLAudioElement>('[part="audio"]') ?? null;
  }

  /** Starts or resumes playback of the active track. Called right after a source change it plays the
   *  new source; after a load failure it loads the source again. Returns the native promise, so a
   *  refused start rejects and is yours to report; `toggle()` and the play button report it with
   *  `lr-render-error` instead. Resolves without playing while the player is not in a document. */
  play(): Promise<void> {
    const held = this.commitFirstUpdate();
    if (held) return this.waitForPlay(held, () => this.play());
    const audio = this.preparePlay();
    return audio ? this.startNativePlay(audio) : Promise.resolve();
  }

  /** Renders a player that was just connected in the caller's task, so that `play()` finds its audio
   *  element. Returns a promise only while the first render has to wait, for a style sheet say. */
  private commitFirstUpdate(): Promise<unknown> | undefined {
    if (
      this.hasCompletedInitialUpdate || this.applyingUpdate || !this.isConnected || !this.isUpdatePending ||
      this.hasAttribute('defer-hydration')
    ) return undefined;
    const held = this.scheduleUpdate();
    return this.hasCompletedInitialUpdate || !held ? undefined : held;
  }

  private async waitForPlay(held: Promise<unknown>, start: () => Promise<void>): Promise<void> {
    this.heldPlay = held;
    try {
      await held;
      if (this.heldPlay === held) return start();
    } finally {
      if (this.heldPlay === held) this.heldPlay = undefined;
    }
  }

  /** Plays, and reports a refused start with `lr-render-error` instead of rejecting. */
  private playReported(): Promise<void> {
    const held = this.commitFirstUpdate();
    if (held) return this.waitForPlay(held, () => this.playReported());
    const audio = this.preparePlay();
    return audio ? this.invokeNativePlay(audio, this.sourceGeneration) : Promise.resolve();
  }

  /** The audio element, holding the current source and preferences, or `null` with nothing to play. */
  private preparePlay(): HTMLAudioElement | null {
    if (!this.isConnected) return null;
    // Commit a new source in the caller's task, which keeps the user activation play() may need.
    if (!this.applyingUpdate && this.sourceChangePending) this.performUpdate();
    const audio = this.getAudioElement();
    if (!audio || !this.resolvedSafeSrc || this.errorCode === 'unsafe-src') return null;
    this.syncAudioElementSource(audio);
    this.applyAudioPreferences(audio);
    if (this.errorCode === 'load-failed') this.reloadSource(audio);
    return audio;
  }

  private reloadSource(audio: HTMLAudioElement): void {
    this.errorCode = null;
    this.syncCustomStates();
    if (this._currentTime > 0) this.pendingResumeTime = this._currentTime;
    this.loadAudio(audio);
  }

  /** `load()` resets the native rate; the chosen one outlives its source. */
  private loadAudio(audio: HTMLAudioElement): void {
    audio.load();
    this.applyAudioPreferences(audio);
  }

  /** Pauses playback. */
  pause(): void {
    this.heldPlay = undefined;
    this.getAudioElement()?.pause();
  }

  /** Toggles between playing and paused states. A refused start is reported with `lr-render-error`
   *  and does not reject. */
  togglePlay(): Promise<void> {
    if (this.isPlaying || this.heldPlay) {
      this.pause();
      return Promise.resolve();
    }
    return this.playReported();
  }

  /** Same as `togglePlay()`, under the name `<lr-audio-waveform>` uses. */
  toggle(): Promise<void> {
    return this.togglePlay();
  }

  private seekLimit(): number {
    return this.duration > 0 ? this.duration : Number.POSITIVE_INFINITY;
  }

  private resolveMediaSessionFallback(): LyraMediaSessionConfig | null {
    const input = this.mediaSession;
    if (input !== true && (input === null || typeof input !== 'object' || Array.isArray(input))) {
      return null;
    }
    const item = this.activeItem;
    return {
      title: normalizeLabel(item?.title) ?? normalizeLabel(this.heading) ?? normalizeLabel(hostAriaLabel(this)),
      artist: normalizeLabel(item?.artist) ?? normalizeLabel(this.subtitle),
      album: normalizeLabel(item?.album),
      skipSeconds: this._skipBackwardSeconds,
    };
  }

  /** Seeks to `seconds` (clamped to `[0, duration]` when duration is known) and emits `lr-seek`. */
  seek(seconds: number): void {
    const target = this.moveTo(seconds, this.seekLimit());
    this.mediaSessionController.syncPositionState();
    this.requestUpdate();
    this.emit('lr-seek', { currentTime: target });
  }

  /** Skips backward by `seconds` (or `skipBackwardSeconds` when omitted) and emits `lr-seek`. */
  skipBackward(seconds?: number): void {
    const step =
      seconds === undefined
        ? this._skipBackwardSeconds
        : finiteDuration(seconds, this._skipBackwardSeconds, MIN_SKIP_SECONDS, MAX_SKIP_SECONDS);
    this.seek(Math.max(0, this._currentTime - step));
  }

  /** Skips forward by `seconds` (or `skipForwardSeconds` when omitted) and emits `lr-seek`. */
  skipForward(seconds?: number): void {
    const step =
      seconds === undefined
        ? this._skipForwardSeconds
        : finiteDuration(seconds, this._skipForwardSeconds, MIN_SKIP_SECONDS, MAX_SKIP_SECONDS);
    this.seek(Math.min(this.seekLimit(), this._currentTime + step));
  }

  /** Selects the playlist track at finite integer `index` and emits `lr-track-change`. Invalid indexes are no-ops. */
  goTo(index: number): void {
    const list = this.items;
    if (!Number.isFinite(index) || !Number.isInteger(index) || index < 0 || index >= list.length) {
      return;
    }
    const previousIndex = this.activeIndex;
    if (index === previousIndex) return;
    this.switchTrack(previousIndex, index, this.isPlaying);
  }

  /** Advances to the next playlist track (wrapping under `repeat="all"`). */
  next(): void {
    const target = resolveAdjacentTrackIndex(this.items.length, this.activeIndex, 'next', this.repeat);
    if (target >= 0) this.goTo(target);
  }

  /** Moves to the previous playlist track (wrapping under `repeat="all"`). */
  previous(): void {
    const target = resolveAdjacentTrackIndex(this.items.length, this.activeIndex, 'previous', this.repeat);
    if (target >= 0) this.goTo(target);
  }

  /** Toggles `muted` state. */
  toggleMute(): void {
    this.muted = !this.muted;
    const audio = this.getAudioElement();
    if (audio) audio.muted = this.muted;
    this.syncCustomStates();
  }

  /** Updates `playbackRate` (clamped to `[0.0625, 16]`) and emits `lr-rate-change` when changed. */
  setPlaybackRate(rate: number): void {
    const previous = this._playbackRate;
    const next = finiteRange(rate, previous, MIN_NATIVE_PLAYBACK_RATE, MAX_NATIVE_PLAYBACK_RATE);
    this.playbackRate = next;
    if (next !== previous) {
      this.mediaSessionController.syncPositionState();
      this.emit('lr-rate-change', { rate: next });
    }
  }

  /** Updates `volume` (clamped to `[0, 1]`) and syncs it to the native `<audio>` element. */
  setVolume(volume: number): void {
    const next = finiteRange(volume, this._volume, 0, 1);
    this.volume = next;
  }

  /** Focuses the primary play/pause button (or the first enabled interactive control if disabled). */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const playButton = this.shadowRoot?.querySelector<HTMLButtonElement>('[part="play-button"]');
    if (playButton && !playButton.disabled) {
      playButton.focus(options);
      return;
    }
    const fallback = this.shadowRoot?.querySelector<HTMLElement>(
      'button:not(:disabled), a[href], select:not(:disabled), input:not(:disabled)',
    );
    fallback?.focus(options);
  }

  /** Blurs whichever internal control currently holds shadow focus. */
  override blur(): void {
    const active = this.shadowRoot?.activeElement as HTMLElement | null | undefined;
    active?.blur();
  }

  /** Forwards a host `click()` to the play/pause button. */
  override click(): void {
    if (deferClick(this)) return;
    this.shadowRoot?.querySelector<HTMLButtonElement>('[part="play-button"]')?.click();
  }

  private syncCustomStates(): void {
    setCustomState(this.internals, 'playing', this.isPlaying);
    setCustomState(this.internals, 'muted', this.muted);
    setCustomState(this.internals, 'error', this.errorCode !== null);
    setCustomState(this.internals, 'empty', this.isEmpty);
    setCustomState(this.internals, 'compact', this.compact);
  }

  private validateActiveSource(notify: boolean): void {
    const raw = this.activeRawSrc.trim();
    if (raw === '') {
      this.resolvedSafeSrc = null;
      this.errorCode = null;
      return;
    }
    const safe = safeMediaSrcFor(this, raw);
    if (safe === null) {
      this.resolvedSafeSrc = null;
      const wasUnsafe = this.errorCode === 'unsafe-src';
      this.errorCode = 'unsafe-src';
      if (notify && !wasUnsafe) {
        this.updateNotices.push(() => this.reportUnsafeSource());
      }
      return;
    }
    this.resolvedSafeSrc = safe;
    if (this.errorCode === 'unsafe-src') {
      this.errorCode = null;
    }
  }

  private reportUnsafeSource(): void {
    if (!this.isConnected || this.errorCode !== 'unsafe-src') return;
    const generation = this.sourceGeneration;
    const source = this.activeRawSrc;
    this.emit('lr-render-error', { error: new Error('The audio source URL was rejected.'), code: 'unsafe-src' });
    if (this.isConnected && generation === this.sourceGeneration && source === this.activeRawSrc) {
      this.announce('assertive', this.localize('audioPlayerErrorLoad'));
    }
  }

  private prepareAudioSourceState(keepPendingResume: boolean): void {
    const targetSrc = this.resolvedSafeSrc;
    if (targetSrc === this.appliedAudioSrc) return;

    this.sourceGeneration += 1;
    const wasPlaying = this.isPlaying;
    this.isPlaying = false;
    this._duration = 0;

    if (!keepPendingResume) {
      this._currentTime = 0;
      this.pendingResumeTime = null;
    } else if (this._currentTime > 0) {
      this.pendingResumeTime = this._currentTime;
    }

    if (targetSrc !== null) {
      this.errorCode = null;
    }
    // The native pause arrives late, or not at all for a replaced URL.
    if (wasPlaying) {
      const generation = this.sourceGeneration;
      const source = this.activeRawSrc;
      this.updateNotices.push(() => {
        if (this.isConnected && generation === this.sourceGeneration && source === this.activeRawSrc) {
          this.emit('lr-pause');
        }
      });
    }
  }

  private syncAudioElementSource(audio: HTMLAudioElement): void {
    const targetSrc = this.resolvedSafeSrc;
    if (targetSrc === this.appliedAudioSrc) {
      if (this.pendingResumeTime !== null && audio.readyState >= 1) {
        this.flushPendingResume(audio, this.pendingResumeTime);
      }
      return;
    }

    if (targetSrc === null) {
      this.clearAudioSource(audio);
      return;
    }

    this.appliedAudioSrc = targetSrc;
    audio.src = targetSrc;
    this.applyAudioPreferences(audio);
  }

  private clearAudioSource(audio: HTMLAudioElement): void {
    audio.pause();
    this.appliedAudioSrc = null;
    if (audio.hasAttribute('src')) {
      audio.removeAttribute('src');
      this.loadAudio(audio);
    }
  }

  private applyAudioPreferences(audio: HTMLAudioElement): void {
    if (audio.playbackRate !== this._playbackRate) {
      audio.playbackRate = this._playbackRate;
    }
    if (audio.volume !== this._volume) {
      audio.volume = this._volume;
    }
    if (audio.muted !== this.muted) {
      audio.muted = this.muted;
    }
  }

  /** Moves to `seconds`, at most `max` of the current source. A source that is still to be applied
   *  has no known length and must not move the audio it replaces. */
  private moveTo(seconds: number, max: number): number {
    if (this.sourceChangePending) {
      this._currentTime = finiteRange(seconds, 0, 0);
      this.pendingResumeTime = this._currentTime;
      this.resumesNextSource = true;
    } else {
      this._currentTime = finiteRange(seconds, 0, 0, max);
      this.applyCurrentTimeToAudio(this._currentTime);
    }
    return this._currentTime;
  }

  private applyCurrentTimeToAudio(target: number): void {
    const audio = this.getAudioElement();
    if (!audio || audio.readyState < 1) {
      this.pendingResumeTime = target;
      return;
    }
    try {
      audio.currentTime = target;
      this.pendingResumeTime = null;
    } catch {
      this.pendingResumeTime = target;
    }
  }

  private flushPendingResume(audio: HTMLAudioElement, pending: number): void {
    const duration = this.duration;
    const clamped = duration > 0 ? finiteRange(pending, 0, 0, duration) : finiteRange(pending, 0, 0);
    this.pendingResumeTime = null;
    this._currentTime = clamped;
    try {
      audio.currentTime = clamped;
    } catch {
      // Leave internal position updated even if the underlying engine defers seeking.
    }
  }

  /** Calls `play()` at once, in the caller's task. */
  private startNativePlay(audio: HTMLAudioElement): Promise<void> {
    try {
      return Promise.resolve(audio.play());
    } catch (error) {
      return Promise.reject(error);
    }
  }

  private invokeNativePlay(audio: HTMLAudioElement, generation: number): Promise<void> {
    return this.startNativePlay(audio).catch((error: unknown) => {
      this.handlePlaybackRejection(error, generation);
    });
  }

  private handlePlaybackRejection(error: unknown, generation: number): void {
    if (isAbortError(error) || !this.isConnected || generation !== this.sourceGeneration) {
      return;
    }
    // The failed load has already been reported by the audio element's own error event.
    if (this.errorCode === 'load-failed') return;
    if ((error as { name?: unknown } | null | undefined)?.name === 'NotSupportedError') {
      // No usable source: some browsers reject before they fire that event, which is then not news.
      this.loadFailureFromPlay = generation;
      this.reportLoadFailure(error);
      return;
    }
    this.isPlaying = false;
    this.errorCode = 'playback-failed';
    this.syncCustomStates();
    this.mediaSessionController.handlePause();
    this.emit('lr-render-error', { error, code: 'playback-failed' });
    this.announce('assertive', this.localize('audioPlayerErrorPlayback'));
  }

  /** Whether no event listener selected another track or source since `generation`. */
  private isTrackCurrent(index: number, generation: number): boolean {
    return generation === this.sourceGeneration && index === this.activeIndex && !this.sourceChangePending;
  }

  private switchTrack(previousIndex: number, nextIndex: number, shouldPlay: boolean): void {
    const wasPlaying = this.isPlaying;
    const nextItem = this.items[nextIndex]!;
    const audio = this.getAudioElement();

    this._activeIndex = nextIndex;
    this._currentTime = 0;
    this._duration = 0;
    this.pendingResumeTime = null;
    this.sourceGeneration += 1;
    const generation = this.sourceGeneration;

    const rawSrc = nextItem.src.trim();
    const safeSrc = rawSrc === '' ? null : safeMediaSrcFor(this, rawSrc);
    const unsafe = safeSrc === null && rawSrc !== '';

    this.resolvedSafeSrc = safeSrc;
    this.errorCode = unsafe ? 'unsafe-src' : null;
    if (safeSrc === null || !shouldPlay) this.isPlaying = false;
    // Everything is settled before the first event: a listener may select yet another track.
    this.requestUpdate('activeIndex', previousIndex);
    if (audio && safeSrc === null) {
      this.clearAudioSource(audio);
    } else if (audio) {
      this.appliedAudioSrc = safeSrc;
      audio.src = safeSrc!;
      this.applyAudioPreferences(audio);
      if (shouldPlay) void this.invokeNativePlay(audio, generation);
    }
    this.syncCustomStates();
    if (!this.isPlaying) this.mediaSessionController.handlePause();
    this.mediaSessionController.syncTrack();

    if (wasPlaying && !this.isPlaying) this.emit('lr-pause');
    if (unsafe && this.isTrackCurrent(nextIndex, generation)) this.reportUnsafeSource();
    if (!this.isTrackCurrent(nextIndex, generation)) return;
    this.emit('lr-track-change', {
      previousIndex,
      currentIndex: nextIndex,
      item: cloneFrozenAudioItem(nextItem),
    });
    if (safeSrc === null || !this.isTrackCurrent(nextIndex, generation)) return;
    const title = this.resolveItemTitle(nextItem, nextIndex);
    this.announce('polite', this.localize('audioPlayerNowPlaying', undefined, { title }));
  }

  private readonly onNativePlay = (): void => {
    this.isPlaying = true;
    if (this.errorCode === 'playback-failed' || this.errorCode === 'load-failed') {
      this.errorCode = null;
    }
    this.syncCustomStates();
    this.mediaSessionController.handlePlay();
    this.emit('lr-play');
  };

  private readonly onNativePause = (): void => {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.syncCustomStates();
    this.mediaSessionController.handlePause();
    this.emit('lr-pause');
  };

  private readonly onNativeEnded = (event: Event): void => {
    if (!this.isConnected) return;
    const audio = event.currentTarget as HTMLAudioElement;

    this.isPlaying = false;
    this.syncCustomStates();
    this.mediaSessionController.handlePause();

    const generation = this.sourceGeneration;
    const endedIndex = this.activeIndex;
    this.emit('lr-ended');
    // A track the listener chose wins over the automatic one, also when it is not applied yet.
    if (!this.isConnected || !this.isTrackCurrent(endedIndex, generation)) return;
    if (this.withoutAutoAdvance) return;

    const transition = resolveEndedTransition(this.items.length, this.activeIndex, this.repeat);
    if (transition.kind === 'stop') return;
    if (transition.kind === 'playlist-end') {
      this.emit('lr-playlist-end');
      return;
    }
    if (transition.kind === 'restart') {
      if (!this.resolvedSafeSrc) return;
      this._currentTime = 0;
      this.pendingResumeTime = null;
      try {
        audio.currentTime = 0;
      } catch {
        // Proceed with synchronous replay even when currentTime assignment throws.
      }
      this.applyAudioPreferences(audio);
      // Synchronous replay inside the ended tick preserves locked-screen playback continuity.
      void this.invokeNativePlay(audio, this.sourceGeneration);
      return;
    }
    // Synchronous next-track src assignment and play() inside the ended callback preserves
    // background and locked-screen playback across mobile browsers.
    this.switchTrack(this.activeIndex, transition.nextIndex, true);
  };

  private readonly onNativeLoadedMetadata = (event: Event): void => {
    const audio = event.currentTarget as HTMLAudioElement;
    const nativeDuration = finitePositiveDuration(audio.duration);
    if (nativeDuration > 0) {
      this._duration = nativeDuration;
    }
    if (this.errorCode === 'load-failed') {
      this.errorCode = null;
      this.syncCustomStates();
    }
    if (this.pendingResumeTime !== null) {
      this.flushPendingResume(audio, this.pendingResumeTime);
    }
    this.mediaSessionController.syncPositionState();
    this.requestUpdate();
  };

  private readonly onNativeDurationChange = (event: Event): void => {
    const audio = event.currentTarget as HTMLAudioElement;
    const nativeDuration = finitePositiveDuration(audio.duration);
    if (nativeDuration > 0 && nativeDuration !== this._duration) {
      this._duration = nativeDuration;
      this.mediaSessionController.syncPositionState();
      this.requestUpdate();
    }
  };

  private readonly onNativeTimeUpdate = (event: Event): void => {
    const audio = event.currentTarget as HTMLAudioElement;
    if (this.pendingResumeTime !== null) {
      if (audio.readyState < 1) return;
      this.flushPendingResume(audio, this.pendingResumeTime);
    }
    const nativeDuration = finitePositiveDuration(audio.duration);
    if (nativeDuration > 0) {
      this._duration = nativeDuration;
    }
    this._currentTime = finiteRange(audio.currentTime, this._currentTime, 0, this.seekLimit());
    this.requestUpdate();
    this.emit('lr-time-change', {
      currentTime: this._currentTime,
      duration: this.duration,
    });
  };

  private readonly onNativeSeeked = (event: Event): void => {
    const audio = event.currentTarget as HTMLAudioElement;
    this._currentTime = finiteRange(audio.currentTime, this._currentTime, 0, this.seekLimit());
    this.mediaSessionController.syncPositionState();
  };

  private readonly onNativeVolumeChange = (event: Event): void => {
    const audio = event.currentTarget as HTMLAudioElement;
    const nativeVolume = finiteRange(audio.volume, this._volume, 0, 1);
    if (nativeVolume !== this._volume) {
      const old = this._volume;
      this._volume = nativeVolume;
      repairReflectedNumber(this, 'volume', nativeVolume);
      this.requestUpdate('volume', old);
    }
    if (audio.muted !== this.muted) {
      this.muted = audio.muted;
      this.syncCustomStates();
    }
  };

  private readonly onNativeRateChange = (event: Event): void => {
    const audio = event.currentTarget as HTMLAudioElement;
    const nativeRate = finiteRange(
      audio.playbackRate,
      this._playbackRate,
      MIN_NATIVE_PLAYBACK_RATE,
      MAX_NATIVE_PLAYBACK_RATE,
    );
    if (nativeRate !== this._playbackRate) {
      const old = this._playbackRate;
      this._playbackRate = nativeRate;
      repairReflectedNumber(this, 'playback-rate', nativeRate);
      this.requestUpdate('playbackRate', old);
      this.mediaSessionController.syncPositionState();
      this.emit('lr-rate-change', { rate: nativeRate });
    }
  };

  private readonly onNativeError = (event: Event): void => {
    if (this.resolvedSafeSrc === null) return;
    const reported = this.loadFailureFromPlay === this.sourceGeneration && this.errorCode === 'load-failed';
    this.loadFailureFromPlay = -1;
    if (!reported) this.reportLoadFailure((event.currentTarget as HTMLAudioElement).error ?? undefined);
  };

  private reportLoadFailure(error: unknown): void {
    this.isPlaying = false;
    this.errorCode = 'load-failed';
    this.syncCustomStates();
    this.mediaSessionController.handlePause();
    this.emit('lr-render-error', { error: error ?? new Error('The audio failed to load.'), code: 'load-failed' });
    this.announce('assertive', this.localize('audioPlayerErrorLoad'));
  }

  private readonly onPlayClick = (): void => {
    void this.togglePlay();
  };

  private readonly onSkipBackwardClick = (): void => {
    this.skipBackward();
  };

  private readonly onSkipForwardClick = (): void => {
    this.skipForward();
  };

  private readonly onPreviousClick = (): void => {
    this.previous();
  };

  private readonly onNextClick = (): void => {
    this.next();
  };

  private readonly onSeekInput = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    this.seek(Number(input.value));
  };

  private readonly onRateSelectChange = (event: Event): void => {
    const select = event.currentTarget as HTMLSelectElement;
    this.setPlaybackRate(Number(select.value));
  };

  private readonly onMuteClick = (): void => {
    this.toggleMute();
  };

  private readonly onVolumeInput = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    const next = finiteRange(Number(input.value), this._volume, 0, 1);
    if (next > 0 && this.muted) {
      this.muted = false;
    }
    this.setVolume(next);
    const audio = this.getAudioElement();
    if (audio && audio.muted !== this.muted) {
      audio.muted = this.muted;
    }
    this.syncCustomStates();
  };

  private readonly onCloseClick = (): void => {
    this.emit('lr-close');
  };

  private readonly onPlaylistItemClick = (event: MouseEvent): void => {
    const button = event.currentTarget as HTMLButtonElement;
    const index = Number(button.dataset['index']);
    if (this.renderedItems === this.items) {
      this.goTo(index);
      return;
    }
    // The list changed after these rows were rendered: only an id that is unique in both still names the clicked track.
    const id = this.renderedItems[index]?.id;
    if (id === undefined) return;
    const [rendered, current] = [this.renderedItems, this.items].map((list) =>
      list.flatMap((item, position) => (item.id === id ? [position] : [])));
    if (rendered!.length === 1 && current!.length === 1) this.goTo(current![0]!);
  };

  private readonly onPlaylistKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const buttons = [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="playlist-item"]')];
    const currentIndex = buttons.indexOf(event.target as HTMLButtonElement);
    if (currentIndex < 0) return;
    const targetIndex = resolveListMove(event, {
      count: buttons.length,
      current: currentIndex,
      orientation: 'vertical',
    });
    if (targetIndex === null) return;
    event.preventDefault();
    buttons[targetIndex]!.focus();
  };

  private resolveRegionLabel(): string {
    const hostLabel = hostAriaLabel(this);
    if (hostLabel !== null) return hostLabel;
    const trimmed = this.label.trim();
    return trimmed !== '' ? trimmed : this.localize('audioPlayerLabel');
  }

  private resolveItemTitle(item: LyraAudioPlayerItem, index: number): string {
    const trimmed = item.title.trim();
    if (trimmed !== '') return trimmed;
    const formatted = getNumberFormat(this.effectiveLocale, { maximumFractionDigits: 0 }).format(index + 1);
    return this.localize('audioPlayerUntitledTrack', undefined, { position: formatted });
  }

  private resolveDisplayTitle(): string {
    const item = this.activeItem;
    if (item) return this.resolveItemTitle(item, this.activeIndex);
    return this.heading.trim();
  }

  private resolveDisplaySubtitle(): string {
    const item = this.activeItem;
    if (item) {
      return formatTrackSubtitle(item.artist, item.album, this.localize('accessibleLabelSeparator'));
    }
    return this.subtitle.trim();
  }

  private resolveDownloadHref(): string | null {
    if (!this.withDownload) return null;
    const candidate = this.activeItem?.downloadUrl ?? this.activeRawSrc;
    return safeDownloadHref(candidate, this.ownerDocument?.defaultView?.URL);
  }

  private resolveErrorMessage(): string {
    return this.errorCode === 'playback-failed'
      ? this.localize('audioPlayerErrorPlayback')
      : this.localize('audioPlayerErrorLoad');
  }

  protected override render(): TemplateResult {
    const locale = this.effectiveLocale;
    const intFormat = getNumberFormat(locale, { maximumFractionDigits: 0 });
    const regionLabel = this.resolveRegionLabel();
    const displayTitle = this.resolveDisplayTitle();
    const displaySubtitle = this.resolveDisplaySubtitle();
    const downloadHref = this.resolveDownloadHref();
    const downloadRel = resolveGuardedRel('noopener noreferrer', undefined);

    const hasPlaylist = this.items.length > 0;
    const canPrevious = resolveAdjacentTrackIndex(this.items.length, this.activeIndex, 'previous', this.repeat) >= 0;
    const canNext = resolveAdjacentTrackIndex(this.items.length, this.activeIndex, 'next', this.repeat) >= 0;
    const playable = this.canPlay;
    const duration = this.duration;
    const seekMax = duration > 0 ? duration : 0;
    const seekValue = duration > 0 ? Math.min(this._currentTime, duration) : 0;
    const seekDisabled = !playable || duration <= 0;

    const formattedCurrent = formatMediaTime(this._currentTime, locale);
    const formattedDuration = formatMediaTime(duration, locale);
    const timeValueText = this.localize('audioPlayerTimePosition', undefined, {
      current: formattedCurrent,
      duration: formattedDuration,
    });

    const skipBackLabel = intFormat.format(this._skipBackwardSeconds);
    const skipForwardLabel = intFormat.format(this._skipForwardSeconds);
    const skipBackAria = this.localize('audioPlayerSkipBackward', undefined, { seconds: skipBackLabel });
    const skipForwardAria = this.localize('audioPlayerSkipForward', undefined, { seconds: skipForwardLabel });

    const rateChoices = withCurrentRate(this.rates, this._playbackRate);
    const effectiveVolume = this.muted ? 0 : this._volume;
    const muteLabel = this.muted ? this.localize('audioPlayerUnmute') : this.localize('audioPlayerMute');
    const playLabel = this.isPlaying ? this.localize('pause') : this.localize('play');
    const showPlaylist = hasPlaylist && !this.withoutPlaylist && !this.compact;

    return html`
      <div part="base" role="region" aria-label=${ifDefined(regionLabel || undefined)}>
        <audio
          part="audio"
          preload=${this.preload}
          ?muted=${this.muted}
          ?autoplay=${this.autoplay}
          @play=${this.onNativePlay}
          @pause=${this.onNativePause}
          @ended=${this.onNativeEnded}
          @loadedmetadata=${this.onNativeLoadedMetadata}
          @durationchange=${this.onNativeDurationChange}
          @timeupdate=${this.onNativeTimeUpdate}
          @seeked=${this.onNativeSeeked}
          @volumechange=${this.onNativeVolumeChange}
          @ratechange=${this.onNativeRateChange}
          @error=${this.onNativeError}
        ></audio>

        <div part="header">
          <div class="header-lead">
            <slot name="header"></slot>
            ${displayTitle !== '' || displaySubtitle !== ''
              ? html`
                  <div class="track-meta">
                    ${displayTitle !== ''
                      ? html`<span part="title" dir="auto">${displayTitle}</span>`
                      : nothing}
                    ${displaySubtitle !== ''
                      ? html`<span part="subtitle" dir="auto">${displaySubtitle}</span>`
                      : nothing}
                  </div>
                `
              : nothing}
          </div>
          <div class="header-actions">
            <slot name="actions"></slot>
            ${downloadHref !== null
              ? html`
                  <a
                    part="download-button"
                    href=${downloadHref}
                    download
                    rel=${ifDefined(downloadRel)}
                    aria-label=${this.localize('download')}
                    title=${this.localize('download')}
                  >${downloadIcon()}</a>
                `
              : nothing}
            ${this.withClose
              ? html`
                  <button
                    part="close-button"
                    type="button"
                    aria-label=${this.localize('close')}
                    title=${this.localize('close')}
                    @click=${this.onCloseClick}
                  >${closeIcon()}</button>
                `
              : nothing}
          </div>
        </div>

        <div part="controls" role="group" aria-label=${this.localize('audioPlayerControls')}>
          <div part="progress">
            <span part="time-current">${formattedCurrent}</span>
            <input
              part="seek"
              type="range"
              min="0"
              max=${String(seekMax)}
              step="1"
              .value=${live(String(seekValue))}
              ?disabled=${seekDisabled}
              aria-label=${this.localize('audioPlayerSeek')}
              aria-valuetext=${timeValueText}
              @input=${this.onSeekInput}
            />
            <span part="time-duration">${formattedDuration}</span>
          </div>

          <div class="controls-row">
            <div part="transport">
              ${hasPlaylist
                ? html`
                    <button
                      part="previous-button"
                      type="button"
                      ?disabled=${!canPrevious}
                      aria-label=${this.localize('audioPlayerPreviousTrack')}
                      title=${this.localize('audioPlayerPreviousTrack')}
                      @click=${this.onPreviousClick}
                    >${previousTrackGlyph()}</button>
                  `
                : nothing}
              <button
                part="skip-backward-button"
                type="button"
                ?disabled=${!playable}
                aria-label=${skipBackAria}
                title=${skipBackAria}
                @click=${this.onSkipBackwardClick}
              ><span class="skip-icon" aria-hidden="true">${retryIcon()}</span><span class="skip-label" aria-hidden="true">${skipBackLabel}</span></button>
              <button
                part="play-button"
                type="button"
                ?disabled=${!playable}
                aria-label=${playLabel}
                title=${playLabel}
                @click=${this.onPlayClick}
              >${this.isPlaying ? pauseIcon() : playIcon()}</button>
              <button
                part="skip-forward-button"
                type="button"
                ?disabled=${!playable}
                aria-label=${skipForwardAria}
                title=${skipForwardAria}
                @click=${this.onSkipForwardClick}
              ><span class="skip-label" aria-hidden="true">${skipForwardLabel}</span><span class="skip-icon" aria-hidden="true">${rotateIcon()}</span></button>
              ${hasPlaylist
                ? html`
                    <button
                      part="next-button"
                      type="button"
                      ?disabled=${!canNext}
                      aria-label=${this.localize('audioPlayerNextTrack')}
                      title=${this.localize('audioPlayerNextTrack')}
                      @click=${this.onNextClick}
                    >${nextTrackGlyph()}</button>
                  `
                : nothing}
            </div>

            <div class="secondary-controls">
              <span class="rate-select-wrapper">
                <select
                  part="rate-select"
                  aria-label=${this.localize('audioPlayerPlaybackRate')}
                  .value=${live(String(this._playbackRate))}
                  @change=${this.onRateSelectChange}
                >
                  ${rateChoices.map(
                    (rate) => html`
                      <option value=${String(rate)} ?selected=${rate === this._playbackRate}>
                        ${this.localize('audioPlayerRateOption', undefined, {
                          rate: formatPlaybackRate(rate, locale),
                        })}
                      </option>
                    `,
                  )}
                </select>
                <span class="rate-select-chevron" aria-hidden="true">${chevronIcon()}</span>
              </span>

              <div part="volume-control">
                <button
                  part="mute-button"
                  type="button"
                  aria-pressed=${this.muted ? 'true' : 'false'}
                  aria-label=${muteLabel}
                  title=${muteLabel}
                  @click=${this.onMuteClick}
                >${this.muted ? volumeMutedGlyph() : volumeGlyph()}</button>
                <input
                  part="volume"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  .value=${live(String(effectiveVolume))}
                  aria-label=${this.localize('audioPlayerVolume')}
                  @input=${this.onVolumeInput}
                />
              </div>
            </div>
          </div>
        </div>

        ${this.errorCode !== null
          ? html`<p part="error">${this.resolveErrorMessage()}</p>`
          : this.isEmpty
            ? html`<p part="empty">${this.localize('audioPlayerEmpty')}</p>`
            : nothing}

        ${showPlaylist
          ? html`
              <ul
                part="playlist"
                role="list"
                aria-label=${this.localize('audioPlayerPlaylist')}
                @keydown=${this.onPlaylistKeyDown}
              >
                ${guard([
                  this.items,
                  this.activeIndex,
                  locale,
                  this.localize('accessibleLabelSeparator'),
                  this.localize('audioPlayerUntitledTrack', undefined, { position: '' }),
                ], () => this.items.map((item, index) => {
                  const isCurrent = index === this.activeIndex;
                  const title = this.resolveItemTitle(item, index);
                  const meta = formatTrackSubtitle(
                    item.artist,
                    item.album,
                    this.localize('accessibleLabelSeparator'),
                  );
                  const rowDuration = finitePositiveDuration(item.duration);
                  return html`
                    <li>
                      <button
                        part="playlist-item"
                        type="button"
                        data-index=${String(index)}
                        aria-current=${isCurrent ? 'true' : nothing}
                        @click=${this.onPlaylistItemClick}
                      >
                        <span part="playlist-index">${intFormat.format(index + 1)}</span>
                        <span class="playlist-copy">
                          <span part="playlist-title" dir="auto">${title}</span>
                          ${meta !== ''
                            ? html`<span part="playlist-meta" dir="auto">${meta}</span>`
                            : nothing}
                        </span>
                        ${rowDuration > 0
                          ? html`<span part="playlist-duration">${formatMediaTime(rowDuration, locale)}</span>`
                          : nothing}
                      </button>
                    </li>
                  `;
                }))}
              </ul>
            `
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-audio-player': LyraAudioPlayer;
  }
}
