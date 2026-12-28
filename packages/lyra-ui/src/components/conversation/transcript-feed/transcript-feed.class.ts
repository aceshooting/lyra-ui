import { normalizeLabel } from '../../../internal/accessible-name.js';
import { newestCollectionWindow } from '../../../internal/collection-window.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { collectionSupport, getCollectionDateTime, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { captureComposedFocusRepair, applyComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { MeasuredOffsetIndex } from '../../../internal/measured-offset-index.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { styleMap } from '../../../internal/style-map.js';
import { styles } from './transcript-feed.styles.js';
import { presenceTrueDefaultBooleanConverter as trueDefaultBooleanConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { normalizeLyraTimestamp, type LyraTimestamp } from '../timestamp.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_transcriptFeedEmpty, LYRA_DEFAULT_transcriptFeedInputLimit, LYRA_DEFAULT_transcriptFeedInterim, LYRA_DEFAULT_transcriptFeedLabel, LYRA_DEFAULT_transcriptFeedRegion, LYRA_DEFAULT_transcriptFeedWindowNotice } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_jumpToLatest } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraTranscriptEntry {
  id: string;
  speaker?: string;
  /** Required caption text. Runtime records without a string value are omitted. */
  text: string;
  interim?: boolean;
  timestamp?: LyraTimestamp;
}

const NEAR_BOTTOM_PX = 48;
const TRANSCRIPT_VIRTUAL_THRESHOLD = 200;
const TRANSCRIPT_DEFAULT_ROW_HEIGHT = 28;
const TRANSCRIPT_DEFAULT_VIEWPORT = 400;
const TRANSCRIPT_OVERSCAN = 10;
const MAX_MEASURE_PASSES = 8;
const ANNOUNCED_HISTORY_LIMIT = 10_000;
const TRANSCRIPT_TIME_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = Object.freeze({
  hour: 'numeric',
  minute: '2-digit',
});

function isExactPrefix<T>(prefix: readonly T[], full: readonly T[]): boolean {
  const len = prefix.length;
  if (len === 0 || full.length < len) return false;
  if (full[0] !== prefix[0] || full[len - 1] !== prefix[len - 1]) return false;
  for (let i = 1; i < len - 1; i += 1) {
    if (full[i] !== prefix[i]) return false;
  }
  return true;
}

interface MeasuredTranscriptRow {
  readonly text: string;
  readonly speaker: string | undefined;
  readonly showSpeaker: boolean;
  readonly height: number;
}

function isNonBlankTranscriptId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

export interface LyraTranscriptFeedEventMap {
  'lr-follow-change': CustomEvent<{ following: boolean }>;
}

/**
 * `<lr-transcript-feed>` — live captions for an in-progress voice session: speaker-grouped
 * entries, interim-vs-final styling with in-place upgrades keyed by `id`, and a stick-to-bottom
 * auto-scroll with release, the same `follow`/`lr-follow-change` contract `lr-terminal` uses.
 *
 * Rendering reconciles `entries` keyed by `id` via Lit's `repeat()`. Ids must be nonempty,
 * nonblank, and unique within a session, and `text` must be a string; invalid and later duplicate
 * rows are omitted with the first valid occurrence winning. A same-`id` entry with new `text`
 * replaces in place; a same-`id` entry whose
 * `interim` flips from `true` to unset/`false`
 * moves from the interim area into the `role="log"` region and announces exactly once. Interim
 * entries render *after* the log container, visible but structurally outside it, so per-token
 * mutations are never spoken by assistive tech.
 *
 * That announcement does **not** come from the shadow `role="log"` region, which is explicitly
 * `aria-live="off"`: a live region rendered inside a component's own shadow root is not reliably
 * announced (JAWS with Firefox ignores one outright). Each newly final entry's `text` is announced
 * once through the shared light-DOM `polite` sink instead (`internal/announcer.ts`), the same route
 * `<lr-chat-viewport>` and `<lr-terminal>` take. The entries a feed is *mounted* with are existing
 * transcript rather than newly spoken captions, so the first render only records them; a caption is
 * announced when it becomes final on a later update. Announcement history keeps current final IDs
 * and up to 10,000 recent final IDs; an older ID evicted from this history may be announced again.
 *
 * Live captions only: recorded-media transcript sync — clickable cues, seek-on-select — is a
 * separate concern from this component.
 *
 * Entries retain the newest 10,000 records, subject to a 50,000-value deep snapshot budget;
 * a localized limit notice discloses loss independently of the rendered-row window.
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Activating the focused jump action resumes follow and transfers focus to the scroll base when the action disappears, unless a newer outside focus move takes precedence.
 *
 * @customElement lr-transcript-feed
 * @slot empty - Custom empty state. Default: the localized "No transcript yet".
 * @event lr-follow-change - `detail: { following: boolean }` — a user scroll or jump-button click
 *   changed stick-to-bottom. Direct `follow` assignments and calling `scrollToBottom()` directly
 *   are controlled input and do not echo an event, matching `lr-terminal`'s identical contract.
 * @csspart limit - Notice of input entries omitted by retention limits.
 * @csspart window-notice - Localized count of earlier entries outside the render window, also available as `data-omitted`.
 * @csspart base - The scroll container.
 * @csspart log - The `role="log"` region wrapping final entries only.
 * @csspart interim-area - The wrapper around the interim (not-yet-final) entries, rendered as a sibling of `log`. Only rendered while at least one interim entry exists.
 * @csspart entry - One entry row (final or interim).
 * @csspart speaker - An entry's speaker label (omitted for a row that repeats the previous row's speaker).
 * @csspart text - An entry's text (`dir="auto"`, for mixed-language captions).
 * @csspart timestamp - An entry's timestamp, shown only when `with-timestamps` is set.
 * @csspart interim - Present (alongside `entry`) on an interim row.
 * @csspart jump-button - The "jump to latest" affordance, shown only while `follow` is `false`.
 * @csspart empty - The empty-state wrapper.
 * @cssprop [--lr-transcript-feed-jump-bg=var(--lr-color-surface)] - Jump button background.
 * @cssprop [--lr-transcript-feed-jump-hover-bg=var(--lr-color-brand-quiet)] - Jump button hover background.
 * @cssprop [--lr-transcript-feed-jump-color=var(--lr-color-text)] - Jump button text color.
 * @cssprop [--lr-transcript-feed-jump-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Jump button border.
 * @cssprop [--lr-transcript-feed-jump-radius=var(--lr-radius-pill)] - Jump button radius.
 * @cssprop [--lr-transcript-feed-jump-shadow=var(--lr-shadow-m)] - Jump button shadow.
 * @status stable
 * @since 4.0.0
 */
