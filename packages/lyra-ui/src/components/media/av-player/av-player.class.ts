import { readIntersecting } from '../../../internal/owned-observer.js';
import { AvCueSourceController, isUnavailableSourceCue } from './av-player-cue-source-controller.js';
import type { LyraAvCueSource } from './av-cue-source.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import type { SourceWindowSlot } from '../../../internal/source-window-controller.js';
export type { LyraAvCueSource, LyraAvActiveCue, LyraAvCueSearch } from './av-cue-source.js';
import { AvCueIndex } from './av-cue-index.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { ref } from 'lit/directives/ref.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { isRepeatedActivationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { DocumentAnchorTargetBase as DocumentAnchorTarget, prioritizedHighlightCandidates } from '../../../internal/anchor-target-base.js';
import { snapshotLyraHighlightAnchorKind } from '../../../internal/highlight-collection.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import type {
  LyraAnchor,
  LyraAnchorKind,
  LyraHighlight,
  HighlightActivateDetail,
  AnchorResultDetail,
} from '../../../internal/document-anchors.js';
import {
  MAX_NATIVE_PLAYBACK_RATE as MAX_PLAYBACK_RATE,
  MIN_NATIVE_PLAYBACK_RATE as MIN_PLAYBACK_RATE,
  NATIVE_MEDIA_CONTROLLER_EVENTS,
  NativeMediaController,
} from '../../../internal/media-controller.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { hostAriaLabel, srOnly } from '../../../internal/a11y.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { chevronIcon } from '../../../internal/icons.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { formatMediaTime, formatPlaybackRate, withCurrentRate } from '../../../internal/media-time.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { createHaystackMemo, foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { labelWithVisibleText, normalizeLabel } from '../../../internal/accessible-name.js';
import { styles } from './av-player.styles.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { paintWaveformBars, reduceWaveformPeaks } from '../../../internal/waveform-peaks.js';
import { sourceCount, sourceRevision } from '../../../internal/source-request-controller.js';
import type { LyraPreparedWaveform } from '../../../utilities/data-preparation.js';
export type { LyraPreparedWaveform } from '../../../utilities/data-preparation.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import {
  EMPTY_LYRA_AV_CUES,
  EMPTY_LYRA_AV_TRACKS,
  snapshotLyraAvCues,
  snapshotLyraAvTracks,
  type LyraAvCue,
  type LyraAvTrack,
} from './av-metadata.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_avPlayerFailedToLoad, LYRA_DEFAULT_avPlayerHighlightAt, LYRA_DEFAULT_avPlayerHighlightRange, LYRA_DEFAULT_avPlayerLabel, LYRA_DEFAULT_avPlayerPlaybackRate, LYRA_DEFAULT_avPlayerPosition, LYRA_DEFAULT_avPlayerRateOption, LYRA_DEFAULT_avPlayerTimeline, LYRA_DEFAULT_avPlayerTranscript, LYRA_DEFAULT_avPlayerTranscriptUnavailable, LYRA_DEFAULT_avPlayerWaveformUnavailable, LYRA_DEFAULT_viewerHighlightLabel } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_loading, LYRA_DEFAULT_sourceSearchUnavailable } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraAvCue, LyraAvTrack } from './av-metadata.js';

/** Surface treatment for the player-owned playback-rate controls. */
export type LyraAvControlsSurface = 'regular' | 'clear';
const CONTROLS_SURFACE = literalSetConverter<LyraAvControlsSurface>(['regular', 'clear'], 'regular');

interface TimeRangeProjection {
  readonly start: number;
  readonly end?: number;
}

/** An own data field of a caller-owned anchor, never through an accessor or proxy trap. */
function anchorField(anchor: object, key: string): unknown {
  const descriptor = getOwnDataDescriptor(anchor, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
}

/**
 * Reads a `time-range` anchor's seconds without invoking caller code: highlight anchors stay
 * caller-owned objects, so a getter or revoked proxy must not reach render or seeking. A start
 * that is not a finite, nonnegative number names no position; an unusable end reads as a point.
 */
function projectTimeRange(anchor: unknown, kind?: string): TimeRangeProjection | null {
  try {
    if (anchor === null || typeof anchor !== 'object') return null;
    if ((kind ?? anchorField(anchor, 'kind')) !== 'time-range') return null;
    const start = anchorField(anchor, 'start');
    if (typeof start !== 'number' || !Number.isFinite(start) || start < 0) return null;
    const end = anchorField(anchor, 'end');
    return typeof end === 'number' && Number.isFinite(end) && end >= start ? { start, end } : { start };
  } catch {
    return null;
  }
}

/** One projection per admitted highlight record; the snapshot is immutable, so this never goes stale. */
const highlightTimeRanges = new WeakMap<LyraHighlight, TimeRangeProjection | null>();

function highlightTimeRange(highlight: LyraHighlight): TimeRangeProjection | null {
  let range = highlightTimeRanges.get(highlight);
  if (range === undefined) {
    range = projectTimeRange(highlight.anchor, snapshotLyraHighlightAnchorKind(highlight));
    highlightTimeRanges.set(highlight, range);
  }
  return range;
}

/**
 * Lit does not reflect while it applies an attribute, and a write that normalizes to the current
 * value schedules nothing, so a clamped or invalid numeric attribute would otherwise stay in the
 * DOM. Repairs a present attribute that disagrees with the normalized value; adding an absent one
 * stays Lit's reflection.
 */
function repairReflectedNumber(host: Element, attribute: string, value: number): void {
  const reflected = String(value);
  if (host.hasAttribute(attribute) && host.getAttribute(attribute) !== reflected) host.setAttribute(attribute, reflected);
}

export type LyraAvKind = 'audio' | 'video';
export type LyraAvPreload = 'none' | 'metadata' | 'auto';

export interface LyraAvCueChangeDetail {
  readonly cueId: string | null;
  readonly index: number;
}

/** Throttle window for `lr-time-change` while playing -- at most 4/s, plus one extra emission per
 *  discrete `seek()` regardless of the window. */
const TIME_CHANGE_THROTTLE_MS = 250;
const MAX_AV_RATES = 32;
const MAX_AV_PEAKS = 65_536;
const MAX_CANVAS_DIMENSION = 4096;
const MAX_CANVAS_PIXELS = 8_388_608;
const OWNED_AV_COLLECTIONS = new WeakSet<object>();
const NO_REPORTED_ERROR = Symbol('no-reported-av-error');

function ownedSnapshot<T>(values: T[]): readonly T[] {
  const snapshot = Object.freeze(values);
  OWNED_AV_COLLECTIONS.add(snapshot);
  return snapshot;
}

const EMPTY_RATES = ownedSnapshot<number>([]);
const DEFAULT_RATES = ownedSnapshot([0.75, 1, 1.25, 1.5, 2]);
const EMPTY_CUES = EMPTY_LYRA_AV_CUES;
const EMPTY_PEAKS = ownedSnapshot<number>([]);
const EMPTY_TRACKS = EMPTY_LYRA_AV_TRACKS;

function normalizeArray<T>(
  value: unknown,
  limit: number,
  normalize: (candidate: unknown, index: number) => T | undefined,
  fallback: readonly T[],
): readonly T[] {
  try {
    if (!Array.isArray(value)) return fallback;
    if (OWNED_AV_COLLECTIONS.has(value)) return value as readonly T[];
    const result: T[] = [];
    const length = Math.min(value.length, limit);
    for (let index = 0; index < length; index++) {
      try {
        const normalized = normalize(value[index], index);
        if (normalized !== undefined) result.push(normalized);
      } catch {
        // A hostile entry does not discard earlier valid entries.
      }
    }
    return ownedSnapshot(result);
  } catch {
    return fallback;
  }
}

function normalizeRates(value: unknown): readonly number[] {
  const seen = new Set<number>();
  return normalizeArray(
    value,
    MAX_AV_RATES,
    (candidate) => {
      if (
        typeof candidate !== 'number' ||
        !Number.isFinite(candidate) ||
        candidate < MIN_PLAYBACK_RATE ||
        candidate > MAX_PLAYBACK_RATE ||
        seen.has(candidate)
      ) {
        return undefined;
      }
      seen.add(candidate);
      return candidate;
    },
    EMPTY_RATES,
  );
}

function normalizePeaks(value: unknown): readonly number[] {
  return normalizeArray(
    value,
    MAX_AV_PEAKS,
    (candidate) => typeof candidate === 'number' ? finiteRange(candidate, 0, 0, 1) : undefined,
    EMPTY_PEAKS,
  );
}

/** Read authored descriptors without executing field accessors or inheriting missing positions. */
function waveformField(value: unknown, name: PropertyKey): unknown {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid waveform record');
  const field = Object.getOwnPropertyDescriptor(value, name);
  if (!field || !('value' in field)) throw new TypeError('Invalid waveform field');
  return field.value;
}

function waveformAmplitude(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('Invalid waveform amplitude');
  return value;
}

function snapshotWaveform(value: unknown): LyraPreparedWaveform {
  const revision = sourceRevision(waveformField(value, 'revision'));
  const sampleCount = sourceCount(waveformField(value, 'sampleCount'));
  const duration = waveformField(value, 'duration');
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0) throw new RangeError('Invalid waveform duration');
  const counts = waveformField(value, 'counts');
  const source = sourceCount(waveformField(counts, 'sourceCount'));
  const valid = sourceCount(waveformField(counts, 'validCount'));
  const invalid = sourceCount(waveformField(counts, 'invalidCount'));
  if (source !== sampleCount || valid > source || invalid !== source - valid) throw new RangeError('Invalid waveform counts');
  const input = waveformField(value, 'buckets');
  if (!Array.isArray(input)) throw new TypeError('Invalid waveform buckets');
  const length = sourceCount(waveformField(input, 'length'));
  if (length > MAX_AV_PEAKS) throw new RangeError('Invalid waveform buckets');
  const buckets: LyraPreparedWaveform['buckets'][number][] = [];
  let next = 0;
  for (let index = 0; index < length; index++) {
    const bucket = waveformField(input, index);
    const startIndex = sourceCount(waveformField(bucket, 'startIndex'));
    const endIndex = sourceCount(waveformField(bucket, 'endIndex'));
    const maxAmplitude = waveformAmplitude(waveformField(bucket, 'maxAmplitude'));
    if (startIndex !== next || endIndex <= startIndex || endIndex > sampleCount || (!valid && maxAmplitude !== 0)) throw new RangeError('Invalid waveform interval');
    buckets.push(Object.freeze({ startIndex, endIndex, maxAmplitude }));
    next = endIndex;
  }
  if (next !== sampleCount) throw new RangeError('Incomplete waveform coverage');
  const first = waveformField(value, 'firstAmplitude'), last = waveformField(value, 'lastAmplitude');
  const firstAmplitude = first === null ? null : waveformAmplitude(first);
  const lastAmplitude = last === null ? null : waveformAmplitude(last);
  if ((!valid && (firstAmplitude !== null || lastAmplitude !== null)) ||
    (firstAmplitude !== null && firstAmplitude > buckets[0]!.maxAmplitude) ||
    (lastAmplitude !== null && lastAmplitude > buckets.at(-1)!.maxAmplitude)) throw new RangeError('Invalid waveform endpoints');
  return Object.freeze({ revision, sampleCount, duration, counts: Object.freeze({ sourceCount: source, validCount: valid, invalidCount: invalid }),
    buckets: Object.freeze(buckets), firstAmplitude, lastAmplitude });
}

