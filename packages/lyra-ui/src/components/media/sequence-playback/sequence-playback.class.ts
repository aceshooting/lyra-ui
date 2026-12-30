import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { live } from 'lit/directives/live.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { chevronIcon, playIcon, pauseIcon } from '../../../internal/icons.js';
import { devWarnOnce, warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { finiteCount, finiteDuration, finiteRange, isSliderKey, MAX_TIMEOUT_MS } from '../../../internal/numbers.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { MAX_NATIVE_PLAYBACK_RATE, MIN_NATIVE_PLAYBACK_RATE } from '../../../internal/media-controller.js';
import { relayFocusEvent } from '../../../internal/focus-relay.js';
import { preserveRangeKeyboardShortcut, resolveTimeRangeKeyboardTarget } from '../../../internal/range-keyboard-shortcut.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { styles } from './sequence-playback.styles.js';
import { registerSequencePlayback, type SequencePlaybackCommands, type SequencePlaybackOwner, type SequencePlaybackProjection } from '../../../internal/sequence-playback-binding.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_avPlayerPlaybackRate, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerRateOption, LYRA_DEFAULT_play, LYRA_DEFAULT_playbackFirst, LYRA_DEFAULT_playbackLast, LYRA_DEFAULT_playbackPosition, LYRA_DEFAULT_playbackStepPosition } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_next, LYRA_DEFAULT_pause, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

type TransportAction = 'first' | 'previous' | 'next' | 'last';

const DEFAULT_INTERVAL_MS = 900;
const MIN_INTERVAL_MS = 16; // ~one animation frame; prevents a near-zero-delay tick loop
const INVALID_INTERVAL_WARNING_KEY = 'lyra-sequence-playback-invalid-interval';
const INVALID_INTERVAL_WARNING =
  '<lr-sequence-playback>: interval-ms is outside the supported timer range and the timer delay was clamped.';

function warnInvalidInterval(): void {
  devWarnOnce(INVALID_INTERVAL_WARNING_KEY, INVALID_INTERVAL_WARNING);
}

/** Timer cadence of continuous time-mode playback (about one animation frame). */
const TIME_FRAME_MS = 16;
const DEFAULT_SEEK_STEP_MS = 5000;
/** The largest epoch-millisecond span a `Date` can represent. */
const MAX_TIME_MS = 8.64e15;
const MAX_RATES = 32;
const DEFAULT_RATES: readonly number[] = Object.freeze([0.5, 1, 1.5, 2]);

/** Snapshots a caller rate list: finite rates inside the native media range, deduplicated and
 *  bounded. Only own data entries are read, so accessors, holes and throwing proxy traps are
 *  skipped; a non-array, or one whose length cannot be read, falls back to the default choices. */
function normalizeRates(value: unknown): readonly number[] {
  if (!isRuntimeArray(value)) return DEFAULT_RATES;
  const length = readOwnArrayLength(value);
  if (length === undefined) return DEFAULT_RATES;
  const result: number[] = [];
  for (let index = 0; index < Math.min(length, MAX_RATES); index++) {
    const candidate = readOwnDataValue(value, index);
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= MIN_NATIVE_PLAYBACK_RATE &&
      candidate <= MAX_NATIVE_PLAYBACK_RATE && !result.includes(candidate)) result.push(candidate);
  }
  return Object.freeze(result);
}

/** Formats a zero-based sequence index as caller-owned plain text. */
export type SequencePlaybackValueFormatter = (currentIndex: number) => string | null | undefined;

export interface LyraSequencePlaybackStepDetail {
  currentIndex: number;
}

export interface LyraSequencePlaybackSeekDetail {
  /** The new position, in milliseconds from the start of the timeline. */
  timeMs: number;
}

export interface LyraSequencePlaybackRateDetail {
  /** The new playback-rate multiplier. */
  rate: number;
}

