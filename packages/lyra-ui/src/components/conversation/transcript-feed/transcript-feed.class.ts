import { normalizeLabel } from '../../../internal/accessible-name.js';
import { newestCollectionWindow } from '../../../internal/collection-window.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { collectionSupport, getCollectionDateTime, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { captureComposedFocusRepair, applyComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { rowWindow } from '../../../internal/row-window.js';
import { styleMap } from '../../../internal/style-map.js';
import { styles } from './transcript-feed.styles.js';
import { presenceTrueDefaultBooleanConverter as trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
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
const TRANSCRIPT_VIRTUAL_THRESHOLD = 1_000;
const TRANSCRIPT_DEFAULT_ROW_HEIGHT = 28;
const TRANSCRIPT_DEFAULT_VIEWPORT = 400;
const TRANSCRIPT_OVERSCAN = 10;
const TRANSCRIPT_TIME_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = Object.freeze({
  hour: 'numeric',
  minute: '2-digit',
});

function isNonBlankTranscriptId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const len = value.length;
  if (len === 0) return false;
  if (value.charCodeAt(0) > 32 && value.charCodeAt(len - 1) > 32) return true;
  return value.trim().length > 0;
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
  /** `> 0` renders only the newest N rows (host `entries` data is untouched); `0` explicitly
   *  opts into rendering the full history. */
  @property({ converter: blankNumberConverter(500), attribute: 'max-rendered-entries' }) maxRenderedEntries = 500;
  /** Session identity. Changing it resets final-announcement history and treats
   *  the new session's current entries as a silent baseline. */
  @property({ attribute: 'session-id' }) sessionId = '';
  /** Accessible name for the `role="log"` region. Optional. Omitting it localizes the default
   *  `transcriptFeedLabel` message; an explicit empty string renders no visible/accessible label,
   *  unless `accessibleLabel` is also set (it wins over both). */
  @property() label?: string;
  /** Overrides the log region's computed accessible name. Wins over `label` and the localized
   *  default. Attribute-reflects from a host-level `aria-label` so a plain-markup consumer gets
   *  ARIA-name forwarding without setting a JS property. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @query('[part="base"]') private baseElement?: HTMLElement | null;
  @state() private virtualScrollTop = 0;
  private virtualRowHeight = TRANSCRIPT_DEFAULT_ROW_HEIGHT;
  private virtualRowMeasured = false;
  private virtualViewportHeight = TRANSCRIPT_DEFAULT_VIEWPORT;
  private lastWindowStart = 0;
  private lastWindowEnd = 0;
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
  private sessionChanged = false;
  private pendingSessionBaseline = false;

  private get effectiveMaxRenderedEntries(): number {
    return finiteCount(this.maxRenderedEntries, 500);
  }

  private normalizedMemo?: { source: unknown; entries: LyraTranscriptEntry[]; ids: ReadonlySet<string> };
  private partitionMemo?: { source: readonly LyraTranscriptEntry[]; finals: LyraTranscriptEntry[]; interims: LyraTranscriptEntry[] };

  private get normalizedState(): { source: unknown; entries: LyraTranscriptEntry[]; ids: ReadonlySet<string> } {
    const source: unknown = this.entries;
    if (this.normalizedMemo && this.normalizedMemo.source === source) return this.normalizedMemo;
    const seen = new Set<string>();
    const entries: LyraTranscriptEntry[] = [];
    if (Array.isArray(source)) {
      const list = source as readonly LyraTranscriptEntry[];
      for (let index = 0; index < list.length; index += 1) {
        const entry = list[index];
        if (entry === null || typeof entry !== 'object') continue;
        if (!isNonBlankTranscriptId(entry.id) || typeof entry.text !== 'string' || seen.has(entry.id)) continue;
        seen.add(entry.id);
        entries.push(entry);
      }
    }
    this.normalizedMemo = { source, entries, ids: seen };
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

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncNoticeTransitions();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this._isFirstUpdate = !this.hasUpdated;
    this.sessionChanged = changed.has('sessionId') && this.hasUpdated;
    if (this.sessionChanged) {
      this.announcedFinalIds.clear();
      this.pendingSessionBaseline = true;
    }
    if (changed.has('entries') || changed.has('maxRenderedEntries') || changed.has('follow')) {
      const { finals } = this.partitionWindow(this.renderWindow.items);
      if (finals.length <= TRANSCRIPT_VIRTUAL_THRESHOLD) {
        if (this.virtualScrollTop !== 0) this.virtualScrollTop = 0;
      } else if (this.follow) {
        this.virtualScrollTop = Math.max(0, finals.length * this.virtualRowHeight - this.virtualViewportHeight);
      }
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
    this.syncNoticeTransitions();
    if (!this.virtualRowMeasured && this.partitionMemo && this.partitionMemo.finals.length > TRANSCRIPT_VIRTUAL_THRESHOLD) {
      const firstEntry = this.renderRoot.querySelector<HTMLElement>('[part="log"] [part~="entry"]');
      if (firstEntry && firstEntry.offsetHeight > 0) {
        this.virtualRowHeight = firstEntry.offsetHeight;
        this.virtualRowMeasured = true;
      }
      if (this.baseElement && this.baseElement.clientHeight > 0) {
        this.virtualViewportHeight = this.baseElement.clientHeight;
      }
    }
    const reengaged = changed.has('follow') && this.follow && changed.get('follow') === false;
    if (changed.has('entries') || reengaged) {
      // willUpdate() already moved the row window to the end; the scroll event refines it once the
      // real row height is measured, without a second update from inside this one.
      const base = this.follow ? this.baseElement : null;
      if (base) base.scrollTop = base.scrollHeight;
    }
    if (changed.has('entries')) this.announceFinalizedEntries();
  }

  /** Speaks every entry that has become final since the previous update. The very first update
   *  only records what is already there: a feed mounted with existing transcript must not read
   *  the whole backlog aloud. `entries` is the full host-owned list (not `renderedEntries`), so a
   *  `max-rendered-entries` cap scrolling a row out of the DOM neither suppresses its
   *  announcement nor lets it be announced a second time on the way back in. */
  private announceFinalizedEntries(): void {
    const { entries, ids: currentIds } = this.normalizedState;
    const alreadyAnnounced = this.announcedFinalIds;
    const establishesBaseline =
      this._isFirstUpdate || this.sessionChanged || this.pendingSessionBaseline;
    this.pendingSessionBaseline = false;
    const fresh: string[] | null = establishesBaseline ? null : [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]!;
      if (entry.interim) continue;
      if (!alreadyAnnounced.has(entry.id)) {
        alreadyAnnounced.add(entry.id);
        if (fresh) fresh.push(entry.text);
      }
    }
    // Preserve currently retained captions and a bounded recent history for remove/re-add cycles.
    if (alreadyAnnounced.size > 10000) {
      for (const id of alreadyAnnounced) {
        if (alreadyAnnounced.size <= 10000) break;
        if (!currentIds.has(id)) alreadyAnnounced.delete(id);
      }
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
      this.virtualScrollTop = Math.max(0, finalsCount * this.virtualRowHeight - this.virtualViewportHeight);
    }
    const base = this.baseElement;
    if (!base) return;
    base.scrollTop = base.scrollHeight;
  }

  /** The sole source of a user-driven `follow` transition from scrolling: this handler runs only
   *  in response to a real `scroll` event on `[part="base"]`, so setting `follow` here -- unlike a
   *  generic `updated()` diff of the property, which cannot tell a user scroll from a host
   *  assignment or this component's own `scrollToBottom()` -- is unambiguously the user's own
   *  action, and is the only path that emits `lr-follow-change`. */
  private onScroll = (e: Event): void => {
    const base = e.currentTarget as HTMLElement;
    const atBottom = base.scrollHeight - base.scrollTop - base.clientHeight <= NEAR_BOTTOM_PX;
    const finalsCount = this.partitionMemo?.finals.length ?? 0;
    if (finalsCount > TRANSCRIPT_VIRTUAL_THRESHOLD) {
      const viewport = base.clientHeight || this.virtualViewportHeight;
      this.virtualViewportHeight = viewport;
      const nextWin = rowWindow({
        scrollTop: base.scrollTop,
        viewport,
        rowSize: this.virtualRowHeight,
        count: finalsCount,
        overscan: TRANSCRIPT_OVERSCAN,
      });
      if (nextWin.start !== this.lastWindowStart || nextWin.endExclusive !== this.lastWindowEnd) {
        this.virtualScrollTop = base.scrollTop;
      }
    }
    if (atBottom === this.follow) return;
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
    const win = rowWindow({
      scrollTop: this.virtualScrollTop,
      viewport: this.virtualViewportHeight,
      rowSize: this.virtualRowHeight,
      count: finals.length,
      overscan: TRANSCRIPT_OVERSCAN,
    });
    this.lastWindowStart = win.start;
    this.lastWindowEnd = win.endExclusive;
    const topPx = win.start * this.virtualRowHeight;
    const bottomPx = (finals.length - win.endExclusive) * this.virtualRowHeight;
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