/** Merge interval maxima onto physical columns in one monotone walk over both partitions. */
function preparedWaveformPeaks(waveform: LyraPreparedWaveform, maxBars: number): readonly number[] {
  const barCount = Math.max(1, Math.min(MAX_CANVAS_DIMENSION, Math.floor(finiteNumber(maxBars, 1))));
  const peaks = new Array<number>(barCount).fill(0);
  let bucketIndex = 0, bar = 0;
  while (bucketIndex < waveform.buckets.length && bar < barCount) {
    const bucket = waveform.buckets[bucketIndex]!;
    peaks[bar] = Math.max(peaks[bar]!, bucket.maxAmplitude);
    const bucketEnd = bucket.endIndex / waveform.sampleCount;
    const barEnd = (bar + 1) / barCount;
    if (bucketEnd <= barEnd) bucketIndex++;
    if (barEnd <= bucketEnd) bar++;
  }
  return peaks;
}

interface OwnedAnimationFrame {
  owner: Window;
  handle: number;
}

function positiveFinite(value: number): number {
  const finite = finiteNumber(value, 1);
  return finite > 0 ? finite : 1;
}

export interface LyraAvPlayerEventMap {
  ended: Event;
  error: Event;
  loadedmetadata: Event;
  pause: Event;
  play: Event;
  timeupdate: Event;
  volumechange: Event;
  'lr-play': CustomEvent<null>;
  'lr-pause': CustomEvent<null>;
  'lr-load': CustomEvent<{ duration: number; kind: LyraAvKind }>;
  'lr-time-change': CustomEvent<{ currentTime: number }>;
  'lr-rate-change': CustomEvent<{ rate: number }>;
  'lr-cue-change': CustomEvent<LyraAvCueChangeDetail>;
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  blur: FocusEvent;
  focus: FocusEvent;
}

class LyraAvPlayerBase extends LyraElement<LyraAvPlayerEventMap> {}

/**
 * `<lr-av-player>` — audio/video player built on a native `<audio>`/`<video>` element, plus a cue
 * transcript synced to `currentTime`, `time-range` anchor/highlight support, an optional
 * dependency-free waveform (peaks in, no in-component decoding), and playback-rate control. Owns
 * recorded-media transcript sync; distinct from `<lr-transcript-feed>` (live captions for an
 * in-progress voice session) and `<lr-sequence-playback>` (an index stepper over
 * `[0, itemCount)` for
 * time-series dashboards — no media involved in either).
 *
 * Adopts `DocumentAnchorTarget` with `anchorKinds: ['time-range']` only. No text selection is bound:
 * transcript rows render inside `<lr-virtual-list>`'s own nested shadow root, one boundary deeper
 * than the mixin's default selection lookup resolves.
 *
 * The transcript virtualizes through `<lr-virtual-list>` the same way `pdf-viewer.class.ts`
 * virtualizes pages: `items`/`renderItem`/`keyFunction`/`activeItemId` props. Playback follows its
 * active cue through `activeItemId`; search navigation reveals its active match through the list's
 * `scrollToIndex()` API without seeking the media.
 * An authored host `aria-label` remains the aggregate name on the host. Otherwise a nonempty
 * `name` labels `[part="base"]` as a region. The native media element keeps the distinct localized
 * player-purpose label, avoiding duplicate semantic owners; a bare loaded player uses the native
 * media element as its sole named owner.
 *
 * **RTL behavior:** surrounding controls stay logical, but `[part="timeline"]` is a physical
 * elapsed-time axis and remains left-to-right under `dir="rtl"`. ArrowLeft rewinds and ArrowRight
 * advances in both text directions.
 *
 * Waveform canvas painting is visibility-gated: peak, theme, and resize changes while the player
 * is off-screen stay dirty and coalesce into one paint on re-entry. Prepared waveform intervals
 * cover the whole recording without raw-sample ingestion; legacy peaks must already represent
 * the complete recording and fit 65,536 entries. Environments without
 * `IntersectionObserver` retain eager painting.
 *
 * @customElement lr-av-player
 * @event ended - Relayed native media event; non-bubbling and non-composed.
 * @event error - Relayed native media event; non-bubbling and non-composed. The localized
 *   `lr-render-error` notification additionally carries the underlying failure detail.
 * @event loadedmetadata - Relayed native media event; non-bubbling and non-composed.
 * @event pause - Relayed native media event; non-bubbling and non-composed.
 * @event play - Relayed native media event; non-bubbling and non-composed.
 * @event timeupdate - Relayed native media event; non-bubbling and non-composed.
 * @event volumechange - Relayed native media event; non-bubbling and non-composed.
 * @event lr-play - Playback started.
 * @event lr-pause - Playback paused.
 * @event lr-load - Media metadata finished loading. `detail: { duration, kind }`.
 * @event lr-time-change - `detail: { currentTime }`, throttled to at most 4/s while playing, plus
 *   one extra emission per `seek()` regardless of the throttle window.
 * @event lr-rate-change - `detail: { rate }`.
 * @event lr-cue-change - The active transcript cue changed. `detail: { cueId, index }`
 *   (`cueId:null,index:-1` when none is active).
 * @event lr-highlight-activate - A `time-range` highlight marker was activated.
 *   `detail: { highlightId }`.
 * @event lr-anchor-result - Fired after `anchor` (or a `scrollToAnchor()` call) is applied.
 *   `detail: { found }`.
 * @event lr-search-change - Fired from `search()`/`searchNext()`/`searchPrevious()`/
 *   `clearSearch()`. `detail: { query, matchCount, matchCountExact, activeIndex }`.
 *   `matchCountExact` is always `true`: legacy search covers admitted cues; cueSource search
 *   uses the provider's exact full-source count. The active index is a match ordinal.
 * @event lr-render-error - Native media failure, unsafe-source rejection, or an internal playback
 *   rejection. `detail: { error }`; native `MediaError` identity is preserved.
 * @event {FocusEvent} focus - Relayed once from the native media element as a bubbling, composed
 *   native event.
 * @event {FocusEvent} blur - Relayed once from the native media element as a bubbling, composed
 *   native event.
 * @csspart base - The root wrapper.
 * @csspart media - The native `<audio>`/`<video>` element. It carries `controls`, except after it reports a
 *   non-finite position for a source it cannot decode: then `controls` stays off until the source changes.
 * @csspart toolbar - The playback-rate control row. The clear surface owns a gradient scrim beneath its controls; native media controls remain browser-owned.
 * @csspart rate-select - The playback-rate `<select>`.
 * @csspart timeline - The waveform canvas or plain seek rail; click-to-seek and arrow-key seeking.
 *   It is disabled and removed from sequential focus until duration is positive.
 * @csspart timeline-playhead - The non-interactive line marking the current position on the timeline; present once duration is positive.
 * @csspart timeline-marker - One clickable marker per `time-range` highlight (`data-tone`,
 *   `data-active`).
 * @csspart transcript - The virtualized cue list (`<lr-virtual-list>` itself).
 * @csspart cue - One transcript row (`aria-current`, `data-match`, `data-active-match`).
 * @csspart cue-unavailable - Added alongside `cue` on a loading or unavailable source placeholder row,
 *   which is inert: it paints no hover or press feedback.
 * @csspart cue-current - Added alongside `cue` on the row the playhead is inside. A second part
 *   name rather than an attribute selector, because Shadow Parts forbids an attribute selector
 *   after `::part()`.
 * @csspart cue-match - Added alongside `cue` on every row matching the current search query.
 * @csspart cue-active-match - Added alongside `cue`/`cue-match` on the row holding the current
 *   search match.
 * @csspart cue-time - A cue's timestamp label.
 * @csspart cue-speaker - A cue's speaker label.
 * @csspart cue-text - A cue's text.
 * @csspart error - Visible media, transcript, search, or unavailable-waveform failure text. Fresh post-mount failures append
 *   the localized message to the shared light-DOM assertive announcement sink; an already-unsafe
 *   initial `src` renders visibly without interrupting on mount.
 * @cssprop [--lr-av-player-transcript-height=var(--lr-size-16rem)] - Block size of the
 *   virtualized transcript list.
 * @cssprop [--lr-av-player-marker-active-color=var(--lr-color-brand)] - Outline color of the
 *   `[part="timeline-marker"]` matching `activeHighlightId`.
 * @cssprop [--lr-av-player-marker-bg=color-mix(in srgb, var(--lr-color-brand) 35%, transparent)] -
 *   Background of a `[part="timeline-marker"]` with no (or an unrecognized) `data-tone`.
 * @cssprop [--lr-av-player-marker-success-bg=color-mix(in srgb, var(--lr-color-success) 35%, transparent)] -
 *   Background of a `[part="timeline-marker"][data-tone="success"]`.
 * @cssprop [--lr-av-player-marker-warning-bg=color-mix(in srgb, var(--lr-color-warning) 35%, transparent)] -
 *   Background of a `[part="timeline-marker"][data-tone="warning"]`.
 * @cssprop [--lr-av-player-marker-danger-bg=color-mix(in srgb, var(--lr-color-danger) 35%, transparent)] -
 *   Background of a `[part="timeline-marker"][data-tone="danger"]`.
 * @cssprop [--lr-av-player-marker-neutral-bg=color-mix(in srgb, var(--lr-color-text) 25%, transparent)] -
 *   Background of a `[part="timeline-marker"][data-tone="neutral"]`.
 * @cssprop --lr-av-player-marker-fill - The resting fill a `[part="timeline-marker"]` actually
 *   renders, resolved per tone from the `--lr-av-player-marker-*-bg` knobs above. Its hover and
 *   pressed states are colour mixes taken from this value, so setting it directly retints all
 *   three at once for one marker; retint a whole tone through the `-bg` knob instead.
 * @cssprop [--lr-av-player-timeline-hover-border-color=var(--lr-color-brand)] - Border color of the
 *   hovered or pressed `[part="timeline"]`.
 * @cssprop [--lr-av-player-timeline-active-bg=color-mix(in oklab, var(--lr-color-surface-raised), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of the pressed timeline while scrubbing.
 * @cssprop [--lr-av-player-cue-hover-bg=var(--lr-color-brand-quiet)] - Background of a hovered
 *   `[part="cue"]`. The pressed state mixes further from this same value rather than a separate
 *   knob, so retuning it keeps its pressed step too.
 * @cssprop [--lr-av-player-cue-current-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `[part="cue"]` the playhead is currently inside.
 * @cssprop [--lr-av-player-rate-select-hover-bg=var(--lr-color-brand-quiet)] - Background of the
 *   hovered `[part="rate-select"]`; the pressed state mixes from it unless its own token is set.
 *   Under `controls-surface="clear"` the unset default is a hover step of the clear toolbar fill.
 * @cssprop [--lr-av-player-rate-select-active-bg=color-mix(in oklab, var(--lr-av-player-rate-select-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background of the pressed `[part="rate-select"]`.
 * @cssprop [--lr-av-player-cue-match-color=var(--lr-color-warning)] - Dashed outline color of every
 *   `[part="cue"]` matching the transcript search.
 * @cssprop [--lr-av-player-cue-active-match-color=var(--lr-color-warning)] - Outline color of the
 *   `[part="cue"]` holding the current search match, leaving the other matches' dashed outline on
 *   the shared warning token.
 * @status stable
 * @since 4.0.0
 */