export interface LyraSequencePlaybackEventMap {
  'lr-play': CustomEvent<null>;
  'lr-pause': CustomEvent<null>;
  'lr-sequence-step': CustomEvent<LyraSequencePlaybackStepDetail>;
  'lr-sequence-seek': CustomEvent<LyraSequencePlaybackSeekDetail>;
  'lr-sequence-rate': CustomEvent<LyraSequencePlaybackRateDetail>;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * `<lr-sequence-playback>` — steps a current index through `[0, itemCount)` on a fixed
 * interval (play/pause), the common building block behind ad-hoc
 * play-timers in time-series dashboards.
 *
 * A positive `duration-ms` opts into time mode: the slider scrubs a continuous `current-time-ms`
 * position, playback advances it in real time scaled by `playback-rate`, and a localized
 * elapsed/total readout (the `time` part) also supplies the slider's value text. With items, the
 * current index follows the position, each item owning an equal share of the duration.
 * `with-rate` adds a playback-rate choice in either mode.
 *
 * @customElement lr-sequence-playback
 * @slot play-icon - Decorative play glyph shown while paused; rendered inert and `aria-hidden` inside the
 *   play/pause button, so it must not be a second interactive control. The built-in glyph is the fallback.
 * @slot pause-icon - Decorative pause glyph shown while playing, through the same inert layer.
 * @event lr-play - Fired when playback starts.
 * @event lr-pause - Fired when playback stops (including auto-pause).
 * @event lr-sequence-step - `detail: { currentIndex }`, fired on every tick and manual step.
 * @event lr-sequence-seek - `detail: { timeMs }`, fired in time mode when the position jumps: a seek
 *   from the slider, keyboard, `seek()` or a step method, or a loop wrap. Continuous advance during
 *   playback does not fire it; read `currentTimeMs` instead.
 * @event lr-sequence-rate - `detail: { rate }`, fired when the rate choice, or a bound clock,
 *   changes the playback rate. Assigning `playbackRate` does not fire it.
 * @event {FocusEvent} blur - Relayed once from an internal playback control as a bubbling,
 *   composed native event.
 * @event {FocusEvent} focus - Relayed once from an internal playback control as a bubbling,
 *   composed native event.
 * @csspart base - The playback controls wrapper.
 * @csspart play-button - The play/pause button; disabled resting paint is retained under hover and press.
 * @csspart transport - The optional row of four frame navigation buttons.
 * @csspart transport-button - A frame navigation button.
 * @csspart first-button - The first-item button.
 * @csspart previous-button - The previous-item button.
 * @csspart next-button - The next-item button.
 * @csspart last-button - The last-item button.
 * @csspart slider - The playback position slider.
 * @csspart value - Optional non-live position readout shown by `with-value`.
 * @csspart time - The non-live elapsed/total readout shown in time mode.
 * @csspart rate - The playback-rate `<select>` shown by `with-rate`.
 * @cssprop [--lr-sequence-playback-icon-size=calc(var(--lr-icon-button-size) * 0.35)] - Font size of the
 *   play/pause glyph and the transport-button glyphs, derived from the shared icon-button hit-target
 *   size.
 * @cssprop [--lr-sequence-playback-value-font-family=inherit] - Font family of the `value` readout.
 * @cssprop [--lr-sequence-playback-value-font-size=var(--lr-font-size-sm)] - Font size of the `value` readout.
 * @cssprop [--lr-sequence-playback-value-font-weight=inherit] - Font weight of the `value` readout.
 * @cssprop [--lr-sequence-playback-value-min-width=0] - Minimum inline size of the `value` readout; reserve room so a changing number does not shift the slider.
 * @cssprop [--lr-sequence-playback-value-text-align=inherit] - Text alignment of the `value` readout.
 * @cssprop [--lr-sequence-playback-rate-hover-bg=var(--lr-color-brand-quiet)] - Background of the
 *   hovered `rate` select; the pressed state mixes from it unless its own token is set.
 * @cssprop [--lr-sequence-playback-rate-active-bg=color-mix(in oklab, var(--lr-sequence-playback-rate-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background of the pressed `rate` select.
 * @cssprop [--lr-sequence-playback-play-button-hover-border-color=var(--lr-color-brand)] - Hovered
 *   play/pause and transport button border color; read as an inline fallback so an ancestor value
 *   inherits.
 * @cssprop --lr-sequence-playback-play-button-active-bg - Pressed play/pause and transport button
 *   background. Defaults to the existing surface active mix; read as an inline fallback so an
 *   ancestor value inherits.
 * @cssprop [--lr-sequence-playback-play-button-active-border-color=var(--lr-color-brand)] - Pressed
 *   play/pause and transport button border color; read as an inline fallback so an ancestor value
 *   inherits.
 * @status stable
 * @since 9.0.0
 */
export class LyraSequencePlayback extends LyraElement<LyraSequencePlaybackEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    avPlayerPlaybackRate: LYRA_DEFAULT_avPlayerPlaybackRate,
    avPlayerPosition: LYRA_DEFAULT_avPlayerPosition,
    avPlayerRateOption: LYRA_DEFAULT_avPlayerRateOption,
    next: LYRA_DEFAULT_next,
    pause: LYRA_DEFAULT_pause,
    play: LYRA_DEFAULT_play,
    playbackFirst: LYRA_DEFAULT_playbackFirst,
    playbackLast: LYRA_DEFAULT_playbackLast,
    playbackPosition: LYRA_DEFAULT_playbackPosition,
    playbackStepPosition: LYRA_DEFAULT_playbackStepPosition,
    previous: LYRA_DEFAULT_previous,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  static override styles = [LyraElement.styles, styles];

  /** `playing` is reflected output, not input. */
  protected static readonly knownUnobservedAttributes: readonly string[] = ['playing'];

  /** Total number of sequence items; the current-index range is `[0, itemCount)`. */
  @property({ converter: blankNumberConverter(0), attribute: 'item-count' }) itemCount = 0;
  /** The current sequence item, in `[0, itemCount)`. */
  @property({ converter: blankNumberConverter(0), attribute: 'current-index' }) currentIndex = 0;
  /** Delay between ticks, in milliseconds, while playing. Clamped to the timer-safe range in
   *  `scheduleTick()`. */
  @property({ converter: blankNumberConverter(DEFAULT_INTERVAL_MS), attribute: 'interval-ms' }) intervalMs = DEFAULT_INTERVAL_MS;

  /** Second spelling of `intervalMs`.
   * @deprecated Use `intervalMs` (`interval-ms`). */
  // numeric-guard-exempt: alias accessor over intervalMs, which scheduleTick() normalizes with finiteDuration()
  @property({ converter: blankNumberConverter(DEFAULT_INTERVAL_MS), attribute: 'autoplay-interval', noAccessor: true })
  get autoplayInterval(): number {
    return this.intervalMs;
  }
  set autoplayInterval(value: number) {
    warnDeprecatedUsage(this, 'property', 'autoplayInterval', 'interval-ms');
    this.intervalMs = value;
  }

  /** Stops standalone playback on the last item instead of wrapping. Starting again from that
   *  item restarts at zero. Read on every tick; dormant while a source clock owns playback. */
  @property({ type: Boolean, attribute: 'without-loop' }) withoutLoop = false;

  /** Optional synchronous, side-effect-free formatter for the normalized zero-based index.
   *  Its plain text supplies `aria-valuetext` and the optional visible value. Nullish, nonstring,
   *  or thrown results use the localized ordinal; an explicit empty string remains empty.
   *  Mutating playback during formatting discards that result without immediately retrying it. */
  @property({ attribute: false }) valueFormatter?: SequencePlaybackValueFormatter;

  /** Show a non-live position readout below the slider. Hidden by default. */
  @property({ type: Boolean, attribute: 'with-value' }) withValue = false;

  /** Show First, Previous, Next and Last buttons. Each manual transport action pauses and seeks. */
  @property({ type: Boolean, attribute: 'with-transport' }) withTransport = false;

  /** Transport starts before the first selection. With at least two items, First and Next select index zero.
   *  With fewer than two items, all four transport buttons are unavailable.
   *  Playback or a step clears this state. The scrubber keeps its normalized numeric index. */
  @property({ type: Boolean, attribute: 'before-first', reflect: true }) beforeFirst = false;

  /** Stretches the control across its container, the slider taking the width the play button and
   *  readout leave. Off by default, so the control keeps its content width. Reflects as the
   *  `full-width` attribute. */
  @property({ type: Boolean, attribute: 'full-width', reflect: true }) fullWidth = false;

  /** Timeline length in milliseconds. A positive value opts into time mode; `0` (the default) keeps
   *  index stepping. While a source clock is bound, the clock's range supplies the length and a
   *  positive value only selects time mode. */
  @property({ converter: blankNumberConverter(0), attribute: 'duration-ms' }) durationMs = 0;

  /** Time-mode position in milliseconds, clamped to `[0, durationMs]` and advanced continuously while
   *  playing. With items, the current index follows it. Ignored in index mode. */
  @property({ converter: blankNumberConverter(0), attribute: 'current-time-ms' }) currentTimeMs = 0;

  /** Time-mode keyboard seek step in milliseconds for the arrow keys; Page Up and Page Down move by
   *  the larger of three steps and a tenth of the duration. */
  @property({ converter: blankNumberConverter(DEFAULT_SEEK_STEP_MS), attribute: 'seek-step-ms' }) seekStepMs = DEFAULT_SEEK_STEP_MS;

  private _playbackRate = 1;

  /** Playback-rate multiplier, clamped to `[0.0625, 16]`; a nonfinite value resets to `1`. Time mode
   *  advances `rate` milliseconds per real millisecond; index mode divides the tick interval by it.
   *  A bound source clock's rate overrides it. */
  @property({ converter: blankNumberConverter(1), attribute: 'playback-rate', noAccessor: true })
  get playbackRate(): number {
    return this._playbackRate;
  }
  set playbackRate(value: number) {
    const old = this._playbackRate;
    this._playbackRate = finiteRange(value, 1, MIN_NATIVE_PLAYBACK_RATE, MAX_NATIVE_PLAYBACK_RATE);
    this.requestUpdate('playbackRate', old);
  }

  /** Show a playback-rate choice (the `rate` part) offering `rates`. */
  @property({ type: Boolean, attribute: 'with-rate' }) withRate = false;

  private _rates: readonly number[] = DEFAULT_RATES;

  /** Rates offered by the `rate` choice; snapshotted, deduplicated, limited to `[0.0625, 16]` and to
   *  32 entries. Only own data entries are read; holes, accessors and refused entries are skipped.
   *  An off-list current rate is inserted in order. */
  @property({ attribute: false, noAccessor: true })
  get rates(): readonly number[] {
    return this._rates;
  }
  set rates(value: readonly number[]) {
    const old = this._rates;
    this._rates = normalizeRates(value);
    this.requestUpdate('rates', old);
  }

  /**
   * Re-declared as a Lit reactive property (shadowing the inherited plain
   * `HTMLElement.hidden` IDL property) so that setting `el.hidden = true` —
   * or the `hidden` attribute — actually enters Lit's change-tracking system
   * and the `willUpdate` auto-pause guard below can see it via `changed`.
   * `reflect: true` preserves the native attribute-reflection behavior.
   */
  @property({ type: Boolean, reflect: true }) override hidden = false;

  private timer?: number;
  private timerWindow?: Window;
  private _playing = false;
  private playbackGeneration = 0;
  private indexRevision = 0;
  private formatGeneration = 0;
  private formatting = false;
  private suppressFormatter = false;
  @query('[part="play-button"]') private playButton?: HTMLButtonElement;

  private boundCommands?: SequencePlaybackCommands;
  private releaseBinding?: () => void;
  private bindingGeneration = 0;
  private boundProjection?: SequencePlaybackProjection;
  private silentRestoration = false;
  private lastAdvanceAt?: number;

  constructor() {
    super();
    registerSequencePlayback(this, {
      available: () => !this.boundCommands,
      timeMode: () => finiteRange(this.durationMs, 0, 0, MAX_TIME_MS) > 0,
      attach: (commands, released) => this.attachBinding(commands, released),
    });
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    this.formatGeneration = (this.formatGeneration ?? 0) + 1;
    this.suppressFormatter = this.formatting === true;
    super.requestUpdate(...args);
  }

  private attachBinding(commands: SequencePlaybackCommands, released: () => void): SequencePlaybackOwner {
    const count = this.itemCount, index = this.currentIndex, time = this.currentTimeMs, rate = this.playbackRate;
    const generation = ++this.bindingGeneration;
    this.playbackGeneration++;
    this.clearTimer(); this._playing = false; this.toggleAttribute('playing', false);
    this.boundCommands = commands;
    this.releaseBinding = released;
    const current = (): boolean => this.bindingGeneration === generation && this.boundCommands === commands;
    return {
      current,
      project: (value, forceStep = false, silent = false) => {
        if (!current()) return;
        const previousIndex = this.currentIndex, previousPlaying = this._playing, previousRate = this.playbackRate;
        this.boundProjection = value;
        this.itemCount = value.count; this.currentIndex = value.index; this._playing = value.playing;
        this.currentTimeMs = value.timeMs; this.playbackRate = value.rate;
        this.toggleAttribute('playing', value.playing); this.requestUpdate();
        if (value.playing || (!silent && (forceStep || previousIndex !== value.index))) this.beforeFirst = false;
        if (!silent && previousPlaying !== value.playing) this.emit(value.playing ? 'lr-play' : 'lr-pause');
        if (current() && !silent && (forceStep || previousIndex !== value.index)) this.emit('lr-sequence-step', { currentIndex: value.index });
        if (current() && !silent && value.seeked && this.timeDurationMs > 0) this.emit('lr-sequence-seek', { timeMs: this.currentTimeMs });
        if (current() && !silent && previousRate !== this.playbackRate) this.emit('lr-sequence-rate', { rate: this.playbackRate });
      },
      release: () => {
        if (!current()) return;
        this.playbackGeneration++;
        this.bindingGeneration++; this.boundCommands = undefined; this.boundProjection = undefined; this.releaseBinding = undefined;
        this.clearTimer(); this._playing = false; this.toggleAttribute('playing', false);
        this.silentRestoration = true;
        this.itemCount = finiteCount(count); this.currentIndex = finiteCount(index, 0, Math.max(0, finiteCount(count) - 1));
        this.currentTimeMs = time; this.playbackRate = rate;
        this.requestUpdate();
      },
    };
  }

  override adoptedCallback(): void {
    this.detached.flush();
    this.playbackGeneration++;
    this.releaseBinding?.();
    // Playback started while detached has no pending teardown to flush, but its timer and any
    // visibility listener still belong to the previous document.
    this.pause();
    this.clearTimer();
    super.adoptedCallback();
  }

  /** Whether playback is running. Read-only state, reflected as the `playing` attribute; use `play()`, `pause()` and `toggle()`. */
  get playing(): boolean {
    return this._playing;
  }

  private setPlaying(next: boolean): void {
    if (next === this._playing || (next && !this.canPlay)) return;
    const generation = ++this.playbackGeneration;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    const count = finiteCount(this.itemCount);
    const duration = this.timeDurationMs;
    const restartTime = next && this.withoutLoop && duration > 0 &&
      finiteRange(this.currentTimeMs, 0, 0, duration) >= duration;
    const restart = next && this.withoutLoop && duration <= 0 &&
      finiteCount(this.currentIndex, 0, this.maxIndex) === this.maxIndex;
    const leavesOverview = next && this.beforeFirst && count > 0 && finiteCount(this.currentIndex, 0, this.maxIndex) === 0;
    if (restart) this.currentIndex = 0;
    // Like the index restart, the time restart is installed before `lr-play`, so its listeners see
    // the position playback will start from; its step and seek follow unless a listener moved it.
    let restartTimeStep = false;
    if (restartTime) {
      this.timeRevision++;
      this.currentTimeMs = 0;
      if (count > 0 && this.currentIndex !== 0) {
        this.indexRevision++;
        this.currentIndex = 0;
        restartTimeStep = true;
      }
    }
    this.lastAdvanceAt = undefined;
    if (next) this.beforeFirst = false;
    this._playing = next;
    this.toggleAttribute('playing', next);
    this.requestUpdate();
    if (next) {
      const current = (): boolean => generation === this.playbackGeneration && this._playing &&
        !this.boundCommands && this.ownerDocument === document && this.isConnected === connected &&
        this.canPlay;
      const resetRevision = this.indexRevision;
      const resetTimeRevision = this.timeRevision;
      this.emit('lr-play');
      if (!current()) return;
      if ((restart || leavesOverview) && this.indexRevision === resetRevision && this.currentIndex === 0 && finiteCount(this.itemCount) > 0) {
        this.emit('lr-sequence-step', { currentIndex: 0 });
      }
      const timeKept = (): boolean => this.timeRevision === resetTimeRevision && this.currentTimeMs === 0;
      if (restartTime && timeKept()) {
        if (restartTimeStep && this.indexRevision === resetRevision && this.currentIndex === 0) {
          this.emit('lr-sequence-step', { currentIndex: 0 });
        }
        if (current() && timeKept()) this.emit('lr-sequence-seek', { timeMs: 0 });
      }
      if (current()) this.scheduleTick();
    } else {
      this.clearTimer();
      this.emit('lr-pause');
    }
  }

  /** Largest index reachable at the current `itemCount` (never negative, and
   * never NaN — a non-finite `itemCount` falls back to 0 rather than leaking a
   * literal "NaN" into the rendered slider's `max` attribute). */
  private get maxIndex(): number {
    return Math.max(0, finiteCount(this.itemCount) - 1);
  }

  /** The time-mode timeline length, or `0` in index mode. */
  private get timeDurationMs(): number {
    const authored = finiteRange(this.durationMs, 0, 0, MAX_TIME_MS);
    if (authored <= 0) return 0;
    return this.boundCommands && this.boundProjection
      ? finiteRange(this.boundProjection.durationMs, 0, 0, MAX_TIME_MS)
      : authored;
  }

  private get canPlay(): boolean {
    // A hidden element never starts playback: hiding pauses it, so starting while hidden would
    // run a timer nobody can see or stop from the rendered controls.
    return !this.hidden && (this.timeDurationMs > 0 || finiteCount(this.itemCount) > 1);
  }

  /** The item that owns `timeMs`: each item covers an equal share of the duration. */
  private indexAtTime(timeMs: number, duration: number): number {
    const count = finiteCount(this.itemCount);
    if (count < 1 || duration <= 0) return 0;
    return Math.min(count - 1, Math.floor((timeMs * count) / duration + 1e-9));
  }

  private timeAtIndex(index: number, duration: number): number {
    const count = finiteCount(this.itemCount);
    return count < 1 ? 0 : (finiteCount(index, 0, count - 1) * duration) / count;
  }

  private timeRevision = 0;

  /** Moves the standalone time-mode position, emitting an explicit index step for transport. */
  private setTime(timeMs: number, jumped: boolean, steppedIndex?: number): void {
    const revision = ++this.timeRevision;
    const duration = this.timeDurationMs;
    this.currentTimeMs = finiteRange(timeMs, 0, 0, duration);
    const index = steppedIndex ?? this.indexAtTime(this.currentTimeMs, duration);
    if (steppedIndex !== undefined || (finiteCount(this.itemCount) > 0 && index !== this.currentIndex)) this.setIndex(index);
    // A listener for the index step can seek again synchronously.
    if (jumped && revision === this.timeRevision) this.emit('lr-sequence-seek', { timeMs: this.currentTimeMs });
  }

  /** A same-task DOM move keeps playback running; a genuine disconnect pauses or releases the binding. */
  private readonly detached = new DeferredTeardown(() => {
    if (this.boundCommands) this.releaseBinding?.();
    else this.pause();
    this.clearTimer();
  });

  override connectedCallback(): void {
    super.connectedCallback();
    this.detached.cancel();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.detached.schedule();
  }

  private readonly semanticInternals = attachInternalsSafely(this);

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A host aria-label names the playback controls as one group; an author `role` attribute still
    // overrides ElementInternals semantics.
    this.semanticInternals.role = normalizeLabel(hostAriaLabel(this)) === undefined ? null : 'group';
    if (this.boundCommands && changed.has('hidden') && this.hidden) this.releaseBinding?.();
    if (this.boundCommands && this.boundProjection) {
      this.itemCount = this.boundProjection.count; this.currentIndex = this.boundProjection.index;
      this.currentTimeMs = this.boundProjection.timeMs; this.playbackRate = this.boundProjection.rate;
      return;
    }
    if (this.silentRestoration) { this.silentRestoration = false; return; }
    if (changed.has('hidden') && this.hidden) this.pause();
    // A non-finite `itemCount`/`currentIndex` (e.g. externally assigned NaN) must not
    // linger: `maxIndex` already falls back to a safe value for rendering,
    // but `next()`/`previous()` compare `currentIndex`/`itemCount` directly and would
    // otherwise stay permanently bricked (NaN comparisons are always
    // false). Checked unconditionally — not just under the `itemCount` branch
    // below — so a corrupted `currentIndex` alone still self-heals on the very next
    // update, without requiring `itemCount` to also change.
    const itemCount = finiteCount(this.itemCount);
    const currentIndex = finiteCount(this.currentIndex);
    if (itemCount !== this.itemCount) this.itemCount = itemCount;
    if (currentIndex !== this.currentIndex) this.currentIndex = currentIndex;
    const duration = this.timeDurationMs;
    // A scheduled time tick owns an elapsed-time baseline. Neither the baseline nor the
    // pending delay carries across a change between standalone playback modes.
    if (changed.has('durationMs') && this.playing && !this.boundCommands &&
        (duration > 0) !== (this.lastAdvanceAt !== undefined)) {
      this.clearTimer();
      this.lastAdvanceAt = undefined;
      if (this.canPlay) this.scheduleTick();
    }
    const time = finiteRange(this.currentTimeMs, 0, 0, duration > 0 ? duration : MAX_TIME_MS);
    if (time !== this.currentTimeMs) this.currentTimeMs = time;
    if (duration > 0) {
      // Time mode: the position owns the index, so a direct index or count change follows it silently.
      const index = this.indexAtTime(time, duration);
      if (index !== this.currentIndex) this.currentIndex = index;
      return;
    }
    if (changed.has('durationMs') && this.itemCount <= 1) this.pause();
    if (changed.has('currentIndex') && !changed.has('itemCount') && currentIndex > this.maxIndex) {
      this.currentIndex = this.maxIndex;
    }
    if (changed.has('itemCount')) {
      // If itemCount is externally reduced to <= 1 while playing, the timer
      // would otherwise keep firing forever — and the play button (the only
      // control that could stop it) becomes ?disabled at that point, leaving
      // no way to stop it from the rendered UI.
      if (this.itemCount <= 1) this.pause();
      // Re-clamp `currentIndex` into the new `[0, itemCount)` range on any shrink, not
      // just the <= 1 case above, so it never lingers out of bounds. Goes through
      // `setIndex()` (not a raw assignment) so a consumer synced via `lr-sequence-step`
      // (e.g. an external step-N-of-M label) learns about this self-mutation too --
      // otherwise it would go stale while the component's own position already moved.
      if (this.currentIndex > this.maxIndex) this.setIndex(this.maxIndex);
    }
  }

  /** Start playback; no-op while playing, while `hidden`, or in index mode with fewer than two items (time mode,
   *  a positive `durationMs`, plays with any item count). Standalone non-looping playback at its
   *  final item, or at the end of its time range, resets to zero before `lr-play`, followed by one
   *  reset step (and, in time mode, a seek) unless a listener supersedes the start. A bound source
   *  clock owns its own restart semantics. */
  play(): void {
    if (this.boundCommands) { this.boundCommands.play(); return; }
    this.setPlaying(true);
  }

  /** Stop playback. */
  pause(): void {
    if (this.boundCommands) { this.boundCommands.pause(); return; }
    this.setPlaying(false);
  }

  /** Toggle playing/paused; starting follows the same restart semantics as `play()`. */
  toggle(): void {
    if (this.boundCommands) { this.boundCommands.toggle(); return; }
    this.setPlaying(!this._playing);
  }

  // A self-rescheduling `setTimeout` (rather than one long-lived
  // `setInterval`) so `intervalMs` is re-read fresh before every tick, the
  // same way `tick()` already re-reads `this.withoutLoop` on every fire — changing
  // `interval-ms` live takes effect on the very next step instead of only
  // after a pause/play cycle.
  private scheduleTick(): void {
    const timeMode = this.timeDurationMs > 0;
    let delay = TIME_FRAME_MS;
    if (!timeMode) {
      const authoredDelay: number | null = this.intervalMs;
      const rawDelay = authoredDelay ?? DEFAULT_INTERVAL_MS;
      const interval = finiteDuration(rawDelay, MIN_INTERVAL_MS, MIN_INTERVAL_MS);
      if (interval !== rawDelay) warnInvalidInterval();
      delay = Math.min(MAX_TIMEOUT_MS, Math.max(MIN_INTERVAL_MS, interval / this.playbackRate));
    }
    // Self-identifying: a synchronous pause()+play() (or a synchronous
    // play() from a 'lr-pause'/'lr-sequence-step' listener) invoked while this
    // callback is running schedules its own new timer and overwrites
    // `this.timer` before this callback resumes. Only the timer that is
    // still the current one is allowed to reschedule itself — every other,
    // now-superseded chain quietly stops instead of spawning a second,
    // untracked chain that pause()/disconnectedCallback() can never reach.
    const timerWindow = this.ownerDocument.defaultView;
    if (!timerWindow) return;
    if (timeMode) this.lastAdvanceAt ??= timerWindow.performance.now();
    const id = timerWindow.setTimeout(() => {
      if (this.timer !== id || this.timerWindow !== timerWindow || this.ownerDocument.defaultView !== timerWindow) return;
      // A hidden document advances nothing; playback stays on its frame until the page is visible.
      if (this.ownerDocument.visibilityState === 'hidden') { this.resumeWhenVisible(id); return; }
      this.tick(timerWindow);
      if (this.playing && this.timer === id && this.timerWindow === timerWindow) {
        this.scheduleTick();
      }
    }, delay);
    this.timer = id;
    this.timerWindow = timerWindow;
  }

  private releaseVisibilityResume?: () => void;

  private resumeWhenVisible(id: number): void {
    this.releaseVisibilityResume?.();
    const doc = this.ownerDocument;
    const onVisibility = (): void => {
      if (doc.visibilityState === 'hidden') return;
      this.releaseVisibilityResume?.();
      // Hidden time does not advance the time-mode position.
      this.lastAdvanceAt = undefined;
      if (this.timer === id && this._playing && !this.boundCommands) this.scheduleTick();
    };
    doc.addEventListener('visibilitychange', onVisibility);
    this.releaseVisibilityResume = () => {
      doc.removeEventListener('visibilitychange', onVisibility);
      this.releaseVisibilityResume = undefined;
    };
  }

  private clearTimer(): void {
    this.releaseVisibilityResume?.();
    if (this.timer !== undefined) this.timerWindow?.clearTimeout(this.timer);
    this.timer = undefined;
    this.timerWindow = undefined;
  }

  private tick(timerWindow: Window): void {
    const duration = this.timeDurationMs;
    if (duration > 0) { this.tickTime(timerWindow, duration); return; }
    const itemCount = finiteCount(this.itemCount);
    const next = finiteCount(this.currentIndex) + 1;
    if (next >= itemCount) {
      if (!this.withoutLoop) this.setIndex(0);
      else {
        const generation = this.playbackGeneration;
        this.setIndex(itemCount - 1);
        if (generation === this.playbackGeneration && this.withoutLoop &&
            this.timeDurationMs === 0 && this.currentIndex === this.maxIndex) this.pause();
      }
    } else {
      this.setIndex(next);
    }
  }

  private tickTime(timerWindow: Window, duration: number): void {
    const now = timerWindow.performance.now();
    const elapsed = Math.max(0, now - (this.lastAdvanceAt ?? now));
    this.lastAdvanceAt = now;
    const next = finiteRange(this.currentTimeMs, 0, 0, duration) + elapsed * this.playbackRate;
    if (next < duration) this.setTime(next, false);
    else if (this.withoutLoop) {
      const generation = this.playbackGeneration;
      this.setTime(duration, false);
      if (generation === this.playbackGeneration && this.withoutLoop &&
          this.timeDurationMs === duration && this.currentTimeMs === duration) this.pause();
    } else this.setTime(next % duration, true);
  }

  private setIndex(i: number): void {
    this.indexRevision++;
    this.currentIndex = finiteCount(i, 0, this.maxIndex);
    if (finiteCount(this.itemCount) > 0) this.beforeFirst = false;
    this.emit('lr-sequence-step', { currentIndex: this.currentIndex });
  }

  /** Advance one step, preserving playing/paused state; no-op at the final item. In time mode the
   *  position moves to the start of the next item. */
  next(): void {
    if (this.boundCommands) { this.boundCommands.next(); return; }
    const currentIndex = finiteCount(this.currentIndex);
    if (currentIndex + 1 < finiteCount(this.itemCount)) this.stepTo(currentIndex + 1);
  }

  /** Go back one step, preserving playing/paused state; no-op at the first item. In time mode the
   *  position moves to the start of the previous item. */
  previous(): void {
    if (this.boundCommands) { this.boundCommands.previous(); return; }
    const currentIndex = finiteCount(this.currentIndex);
    if (currentIndex > 0) this.stepTo(currentIndex - 1);
  }

  /** Jump to an explicit current index, pausing playback. In time mode the position moves to the
   *  start of that item. */
  goTo(currentIndex: number): void {
    if (this.boundCommands) { this.boundCommands.goTo(currentIndex); return; }
    this.pause();
    this.stepTo(finiteCount(currentIndex, 0, this.maxIndex));
  }

  /** In time mode, jump to a position in milliseconds, pausing playback; a no-op in index mode. */
  seek(timeMs: number): void {
    const duration = this.timeDurationMs;
    if (duration <= 0) return;
    const target = finiteRange(timeMs, 0, 0, duration);
    if (this.boundCommands) { this.boundCommands.seek(target); return; }
    this.pause();
    this.setTime(target, true);
  }

  private stepTo(index: number): void {
    const duration = this.timeDurationMs;
    if (duration <= 0) { this.setIndex(index); return; }
    this.setTime(this.timeAtIndex(index, duration), true, index);
  }

  private changeRate(value: number): void {
    const rate = finiteRange(value, this.playbackRate, MIN_NATIVE_PLAYBACK_RATE, MAX_NATIVE_PLAYBACK_RATE);
    if (this.boundCommands) { this.boundCommands.setRate(rate); return; }
    if (rate === this.playbackRate) return;
    this.playbackRate = rate;
    this.emit('lr-sequence-rate', { rate });
  }

  /** Focus the primary play/pause control. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.playButton?.focus(options);
  }

  /** Blur the primary play/pause control. */
  override blur(): void {
    this.playButton?.blur();
  }

  /** Activate the primary play/pause control. */
  override click(): void {
    if (deferClick(this)) return;
    this.playButton?.click();
  }

  private onControlFocus = (event: FocusEvent): void => {
    relayFocusEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    relayFocusEvent(this, event);
  };

  // Native <input type=range> ArrowLeft/ArrowRight direction under dir="rtl" is NOT consistent
  // across engines (WebKit steps opposite of Chromium/Firefox), so the "next/previous" meaning
  // is pinned here in JS rather than left to the browser. Mirrors
  // image-comparer.class.ts's keyboardPosition().
  private keyboardStepDelta(key: string): number | undefined {
    const rtl = this.effectiveDirection === 'rtl';
    if (key === 'ArrowLeft') return rtl ? 1 : -1;
    if (key === 'ArrowRight') return rtl ? -1 : 1;
    return undefined;
  }

  private onSliderKeyDown = (event: KeyboardEvent): void => {
    if (isHandledOrComposingKey(event)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      if (isSliderKey(event.key)) preserveRangeKeyboardShortcut(event);
      return;
    }
    if (this.timeDurationMs > 0) {
      const target = this.keyboardTimeTarget(event.key);
      if (target === undefined) return;
      event.preventDefault();
      this.seek(target);
      return;
    }
    const delta = this.keyboardStepDelta(event.key);
    if (delta === undefined) return;
    event.preventDefault();
    this.goTo(finiteCount(this.currentIndex, 0, this.maxIndex) + delta);
  };

  // Time mode owns every slider key so the step stays `seekStepMs` in each engine (`step="any"`
  // leaves native arrow steps engine-defined); Left and Right keep the RTL swap above.
  private keyboardTimeTarget(key: string): number | undefined {
    const duration = this.timeDurationMs;
    const current = finiteRange(this.currentTimeMs, 0, 0, duration);
    const step = finiteRange(this.seekStepMs, DEFAULT_SEEK_STEP_MS, 1, MAX_TIME_MS);
    const pageSteps = Math.max(3, duration / (10 * step));
    const direction = this.keyboardStepDelta(key);
    let action: number | 'min' | 'max' | undefined;
    if (direction !== undefined) action = direction;
    else if (key === 'ArrowUp') action = 1;
    else if (key === 'ArrowDown') action = -1;
    else if (key === 'PageUp') action = pageSteps;
    else if (key === 'PageDown') action = -pageSteps;
    else if (key === 'Home') action = 'min';
    else if (key === 'End') action = 'max';
    if (action === undefined) return undefined;
    return resolveTimeRangeKeyboardTarget({
      action,
      current,
      lo: 0,
      hi: duration,
      reachableMin: 0,
      reachableMax: duration,
      step,
    });
  }

  private timeText(duration: number): string {
    const locale = this.effectiveLocale;
    return this.localize('avPlayerPosition', undefined, {
      current: formatMediaTime(finiteRange(this.currentTimeMs, 0, 0, duration) / 1000, locale),
      duration: formatMediaTime(duration / 1000, locale),
    });
  }

  private renderRate(): TemplateResult {
    const current = this.playbackRate;
    return html`<span class="rate-wrapper">
      <select part="rate" aria-label=${this.localize('avPlayerPlaybackRate')}
        @change=${(event: Event) => {
          this.changeRate(Number((event.target as HTMLSelectElement).value));
          // A rejected or reverted choice re-renders so the live bindings restore the held rate.
          this.requestUpdate();
        }}
        @focus=${this.onControlFocus} @blur=${this.onControlBlur}>
        ${withCurrentRate(this.rates, current).map(rate => html`<option value=${String(rate)} .selected=${liveBooleanProperty(rate === current)}
          >${this.localize('avPlayerRateOption', undefined, { rate: formatPlaybackRate(rate, this.effectiveLocale) })}</option>`)}
      </select>
      <span class="rate-chevron" aria-hidden="true">${chevronIcon()}</span>
    </span>`;
  }

  private positionProjection(): { index: number; count: number; text: string } {
    // The time slider shows none of it.
    if (this.timeDurationMs > 0 && !this.withValue) return { index: 0, count: 0, text: '' };
    const formatter = this.valueFormatter;
    const indexInput = this.currentIndex;
    const countInput = this.itemCount;
    const locale = this.effectiveLocale;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    const generation = this.formatGeneration;
    const current = (): boolean => generation === this.formatGeneration &&
      formatter === this.valueFormatter && Object.is(indexInput, this.currentIndex) &&
      Object.is(countInput, this.itemCount) && locale === this.effectiveLocale &&
      document === this.ownerDocument && connected === this.isConnected;
    let custom: unknown;
    if (typeof formatter === 'function' && !this.suppressFormatter) {
      this.formatting = true;
      try {
        custom = formatter(finiteCount(indexInput, 0, Math.max(0, finiteCount(countInput) - 1)));
      } catch {
        // Consumer formatting cannot remove the native ordinal fallback.
      } finally {
        this.formatting = false;
      }
      if (!current()) this.suppressFormatter = true;
    }
    const coherent = current();
    const count = finiteCount(this.itemCount);
    const index = finiteCount(this.currentIndex, 0, Math.max(0, count - 1));
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const text = coherent && typeof custom === 'string' ? custom :
      this.localize('playbackStepPosition', undefined, {
        index: numberFormat.format(index + 1),
        total: numberFormat.format(count),
      });
    return { index, count, text };
  }

  private transportTarget(action: TransportAction): number | undefined {
    const count = finiteCount(this.itemCount);
    if (count < 2) return undefined;
    const last = count - 1;
    const current = this.beforeFirst ? -1 : finiteCount(this.currentIndex, 0, last);
    let target: number;
    switch (action) {
      case 'first': target = 0; break;
      case 'previous': target = current - 1; break;
      case 'next': target = current + 1; break;
      case 'last': target = last; break;
    }
    return target < 0 || target > last || target === current ? undefined : target;
  }

  private renderTransportButton(action: TransportAction, label: string): TemplateResult {
    const disabled = this.transportTarget(action) === undefined;
    const part = {
      first: 'first-button',
      previous: 'previous-button',
      next: 'next-button',
      last: 'last-button',
    }[action];
    return html`<button part="transport-button ${part}" type="button" aria-label=${label}
      aria-disabled=${disabled ? 'true' : 'false'} tabindex=${disabled ? -1 : 0}
      @focus=${this.onControlFocus} @blur=${this.onControlBlur}
      @click=${() => {
        // A second activation can arrive before the first index change has been rendered.
        const target = this.transportTarget(action);
        if (this.withTransport && target !== undefined) this.goTo(target);
      }}>
      <span class="icon" aria-hidden="true">${chevronIcon()}${action === 'first' || action === 'last'
        ? chevronIcon() : nothing}</span>
    </button>`;
  }

  override render(): TemplateResult {
    const position = this.positionProjection();
    const duration = this.timeDurationMs;
    const timeMode = duration > 0;
    const disabled = !timeMode && position.count <= 1;
    const timeText = timeMode ? this.timeText(duration) : '';
    return html`
      <div part="base" class=${classMap({
        'with-value': this.withValue, 'with-transport': this.withTransport, 'with-time': timeMode, 'with-rate': this.withRate,
      })}>
        <button
          part="play-button"
          type="button"
          aria-label=${this.playing ? this.localize('pause') : this.localize('play')}
          ?disabled=${!this.canPlay}
          @click=${() => this.toggle()}
          @focus=${this.onControlFocus}
          @blur=${this.onControlBlur}
        >
          <span class="icon" aria-hidden="true" inert>${this.playing
            ? html`<slot name="pause-icon">${pauseIcon()}</slot>`
            : html`<slot name="play-icon">${playIcon()}</slot>`}</span>
        </button>
        <input
          part="slider"
          type="range"
          min=${timeMode ? '0' : '1'}
          max=${timeMode ? String(duration) : Math.max(1, position.count)}
          step=${timeMode ? 'any' : nothing}
          .value=${live(timeMode ? String(finiteRange(this.currentTimeMs, 0, 0, duration)) : String(position.index + 1))}
          aria-label=${this.localize('playbackPosition')}
          aria-valuetext=${timeMode ? timeText : position.text}
          ?disabled=${disabled}
          @input=${(e: Event) => {
            const value = Number((e.target as HTMLInputElement).value);
            if (timeMode) this.seek(value); else this.goTo(value - 1);
            // A clamped, rejected or reverted move re-renders so live() restores the held position.
            this.requestUpdate();
          }}
          @keydown=${this.onSliderKeyDown}
          @focus=${this.onControlFocus}
          @blur=${this.onControlBlur}
        />
        ${this.withValue ? html`<span part="value" aria-hidden="true">${position.text}</span>` : nothing}
        ${timeMode || this.withRate ? html`<div class="meta">
          ${timeMode ? html`<span part="time" aria-hidden="true">${timeText}</span>` : nothing}
          ${this.withRate ? this.renderRate() : nothing}
        </div>` : nothing}
        ${this.withTransport ? html`<div part="transport">
          ${this.renderTransportButton('first', this.localize('playbackFirst'))}
          ${this.renderTransportButton('previous', this.localize('previous'))}
          ${this.renderTransportButton('next', this.localize('next'))}
          ${this.renderTransportButton('last', this.localize('playbackLast'))}
        </div>` : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-sequence-playback': LyraSequencePlayback;
  }
}