export class LyraTranscriptFeed extends LyraElement<LyraTranscriptFeedEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    jumpToLatest: LYRA_DEFAULT_jumpToLatest,
    transcriptFeedEmpty: LYRA_DEFAULT_transcriptFeedEmpty,
    transcriptFeedInputLimit: LYRA_DEFAULT_transcriptFeedInputLimit,
    transcriptFeedInterim: LYRA_DEFAULT_transcriptFeedInterim,
    transcriptFeedLabel: LYRA_DEFAULT_transcriptFeedLabel,
    transcriptFeedRegion: LYRA_DEFAULT_transcriptFeedRegion,
    transcriptFeedWindowNotice: LYRA_DEFAULT_transcriptFeedWindowNotice,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['entries']);
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['entries']);

  static override styles = [LyraElement.styles, srOnly, styles];

  /** Transcript entries to render, in order. */
  @property({ attribute: false }) entries: readonly LyraTranscriptEntry[] = [];
  /** Stick-to-bottom state. Setting it from `false` to `true` scrolls to the latest entry at once,
   *  like `scrollToBottom()`; a user scroll away from the tail releases it. */
  @property({ type: Boolean, reflect: true, converter: trueDefaultBooleanConverter }) follow = true;
  /** Shows each entry's timestamp. */
  @property({ type: Boolean, attribute: 'with-timestamps' }) withTimestamps = false;

  /** Overrides the default `Intl.DateTimeFormat` short-time rendering. A formatter that throws, or
   *  returns `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatTimestamp?: (date: Date) => string;
  /** `> 0` offers only the newest N entries (host `entries` data is untouched); `0` offers the full
   *  history. Above 200 final entries the feed mounts only the rows near the viewport, so browser
   *  find-in-page, select-all and print reach just those rows. */
  @property({ converter: blankNumberConverter(500), attribute: 'max-rendered-entries' }) maxRenderedEntries = 500;
  /** Session identity. Changing it resets final-announcement history and treats
   *  the new session's current entries as a silent baseline. */
  @property({ attribute: 'session-id', converter: declaredDefaultConverter('') }) sessionId = '';
  /** Accessible name for the `role="log"` region. Optional. Omitting it localizes the default
   *  `transcriptFeedLabel` message; an explicit empty string renders no visible/accessible label,
   *  unless `accessibleLabel` is also set (it wins over both). */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Overrides the log region's computed accessible name. Wins over `label` and the localized
   *  default. Attribute-reflects from a host-level `aria-label` so a plain-markup consumer gets
   *  ARIA-name forwarding without setting a JS property. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @query('[part="base"]') private baseElement?: HTMLElement | null;
  @state() private virtualScrollTop = 0;
  private readonly rowOffsets = new MeasuredOffsetIndex(TRANSCRIPT_DEFAULT_ROW_HEIGHT, 0, { minimumHeight: 1 });
  private rowEstimate = TRANSCRIPT_DEFAULT_ROW_HEIGHT;
  private rowEstimateCalibrated = false;
  private measuredRowGap = 0;
  private readonly measuredById = new Map<string, MeasuredTranscriptRow>();
  private indexedFinals: readonly LyraTranscriptEntry[] = [];
  private lastMeasuredWidth = 0;
  private lastMeasuredHeight = 0;
  private lastMeasuredTimestamps = false;
  private virtualViewportHeight = TRANSCRIPT_DEFAULT_VIEWPORT;
  private lastWindowStart = 0;
  private lastWindowEnd = 0;
  private measurePasses = 0;
  private measureQueued = false;
  private pendingPinToTail = false;
  /** A corrected scroll position, applied once the spacers that make it reachable have rendered. */
  private pendingScrollTop?: number;
  private expectedScrollTop?: number;
  /** What keeps its place for a reader who left the tail: a row by its index, or the log while it is
   *  virtual (-1), where it stood in the scrolled content, and the scroll position that belongs to it. */
  private readingHold?: { index: number; y: number; scrollTop: number };
  private resizeObserver?: ResizeObserver;
  private observedBase: HTMLElement | null = null;
  private readonly layoutFrame = new OwnedFrame(this);
  private timeFormatLocale?: string;
  private timeFormatter?: Intl.DateTimeFormat;
  private _isFirstUpdate = true;

  /** Handle on the shared light-DOM `polite` region every announcement is written to. */
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly hostDescription = new HostDescriptionController(
    this,
    () =>
      this.renderRoot.querySelector<HTMLElement>('[part="log"][role="log"]') ??
      this.renderRoot.querySelector<HTMLElement>('[part="base"][role="region"]'),
  );
  /** Ids already spoken (or recorded on the first render), so a caption announces exactly once
   *  however many later updates keep re-rendering the same row. */
  private announcedFinalIds = new Set<string>();
  private currentFinalIds = new Set<string>();
  private retiredFinalIds = new Set<string>();
  private lastAnnouncedEntries?: readonly LyraTranscriptEntry[];
  private sessionChanged = false;
  private pendingSessionBaseline = false;

  private get effectiveMaxRenderedEntries(): number {
    return finiteCount(this.maxRenderedEntries, 500);
  }

  private normalizedMemo?: {
    source: unknown;
    rawList: readonly unknown[] | null;
    entries: LyraTranscriptEntry[];
    ids: Set<string>;
    appendStart: number;
  };
  private partitionMemo?: {
    source: readonly LyraTranscriptEntry[];
    finals: LyraTranscriptEntry[];
    interims: LyraTranscriptEntry[];
  };

  private get normalizedState(): {
    source: unknown;
    entries: LyraTranscriptEntry[];
    ids: ReadonlySet<string>;
    appendStart: number;
  } {
    const source: unknown = this.entries;
    if (this.normalizedMemo && this.normalizedMemo.source === source) return this.normalizedMemo;
    const prev = this.normalizedMemo;
    const prevRaw = prev?.rawList;
    if (Array.isArray(source) && prev && prevRaw && isExactPrefix(prevRaw, source)) {
      const list = source as readonly LyraTranscriptEntry[];
      const seen = prev.ids;
      const entries = prev.entries.slice();
      const appendStart = entries.length;
      for (let index = prevRaw.length; index < list.length; index += 1) {
        const entry = list[index];
        if (entry === null || typeof entry !== 'object') continue;
        if (!isNonBlankTranscriptId(entry.id) || typeof entry.text !== 'string' || seen.has(entry.id)) continue;
        seen.add(entry.id);
        entries.push(entry);
      }
      this.normalizedMemo = { source, rawList: list, entries, ids: seen, appendStart };
      return this.normalizedMemo;
    }
    const seen = new Set<string>();
    const entries: LyraTranscriptEntry[] = [];
    const isArr = Array.isArray(source);
    if (isArr) {
      const list = source as readonly LyraTranscriptEntry[];
      for (let index = 0; index < list.length; index += 1) {
        const entry = list[index];
        if (entry === null || typeof entry !== 'object') continue;
        if (!isNonBlankTranscriptId(entry.id) || typeof entry.text !== 'string' || seen.has(entry.id)) continue;
        seen.add(entry.id);
        entries.push(entry);
      }
    }
    this.normalizedMemo = {
      source,
      rawList: isArr ? (source as readonly unknown[]) : null,
      entries,
      ids: seen,
      appendStart: -1,
    };
    return this.normalizedMemo;
  }

  private get normalizedEntries(): LyraTranscriptEntry[] {
    return this.normalizedState.entries;
  }

  private readonly windowEntries = createInputMemo(newestCollectionWindow<LyraTranscriptEntry>);

  private get renderWindow() {
    return this.windowEntries(this.normalizedEntries, this.effectiveMaxRenderedEntries);
  }

  private partitionWindow(entries: readonly LyraTranscriptEntry[]): {
    readonly finals: readonly LyraTranscriptEntry[];
    readonly interims: readonly LyraTranscriptEntry[];
  } {
    if (this.partitionMemo && this.partitionMemo.source === entries) return this.partitionMemo;
    if (this.partitionMemo && isExactPrefix(this.partitionMemo.source, entries)) {
      const prev = this.partitionMemo;
      const finals = prev.finals.slice();
      const interims = prev.interims.slice();
      for (let index = prev.source.length; index < entries.length; index += 1) {
        const entry = entries[index]!;
        if (entry.interim) interims.push(entry);
        else finals.push(entry);
      }
      this.partitionMemo = { source: entries, finals, interims };
      return this.partitionMemo;
    }
    const finals: LyraTranscriptEntry[] = [];
    const interims: LyraTranscriptEntry[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]!;
      if (entry.interim) interims.push(entry);
      else finals.push(entry);
    }
    this.partitionMemo = { source: entries, finals, interims };
    return this.partitionMemo;
  }

  private syncRowOffsets(finals: readonly LyraTranscriptEntry[]): void {
    if (finals.length <= TRANSCRIPT_VIRTUAL_THRESHOLD) {
      if (this.indexedFinals.length > 0) {
        this.indexedFinals = [];
        this.rowOffsets.resize(0);
        // Measurements stop below the threshold: a stale size would make every later scroll look
        // like a resize, and heights cached at that size would be wrong on the way back up.
        this.lastMeasuredWidth = 0;
        this.lastMeasuredHeight = 0;
        this.measuredById.clear();
        this.rowEstimateCalibrated = false;
      }
      return;
    }
    if (this.withTimestamps !== this.lastMeasuredTimestamps) {
      this.lastMeasuredTimestamps = this.withTimestamps;
      this.measuredById.clear();
      this.rowEstimateCalibrated = false;
      this.indexedFinals = [];
    }
    if (this.indexedFinals === finals) return;
    if (this.indexedFinals.length > 0 && isExactPrefix(this.indexedFinals, finals)) {
      const prevLen = this.indexedFinals.length;
      if (finals.length > prevLen) {
        this.rowOffsets.resize(finals.length);
        for (let i = prevLen; i < finals.length; i += 1) {
          const entry = finals[i]!;
          const cached = this.measuredById.get(entry.id);
          if (
            cached &&
            cached.text === entry.text &&
            cached.speaker === entry.speaker &&
            cached.showSpeaker === this.showSpeakerFor(finals, i)
          ) {
            this.rowOffsets.set(i, cached.height);
          }
        }
      }
      this.indexedFinals = finals;
      return;
    }
    const heights = new Array<number>(finals.length);
    for (let i = 0; i < finals.length; i += 1) {
      const entry = finals[i]!;
      const cached = this.measuredById.get(entry.id);
      heights[i] =
        cached &&
        cached.text === entry.text &&
        cached.speaker === entry.speaker &&
        cached.showSpeaker === this.showSpeakerFor(finals, i)
          ? cached.height
          : this.rowEstimate;
    }
    this.rowOffsets.reset(heights, this.rowEstimate, true);
    this.indexedFinals = finals;
    const limit = Math.max(finals.length * 2, 2_000);
    if (this.measuredById.size > limit) {
      const activeIds = this.normalizedState.ids;
      for (const id of this.measuredById.keys()) {
        if (this.measuredById.size <= limit) break;
        if (!activeIds.has(id)) this.measuredById.delete(id);
      }
    }
  }

  private computeVirtualWindow(finalsCount: number, scrollTop: number, viewport: number): { start: number; endExclusive: number } {
    const first = this.rowOffsets.indexAt(scrollTop);
    const last = this.rowOffsets.indexAt(scrollTop + viewport);
    const start = Math.max(0, first - TRANSCRIPT_OVERSCAN);
    const endExclusive = Math.min(finalsCount, last + 1 + TRANSCRIPT_OVERSCAN);
    return { start, endExclusive };
  }

  private observeBase(): void {
    const base = this.baseElement;
    const Observer = this.ownerDocument?.defaultView?.ResizeObserver;
    if (!base || !this.isConnected || typeof Observer !== 'function') return;
    if (base === this.observedBase) return;
    this.resizeObserver = new Observer(() => this.layoutFrame.schedule(this.onResizeLayout));
    this.resizeObserver.observe(base);
    this.observedBase = base;
  }

  private disconnectResizeObserver(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.observedBase = null;
    this.layoutFrame.cancel();
  }

  private readonly onResizeLayout = (): void => {
    this.measurePasses = 0;
    this.measureMountedRows();
  };

  private measureMountedRows(): void {
    const base = this.baseElement;
    if (!base || !this.isConnected) return;
    const finals = this.partitionMemo?.finals;
    if (!finals || finals.length <= TRANSCRIPT_VIRTUAL_THRESHOLD) {
      this.measurePasses = 0;
      return;
    }
    const viewportHeight = base.clientHeight;
    const viewportWidth = base.clientWidth;
    if (viewportHeight <= 0) return;

    const log = this.renderRoot.querySelector<HTMLElement>('[part="log"]');
    if (!log) return;

    // Read the row being viewed from the offsets this scroll position belongs to, before a width
    // change rebuilds them from the estimate.
    const anchorIndex = !this.follow ? this.rowOffsets.indexAt(base.scrollTop) : -1;
    const anchorSubOffset = anchorIndex >= 0 ? base.scrollTop - this.rowOffsets.offsetOf(anchorIndex) : 0;
    // Past the last final row the reader is in the interim area, which has no row of its own.
    const pastRow = anchorSubOffset - this.rowOffsets.heightAt(anchorIndex);

    let changed = false;
    if (this.lastMeasuredWidth > 0 && Math.abs(viewportWidth - this.lastMeasuredWidth) >= 1) {
      this.lastMeasuredWidth = viewportWidth;
      this.measuredById.clear();
      this.rowEstimateCalibrated = false;
      this.indexedFinals = [];
      this.syncRowOffsets(finals);
      changed = true;
    } else if (viewportWidth > 0) {
      this.lastMeasuredWidth = viewportWidth;
    }

    const rowGap = Number.parseFloat(getComputedStyle(log).rowGap) || 0;
    if (Math.abs(rowGap - this.measuredRowGap) >= 0.5) {
      this.measuredRowGap = rowGap;
      changed = true;
    }

    const mountedEls = log.querySelectorAll<HTMLElement>('[part~="entry"]');
    const expectedCount = this.lastWindowEnd - this.lastWindowStart;
    if (mountedEls.length === expectedCount && expectedCount > 0) {
      const scale = (base.getBoundingClientRect().height / base.offsetHeight) || 1;
      const strides: number[] = [];
      for (let offset = 0; offset < expectedCount; offset += 1) {
        const idx = this.lastWindowStart + offset;
        const entry = finals[idx]!;
        const rectHeight = mountedEls[offset]!.getBoundingClientRect().height / scale;
        if (!(rectHeight > 0)) continue;
        const stride = rectHeight + rowGap;
        strides.push(stride);
        this.measuredById.set(entry.id, {
          text: entry.text,
          speaker: entry.speaker,
          showSpeaker: this.showSpeakerFor(finals, idx),
          height: stride,
        });
        if (Math.abs(stride - this.rowOffsets.heightAt(idx)) >= 0.5) {
          this.rowOffsets.set(idx, stride);
          changed = true;
        }
      }
      if (!this.rowEstimateCalibrated && strides.length > 0) {
        let sum = 0;
        for (let i = 0; i < strides.length; i += 1) sum += strides[i]!;
        const nextEstimate = Math.max(1, sum / strides.length);
        this.rowEstimateCalibrated = true;
        if (Math.abs(nextEstimate - this.rowEstimate) >= 1) {
          this.rowEstimate = nextEstimate;
          this.indexedFinals = [];
          this.syncRowOffsets(finals);
          changed = true;
        }
      }
    }

    const resized = Math.abs(viewportHeight - this.virtualViewportHeight) >= 1;
    this.virtualViewportHeight = viewportHeight;
    this.lastMeasuredHeight = viewportHeight;

    if (!changed && !resized) {
      this.measurePasses = 0;
      if (this.follow && base.scrollHeight - base.scrollTop - base.clientHeight > 1) {
        base.scrollTop = base.scrollHeight;
        this.expectedScrollTop = base.scrollTop;
      }
      return;
    }

    this.measurePasses += 1;
    if (this.follow) {
      const nextScrollTop = Math.max(0, this.rowOffsets.total - this.virtualViewportHeight);
      this.virtualScrollTop = nextScrollTop;
      this.pendingPinToTail = true;
    } else if (anchorIndex >= 0) {
      // Stay inside the same row when it became shorter.
      const height = this.rowOffsets.heightAt(anchorIndex);
      const subOffset = pastRow >= 0 ? height + pastRow : Math.min(anchorSubOffset, Math.max(0, height - 1));
      const nextTop = Math.max(0, this.rowOffsets.offsetOf(anchorIndex) + subOffset);
      if (Math.abs(nextTop - base.scrollTop) >= 1) this.pendingScrollTop = nextTop;
      this.virtualScrollTop = nextTop;
    }
    this.requestUpdate();
  }

  private get mountedRows(): NodeListOf<HTMLElement> {
    return this.renderRoot.querySelectorAll<HTMLElement>('[part="log"] [part~="entry"]');
  }

  /** The block position of `element` in the scrolled content of `base`, in untransformed pixels. */
  private contentTop(base: HTMLElement, element: Element): number {
    const box = base.getBoundingClientRect();
    const scale = (box.height / base.offsetHeight) || 1;
    return (element.getBoundingClientRect().top - box.top) / scale + base.scrollTop;
  }

  /** The mounted rows from the first visible one on, before an update moves them. */
  private readingRows(base: HTMLElement): { id: string; y: number; stride: number }[] {
    const finals = this.partitionMemo?.finals ?? [];
    const edge = base.getBoundingClientRect().top;
    const mounted = [...this.mountedRows];
    const log = this.renderRoot.querySelector('[part="log"]');
    // An empty feed renders no log.
    if (!log) return [];
    const scale = (base.getBoundingClientRect().height / base.offsetHeight) || 1;
    const rowGap = Number.parseFloat(getComputedStyle(log).rowGap) || 0;
    const first = mounted.findIndex((row) => row.getBoundingClientRect().bottom > edge);
    // Past the last row the reader is in the interim area, which moves with that row.
    const start = first < 0 ? Math.max(0, mounted.length - 1) : first;
    return mounted.slice(start).flatMap((row, offset) => {
      const entry = finals[this.lastWindowStart + start + offset];
      return entry ? [{ id: entry.id, y: this.contentTop(base, row), stride: row.getBoundingClientRect().height / scale + rowGap }] : [];
    });
  }

  /** Rows leave at the front once the window is full. Finds the reader's row among the new ones. */
  private holdReadingRow(
    base: HTMLElement,
    rows: readonly { id: string; y: number; stride: number }[],
    finals: readonly LyraTranscriptEntry[],
  ): void {
    for (const { id, y, stride } of rows) {
      const index = finals.findIndex((entry) => entry.id === id);
      if (index < 0) continue;
      if (finals.length <= TRANSCRIPT_VIRTUAL_THRESHOLD) {
        this.readingHold = { index, y, scrollTop: base.scrollTop };
        return;
      }
      // An estimate shorter than the part already read would make the next measurement take a later row.
      this.rowOffsets.set(index, stride);
      const logTop = this.contentTop(base, this.renderRoot.querySelector('[part="log"]')!);
      const scrollTop = Math.max(0, base.scrollTop + this.rowOffsets.offsetOf(index) - (y - logTop));
      this.readingHold = { index: -1, y: logTop, scrollTop };
      this.virtualScrollTop = scrollTop;
      this.pendingScrollTop = undefined;
      return;
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observeBase();
    if (this.hasUpdated) this.syncNoticeTransitions();
  }

  override disconnectedCallback(): void {
    this.disconnectResizeObserver();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.disconnectResizeObserver();
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
    this.observeBase();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this._isFirstUpdate = !this.hasUpdated;
    this.sessionChanged = changed.has('sessionId') && this.hasUpdated;
    if (this.sessionChanged) {
      this.announcedFinalIds.clear();
      this.currentFinalIds.clear();
      this.retiredFinalIds.clear();
      this.lastAnnouncedEntries = undefined;
      this.pendingSessionBaseline = true;
    }
    if (
      changed.has('entries') ||
      changed.has('maxRenderedEntries') ||
      changed.has('follow') ||
      changed.has('withTimestamps')
    ) {
      const base = this.hasUpdated && !this.follow && this.baseElement?.clientHeight ? this.baseElement : null;
      const reading = base ? this.readingRows(base) : [];
      const { finals } = this.partitionWindow(this.renderWindow.items);
      this.syncRowOffsets(finals);
      if (finals.length <= TRANSCRIPT_VIRTUAL_THRESHOLD) {
        if (this.virtualScrollTop !== 0) this.virtualScrollTop = 0;
      } else if (this.follow) {
        this.virtualScrollTop = Math.max(0, this.rowOffsets.total - this.virtualViewportHeight);
      }
      if (base) this.holdReadingRow(base, reading, finals);
    }
  }

  private get windowNotice(): string {
    const { omitted } = this.renderWindow;
    return omitted ? this.localize('transcriptFeedWindowNotice', undefined, { count: getNumberFormat(this.effectiveLocale).format(omitted) }) : '';
  }

  private syncNoticeTransitions(): void {
    this.announcements.transition('render-window', this.windowNotice ? 'window' : 'none', this.windowNotice, 'polite', true);
    const inputNotice = this.inputLimitMessage();
    this.announcements.transition('input-limit', inputNotice ? 'limit' : 'none', inputNotice, 'polite', true);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.observeBase();
    this.syncNoticeTransitions();
    const reengaged = changed.has('follow') && this.follow && changed.get('follow') === false;
    const pinNow = this.pendingPinToTail;
    this.pendingPinToTail = false;
    const pendingScrollTop = this.pendingScrollTop;
    this.pendingScrollTop = undefined;
    if (pendingScrollTop !== undefined && !this.follow && this.baseElement) {
      this.baseElement.scrollTop = pendingScrollTop;
      this.expectedScrollTop = this.baseElement.scrollTop;
    }
    const hold = this.readingHold;
    this.readingHold = undefined;
    if (hold && !this.follow && this.baseElement) {
      const base = this.baseElement;
      const held = hold.index < 0 ? this.renderRoot.querySelector('[part="log"]') : this.mountedRows[hold.index];
      const top = held ? hold.scrollTop + this.contentTop(base, held) - hold.y : base.scrollTop;
      if (Math.abs(top - base.scrollTop) >= 1) {
        base.scrollTop = top;
        this.expectedScrollTop = base.scrollTop;
      }
    }
    if (
      changed.has('entries') || changed.has('maxRenderedEntries') || changed.has('withTimestamps') ||
      reengaged || pinNow
    ) {
      const base = this.follow ? this.baseElement : null;
      if (base) {
        base.scrollTop = base.scrollHeight;
        this.expectedScrollTop = base.scrollTop;
      }
    }
    if (this.partitionMemo && this.partitionMemo.finals.length > TRANSCRIPT_VIRTUAL_THRESHOLD) {
      if (this.measurePasses >= MAX_MEASURE_PASSES) {
        this.layoutFrame.schedule(this.onResizeLayout);
      } else if (!this.measureQueued) {
        this.measureQueued = true;
        queueMicrotask(() => {
          this.measureQueued = false;
          this.measureMountedRows();
        });
      }
    }
    if (changed.has('entries')) this.announceFinalizedEntries();
  }

  /** Speaks every entry that has become final since the previous update. The very first update
   *  only records what is already there: a feed mounted with existing transcript must not read
   *  the whole backlog aloud. `entries` is the full host-owned list (not `renderedEntries`), so a
   *  `max-rendered-entries` cap scrolling a row out of the DOM neither suppresses its
   *  announcement nor lets it be announced a second time on the way back in. */
  private announceFinalizedEntries(): void {
    const { entries, ids: currentIds, appendStart } = this.normalizedState;
    const alreadyAnnounced = this.announcedFinalIds;
    const establishesBaseline =
      this._isFirstUpdate || this.sessionChanged || this.pendingSessionBaseline;
    this.pendingSessionBaseline = false;
    const fresh: string[] | null = establishesBaseline ? null : [];

    if (
      !establishesBaseline &&
      appendStart >= 0 &&
      this.lastAnnouncedEntries &&
      appendStart === this.lastAnnouncedEntries.length
    ) {
      for (let index = appendStart; index < entries.length; index += 1) {
        const entry = entries[index]!;
        if (entry.interim) continue;
        this.currentFinalIds.add(entry.id);
        this.retiredFinalIds.delete(entry.id);
        if (!alreadyAnnounced.has(entry.id)) {
          alreadyAnnounced.add(entry.id);
          if (fresh) fresh.push(entry.text);
        }
      }
    } else {
      const nextCurrentFinals = new Set<string>();
      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index]!;
        if (entry.interim) continue;
        nextCurrentFinals.add(entry.id);
        this.retiredFinalIds.delete(entry.id);
        if (!alreadyAnnounced.has(entry.id)) {
          alreadyAnnounced.add(entry.id);
          if (fresh) fresh.push(entry.text);
        }
      }
      for (const id of this.currentFinalIds) {
        if (!nextCurrentFinals.has(id)) this.retiredFinalIds.add(id);
      }
      this.currentFinalIds = nextCurrentFinals;
    }
    this.lastAnnouncedEntries = entries;

    // A final that reverted to interim still owns its history. Keep its place in
    // the eviction queue until it leaves the feed or becomes final again.
    for (const oldest of this.retiredFinalIds) {
      if (alreadyAnnounced.size <= ANNOUNCED_HISTORY_LIMIT) break;
      if (currentIds.has(oldest)) continue;
      this.retiredFinalIds.delete(oldest);
      alreadyAnnounced.delete(oldest);
    }
    if (!fresh || fresh.length === 0) return;
    const sink = this.announcements.current('polite');
    if (!sink) return;
    for (let index = 0; index < fresh.length; index += 1) {
      const message = fresh[index]!.replace(/\s+/g, ' ').trim();
      if (message) sink.announce(message);
    }
  }

  /** Re-engages `follow` and scrolls the feed to its current bottom, instantly -- matching the
   *  shared stick-to-bottom contract. New entries can arrive in rapid succession while streaming;
   *  an animated scroll on every single one would fight itself rather than settle cleanly, so this
   *  is a plain jump rather than a CSS-smoothed transition. Imperative navigation, like a direct
   *  `follow` assignment: does not itself emit `lr-follow-change` (see `onJumpClick`, the
   *  user-driven wrapper that does, mirroring `lr-terminal`'s `scrollToBottom()`/`jumpToLatest()`
   *  split). */
  scrollToBottom(): void {
    this.follow = true;
    const finalsCount = this.partitionMemo?.finals.length ?? 0;
    if (finalsCount > TRANSCRIPT_VIRTUAL_THRESHOLD) {
      if (this.baseElement && this.baseElement.clientHeight > 0) {
        this.virtualViewportHeight = this.baseElement.clientHeight;
      }
      this.virtualScrollTop = Math.max(0, this.rowOffsets.total - this.virtualViewportHeight);
      this.pendingPinToTail = true;
    }
    const base = this.baseElement;
    if (!base) return;
    base.scrollTop = base.scrollHeight;
    this.expectedScrollTop = base.scrollTop;
  }

  /** The sole source of a user-driven `follow` transition from scrolling: this handler runs only
   *  in response to a real `scroll` event on `[part="base"]`, so setting `follow` here -- unlike a
   *  generic `updated()` diff of the property, which cannot tell a user scroll from a host
   *  assignment or this component's own `scrollToBottom()` -- is unambiguously the user's own
   *  action, and is the only path that emits `lr-follow-change`. */
  private onScroll = (e: Event): void => {
    const base = e.currentTarget as HTMLElement;
    const top = base.scrollTop;
    const sizeChanged =
      (this.lastMeasuredWidth > 0 && Math.abs(base.clientWidth - this.lastMeasuredWidth) >= 1) ||
      (this.lastMeasuredHeight > 0 && Math.abs(base.clientHeight - this.lastMeasuredHeight) >= 1);
    const ownScroll =
      (this.expectedScrollTop !== undefined && Math.abs(top - this.expectedScrollTop) < 2) ||
      (this.follow && sizeChanged);
    if (!ownScroll) this.expectedScrollTop = undefined;
    const atBottom = base.scrollHeight - top - base.clientHeight <= NEAR_BOTTOM_PX;
    const finalsCount = this.partitionMemo!.finals.length;
    if (finalsCount > TRANSCRIPT_VIRTUAL_THRESHOLD) {
      const viewport = base.clientHeight || this.virtualViewportHeight;
      this.virtualViewportHeight = viewport;
      const nextWin = this.computeVirtualWindow(finalsCount, top, viewport);
      if (nextWin.start !== this.lastWindowStart || nextWin.endExclusive !== this.lastWindowEnd) {
        this.virtualScrollTop = top;
      }
    }
    if (ownScroll || atBottom === this.follow) return;
    this.follow = atBottom;
    this.emit('lr-follow-change', { following: atBottom });
  };

  /** The jump-button's click handler: the other user-driven source of an `lr-follow-change`
   *  transition. Delegates the actual re-engage/scroll to `scrollToBottom()` (which does not
   *  itself emit) and emits only when clicking it actually changed `follow` -- identical shape to
   *  `lr-terminal`'s `jumpToLatest()`. */
  private onJumpClick = (): void => {
    const jump = this.renderRoot.querySelector<HTMLElement>('[part="jump-button"]');
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    const repair = jump ? captureComposedFocusRepair(jump, base) : null;
    const changed = !this.follow;
    this.scrollToBottom();
    if (changed) this.emit('lr-follow-change', { following: true });
    if (repair) void this.updateComplete.then(() => {
      if (this.isConnected && this.follow) applyComposedFocusRepair(repair);
    });
  };

  private showSpeakerFor(list: readonly LyraTranscriptEntry[], index: number): boolean {
    const prev = list[index - 1];
    const current = list[index]!; // safe: called from list.map(), index is always in-bounds
    return !prev || prev.speaker !== current.speaker;
  }

  /** An entry's timestamp as a valid date. A `Date` arrives as the readonly snapshot the entries
   *  boundary made of it, whose time is read without calling the caller's own methods. */
  private entryDate(timestamp: LyraTimestamp): Date | undefined {
    return normalizeLyraTimestamp(typeof timestamp === 'object' ? getCollectionDateTime(timestamp) : timestamp);
  }

  private formatDefaultTimestamp(date: Date): string {
    const locale = this.effectiveLocale;
    if (this.timeFormatLocale !== locale || !this.timeFormatter) {
      this.timeFormatLocale = locale;
      this.timeFormatter = getDateTimeFormat(locale, TRANSCRIPT_TIME_FORMAT_OPTIONS);
    }
    return this.timeFormatter.format(date);
  }

  private formatEntryTimestamp(date: Date): string {
    return this.formatTimestamp
      ? callerFormattedText(this.formatTimestamp, [date], () => this.formatDefaultTimestamp(date))
      : this.formatDefaultTimestamp(date);
  }

  private renderEntry(
    entry: LyraTranscriptEntry,
    showSpeaker: boolean,
    interim: boolean,
    interimLabel: string,
  ): TemplateResult {
    const date = this.withTimestamps && entry.timestamp != null ? this.entryDate(entry.timestamp) : null;
    return html`
      <div part=${interim ? 'entry interim' : 'entry'} ?data-interim=${interim}>
        ${showSpeaker && typeof entry.speaker === 'string' && entry.speaker
          ? html`<span part="speaker" dir="auto">${entry.speaker}</span>`
          : nothing}
        <span part="text" dir="auto">${entry.text}</span>
        ${interim ? html`<span class="sr-only">${interimLabel}</span>` : nothing}
        ${date ? html`<span part="timestamp">${this.formatEntryTimestamp(date)}</span>` : nothing}
      </div>
    `;
  }

  private renderFinalEntries(finals: readonly LyraTranscriptEntry[]): TemplateResult {
    if (finals.length <= TRANSCRIPT_VIRTUAL_THRESHOLD) {
      this.lastWindowStart = 0;
      this.lastWindowEnd = finals.length;
      return html`${repeat(
        finals,
        (e) => e.id,
        (entry, i) => this.renderEntry(entry, this.showSpeakerFor(finals, i), false, ''),
      )}`;
    }
    this.syncRowOffsets(finals);
    const win = this.computeVirtualWindow(finals.length, this.virtualScrollTop, this.virtualViewportHeight);
    this.lastWindowStart = win.start;
    this.lastWindowEnd = win.endExclusive;
    const gap = this.measuredRowGap;
    const topPx = win.start > 0 ? Math.max(0, this.rowOffsets.offsetOf(win.start) - gap) : 0;
    const bottomPx = win.endExclusive < finals.length
      ? Math.max(0, this.rowOffsets.total - this.rowOffsets.offsetOf(win.endExclusive) - gap)
      : 0;
    const slice = finals.slice(win.start, win.endExclusive);
    return html`${topPx > 0
      ? html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${topPx}px` })}></div>`
      : nothing}${repeat(
        slice,
        (e) => e.id,
        (entry, offset) => this.renderEntry(entry, this.showSpeakerFor(finals, win.start + offset), false, ''),
      )}${bottomPx > 0
      ? html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${bottomPx}px` })}></div>`
      : nothing}`;
  }

  private inputLimitMessage(): string {
    const loss = publicCollectionTruncation(this, 'entries');
    return loss ? this.localize('transcriptFeedInputLimit', undefined, { count: getNumberFormat(this.effectiveLocale).format(loss.retained), total: getNumberFormat(this.effectiveLocale).format(loss.source) }) : '';
  }

  private get logLabel(): string {
    const fallback = this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('transcriptFeedLabel');
    const override = this.accessibleLabel;
    return override === '' ? '' : normalizeLabel(override) ?? fallback;
  }

  override render(): TemplateResult {
    const { items: entries, omitted } = this.renderWindow;
    const inputLimit = this.inputLimitMessage();
    const { finals, interims } = this.partitionWindow(entries);
    const interimLabel = interims.length ? this.localize('transcriptFeedInterim') : '';
    const empty = entries.length === 0;
    return html`
      <div
        part="base"
        role="region"
        tabindex="0"
        aria-label=${this.localize('transcriptFeedRegion')}
        @scroll=${this.onScroll}
      >
        ${omitted ? html`<p part="window-notice" data-omitted=${omitted}>${this.windowNotice}</p>` : nothing}
        ${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}
        ${empty
          ? html`<div part="empty"><slot name="empty">${this.localize('transcriptFeedEmpty')}</slot></div>`
          : html`
              <div
                part="log"
                role="log"
                aria-live="off"
                aria-label=${this.logLabel}
              >
                ${this.renderFinalEntries(finals)}
              </div>
              ${interims.length
                ? html`
                    <div part="interim-area">
                      ${repeat(
                        interims,
                        (e) => e.id,
                        (entry, i) => this.renderEntry(entry, this.showSpeakerFor(interims, i), true, interimLabel),
                      )}
                    </div>
                  `
                : nothing}
            `}
      </div>
      ${!this.follow && !empty
        ? html`<button part="jump-button" type="button" @click=${this.onJumpClick}>
            ${this.localize('jumpToLatest')}
          </button>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-transcript-feed': LyraTranscriptFeed;
  }
}