export class LyraAvPlayer extends DocumentAnchorTarget(LyraAvPlayerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    avPlayerFailedToLoad: LYRA_DEFAULT_avPlayerFailedToLoad,
    avPlayerHighlightAt: LYRA_DEFAULT_avPlayerHighlightAt,
    avPlayerHighlightRange: LYRA_DEFAULT_avPlayerHighlightRange,
    avPlayerLabel: LYRA_DEFAULT_avPlayerLabel,
    avPlayerPlaybackRate: LYRA_DEFAULT_avPlayerPlaybackRate,
    avPlayerPosition: LYRA_DEFAULT_avPlayerPosition,
    avPlayerRateOption: LYRA_DEFAULT_avPlayerRateOption,
    avPlayerTimeline: LYRA_DEFAULT_avPlayerTimeline,
    avPlayerTranscript: LYRA_DEFAULT_avPlayerTranscript,
    avPlayerTranscriptUnavailable: LYRA_DEFAULT_avPlayerTranscriptUnavailable,
    avPlayerWaveformUnavailable: LYRA_DEFAULT_avPlayerWaveformUnavailable,
    loading: LYRA_DEFAULT_loading,
    sourceSearchUnavailable: LYRA_DEFAULT_sourceSearchUnavailable,
    viewerHighlightLabel: LYRA_DEFAULT_viewerHighlightLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  // `playbackRate` is declared here (rather than via a plain `@property()` decorator, like the rest
  // of this class) with a hand-written accessor below -- mirrors lr-slider's identical
  // min/max/step pattern -- so an out-of-range/non-finite assignment self-heals synchronously
  // through `finiteRange` instead of leaving the native media element unsanitized until the next
  // `updated()` flush.
  static override properties = {
    playbackRate: { converter: blankNumberConverter(1), attribute: 'playback-rate', reflect: true, noAccessor: true },
    volume: { converter: blankNumberConverter(1), reflect: true, noAccessor: true },
  };

  /** Media URL; validated with `safeMediaSrc` before it ever reaches the `<audio>`/`<video>` `src`.
   *  A blank or whitespace-only value is no source, never an unsafe one. */
  @property({ useDefault: true }) src = '';
  /** Accessible name of the stable `[part="base"]` region: a nonempty value labels it as a
   *  `region` while no host `aria-label` is set (a host `aria-label` names the host instead). The
   *  native `[part="media"]` element keeps the distinct localized `avPlayerLabel` purpose label, so
   *  the two never duplicate one semantic owner. */
  @property({ useDefault: true }) name = '';
  /** Forces exact `audio`/`video` rendering, overriding the `mime-type`-based auto-detection.
   *  Unrecognized runtime or attribute values continue MIME auto-detection. */
  @property() kind?: LyraAvKind;
  /** Drives auto-detection: an `audio/*` mime type renders `<audio>`; anything else renders
   *  `<video>`. Ignored once `kind` is set explicitly. Attribute removal is consumed as an absent hint. */
  @property({ attribute: 'mime-type' }) mimeType: string | null = '';
  /** Poster image for `<video>`; validated with `safeMediaSrc` and omitted when unsafe. Ignored for
   *  `<audio>`. */
  @property({ useDefault: true }) poster = '';
  /** Restarts playback from the beginning when the media ends. */
  @property({ type: Boolean }) loop = false;
  /** Mutes the audio; stays in sync with the player's own mute control. */
  @property({ type: Boolean }) muted = false;
  /** How much media the browser fetches before playback: `none`, `metadata` (default) or `auto`; other values read as `metadata`. */
  @property() preload: LyraAvPreload = 'metadata';
  private _playbackRate = 1;
  private _volume = 1;
  /** Playback-rate multiplier, reflected to the native media element. Clamped to
   *  `[MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE]` -- a non-finite or wildly out-of-range assignment
   *  (e.g. a bad computed value) self-heals rather than reaching `HTMLMediaElement.playbackRate`
   *  unsanitized. */
  get playbackRate(): number {
    return this._playbackRate;
  }
  set playbackRate(next: number) {
    const old = this._playbackRate;
    this._playbackRate = finiteRange(next, 1, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE);
    repairReflectedNumber(this, 'playback-rate', this._playbackRate);
    this.requestUpdate('playbackRate', old);
  }
  /** Native volume on the canonical `0..1` scale. Native `volumechange` updates this property, and
   * direct property writes update the current media generation without feedback duplicates. */
  get volume(): number {
    return this._volume;
  }
  set volume(next: number) {
    const old = this._volume;
    this._volume = finiteRange(next, 1, 0, 1);
    repairReflectedNumber(this, 'volume', this._volume);
    this.requestUpdate('volume', old);
  }
  private _controlsSurface: LyraAvControlsSurface = 'regular';
  /** The clear treatment requires surfaces/glass.css and draws its own contrast-qualified scrim.
   * Only the owned playback-rate toolbar is affected; native media controls stay browser-owned.
   * Unsupported values read as `'regular'` and a stale attribute is repaired to match. */
  @property({ attribute: 'controls-surface', reflect: true, converter: CONTROLS_SURFACE })
  get controlsSurface(): LyraAvControlsSurface { return this._controlsSurface; }
  set controlsSurface(value: LyraAvControlsSurface) {
    const old = this._controlsSurface;
    this._controlsSurface = CONTROLS_SURFACE.normalizeReflected(this, 'controls-surface', value);
    // An unsupported property write after the attribute was removed still reflects the value it
    // normalized to, so the attribute never stays absent while the property reads a value.
    this.requestUpdate('controlsSurface', value === this._controlsSurface ? old : value);
  }

  // Recognizes a re-assigned caller array without keeping it alive: each setter retains only its
  // own bounded snapshot, never the caller's (possibly oversized or later mutated) collection.
  private readonly inputSources = new CollectionSourceTracker();
  private _rates: readonly number[] = DEFAULT_RATES;
  /** Selectable rates offered by `[part="rate-select"]`; snapshotted, deduplicated, bounded to 32. */
  @property({ attribute: false })
  get rates(): readonly number[] { return this._rates; }
  set rates(value: readonly number[]) {
    if (this.inputSources.isRebind('rates', value, this._rates)) return;
    const previous = this._rates;
    this._rates = normalizeRates(value);
    this.requestUpdate('rates', previous);
  }
  private _cues: readonly LyraAvCue[] = EMPTY_CUES;
  /** The latest `cues` snapshot, taken at assignment even while a cue source is bound, so clearing
   *  `cueSource` publishes exactly what was assigned rather than re-reading the caller's array. */
  private legacyCues: readonly LyraAvCue[] = EMPTY_CUES;
  private cueIndex: AvCueIndex | undefined;
  private indexedCues: readonly LyraAvCue[] | undefined;
  private indexedCueDuration = -1;
  /** Transcript entries, rendered as a virtualized, `currentTime`-synced list. Valid nonempty
   * `cueId` values are unique; the first occurrence wins. Inputs are bounded, cloned, and frozen.
   * Omitted ends use next chronological starts; a bounded interval index reconciles seeks in logarithmic work. */
  @property({ attribute: false })
  get cues(): readonly LyraAvCue[] { return this._cues; }
  set cues(value: readonly LyraAvCue[]) {
    if (this.inputSources.isRebind('cues', value, this.legacyCues)) return;
    const previous = this._cues;
    this.legacyCues = snapshotLyraAvCues(value);
    if (this._cueSource === null) this._cues = this.legacyCues;
    this.requestUpdate('cues', previous);
  }
  private _cueSource: LyraAvCueSource | null = null;
  private cueSourceDirty = true;
  private cueSourceGeneration = 0;
  private cueSourceContinuationQueued = false;
  private transcriptFailureAnnounced = false;
  private searchFailureAnnounced = false;
  /** Property-only full transcript source. Non-null bypasses legacy cues. Providers own global
   * unique IDs, interval indexing and exact search. The player caches at most 128 rows, stages
   * at most 64, and retains at most two selected records; each cue permits 256 ID, 100,000 text,
   * and 4,096 speaker UTF-16 units. Reassign (including the same reference) or requestUpdate()
   * to rebind an immutable revision. Unavailable positions retain their original indices. */
  @property({ attribute: false })
  get cueSource(): LyraAvCueSource | null { return this._cueSource; }
  set cueSource(value: LyraAvCueSource | null) {
    const previous = this._cueSource;
    this._cueSource = value;
    this.requestUpdate('cueSource', previous);
    if (value === previous) this.requestUpdate('cueSourceRebind', null);
  }
  private readonly cueSourceController = new AvCueSourceController(this, {
    locale: () => this.effectiveLocale,
    changed: () => {
      this.refreshTranscriptRenderItem();
      this.requestUpdate('cueSourceState', null);
    },
    searchChanged: detail => this.emit('lr-search-change', detail),
    reveal: (index, current) => {
      // A search reveal supersedes any active-cue reveal still waiting on its page.
      this.sourceRevealGeneration++;
      return this.revealSourceCue(index, this.cueSourceController.epoch, current);
    },
    activeChanged: (cueId, index) => {
      const epoch = this.cueSourceController.epoch;
      const generation = ++this.sourceRevealGeneration;
      this.setActiveCue(cueId, index);
      // Pages load concurrently within one epoch, so only the newest active-cue reveal may scroll.
      if (index >= 0 && this.cueSourceController.isCurrent(epoch)) {
        void this.revealSourceCue(index, epoch, () => generation === this.sourceRevealGeneration);
      }
    },
  });
  /** Bumped by every active-cue or search reveal and by a source revoke; an active-cue reveal
   *  scrolls only while it is still the newest. */
  private sourceRevealGeneration = 0;
  private captureCueSource(): void {
    if (!this.cueSourceDirty) return;
    this.cueSourceDirty = false;
    const generation = this.cueSourceGeneration;
    const input = this._cueSource;
    if (input !== null) {
      this.cueSourceController.bind(input, () => generation === this.cueSourceGeneration && input === this._cueSource);
      if (generation !== this.cueSourceGeneration || input !== this._cueSource) return;
      this.searchLocale = '';
      this.cueIndex = undefined;
      this.indexedCues = undefined;
      this.cueKeys = [];
      this.searchMatches = [];
      this.searchMatchIndices = new Set();
      this.cueSourceController.updateTime(this.currentTime);
    } else {
      this.searchLocale = '';
      this._cues = this.legacyCues;
      this.rebuildCueKeys();
      if (this.metadataLoaded) this.reconcileActiveCue();
    }
    this.refreshTranscriptRenderItem();
  }
  private _peaks: readonly number[] = EMPTY_PEAKS;
  private peaksInvalid = false;
  /** Normalized `0..1` waveform amplitude samples. Empty renders a plain seek rail instead of a
   *  canvas -- this component never decodes audio itself. At most 65,536 samples representing the
   *  whole recording; longer arrays are rejected before any entry is read. Inactive when waveform
   *  is supplied. Use prepareLyraWaveform for a bounded whole-source envelope. */
  @property({ attribute: false })
  get peaks(): readonly number[] { return this._peaks; }
  set peaks(value: readonly number[]) {
    if (this.inputSources.isRebind('peaks', value, this._peaks)) return;
    const previous = this._peaks;
    const previousInvalid = this.peaksInvalid;
    try { this.peaksInvalid = Array.isArray(value) && sourceCount(waveformField(value, 'length')) > MAX_AV_PEAKS; }
    catch { this.peaksInvalid = true; }
    this._peaks = this.peaksInvalid ? EMPTY_PEAKS : normalizePeaks(value);
    this.requestUpdate('peaks', previous);
    if (previousInvalid !== this.peaksInvalid) this.requestUpdate('waveformValidity', previousInvalid);
  }
  private _waveform: LyraPreparedWaveform | null = null;
  private waveformSnapshot?: LyraPreparedWaveform;
  private waveformInputDirty = true;
  private waveformInputGeneration = 0;
  private waveformContinuationQueued = false;
  private waveformInputChanged = false;
  private waveformInvalid = false;
  private waveformFailureAnnounced = false;
  /**
   * Property-only whole-duration envelope, taking precedence over peaks. Own data fields and
   * contiguous source intervals are validated and copied into at most 65,536 immutable buckets;
   * painting combines overlapping interval maxima into at most 4,096 physical bars. No decoding
   * or source reads occur. Invalid data renders a localized error and plain seek rail.
   * Once media metadata loads, duration must match within 1ms plus representation epsilon.
   * Reassign (including the same reference) or requestUpdate() after changing an authored input.
   * The supplied descriptor remains caller-owned; the admitted bounded snapshot is clone-owned.
   */
  @property({ attribute: false })
  get waveform(): LyraPreparedWaveform | null { return this._waveform; }
  set waveform(value: LyraPreparedWaveform | null) {
    const old = this._waveform;
    this._waveform = value;
    this.requestUpdate('waveform', old);
    if (value === old) this.requestUpdate();
  }
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined || args[0] === 'cueSource' || args[0] === 'cueSourceRebind') {
      this.cueSourceDirty = true;
      this.cueSourceGeneration = (this.cueSourceGeneration ?? 0) + 1;
      if (this.cueSourceController) {
        this.sourceRevealGeneration = (this.sourceRevealGeneration ?? 0) + 1;
        this.cueSourceController.revoke();
        if (this._cueSource !== null || (args[0] === 'cueSource' && args[1] !== null)) this.setActiveCue(null, -1);
      }
    }
    if (args[0] === undefined || args[0] === 'waveform') {
      this.waveformInputDirty = true;
      this.waveformInputGeneration = (this.waveformInputGeneration ?? 0) + 1;
    }
    super.requestUpdate(...args);
  }
  private captureWaveform(): void {
    if (!this.waveformInputDirty) return;
    this.waveformInputDirty = false;
    const generation = this.waveformInputGeneration;
    const input = this._waveform;
    let snapshot: LyraPreparedWaveform | undefined;
    let invalid = false;
    if (input !== null) {
      try { snapshot = snapshotWaveform(input); }
      catch { invalid = true; }
    }
    // Descriptor proxy traps can replace or refresh the input while it is being captured.
    // Neither the obsolete result nor its failure may replace the last completed snapshot.
    if (generation !== this.waveformInputGeneration || input !== this._waveform) return;
    this.waveformInputChanged = true;
    this.waveformSnapshot = snapshot;
    this.waveformInvalid = invalid;
  }
  private get waveformUnavailable(): boolean {
    if (this._waveform === null) return this.peaksInvalid;
    if (this.waveformInvalid) return true;
    const waveform = this.waveformSnapshot;
    if (!waveform || !this.metadataLoaded || !(this.duration > 0)) return false;
    const tolerance = 0.001 + Number.EPSILON * Math.max(this.duration, waveform.duration) * 4;
    return Math.abs(this.duration - waveform.duration) > tolerance;
  }
  private get hasWaveform(): boolean {
    return !this.waveformUnavailable && (this._waveform !== null ? (this.waveformSnapshot?.buckets.length ?? 0) > 0 : this.peaks.length > 0);
  }
  private _tracks: readonly LyraAvTrack[] = EMPTY_TRACKS;
  /** Native `<track>` sources (subtitles/captions/descriptions), bounded and snapshotted. */
  @property({ attribute: false })
  get tracks(): readonly LyraAvTrack[] { return this._tracks; }
  set tracks(value: readonly LyraAvTrack[]) {
    if (this.inputSources.isRebind('tracks', value, this._tracks)) return;
    const previous = this._tracks;
    this._tracks = snapshotLyraAvTracks(value);
    this.requestUpdate('tracks', previous);
  }

  /** From `DocumentAnchorTarget` — only `time-range` anchors resolve here. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['time-range'];

  @state() private duration = 0;
  @state() private currentTimeState = 0;
  @state() private activeCueId: string | null = null;
  @state() private activeCueIndex = -1;
  @state() private searchQuery = '';
  @state() private searchMatches: number[] = [];
  @state() private activeSearchIndex = -1;
  @state() private metadataLoaded = false;
  @state() private sourceError = false;
  @state() private playbackError = false;
  /** Set once the native element reports a non-finite position, until the source changes. */
  @state() private nativeControlsWithdrawn = false;

  @query('[part="timeline"] canvas') private canvasEl?: HTMLCanvasElement;

  private readonly mediaController = new NativeMediaController(this, {
    // `progress` and `loadstart` are the first notifications of a source, so the position guard in
    // onNativeMediaEvent() runs before the native controls read a broken position.
    events: [...NATIVE_MEDIA_CONTROLLER_EVENTS, 'loadstart', 'progress'],
    onEvent: (event) => this.onNativeMediaEvent(event),
  });
  private readonly semanticInternals = attachInternalsSafely(this);
  private lastTimeChangeAt = 0;
  private searchLocale = '';
  private transcriptLocale = '';
  private searchMatchIndices = new Set<number>();
  private cueKeys: string[] = [];
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  private resizeWindow?: Window;
  private waveformResizeObserver?: ResizeObserver;
  private waveformResizeObserverWindow?: Window;
  private waveformResizeTarget?: HTMLCanvasElement;
  private waveformIntersectionObserver?: IntersectionObserver;
  private waveformObserverWindow?: Window;
  private waveformDetachedObserverWindow?: Window;
  private waveformDrawFrame?: OwnedAnimationFrame;
  // Fail closed until the owner realm's observer reports. The no-observer fallback below restores
  // eager painting before any mount draw reaches the canvas.
  private waveformVisible = false;
  private waveformDirty = false;
  private lastWaveformAllocation?: {
    target: HTMLCanvasElement;
    width: number;
    height: number;
    dpr: number;
  };
  private pendingSeekEmission: number | null = null;
  private lastEmittedTime: number | null = null;
  private lastReportedSourceError: unknown = NO_REPORTED_ERROR;
  /** A connection begins from state, not from a publicly observable source transition. */
  private connectionEventBaselinePending = true;

  constructor() {
    super();
    // The default lives in private storage; mark it changed so the first update reflects it.
    this.requestUpdate('controlsSurface', undefined);
    new ThemeWatcher(this, () => {
      if (this.hasWaveform) this.drawWaveform();
    });
  }

  private get mediaEl(): HTMLMediaElement | undefined {
    return this.mediaController.element;
  }

  /** Focus the native `[part="media"]` element — it carries `controls`, so it is this component's
   *  primary focusable affordance. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.mediaEl?.focus(options);
  }

  /** Blur the native `[part="media"]` element. */
  override blur(): void {
    this.mediaEl?.blur();
  }

  /** Activate the native `[part="media"]` element, so a host-level `.click()` is not a silent
   *  no-op. */
  override click(): void {
    this.mediaEl?.click();
  }

  private onMediaFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onMediaBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  /** Live playback position: the media element's own `currentTime` once mounted, else the last
   *  locally-tracked value (e.g. a `seek()` issued before metadata loaded). A write right after a
   *  `src` change lands on the new source's element. */
  get currentTime(): number {
    return this.mediaController.currentTime;
  }
  set currentTime(value: number) {
    // Like play(), commit a pending source replacement first: the keyed render swaps the native
    // element and resets the position, which would otherwise discard this write.
    this.nativeMediaForPlayback();
    this.mediaController.currentTime = value;
    this.currentTimeState = this.mediaController.currentTime;
  }

  private detectedKind(): LyraAvKind {
    if (this.kind === 'audio' || this.kind === 'video') return this.kind;
    // MIME types are case-insensitive, and an authored attribute may carry padding.
    const mimeType = typeof this.mimeType === 'string' ? this.mimeType.trim().toLowerCase() : '';
    return mimeType.startsWith('audio/') ? 'audio' : 'video';
  }

  /** The authored source, trimmed: blank means no source rather than an unsafe one. */
  private get authoredSrc(): string {
    return typeof this.src === 'string' ? this.src.trim() : '';
  }

  private get effectivePreload(): LyraAvPreload {
    return this.preload === 'none' || this.preload === 'auto' ? this.preload : 'metadata';
  }

  protected override willUpdate(changed: PropertyValues): void {
    // A time-range jump still waiting for metadata belongs to the media it was requested on and
    // must not seek the replacement once that loads. Cancelled before the anchor mixin runs, so an
    // `anchor` assigned in this same update still starts against the new media.
    if (this.hasUpdated && (changed.has('src') || changed.has('kind') || changed.has('mimeType'))) this.cancelPendingAnchor();
    super.willUpdate(changed);
    this.captureWaveform();
    this.captureCueSource();
    // A host aria-label names the aggregate player, so give it a real default semantic owner.
    // An explicit author `role` attribute still overrides ElementInternals semantics.
    this.semanticInternals.role = hostAriaLabel(this) !== null ? 'region' : null;
    const mayEmitConnectionTransition = this.isConnected && !this.connectionEventBaselinePending;
    const locale = this.effectiveLocale;
    let refreshTranscript = false;
    if (changed.has('kind') && this.kind !== undefined && this.kind !== 'audio' && this.kind !== 'video') {
      this.kind = undefined;
    }
    if (changed.has('preload') && this.preload !== this.effectivePreload) this.preload = this.effectivePreload;
    if (this._cueSource === null && changed.has('cues')) {
      this.rebuildCueKeys();
      if (this.metadataLoaded) this.reconcileActiveCue();
    }
    if (this.transcriptLocale !== locale) {
      this.transcriptLocale = locale;
      refreshTranscript = true;
    }
    // Rows render through `renderItem`; an unchanged input array no longer re-renders the list, so a
    // string override must refresh the callback for localized row text to reach the transcript.
    if (changed.has('strings')) refreshTranscript = true;
    if (
      this.hasUpdated &&
      (changed.has('src') || changed.has('kind') || changed.has('mimeType'))
    ) {
      this.duration = 0;
      this.currentTimeState = 0;
      this.activeCueId = null;
      this.activeCueIndex = -1;
      this.metadataLoaded = false;
      this.sourceError = false;
      this.playbackError = false;
      this.nativeControlsWithdrawn = false;
      this.lastTimeChangeAt = 0;
      this.pendingSeekEmission = null;
      this.lastEmittedTime = null;
      this.lastReportedSourceError = NO_REPORTED_ERROR;
      this.mediaController.startGeneration();
      if (changed.has('src') && this.authoredSrc && !safeMediaSrcFor(this, this.authoredSrc)) {
        const error = new TypeError('The media source URL is not allowed.');
        if (mayEmitConnectionTransition) {
          this.announceRenderError();
          this.emit('lr-render-error', { error });
        }
      }
    }
    if (
      this._cueSource === null && this.searchQuery &&
      (changed.has('cues') || this.searchLocale !== locale)
    ) {
      this.reconcileSearchMatches(changed.get('cues') as readonly LyraAvCue[] | undefined);
      refreshTranscript = true;
    }
    if (this._cueSource !== null && this.searchQuery && this.searchLocale !== locale) void this.search(this.searchQuery);
    if (refreshTranscript) this.refreshTranscriptRenderItem();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'av-player');
    if (changed.has('playbackRate')) {
      this.mediaController.playbackRate = this.playbackRate;
      if (changed.get('playbackRate') !== undefined) this.emit('lr-rate-change', { rate: this.playbackRate });
    }
    if (changed.has('volume')) this.mediaController.volume = this.volume;
    if (changed.has('muted')) this.mediaController.muted = this.muted;
    if (this.waveformInputChanged || ['peaks', 'duration', 'metadataLoaded', 'src', 'kind', 'mimeType'].some(key => changed.has(key))) {
      this.syncWaveformVisibilityObserver();
      this.syncWaveformResizeObserver();
      this.drawWaveform();
    }
    this.waveformInputChanged = false;
    const unavailable = this.waveformUnavailable;
    if (unavailable && !this.waveformFailureAnnounced && !this.connectionEventBaselinePending) {
      this.announcements.announceAssertive(this.localize('avPlayerWaveformUnavailable'));
    }
    this.waveformFailureAnnounced = unavailable;
    const transcriptUnavailable = this._cueSource !== null && this.cueSourceController.unavailable;
    if (transcriptUnavailable && !this.transcriptFailureAnnounced && !this.connectionEventBaselinePending) {
      this.announcements.announceAssertive(this.localize('avPlayerTranscriptUnavailable'));
    }
    this.transcriptFailureAnnounced = transcriptUnavailable;
    const searchUnavailable = this._cueSource !== null && this.cueSourceController.searchUnavailable;
    if (searchUnavailable && !this.searchFailureAnnounced && !this.connectionEventBaselinePending) {
      this.announcements.announceAssertive(this.localize('sourceSearchUnavailable'));
    }
    this.searchFailureAnnounced = searchUnavailable;
    if (this.cueSourceDirty && this.isConnected && !this.cueSourceContinuationQueued) {
      this.cueSourceContinuationQueued = true;
      queueMicrotask(() => {
        this.cueSourceContinuationQueued = false;
        if (this.cueSourceDirty && this.isConnected) this.requestUpdate('cueSourceContinuation', null);
      });
    }
    if (this.isConnected) this.connectionEventBaselinePending = false;
    // A write during willUpdate joins that update; schedule one bounded subsequent capture
    // after completion instead of recapturing synchronously inside a caller's proxy trap.
    if (this.waveformInputDirty && this.isConnected && !this.waveformContinuationQueued) {
      this.waveformContinuationQueued = true;
      queueMicrotask(() => {
        this.waveformContinuationQueued = false;
        if (this.waveformInputDirty && this.isConnected) this.requestUpdate('waveformContinuation', null);
      });
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.detached.cancel()) {
      // The cue source controller released its binding on the host disconnect; rebind it.
      this.cueSourceDirty = true;
      this.requestUpdate('cueSourceContinuation', null);
      return;
    }
    this.connectionEventBaselinePending = true;
    this.mediaController.reconnect();
    // Added here (not in firstUpdated) so every reconnect, including cross-document adoption,
    // binds the window that actually owns the component and pairs with disconnectedCallback.
    this.bindResizeWindow();
    this.syncWaveformVisibilityObserver();
    this.syncWaveformResizeObserver();
    if (this.waveformDirty) this.drawWaveform();
    this.requestUpdate();
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.drawWaveform();
  }

  private hostDisconnecting = false;
  /** A same-task DOM move keeps playback and the drawn waveform; a genuine disconnect releases them. */
  private readonly detached = new DeferredTeardown(() => this.releaseConnection());

  override disconnectedCallback(): void {
    // Writes made while detached, even across a move, are state rather than observable transitions.
    this.connectionEventBaselinePending = true;
    // Custom element reactions run after a move's insertion, so `isConnected` cannot tell a
    // move from a removal here; flag the host-driven ref unset instead.
    this.hostDisconnecting = true;
    try { super.disconnectedCallback(); } finally { this.hostDisconnecting = false; }
    this.detached.schedule();
  }

  private releaseConnection(): void {
    this.cueSourceController.revoke();
    this.cueSourceDirty = true;
    this.activeCueId = null;
    this.activeCueIndex = -1;
    this.mediaController.disconnect();
    this.unbindResizeWindow();
    this.unbindWaveformResizeObserver();
    this.cancelWaveformDrawFrame();
    // An old same-realm observation cannot describe where a reattached host now sits. Preserve
    // the owner long enough for syncWaveformVisibilityObserver() to require a fresh delivery on
    // that reconnect; a new owner realm intentionally keeps its immediate resize behavior.
    this.waveformDetachedObserverWindow = this.waveformObserverWindow;
    this.unbindWaveformVisibilityObserver();
    this.waveformDirty = this.hasWaveform;
  }

  override adoptedCallback(): void {
    this.detached.flush();
    super.adoptedCallback();
    this.announcements.adopted();
    this.cueSourceController.adopted();
    this.cueSourceDirty = true;
    this.requestUpdate('cueSourceAdopted', null);
    this.bindResizeWindow();
    this.syncWaveformVisibilityObserver();
    this.syncWaveformResizeObserver();
    if (this.isConnected && this.waveformDirty) this.drawWaveform();
  }

  private announceRenderError(): void {
    this.announcements.announceAssertive(this.localize('avPlayerFailedToLoad'));
  }

  private bindResizeWindow(): void {
    const nextWindow = this.isConnected ? this.ownerDocument.defaultView : null;
    if (this.resizeWindow === nextWindow) return;
    this.unbindResizeWindow();
    this.resizeWindow = nextWindow ?? undefined;
    this.resizeWindow?.addEventListener('resize', this.onWindowResize);
  }

  private unbindResizeWindow(): void {
    this.resizeWindow?.removeEventListener('resize', this.onWindowResize);
    this.resizeWindow = undefined;
  }

  /** Binds canvas visibility to the document currently owning this element. */
  private syncWaveformVisibilityObserver(): void {
    const owner = this.isConnected && this.hasWaveform ? this.ownerDocument.defaultView : null;
    if (this.waveformIntersectionObserver && this.waveformObserverWindow === owner) return;
    // A waveform that goes away while connected stops observing too: the player can scroll
    // off-screen before it returns, so record the realm like a disconnect does and require a fresh
    // delivery before the next paint.
    if (owner === null && this.waveformObserverWindow) {
      this.waveformDetachedObserverWindow = this.waveformObserverWindow;
    }

    // A same-realm reparent can move a previously visible player beneath the viewport between
    // observer registrations. Do not repaint from that stale truth value before the new observer
    // reports. Cross-document adoption retains the established eager owner-resize behavior, and a
    // realm without IntersectionObserver still deliberately falls back to eager drawing below.
    const needsFreshSameRealmVisibility = owner !== null && this.waveformDetachedObserverWindow === owner;
    if (owner !== null) this.waveformDetachedObserverWindow = undefined;
    this.cancelWaveformDrawFrame();
    this.unbindWaveformVisibilityObserver();
    if (!owner) return;
    const IntersectionObserverCtor = owner.IntersectionObserver;
    if (!IntersectionObserverCtor) {
      this.waveformVisible = true;
      return;
    }
    if (needsFreshSameRealmVisibility) this.waveformVisible = false;
    this.waveformDirty = true;

    let observer: IntersectionObserver;
    observer = new IntersectionObserverCtor((entries) => {
      if (
        !this.isConnected ||
        this.ownerDocument.defaultView !== owner ||
        this.waveformIntersectionObserver !== observer
      ) {
        return;
      }
      const visible = readIntersecting(entries, this);
      if (visible === undefined || visible === this.waveformVisible) return;
      this.waveformVisible = visible;
      if (!this.waveformVisible) this.cancelWaveformDrawFrame();
      else if (this.waveformDirty) this.scheduleWaveformDraw();
    });
    this.waveformObserverWindow = owner;
    this.waveformIntersectionObserver = observer;
    observer.observe(this);
  }

  private unbindWaveformVisibilityObserver(): void {
    this.waveformIntersectionObserver?.disconnect();
    this.waveformIntersectionObserver = undefined;
    this.waveformObserverWindow = undefined;
  }

  private onWindowResize = (): void => this.drawWaveform();

  private syncWaveformResizeObserver(): void {
    const target = this.isConnected && this.hasWaveform ? this.canvasEl : undefined;
    const owner = target?.ownerDocument.defaultView;
    if (
      target &&
      owner &&
      this.waveformResizeObserver &&
      this.waveformResizeObserverWindow === owner &&
      this.waveformResizeTarget === target
    ) {
      return;
    }
    this.unbindWaveformResizeObserver();
    if (!target || !owner || typeof owner.ResizeObserver !== 'function') return;
    let observer: ResizeObserver;
    observer = new owner.ResizeObserver((entries) => {
      if (
        !this.isConnected ||
        this.ownerDocument.defaultView !== owner ||
        this.waveformResizeObserver !== observer ||
        this.waveformResizeTarget !== target ||
        !entries.some((entry) => entry.target === target)
      ) {
        return;
      }
      const width = positiveFinite(target.clientWidth);
      const height = positiveFinite(target.clientHeight);
      const dpr = positiveFinite(owner.devicePixelRatio);
      const previous = this.lastWaveformAllocation;
      if (
        previous?.target === target &&
        previous.width === width &&
        previous.height === height &&
        previous.dpr === dpr
      ) {
        return;
      }
      this.drawWaveform();
    });
    this.waveformResizeObserver = observer;
    this.waveformResizeObserverWindow = owner;
    this.waveformResizeTarget = target;
    observer.observe(target);
  }

  private unbindWaveformResizeObserver(): void {
    this.waveformResizeObserver?.disconnect();
    this.waveformResizeObserver = undefined;
    this.waveformResizeObserverWindow = undefined;
    this.waveformResizeTarget = undefined;
    this.lastWaveformAllocation = undefined;
  }

  // A stable, class-field-bound callback (not a fresh arrow-function literal per `render()` call)
  // so `ref()` sees the same identity across unrelated re-renders -- Lit treats a changed ref
  // callback as an unmount (undefined) immediately followed by a remount even though the canvas
  // element itself persists, which would otherwise fire `drawWaveform()` on every re-render (e.g.
  // every `timeupdate`-driven `currentTimeState` tick during playback) instead of only real mounts,
  // redundant with the `changed.has('peaks')` gate already in `updated()`. Mirrors
  // `pdf-viewer.class.ts`'s per-page-memoized `pageCanvasRef()`/`textLayerContainerRef()` maps --
  // this component only ever has one canvas, so a single bound method suffices in place of a Map.
  private canvasRef = (el?: Element): void => {
    if (!el) {
      this.unbindWaveformResizeObserver();
      return;
    }
    this.syncWaveformVisibilityObserver();
    this.syncWaveformResizeObserver();
    this.drawWaveform();
  };

  private mediaRef = (el?: Element): void => {
    // A host disconnect also unsets the ref; the deferred teardown owns that release, so a
    // same-task DOM move keeps the native element attached and playing.
    if (!el && this.hostDisconnecting) return;
    const media = el?.localName === 'audio' || el?.localName === 'video'
      ? (el as HTMLMediaElement)
      : undefined;
    this.mediaController.attach(media);
  };

  private committingMediaUpdate = false;

  protected override performUpdate(): void {
    this.committingMediaUpdate = true;
    try {
      super.performUpdate();
    } finally {
      this.committingMediaUpdate = false;
    }
  }

  private nativeMediaForPlayback(): HTMLMediaElement | undefined {
    const current = (): HTMLMediaElement | undefined => {
      const media = this.mediaEl;
      const authoredSrc = this.authoredSrc;
      const safeSrc = authoredSrc ? safeMediaSrcFor(this, authoredSrc) : null;
      if (media && (!authoredSrc || safeSrc) &&
          media.localName === this.detectedKind() && media.getAttribute('src') === safeSrc) return media;
      return undefined;
    };
    const media = current();
    if (media || !this.hasUpdated || !this.isConnected || !this.isUpdatePending || this.committingMediaUpdate) return media;
    // The source is Lit-keyed, so changing it replaces the native element. Commit the pending
    // render before forwarding play, in the caller's task, to preserve its activation and promise.
    this.performUpdate();
    return current();
  }

  /** Proxies the native media element's `play()` and preserves its promise/rejection. Resolves
   *  immediately before the element mounts. */
  play(): Promise<void> {
    return this.nativeMediaForPlayback() ? this.mediaController.play() : Promise.resolve();
  }
  /** Proxies the native media element's `pause()`. A no-op before the element mounts. */
  pause(): void {
    this.mediaController.pause();
  }
  /** Plays if paused, pauses if playing. A no-op before the element mounts. */
  toggle(): void {
    const media = this.nativeMediaForPlayback();
    if (!media) return;
    if (media.paused) {
      const generation = this.mediaController.generation;
      void this.play().catch((error: unknown) => {
        if (
          !this.isConnected
          || !this.mediaController.isCurrentGeneration(generation, media)
        ) return;
        this.onPlaybackFailure(error);
      });
    } else this.pause();
  }
  /** Sets `currentTime` and forces an immediate `lr-time-change`, bypassing the playing-time throttle.
   *  Called right after a `src` change, it seeks the new source. */
  seek(seconds: number): void {
    this.currentTime = seconds;
    this.emitTimeChange(true, true);
    this.pendingSeekEmission = this.currentTimeState;
    this.reconcileActiveCue(true);
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const range = projectTimeRange(anchor);
    if (!range || !this.metadataLoaded) return false;
    this.seek(range.start);
    return true;
  }

  private onLoadedMetadata(): void {
    this.metadataLoaded = true;
    this.duration = this.mediaController.duration;
    this.currentTimeState = this.mediaController.currentTime;
    this.sourceError = false;
    this.playbackError = false;
    this.lastReportedSourceError = NO_REPORTED_ERROR;
    this.reconcileActiveCue();
    this.emit('lr-load', { duration: this.duration, kind: this.detectedKind() });
  }

  private onPlay(): void {
    this.playbackError = false;
    this.emit('lr-play', null);
  }
  private onPause(): void {
    this.emit('lr-pause', null);
  }
  private onMediaError(): void {
    const error = this.mediaEl?.error ?? null;
    const identity = error ?? 'native-media-error-without-detail';
    if (identity === this.lastReportedSourceError) return;
    this.lastReportedSourceError = identity;
    this.sourceError = true;
    this.playbackError = false;
    this.announceRenderError();
    this.emit('lr-render-error', { error: error ?? new Error('The media failed to load.') });
  }

  /**
   * A media element that cannot decode its source may briefly report a non-finite `currentTime`.
   * WebKit's built-in controls format that position as a duration and throw an uncaught
   * `RangeError` from their own layout, so the native controls are withdrawn synchronously, before
   * that layout runs, and stay withdrawn until the source changes. The visible error owns the state.
   */
  private withdrawControlsForBrokenPosition(target: EventTarget | null): void {
    const media = this.mediaController.element;
    if (this.nativeControlsWithdrawn || !media || target !== media || Number.isFinite(media.currentTime)) return;
    media.controls = false;
    this.nativeControlsWithdrawn = true;
  }

  private onNativeMediaEvent(event: Event): void {
    this.withdrawControlsForBrokenPosition(event.currentTarget);
    switch (event.type) {
      case 'loadedmetadata':
        this.onLoadedMetadata();
        break;
      case 'durationchange':
        this.duration = this.mediaController.duration;
        this.reconcileActiveCue();
        break;
      case 'play':
        this.onPlay();
        break;
      case 'pause':
        this.onPause();
        break;
      case 'error':
        this.onMediaError();
        break;
      case 'volumechange': {
        const nextVolume = this.mediaController.volume;
        const nextMuted = this.mediaController.muted;
        if (this.volume !== nextVolume) this.volume = nextVolume;
        if (this.muted !== nextMuted) this.muted = nextMuted;
        break;
      }
      case 'ratechange': {
        const nextRate = this.mediaController.playbackRate;
        if (this.playbackRate !== nextRate) this.playbackRate = nextRate;
        break;
      }
      case 'timeupdate':
        this.onTimeUpdate();
        break;
      case 'seeked':
        this.onSeeked();
        break;
      case 'ended':
        // The last timeupdate can land inside the throttle window; settle the playhead, the
        // active cue and lr-time-change on the final position. An already-emitted time is not
        // repeated.
        this.emitTimeChange(true);
        this.reconcileActiveCue();
        break;
      default:
        break;
    }
  }

  private onPlaybackFailure = (error: unknown): void => {
    this.playbackError = true;
    this.announceRenderError();
    this.emit('lr-render-error', { error });
  };

  private emitTimeChange(force: boolean, allowDuplicate = false): void {
    const now = Date.now();
    if (!force && now - this.lastTimeChangeAt < TIME_CHANGE_THROTTLE_MS) return;
    const nextTime = this.currentTime;
    this.currentTimeState = nextTime;
    if (!allowDuplicate && nextTime === this.lastEmittedTime) return;
    this.lastTimeChangeAt = now;
    this.lastEmittedTime = nextTime;
    this.emit('lr-time-change', { currentTime: this.currentTimeState });
  }

  private onTimeUpdate(): void {
    this.emitTimeChange(false);
    this.reconcileActiveCue();
  }

  private reconcileActiveCue(discontinuity = false): void {
    const time = this.currentTime;
    if (this._cueSource !== null) {
      this.cueSourceController.updateTime(time, discontinuity);
      return;
    }
    const cues = this.cues;
    const duration = this.duration > 0 ? this.duration : 0;
    if (!this.cueIndex || this.indexedCues !== cues || this.indexedCueDuration !== duration) {
      this.cueIndex = new AvCueIndex(cues, duration);
      this.indexedCues = cues;
      this.indexedCueDuration = duration;
    }
    const activeIndex = this.cueIndex.at(time);
    const nextId = cues[activeIndex]?.cueId ?? null;
    this.setActiveCue(nextId, activeIndex);
  }

  private setActiveCue(nextId: string | null, activeIndex: number): void {
    if (nextId !== this.activeCueId || activeIndex !== this.activeCueIndex) {
      this.activeCueId = nextId;
      this.activeCueIndex = activeIndex;
      this.emit('lr-cue-change', Object.freeze({ cueId: nextId, index: activeIndex }));
    }
  }

  private onSeeked(): void {
    const completedTime = this.currentTime;
    if (this.pendingSeekEmission === null || completedTime !== this.pendingSeekEmission) {
      this.emitTimeChange(true);
    } else {
      this.currentTimeState = completedTime;
    }
    this.pendingSeekEmission = null;
    this.reconcileActiveCue(true);
  }

  /** Case-insensitive substring match over cue text and speaker. Reveals the active matching
   *  transcript row without changing media playback, then resolves the match count. Source mode
   *  trims the query, passes the effective locale, and queries the complete provider index. A
   *  canceled or unavailable query resolves zero without emitting a false exact-zero result. */
  async search(query: string): Promise<number> {
    if (this._cueSource !== null) {
      this.captureCueSource();
      this.searchQuery = query.trim();
      this.searchLocale = this.effectiveLocale;
      return this.cueSourceController.search(this.searchQuery, this.searchLocale);
    }
    this.searchQuery = query;
    this.reconcileSearchMatches();
    this.activeSearchIndex = this.searchMatches.length ? 0 : -1;
    this.refreshTranscriptRenderItem();
    this.emitSearchChange();
    await this.revealActiveSearchMatch();
    return this.searchMatches.length;
  }

  private readonly cueTextKeys = createHaystackMemo<LyraAvCue>((cue, locale) => foldSearchText(cue.text, locale));
  private readonly cueSpeakerKeys = createHaystackMemo<LyraAvCue>((cue, locale) => foldSearchText(cue.speaker ?? '', locale));

  private reconcileSearchMatches(previousCues?: readonly LyraAvCue[]): void {
    const locale = this.effectiveLocale;
    const q = prepareNeedle(this.searchQuery, locale);
    const previousMatchIndex = this.searchMatches[this.activeSearchIndex];
    const previousActiveId =
      previousCues && previousMatchIndex !== undefined
        ? previousCues[previousMatchIndex]?.cueId
        : undefined;
    this.searchMatches = q
      ? (() => {
          const texts = this.cueTextKeys(this.cues, locale);
          const speakers = this.cueSpeakerKeys(this.cues, locale);
          return this.cues.reduce<number[]>((acc, _cue, index) => {
            if (texts[index]!.includes(q) || speakers[index]!.includes(q)) acc.push(index);
            return acc;
          }, []);
        })()
      : [];
    this.searchMatchIndices = new Set(this.searchMatches);
    this.searchLocale = locale;
    if (!this.searchMatches.length) {
      this.activeSearchIndex = -1;
      return;
    }
    const retainedPosition = previousActiveId
      ? this.searchMatches.findIndex((index) => this.cues[index]?.cueId === previousActiveId)
      : -1;
    this.activeSearchIndex =
      retainedPosition >= 0
        ? retainedPosition
        : Math.min(Math.max(0, this.activeSearchIndex), this.searchMatches.length - 1);
  }

  /** Advances to the next match, wrapping to the first after the last and revealing it. Resolves
   *  `true` once the active match moved, `false` when there are no matches -- the shape the shared
   *  `LyraTextViewerTarget` search contract declares, so a find-in-page host can drive every
   *  searchable component through one typed surface. */
  async searchNext(): Promise<boolean> {
    if (this._cueSource !== null) return this.cueSourceController.navigate(1);
    if (!this.searchMatches.length) return false;
    this.activeSearchIndex = (this.activeSearchIndex + 1) % this.searchMatches.length;
    this.refreshTranscriptRenderItem();
    this.emitSearchChange();
    await this.revealActiveSearchMatch();
    return true;
  }

  /** Moves to the previous match, wrapping to the last before the first and revealing it. Resolves
   *  `true` once the active match moved, `false` when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    if (this._cueSource !== null) return this.cueSourceController.navigate(-1);
    if (!this.searchMatches.length) return false;
    this.activeSearchIndex = (this.activeSearchIndex - 1 + this.searchMatches.length) % this.searchMatches.length;
    this.refreshTranscriptRenderItem();
    this.emitSearchChange();
    await this.revealActiveSearchMatch();
    return true;
  }

  /** Clears the query, matches, and active index, and emits a zero-match `lr-search-change`. */
  clearSearch(): void {
    this.searchQuery = '';
    if (this._cueSource !== null) { this.cueSourceController.clearSearch(); return; }
    this.searchMatches = [];
    this.searchMatchIndices = new Set();
    this.activeSearchIndex = -1;
    this.refreshTranscriptRenderItem();
    this.emitSearchChange();
  }

  private emitSearchChange(): void {
    this.emit('lr-search-change', {
      query: this.searchQuery,
      matchCount: this.searchMatches.length,
      // reconcileSearchMatches() reduces over the already-loaded `cues` array with no additional
      // ceiling (the array itself is bounded to MAX_LYRA_AV_CUES entries when it is loaded, which
      // is a corpus-retention limit like `<lr-terminal>`'s scrollback trim, not a search-time cap),
      // so the count is always exact.
      matchCountExact: true,
      activeIndex: this.activeSearchIndex,
    });
  }

  private async revealSourceCue(index: number, epoch: number, authoritative: () => boolean = () => true): Promise<boolean> {
    const current = () => authoritative() && this.cueSourceController.isCurrent(epoch);
    if (!current() || !await this.cueSourceController.window.ensure(index)) return false;
    if (!current()) return false;
    await this.updateComplete;
    if (!current()) return false;
    const list = this.transcriptList();
    if (!list) return false;
    await list.updateComplete;
    if (!current() || typeof list.scrollToIndex !== 'function') return false;
    list.scrollToIndex(index, { align: 'auto', behavior: 'auto' });
    return current();
  }

  /** The rendered transcript list. It may still be an unregistered element when its lazy
   *  registration failed or the class module is used without it, so callers check
   *  `scrollToIndex` before using it. */
  private transcriptList(): (HTMLElement & {
    updateComplete?: Promise<boolean>;
    scrollToIndex?: (
      index: number,
      options?: { align?: 'start' | 'end' | 'auto'; behavior?: ScrollBehavior },
    ) => void;
  }) | null {
    return this.renderRoot.querySelector(tag('virtual-list'));
  }

  private searchRevealGeneration = 0;

  private async revealActiveSearchMatch(): Promise<void> {
    // Only the newest legacy reveal may scroll, and never a detached player or a transcript that
    // a cue source has since replaced.
    const generation = ++this.searchRevealGeneration;
    const current = (): boolean =>
      generation === this.searchRevealGeneration && this.isConnected && this._cueSource === null;
    await this.updateComplete;
    if (!current()) return;
    const list = this.transcriptList();
    if (!list) return;
    await list.updateComplete;
    const index = this.searchMatches[this.activeSearchIndex];
    if (!current() || index === undefined || typeof list.scrollToIndex !== 'function') return;
    list.scrollToIndex(index, { align: 'auto', behavior: 'auto' });
  }

  private drawWaveform(): void {
    const canvas = this.canvasEl;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!this.hasWaveform) {
      this.waveformDirty = false;
      return;
    }
    if (!this.isConnected || !canvas || !ownerWindow || !this.waveformVisible) {
      this.waveformDirty = true;
      return;
    }
    this.cancelWaveformDrawFrame();
    this.waveformDirty = false;
    this.paintWaveform();
  }

  /** Paints once the visibility gate has confirmed that waveform work is useful. */
  private paintWaveform(): void {
    const canvas = this.canvasEl;
    if (!canvas || !this.hasWaveform) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow) return;
    const dpr = positiveFinite(ownerWindow.devicePixelRatio);
    const width = positiveFinite(canvas.clientWidth);
    const height = positiveFinite(canvas.clientHeight);
    const allocation = resolveBoundedCanvasAllocation({
      cssWidth: width,
      cssHeight: height,
      desiredScale: dpr,
      maxDimension: MAX_CANVAS_DIMENSION,
      maxPixels: MAX_CANVAS_PIXELS,
    });
    this.lastWaveformAllocation = { target: canvas, width, height, dpr };
    canvas.width = allocation.pixelWidth;
    canvas.height = allocation.pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scaleX = allocation.scaleX;
    const scaleY = allocation.scaleY;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = resolveCanvasColor(this, 'var(--lr-color-brand)', ownerWindow.getComputedStyle(this).color);
    const peaks = this._waveform !== null && this.waveformSnapshot
      ? preparedWaveformPeaks(this.waveformSnapshot, canvas.width)
      : reduceWaveformPeaks(this.peaks, canvas.width);
    paintWaveformBars(ctx, peaks, width, height, scaleX);
  }

  /** Coalesces the one deferred paint when an off-screen waveform returns to view. */
  private scheduleWaveformDraw(): void {
    if (this.waveformDrawFrame) return;
    const owner = this.ownerDocument.defaultView;
    if (!owner || !this.isConnected) return;
    const request: OwnedAnimationFrame = { owner, handle: 0 };
    request.handle = owner.requestAnimationFrame(() => {
      if (this.waveformDrawFrame !== request) return;
      this.waveformDrawFrame = undefined;
      if (this.isConnected && this.ownerDocument.defaultView === owner) this.drawWaveform();
    });
    this.waveformDrawFrame = request;
  }

  private cancelWaveformDrawFrame(): void {
    const request = this.waveformDrawFrame;
    if (request) request.owner.cancelAnimationFrame(request.handle);
    this.waveformDrawFrame = undefined;
  }

  private onHighlightActivate = (id: string, start: number): void => {
    this.activeHighlightId = id;
    this.seek(start);
    this.emit('lr-highlight-activate', { highlightId: id });
  };

  private renderMarkers(): TemplateResult | typeof nothing {
    if (!this.duration) return nothing;
    // At most the shared candidate ceiling, active entry first, of the bounded highlight snapshot.
    const markers: TemplateResult[] = [];
    for (const h of prioritizedHighlightCandidates(this.highlights, this.activeHighlightId)) {
      const range = highlightTimeRange(h);
      if (!range) continue;
      const startSeconds = finiteRange(range.start, 0, 0, this.duration);
      const endSeconds =
        range.end === undefined
          ? startSeconds
          : finiteRange(range.end, startSeconds, startSeconds, this.duration);
      const start = (startSeconds / this.duration) * 100;
      const end = (endSeconds / this.duration) * 100;
      markers.push(html`<!-- hit-area-exempt: the range sets the painted width; the button pseudo-element supplies the timeline-clamped pointer target. --><button
        part="timeline-marker"
        type="button"
        data-tone=${h.tone ?? 'accent'}
        ?data-active=${this.activeHighlightId === h.id}
        style=${styleMap({ '--_lr-av-player-marker-start': `${start}%`, '--_lr-av-player-marker-width': `${end - start}%` })}
        aria-label=${labelWithVisibleText(normalizeLabel(h.label) ?? this.localize('viewerHighlightLabel'), this.markerRangeText(startSeconds, endSeconds))}
        @click=${(event: MouseEvent) => {
          event.stopPropagation();
          this.onHighlightActivate(h.id, range.start);
        }}
      ></button>`);
    }
    return markers.length ? html`${markers}` : nothing;
  }

  private renderPlayhead(): TemplateResult | typeof nothing {
    if (!(this.duration > 0)) return nothing;
    const percent = finiteRange((this.currentTimeState / this.duration) * 100, 0, 0, 100);
    return html`<span part="timeline-playhead" aria-hidden="true" style=${styleMap({ '--_lr-playhead-position': `${percent}%` })}></span>`;
  }

  private markerRangeText(start: number, end: number): string {
    const startText = formatMediaTime(start, this.effectiveLocale);
    return end > start
      ? this.localize('avPlayerHighlightRange', undefined, { start: startText, end: formatMediaTime(end, this.effectiveLocale) })
      : this.localize('avPlayerHighlightAt', undefined, { start: startText });
  }

  private onTimelineClick = (event: MouseEvent): void => {
    if (!this.duration) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    this.seek(ratio * this.duration);
  };

  private onTimelineKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    if (!(this.duration > 0)) return;
    const delta = event.shiftKey ? 15 : 5;
    const page = Math.max(15, this.duration / 10);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.seek(Math.max(0, this.currentTime - delta));
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.seek(Math.min(this.duration, this.currentTime + delta));
        break;
      case 'PageDown':
        event.preventDefault();
        this.seek(Math.max(0, this.currentTime - page));
        break;
      case 'PageUp':
        event.preventDefault();
        this.seek(Math.min(this.duration, this.currentTime + page));
        break;
      // policy-allow(rtl-arrow-keys): the time axis never mirrors -- [part='timeline'] is pinned
      // `direction: ltr` in av-player.styles.ts, matching native media controls -- so seek arrows
      // track the physical strip (left rewinds, right advances) in any text direction.
      case 'ArrowLeft':
        event.preventDefault();
        this.seek(Math.max(0, this.currentTime - delta));
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.seek(Math.min(this.duration, this.currentTime + delta));
        break;
      case 'Home':
        event.preventDefault();
        this.seek(0);
        break;
      case 'End':
        event.preventDefault();
        this.seek(this.duration);
        break;
      case ' ':
        event.preventDefault();
        if (!isRepeatedActivationKey(event)) this.toggle();
        break;
      default:
        return;
    }
  };

  private safeCueStart(cue: LyraAvCue): number {
    const max = this.duration > 0 ? this.duration : Infinity;
    return finiteRange(cue.start, 0, 0, max);
  }

  private rebuildCueKeys(): void {
    this.cueKeys = this.cues.map((cue) => `cue:${cue.cueId.length}:${cue.cueId}`);
  }

  private cueKey = (_cue: unknown, index: number): string => this.cueKeys[index] ?? `index:${index}`;

  private renderCue = (cue: unknown, index: number): TemplateResult => {
    const sourceMode = this._cueSource !== null;
    const slot = sourceMode ? cue as SourceWindowSlot<LyraAvCue> : undefined;
    if (slot && (slot.state !== 'ready' || isUnavailableSourceCue(slot.value))) return html`<div part="cue cue-unavailable" aria-disabled="true">${slot.state === 'loading'
      ? this.localize('loading') : this.localize('avPlayerTranscriptUnavailable')}</div>`;
    const c = slot?.state === 'ready' ? slot.value : cue as LyraAvCue;
    const epoch = this.cueSourceController.epoch;
    const start = sourceMode ? c.start : this.safeCueStart(c);
    const isActive = this.activeCueIndex === index;
    const isMatch = sourceMode ? this.cueSourceController.matches(c) : this.searchMatchIndices.has(index);
    const isActiveMatch = sourceMode ? this.cueSourceController.selected?.index === index && this.cueSourceController.selected.cue.cueId === c.cueId
      : index === this.searchMatches[this.activeSearchIndex];
    const part = ['cue', isActive ? 'cue-current' : '', isMatch ? 'cue-match' : '', isActiveMatch ? 'cue-active-match' : '']
      .filter(Boolean)
      .join(' ');
    return html`<button
      part=${part}
      type="button"
      aria-current=${isActive ? 'true' : 'false'}
      ?data-match=${isMatch}
      ?data-active-match=${isActiveMatch}
      @click=${() => { if (sourceMode ? this.cueSourceController.isCurrent(epoch) : this._cueSource === null) this.seek(start); }}
    ><span part="cue-time">${formatMediaTime(start, this.effectiveLocale)}</span>${c.speaker
      ? html`<span part="cue-speaker" dir="auto">${c.speaker}</span>` : nothing}<span part="cue-text" dir="auto">${c.text}</span></button
    >`;
  };

  private transcriptRenderItem = this.renderCue;

  private refreshTranscriptRenderItem(): void {
    // `renderItem` is the declarative invalidation boundary for a virtual list whose input array
    // itself did not change. Refresh it only for transcript-visible state (search or locale), not
    // on every playback-time render; unlike `keyFunction`, virtual-list deliberately does not
    // rebuild offsets when this callback changes.
    this.transcriptRenderItem = (cue, index) => this.renderCue(cue, index);
  }

  private renderTracks(): unknown {
    return this.tracks.map((t) => {
      const trackSrc = safeMediaSrcFor(this, t.src);
      return trackSrc
        ? html`<track src=${trackSrc} kind=${t.kind} srclang=${t.srclang} label=${t.label} ?default=${t.default} />`
        : nothing;
    });
  }

  override render(): TemplateResult {
    const explicitHostLabel = hostAriaLabel(this);
    const aggregateLabel = explicitHostLabel ?? (normalizeLabel(this.name) ?? this.localize('avPlayerLabel'));
    const authoredSrc = this.authoredSrc;
    const safeSrc = authoredSrc ? safeMediaSrcFor(this, authoredSrc) : null;
    const safePoster = this.poster ? safeMediaSrcFor(this, this.poster) : null;
    const kind = this.detectedKind();
    const baseOwnsAggregate = explicitHostLabel === null && Boolean(normalizeLabel(this.name) || (!safeSrc && authoredSrc));
    // Every block boundary binds flush: an inherited preserving white-space would otherwise render
    // template indentation as blank lines between the player's rows.
    if (!safeSrc && authoredSrc) {
      return html`<div
        part="base"
        role=${baseOwnsAggregate ? 'region' : nothing}
        aria-label=${baseOwnsAggregate ? aggregateLabel : nothing}
      ><div part="error">${this.localize('avPlayerFailedToLoad')}</div>${this.renderAnchorLiveRegion()}</div
      >`;
    }
    return html`<div
      part="base"
      role=${baseOwnsAggregate ? 'region' : nothing}
      aria-label=${baseOwnsAggregate ? aggregateLabel : nothing}
    >${kind === 'audio'
        ? keyed(`${kind}:${safeSrc ?? ''}`, html`<audio
            part="media"
            ?controls=${!this.nativeControlsWithdrawn}
            aria-label=${this.localize('avPlayerLabel')}
            src=${safeSrc ?? nothing}
            ?loop=${this.loop}
            .volume=${this.volume}
            preload=${this.effectivePreload}
            @focus=${this.onMediaFocus}
            @blur=${this.onMediaBlur}
            ${ref(this.mediaRef)}
            >${this.renderTracks()}</audio
          >`)
        : keyed(`${kind}:${safeSrc ?? ''}`, html`<video
            part="media"
            ?controls=${!this.nativeControlsWithdrawn}
            aria-label=${this.localize('avPlayerLabel')}
            src=${safeSrc ?? nothing}
            poster=${safePoster ?? nothing}
            ?loop=${this.loop}
            .volume=${this.volume}
            preload=${this.effectivePreload}
            @focus=${this.onMediaFocus}
            @blur=${this.onMediaBlur}
            ${ref(this.mediaRef)}
            >${this.renderTracks()}</video
          >`)}${this.sourceError || this.playbackError
        ? html`<div part="error">${this.localize('avPlayerFailedToLoad')}</div>`
        : nothing}${this.waveformUnavailable ? html`<div part="error">${this.localize('avPlayerWaveformUnavailable')}</div>` : nothing}<div
        part="toolbar"
      ><span class="rate-select-wrapper"><select
            part="rate-select"
            aria-label=${this.localize('avPlayerPlaybackRate')}
            @change=${(e: Event) => (this.playbackRate = Number((e.target as HTMLSelectElement).value))}
          >${withCurrentRate(this.rates, this.playbackRate).map((rate) => html`<option value=${String(rate)} .selected=${booleanProperty(rate === this.playbackRate)}
                >${this.localize('avPlayerRateOption', undefined, { rate: formatPlaybackRate(rate, this.effectiveLocale) })}</option
              >`)}</select
          ><span class="rate-select-chevron" aria-hidden="true">${chevronIcon()}</span></span
        ></div
      ><div class="timeline-positioner"><div
          part="timeline"
          role="slider"
          tabindex=${this.duration > 0 ? '0' : '-1'}
          aria-disabled=${this.duration > 0 ? 'false' : 'true'}
          aria-valuemin="0"
          aria-valuemax=${String(this.duration)}
          aria-valuenow=${String(this.currentTimeState)}
          aria-valuetext=${this.localize('avPlayerPosition', undefined, { current: formatMediaTime(this.currentTimeState, this.effectiveLocale), duration: formatMediaTime(this.duration, this.effectiveLocale) })}
          aria-label=${this.localize('avPlayerTimeline')}
          @click=${this.onTimelineClick}
          @keydown=${this.onTimelineKeyDown}
        >${this.hasWaveform ? html`<canvas ${ref(this.canvasRef)}></canvas>` : nothing}</div
        ><div class="timeline-markers">${this.renderPlayhead()}${this.renderMarkers()}</div></div
      >${this._cueSource !== null && this.cueSourceController.unavailable
        ? html`<div part="error">${this.localize('avPlayerTranscriptUnavailable')}</div>` : nothing}${this._cueSource !== null && this.cueSourceController.searchUnavailable
        ? html`<div part="error">${this.localize('sourceSearchUnavailable')}</div>`
        : this._cueSource !== null && this.cueSourceController.searchLoading
          ? html`<div class="search-status">${this.localize('loading')}</div>` : nothing}${(this._cueSource !== null ? this.cueSourceController.count : this.cues.length)
        ? html`<lr-virtual-list
            part="transcript"
            exportparts="cue:cue, cue-unavailable:cue-unavailable, cue-current:cue-current, cue-match:cue-match, cue-active-match:cue-active-match, cue-time:cue-time, cue-speaker:cue-speaker, cue-text:cue-text"
            aria-label=${this.localize('avPlayerTranscript')}
            .items=${this._cueSource !== null ? EMPTY_CUES : this.cues}
            .source=${this._cueSource !== null ? this.cueSourceController.window.source : undefined}
            @lr-visible-range-change=${(event: CustomEvent<{ start: number; end: number }>) => {
              if (this._cueSource !== null) this.cueSourceController.window.requestRange(event.detail.start, event.detail.end);
            }}
            .renderItem=${this.transcriptRenderItem}
            .keyFunction=${this._cueSource !== null ? undefined : this.cueKey}
            .activeItemId=${this._cueSource !== null ? (this.cueSourceController.active?.cue.cueId ?? '') : this.activeCueIndex >= 0 && this.cues[this.activeCueIndex]
              ? this.cueKey(this.cues[this.activeCueIndex], this.activeCueIndex)
              : ''}
          ></lr-virtual-list>`
        : nothing}${this.renderAnchorLiveRegion()}</div
    >`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-av-player': LyraAvPlayer;
  }
}
