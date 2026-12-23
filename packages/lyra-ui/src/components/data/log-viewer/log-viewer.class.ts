import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { writeClipboardText } from '../../../internal/clipboard.js';
import {
  collectionSupport,
  snapshotPublicCollection,
  type CollectionTruncation,
} from '../../../internal/collection-snapshot.js';
import {
  blankNumberConverter,
  trueDefaultBooleanConverter,
} from '../../../internal/converters.js';
import { downloadBlob } from '../../../internal/download.js';
import { FollowTailController } from '../../../internal/follow-tail-controller.js';
import {
  isRepeatedActivationKey,
  resolveListMove,
  shouldIgnoreNavigationKey,
} from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { clamp, finiteInteger } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { KeyedCopyFeedback } from '../../../internal/record-copy-feedback.js';
import { rowWindow } from '../../../internal/row-window.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  DEFAULT_MAX_ENTRIES,
  LOG_LEVELS,
  MAX_RETAINED_ENTRIES,
  SNAPSHOT_DEPTH_LIMIT,
  SNAPSHOT_NODE_CEILING,
  compileLogMatcher,
  createLevelCounts,
  exportRecordsToJsonl,
  formatLogEntryCopyText,
  getLogTimestampFormatter,
  matchesLogRecord,
  normalizeLogEntry,
  normalizeLogLevels,
  type CompiledLogMatcher,
  type LogViewerStringKey,
  type LyraLogCopyDetail,
  type LyraLogEntry,
  type LyraLogExportDetail,
  type LyraLogFilterChangeDetail,
  type LyraLogLevel,
  type LyraLogViewerEventMap,
  type NormalizedLogRecord,
} from './log-viewer-model.js';
import {
  localizedLevelLabel,
  renderLogRow,
  renderLogToolbar,
  renderRegexWarning,
} from './log-viewer-render.js';
import { styles } from './log-viewer.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_logViewerCircular, LYRA_DEFAULT_logViewerCopyEntry, LYRA_DEFAULT_logViewerDetailCollapsed, LYRA_DEFAULT_logViewerDetailExpanded, LYRA_DEFAULT_logViewerEmpty, LYRA_DEFAULT_logViewerEntries, LYRA_DEFAULT_logViewerEntryDetails, LYRA_DEFAULT_logViewerExport, LYRA_DEFAULT_logViewerFieldKey, LYRA_DEFAULT_logViewerFieldValue, LYRA_DEFAULT_logViewerFieldsTruncated, LYRA_DEFAULT_logViewerFollow, LYRA_DEFAULT_logViewerFollowPaused, LYRA_DEFAULT_logViewerFollowResumed, LYRA_DEFAULT_logViewerLabel, LYRA_DEFAULT_logViewerLevelDebug, LYRA_DEFAULT_logViewerLevelError, LYRA_DEFAULT_logViewerLevelFatal, LYRA_DEFAULT_logViewerLevelFilters, LYRA_DEFAULT_logViewerLevelInfo, LYRA_DEFAULT_logViewerLevelTrace, LYRA_DEFAULT_logViewerLevelWarn, LYRA_DEFAULT_logViewerLimit, LYRA_DEFAULT_logViewerNextMatch, LYRA_DEFAULT_logViewerNoMatches, LYRA_DEFAULT_logViewerPreviousMatch, LYRA_DEFAULT_logViewerRegex, LYRA_DEFAULT_logViewerRegexInvalid, LYRA_DEFAULT_logViewerSearchPlaceholder, LYRA_DEFAULT_logViewerToolbar, LYRA_DEFAULT_logViewerWrap } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_copied, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_jumpToLatest, LYRA_DEFAULT_search, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {
  LyraLogCopyDetail,
  LyraLogEntry,
  LyraLogExportDetail,
  LyraLogFilterChangeDetail,
  LyraLogFollowChangeDetail,
  LyraLogLevel,
  LyraLogSelectDetail,
  LyraLogViewerEventMap,
} from './log-viewer-model.js';

const BASE_ROW_HEIGHT_PX = 36;
const DEFAULT_VIEWPORT_HEIGHT_PX = 384;
const VIRTUAL_OVERSCAN = 8;
const NEAR_TAIL_PX = 48;
const SMOOTH_SCROLL_IDLE_FRAMES = 3;

/**
 * `<lr-log-viewer>` — peer-free virtualized structured log viewer for observability, CI pipelines,
 * and AI agent runtime logs.
 *
 * @tagname lr-log-viewer
 * @customElement lr-log-viewer
 * @summary Virtualized structured log viewer with search, safe regex filtering, severity pills,
 *   live-tail follow, JSONL export, and inline key/value field inspection.
 * @slot empty - Custom empty state displayed when no log entries match or exist.
 * @event lr-log-select - `detail: { entry, index, expanded }` — fired when a log row is selected
 *   or its structured detail inspector is toggled.
 * @event lr-follow-change - `detail: { following }` — fired when user scrolling, the follow
 *   toggle, or the jump-to-latest control changes live-tail auto-scroll.
 * @event lr-filter-change - `detail: { levels, search, regex, regexError, matchCount, filteredCount }` —
 *   fired when user search, regex mode, or level filters change.
 * @event lr-log-copy - `detail: { ok, entry, text, reason }` — fired after copying a single log
 *   entry to the clipboard completes or fails.
 * @event lr-log-export - `detail: { format: 'jsonl', count, content }` — cancelable; fired when
 *   the Export JSONL control is activated. Call `preventDefault()` to handle download externally.
 * @csspart base - Outer region container.
 * @csspart toolbar - Top controls bar holding search, level filters, and actions.
 * @csspart search-group - Search input wrapper.
 * @csspart search-icon - Leading search glyph wrapper.
 * @csspart search-input - Native search `<input>`.
 * @csspart search-clear - Icon button clearing the search query.
 * @csspart regex-toggle - Toggle button enabling regular-expression matching.
 * @csspart regex-toggle-active - Present on `regex-toggle` while regex mode is active.
 * @csspart match-nav - Match counter and previous/next navigation wrapper.
 * @csspart match-count - Match summary text.
 * @csspart prev-match - Previous search match icon button.
 * @csspart next-match - Next search match icon button.
 * @csspart level-filters - Group of severity filter pills.
 * @csspart level-filter - One severity filter pill button.
 * @csspart level-filter-trace - Alias on the `trace` severity filter pill.
 * @csspart level-filter-debug - Alias on the `debug` severity filter pill.
 * @csspart level-filter-info - Alias on the `info` severity filter pill.
 * @csspart level-filter-warn - Alias on the `warn` severity filter pill.
 * @csspart level-filter-error - Alias on the `error` severity filter pill.
 * @csspart level-filter-fatal - Alias on the `fatal` severity filter pill.
 * @csspart level-filter-active - Alias on an active severity filter pill.
 * @csspart level-count - Per-level entry count badge inside a filter pill.
 * @csspart actions - Wrapper for wrap, follow, and export controls.
 * @csspart wrap-toggle - Toggle button for line wrapping.
 * @csspart wrap-toggle-active - Present on `wrap-toggle` while `wrap` is active.
 * @csspart follow-toggle - Toggle button for live-tail auto-scroll.
 * @csspart follow-toggle-active - Present on `follow-toggle` while `follow` is active.
 * @csspart export-button - Toolbar button exporting filtered entries as JSONL.
 * @csspart regex-warning - Localized warning banner shown when an invalid or unsafe regex fails closed.
 * @csspart limit - Localized retention notice shown when older entries were dropped.
 * @csspart viewport-wrap - Positioning context for the scrollable viewport and jump-to-latest pill.
 * @csspart viewport - Scrollable virtualized log viewport.
 * @csspart list - `role="list"` container inside the viewport.
 * @csspart entry - One `role="listitem"` log entry wrapper.
 * @csspart entry-level-trace - Alias on a `trace` entry wrapper.
 * @csspart entry-level-debug - Alias on a `debug` entry wrapper.
 * @csspart entry-level-info - Alias on an `info` entry wrapper.
 * @csspart entry-level-warn - Alias on a `warn` entry wrapper.
 * @csspart entry-level-error - Alias on an `error` entry wrapper.
 * @csspart entry-level-fatal - Alias on a `fatal` entry wrapper.
 * @csspart row-header - Horizontal wrapper holding the row trigger button and copy button.
 * @csspart row - Interactive log row trigger button.
 * @csspart row-level-trace - Alias on a `trace` row button.
 * @csspart row-level-debug - Alias on a `debug` row button.
 * @csspart row-level-info - Alias on an `info` row button.
 * @csspart row-level-warn - Alias on a `warn` row button.
 * @csspart row-level-error - Alias on an `error` row button.
 * @csspart row-level-fatal - Alias on a `fatal` row button.
 * @csspart row-selected - Alias on the selected log row.
 * @csspart row-match - Alias on a row matching the active search query.
 * @csspart row-active-match - Alias on the active search match row.
 * @csspart row-expandable - Alias on a row carrying structured `fields`.
 * @csspart expand-icon - Disclosure chevron wrapper on expandable rows.
 * @csspart timestamp - Formatted timestamp cell.
 * @csspart level - Severity badge inside a log row.
 * @csspart level-trace - Alias on a `trace` severity badge.
 * @csspart level-debug - Alias on a `debug` severity badge.
 * @csspart level-info - Alias on an `info` severity badge.
 * @csspart level-warn - Alias on a `warn` severity badge.
 * @csspart level-error - Alias on an `error` severity badge.
 * @csspart level-fatal - Alias on a `fatal` severity badge.
 * @csspart source - Source label inside a log row.
 * @csspart message - Log message text inside a log row.
 * @csspart match - Highlighted `<mark>` span for a search match.
 * @csspart match-active - Alias on the first `<mark>` of the active search match row.
 * @csspart copy-button - Per-row copy-to-clipboard icon button.
 * @csspart detail - Expanded inline structured field inspector region.
 * @csspart fields-table - Structured key/value `<table>` inside `detail`.
 * @csspart field-row - One key/value row inside `fields-table`.
 * @csspart field-key - Field name header cell inside `fields-table`.
 * @csspart field-value - Field value cell inside `fields-table`.
 * @csspart fields-truncated - Notice shown when nested fields hit depth or row limits.
 * @csspart empty - Empty-state container.
 * @csspart jump-to-latest - Floating button that resumes live-tail follow and scrolls to the newest log.
 * @cssprop [--lr-log-viewer-height=var(--lr-size-24rem)] - Block size of `[part="viewport"]`.
 * @cssprop [--lr-log-viewer-surface-color=var(--lr-color-surface)] - Outer container background.
 * @cssprop [--lr-log-viewer-toolbar-bg=var(--lr-color-surface-raised)] - Toolbar background.
 * @cssprop [--lr-log-viewer-border-color=var(--lr-color-border-subtle)] - Outer and toolbar border color.
 * @cssprop [--lr-log-viewer-radius=var(--lr-radius)] - Outer container border radius.
 * @cssprop [--lr-log-viewer-row-border-color=var(--lr-color-border-subtle)] - Divider color between log rows.
 * @cssprop [--lr-log-viewer-row-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover fill for default log rows.
 * @cssprop [--lr-log-viewer-row-active-bg=color-mix(in oklab, var(--lr-log-viewer-row-hover-bg, var(--lr-color-surface)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed fill for default log rows.
 * @cssprop [--lr-log-viewer-row-selected-bg=var(--lr-color-brand-quiet)] - Background fill of the selected row.
 * @cssprop [--lr-log-viewer-warn-row-bg=var(--lr-color-warning-quiet)] - Background tint of warning rows.
 * @cssprop [--lr-log-viewer-error-row-bg=var(--lr-color-danger-quiet)] - Background tint of error and fatal rows.
 * @cssprop [--lr-log-viewer-button-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover fill for toolbar and row copy buttons.
 * @cssprop [--lr-log-viewer-button-active-bg=color-mix(in oklab, var(--lr-log-viewer-button-hover-bg, var(--lr-color-surface)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed fill for toolbar and row copy buttons.
 * @cssprop [--lr-log-viewer-toggle-active-bg=var(--lr-color-brand-quiet)] - Active fill for pressed toggle buttons.
 * @cssprop [--lr-log-viewer-jump-bg=var(--lr-color-brand)] - Background of the jump-to-latest pill.
 * @cssprop [--lr-log-viewer-jump-hover-bg=color-mix(in oklab, var(--lr-log-viewer-jump-bg, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover background of the jump-to-latest pill.
 * @cssprop [--lr-log-viewer-jump-active-bg=color-mix(in oklab, var(--lr-log-viewer-jump-hover-bg, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the jump-to-latest pill.
 * @status experimental
 * @since unreleased
 */
export class LyraLogViewer extends LyraElement<LyraLogViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    copied: LYRA_DEFAULT_copied,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copyFailed: LYRA_DEFAULT_copyFailed,
    jumpToLatest: LYRA_DEFAULT_jumpToLatest,
    logViewerCircular: LYRA_DEFAULT_logViewerCircular,
    logViewerCopyEntry: LYRA_DEFAULT_logViewerCopyEntry,
    logViewerDetailCollapsed: LYRA_DEFAULT_logViewerDetailCollapsed,
    logViewerDetailExpanded: LYRA_DEFAULT_logViewerDetailExpanded,
    logViewerEmpty: LYRA_DEFAULT_logViewerEmpty,
    logViewerEntries: LYRA_DEFAULT_logViewerEntries,
    logViewerEntryDetails: LYRA_DEFAULT_logViewerEntryDetails,
    logViewerExport: LYRA_DEFAULT_logViewerExport,
    logViewerFieldKey: LYRA_DEFAULT_logViewerFieldKey,
    logViewerFieldValue: LYRA_DEFAULT_logViewerFieldValue,
    logViewerFieldsTruncated: LYRA_DEFAULT_logViewerFieldsTruncated,
    logViewerFollow: LYRA_DEFAULT_logViewerFollow,
    logViewerFollowPaused: LYRA_DEFAULT_logViewerFollowPaused,
    logViewerFollowResumed: LYRA_DEFAULT_logViewerFollowResumed,
    logViewerLabel: LYRA_DEFAULT_logViewerLabel,
    logViewerLevelDebug: LYRA_DEFAULT_logViewerLevelDebug,
    logViewerLevelError: LYRA_DEFAULT_logViewerLevelError,
    logViewerLevelFatal: LYRA_DEFAULT_logViewerLevelFatal,
    logViewerLevelFilters: LYRA_DEFAULT_logViewerLevelFilters,
    logViewerLevelInfo: LYRA_DEFAULT_logViewerLevelInfo,
    logViewerLevelTrace: LYRA_DEFAULT_logViewerLevelTrace,
    logViewerLevelWarn: LYRA_DEFAULT_logViewerLevelWarn,
    logViewerLimit: LYRA_DEFAULT_logViewerLimit,
    logViewerNextMatch: LYRA_DEFAULT_logViewerNextMatch,
    logViewerNoMatches: LYRA_DEFAULT_logViewerNoMatches,
    logViewerPreviousMatch: LYRA_DEFAULT_logViewerPreviousMatch,
    logViewerRegex: LYRA_DEFAULT_logViewerRegex,
    logViewerRegexInvalid: LYRA_DEFAULT_logViewerRegexInvalid,
    logViewerSearchPlaceholder: LYRA_DEFAULT_logViewerSearchPlaceholder,
    logViewerToolbar: LYRA_DEFAULT_logViewerToolbar,
    logViewerWrap: LYRA_DEFAULT_logViewerWrap,
    search: LYRA_DEFAULT_search,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['levels']);
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-log-select',
    'lr-filter-change',
    'lr-log-copy',
  ]);

  static override styles = [LyraElement.styles, srOnly, styles];

  /** Active severity level filter; an empty array displays all levels. */
  @property({ attribute: false }) levels: readonly LyraLogLevel[] = [];

  /** Filter query applied as substring match or safe regular expression when `regex` is set. */
  @property() search = '';

  /** Enables regular-expression matching for `search`; unsafe or invalid patterns fail closed to literal matching. */
  @property({ type: Boolean, reflect: true }) regex = false;

  /** Enables live-tail auto-scroll; pauses automatically when the user scrolls away from the latest entry. */
  @property({ type: Boolean, reflect: true }) follow = false;

  /** Wraps long log messages across multiple lines instead of horizontal scrolling. */
  @property({ type: Boolean, reflect: true }) wrap = false;

  /** Displays formatted entry timestamps. Defaults to `true`. */
  @property({ type: Boolean, attribute: 'show-timestamps', converter: trueDefaultBooleanConverter })
  showTimestamps = true;

  /** Displays entry source names when present. Defaults to `true`. */
  @property({ type: Boolean, attribute: 'show-sources', converter: trueDefaultBooleanConverter })
  showSources = true;

  /** Maximum number of newest entries retained in memory (clamped to `1..10,000`). */
  @property({ converter: blankNumberConverter(10_000), attribute: 'max-entries' })
  maxEntries = 10_000;

  /** Accessible label for the outer log-viewer region; host `aria-label` takes precedence. */
  @property() label?: string;

  /** Custom empty-state text shown when no log entries are visible. */
  @property({ attribute: 'empty-label' }) emptyLabel?: string;

  private records: NormalizedLogRecord[] = [];
  private recordHead = 0;
  private nextSequence = 1;
  private levelCounts: Record<LyraLogLevel, number> = createLevelCounts();
  private filteredRecords: NormalizedLogRecord[] = [];
  private filteredHead = 0;
  private activeLevelsSet: ReadonlySet<LyraLogLevel> = new Set();
  private matcher: CompiledLogMatcher = compileLogMatcher('', false);
  private dataVersion = 0;
  private syncedSearch = '';
  private syncedRegex = false;
  private syncedLevelsRef: readonly LyraLogLevel[] = this.levels;
  private syncedFilterDataVersion = -1;
  private lastWindowStart = 0;
  private lastWindowEnd = 0;
  private totalDroppedCount = 0;
  private entriesReadbackCache?: readonly LyraLogEntry[];
  private lastEntriesSource?: WeakRef<object>;
  private readonly expandedKeys = new Set<string>();
  private copyGeneration = 0;

  @state() private viewportScrollTop = 0;
  @state() private viewportHeight = DEFAULT_VIEWPORT_HEIGHT_PX;
  @state() private isAtBottom = true;
  @state() private followPaused = false;
  @state() private focusedIndex = 0;
  @state() private selectedIndex = -1;
  @state() private activeMatchIndex = -1;
  @state() private revision = 0;

  private scrollingToLatest = false;
  private programmaticScroll = false;
  private resizeObserver?: ResizeObserver;
  private observedViewport: HTMLElement | null = null;

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
  );
  private readonly copyFeedback = new KeyedCopyFeedback(this);
  private readonly scrollFrame = new OwnedFrame(this);
  private readonly smoothScrollWatch = new OwnedFrame(this);
  private readonly followTail = new FollowTailController(this, {
    scroller: () => this.viewportElement,
    shouldFollow: () => this.follow,
    nearPx: NEAR_TAIL_PX,
  });

  /** Log entries retained by the viewer. Assigning snapshots and freezes entries bounded by `maxEntries`. */
  @property({ attribute: false, noAccessor: true })
  get entries(): readonly LyraLogEntry[] {
    if (!this.entriesReadbackCache) {
      const count = this.records.length - this.recordHead;
      const out = new Array<LyraLogEntry>(count);
      for (let index = 0; index < count; index += 1) {
        out[index] = this.records[this.recordHead + index]!.entry;
      }
      this.entriesReadbackCache = Object.freeze(out);
    }
    return this.entriesReadbackCache;
  }

  set entries(value: readonly LyraLogEntry[]) {
    if (this.entriesReadbackCache && Object.is(value, this.entriesReadbackCache)) return;
    if (
      this.lastEntriesSource &&
      typeof value === 'object' &&
      value !== null &&
      Object.is(value, this.lastEntriesSource.deref())
    ) {
      return;
    }
    this.lastEntriesSource =
      typeof value === 'object' && value !== null ? new WeakRef(value as object) : undefined;
    const cap = this.effectiveMaxEntries;
    let truncation: CollectionTruncation | undefined;
    const snapshot = snapshotPublicCollection(value, this.ownerDocument?.defaultView, {
      retain: 'newest',
      ceilings: { entries: MAX_RETAINED_ENTRIES, nodes: SNAPSHOT_NODE_CEILING },
      limits: { entries: cap, depth: SNAPSHOT_DEPTH_LIMIT },
      onTruncate: (report) => {
        truncation = report;
      },
    });
    const nextRecords: NormalizedLogRecord[] = [];
    const nextCounts = createLevelCounts();
    if (Array.isArray(snapshot)) {
      for (let index = 0; index < snapshot.length; index += 1) {
        const normalized = normalizeLogEntry(snapshot[index], this.nextSequence++);
        if (!normalized) continue;
        nextRecords.push(normalized);
        nextCounts[normalized.level] += 1;
      }
    }
    this.records = nextRecords;
    this.recordHead = 0;
    this.levelCounts = nextCounts;
    this.dataVersion += 1;
    this.totalDroppedCount = truncation ? Math.max(0, truncation.source - truncation.retained) : 0;
    this.entriesReadbackCache = undefined;
    this.expandedKeys.clear();
    this.selectedIndex = -1;
    this.focusedIndex = 0;
    this.rebuildFilterState();
    this.revision += 1;
    this.requestUpdate('entries');
    if (this.follow) this.scheduleTailJump();
  }

  private get effectiveMaxEntries(): number {
    return finiteInteger(this.maxEntries, DEFAULT_MAX_ENTRIES, 1, MAX_RETAINED_ENTRIES);
  }

  private get retainedCount(): number {
    return this.records.length - this.recordHead;
  }

  private get filteredCount(): number {
    return this.filteredRecords.length - this.filteredHead;
  }

  private filteredAt(index: number): NormalizedLogRecord | undefined {
    const offset = this.filteredHead + index;
    return index >= 0 && offset < this.filteredRecords.length ? this.filteredRecords[offset] : undefined;
  }

  private get viewportElement(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="viewport"]') ?? null;
  }

  private get prefersReducedMotion(): boolean {
    if (this.closest?.('[data-lr-motion="reduce"]') || this.getAttribute('data-lr-motion') === 'reduce') {
      return true;
    }
    const view = this.ownerDocument?.defaultView;
    return typeof view?.matchMedia === 'function' && view.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Appends one or more log entries in O(k) time while honoring `maxEntries` and `follow`. */
  override append(entries: LyraLogEntry | readonly LyraLogEntry[]): void;
  /** Standard DOM `Element.prototype.append` when appending DOM nodes or strings. */
  override append(...nodes: (string | Node)[]): void;
  /** Appends one or more log entries in O(k) time while honoring `maxEntries` and `follow`, or appends DOM nodes/strings via `Element.prototype.append`. */
  override append(...args: unknown[]): void {
    if (args.length === 0) return;
    const first = args[0];
    let isNode = false;
    try {
      isNode = typeof Node !== 'undefined' && first instanceof Node;
    } catch {
      isNode = false;
    }
    if (args.length === 1 && typeof first !== 'string' && !isNode) {
      this.appendEntries(first as LyraLogEntry | readonly LyraLogEntry[]);
      return;
    }
    super.append(...(args as (string | Node)[]));
  }

  private appendEntries(incoming: LyraLogEntry | readonly LyraLogEntry[]): void {
    const cap = this.effectiveMaxEntries;
    const isList = isRuntimeArray(incoming);
    const wrapped: unknown = isList ? incoming : [incoming];
    let truncation: CollectionTruncation | undefined;
    const snapshot = snapshotPublicCollection(wrapped, this.ownerDocument?.defaultView, {
      retain: 'newest',
      ceilings: { entries: MAX_RETAINED_ENTRIES, nodes: SNAPSHOT_NODE_CEILING },
      limits: { entries: cap, depth: SNAPSHOT_DEPTH_LIMIT },
      onTruncate: (report) => {
        truncation = report;
      },
    });
    if (!Array.isArray(snapshot) || snapshot.length === 0) return;

    const added: NormalizedLogRecord[] = [];
    for (let index = 0; index < snapshot.length; index += 1) {
      const normalized = normalizeLogEntry(snapshot[index], this.nextSequence++);
      if (normalized) added.push(normalized);
    }
    if (added.length === 0) return;

    this.lastEntriesSource = undefined;
    this.entriesReadbackCache = undefined;
    if (truncation) {
      this.totalDroppedCount += Math.max(0, truncation.source - truncation.retained);
    }

    let appendedMatches = 0;
    for (let index = 0; index < added.length; index += 1) {
      const record = added[index]!;
      this.records.push(record);
      this.levelCounts[record.level] += 1;
      if (matchesLogRecord(record, this.activeLevelsSet, this.matcher)) {
        this.filteredRecords.push(record);
        appendedMatches += 1;
      }
    }

    const evicted = this.enforceRetentionCap(cap);
    this.dataVersion += 1;
    this.syncedFilterDataVersion = this.dataVersion;
    if (evicted > 0) {
      this.totalDroppedCount += evicted;
      this.evictFilteredRecords();
    }
    if (appendedMatches > 0 && this.matcher.active && this.activeMatchIndex < 0 && this.filteredCount > 0) {
      this.activeMatchIndex = 0;
    }

    this.clampRowPointers();
    this.revision += 1;
    if (this.follow) this.scheduleTailJump();
  }

  /** Clears all retained entries and resets selection, expansion, and scroll position. */
  clear(): void {
    this.lastEntriesSource = undefined;
    this.entriesReadbackCache = undefined;
    this.records = [];
    this.recordHead = 0;
    this.levelCounts = createLevelCounts();
    this.filteredRecords = [];
    this.filteredHead = 0;
    this.dataVersion += 1;
    this.syncedFilterDataVersion = this.dataVersion;
    this.totalDroppedCount = 0;
    this.expandedKeys.clear();
    this.focusedIndex = 0;
    this.selectedIndex = -1;
    this.activeMatchIndex = -1;
    this.viewportScrollTop = 0;
    this.isAtBottom = true;
    this.followPaused = false;
    this.scrollingToLatest = false;
    this.smoothScrollWatch.cancel();
    this.followTail.cancel();
    const viewport = this.viewportElement;
    if (viewport) viewport.scrollTop = 0;
    this.revision += 1;
  }

  /** Scrolls immediately to the newest visible entry and enables `follow`. */
  scrollToLatest(): void {
    this.follow = true;
    this.followPaused = false;
    this.scrollingToLatest = false;
    this.smoothScrollWatch.cancel();
    this.scheduleTailJump();
  }

  /** Serializes the currently filtered log entries into newline-delimited JSON (JSONL). */
  exportJsonl(): string {
    const slice = this.filteredHead === 0 ? this.filteredRecords : this.filteredRecords.slice(this.filteredHead);
    return exportRecordsToJsonl(slice);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.observeViewport();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.disconnectViewportObserver();
    this.scrollFrame.cancel();
    this.smoothScrollWatch.cancel();
    this.followTail.cancel();
    this.scrollingToLatest = false;
    this.programmaticScroll = false;
    this.copyGeneration += 1;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
    this.disconnectViewportObserver();
    if (this.isConnected) this.observeViewport();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const capChanged = changed.has('maxEntries');
    const search = this.effectiveSearch;
    const levelsChanged = changed.has('levels') && this.levels !== this.syncedLevelsRef;
    const searchChanged =
      (changed.has('search') || changed.has('regex')) &&
      (search !== this.syncedSearch || this.regex !== this.syncedRegex);

    let evicted = 0;
    if (capChanged) {
      evicted = this.enforceRetentionCap(this.effectiveMaxEntries);
      if (evicted > 0) {
        this.totalDroppedCount += evicted;
        this.dataVersion += 1;
        this.entriesReadbackCache = undefined;
      }
    }
    if (levelsChanged || searchChanged) {
      const nextLevels = levelsChanged ? new Set(normalizeLogLevels(this.levels)) : this.activeLevelsSet;
      const nextMatcher = searchChanged ? compileLogMatcher(search, this.regex) : this.matcher;
      this.applyFilterUpdate(nextLevels, nextMatcher, search, this.regex, this.levels);
    } else if (evicted > 0) {
      this.evictFilteredRecords();
      this.syncedFilterDataVersion = this.dataVersion;
      this.clampRowPointers();
    }
    if (changed.has('follow') && this.follow) {
      this.followPaused = false;
      const estimatedTop = Math.max(
        0,
        this.filteredCount * BASE_ROW_HEIGHT_PX - this.viewportHeight,
      );
      this.viewportScrollTop = estimatedTop;
      this.isAtBottom = true;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.observeViewport();
    const warningMessage = this.matcher.regexError ? this.localize('logViewerRegexInvalid') : '';
    this.announcements.transition(
      'regex-warning',
      warningMessage ? 'invalid' : 'valid',
      warningMessage,
      'polite',
      true,
    );
    if (changed.has('follow') && this.follow && !this.scrollingToLatest) {
      this.scheduleTailDomScroll();
    }
  }

  private enforceRetentionCap(cap: number): number {
    const excess = this.retainedCount - cap;
    if (excess <= 0) return 0;
    for (let index = 0; index < excess; index += 1) {
      const dropped = this.records[this.recordHead + index]!;
      this.levelCounts[dropped.level] = Math.max(0, this.levelCounts[dropped.level] - 1);
      this.expandedKeys.delete(dropped.key);
    }
    this.recordHead += excess;
    if (this.recordHead > 256 && this.recordHead * 2 >= this.records.length) {
      this.records = this.records.slice(this.recordHead);
      this.recordHead = 0;
    }
    return excess;
  }

  private evictFilteredRecords(): void {
    const minSequence = this.records[this.recordHead]!.sequence;
    while (
      this.filteredHead < this.filteredRecords.length &&
      this.filteredRecords[this.filteredHead]!.sequence < minSequence
    ) {
      this.filteredHead += 1;
    }
    if (this.filteredHead >= this.filteredRecords.length) {
      this.filteredRecords = [];
      this.filteredHead = 0;
    } else if (this.filteredHead > 256 && this.filteredHead * 2 >= this.filteredRecords.length) {
      this.filteredRecords = this.filteredRecords.slice(this.filteredHead);
      this.filteredHead = 0;
    }
  }

  private isFilterNarrowing(
    prevLevels: ReadonlySet<LyraLogLevel>,
    nextLevels: ReadonlySet<LyraLogLevel>,
    prevMatcher: CompiledLogMatcher,
    nextMatcher: CompiledLogMatcher,
  ): boolean {
    if (this.syncedFilterDataVersion !== this.dataVersion) return false;
    if (prevLevels.size > 0) {
      if (nextLevels.size === 0) return false;
      for (const level of nextLevels) {
        if (!prevLevels.has(level)) return false;
      }
    }
    if (!prevMatcher.active) return true;
    if (!nextMatcher.active) return false;
    return (
      prevMatcher.testPattern === null &&
      nextMatcher.testPattern === null &&
      nextMatcher.literalLower.includes(prevMatcher.literalLower)
    );
  }

  private applyFilterUpdate(
    nextLevels: ReadonlySet<LyraLogLevel>,
    nextMatcher: CompiledLogMatcher,
    search: string,
    regex: boolean,
    levelsRef: readonly LyraLogLevel[],
  ): void {
    const canNarrow = this.isFilterNarrowing(this.activeLevelsSet, nextLevels, this.matcher, nextMatcher);
    this.activeLevelsSet = nextLevels;
    this.matcher = nextMatcher;
    this.syncedSearch = search;
    this.syncedRegex = regex;
    this.syncedLevelsRef = levelsRef;
    this.rebuildFilterState(canNarrow);
  }

  private rebuildFilteredOnly(fromCurrentFiltered = false): void {
    if (this.activeLevelsSet.size === 0 && !this.matcher.active) {
      this.filteredRecords = this.records.slice(this.recordHead);
      this.filteredHead = 0;
      return;
    }
    const source = fromCurrentFiltered ? this.filteredRecords : this.records;
    const start = fromCurrentFiltered ? this.filteredHead : this.recordHead;
    const next: NormalizedLogRecord[] = [];
    const activeLevels = this.activeLevelsSet;
    const matcher = this.matcher;
    for (let index = start; index < source.length; index += 1) {
      const record = source[index]!;
      if (matchesLogRecord(record, activeLevels, matcher)) next.push(record);
    }
    this.filteredRecords = next;
    this.filteredHead = 0;
  }

  private rebuildFilterState(fromCurrentFiltered = false): void {
    this.rebuildFilteredOnly(fromCurrentFiltered);
    this.syncedFilterDataVersion = this.dataVersion;
    const count = this.filteredCount;
    if (!this.matcher.active || count === 0) {
      this.activeMatchIndex = -1;
    } else if (this.activeMatchIndex < 0 || this.activeMatchIndex >= count) {
      this.activeMatchIndex = 0;
    }
    this.clampRowPointers();
  }

  private clampRowPointers(): void {
    const count = this.filteredCount;
    if (count === 0) {
      this.focusedIndex = 0;
      this.selectedIndex = -1;
      this.activeMatchIndex = -1;
      return;
    }
    this.focusedIndex = clamp(this.focusedIndex, 0, count - 1);
    if (this.selectedIndex >= count) this.selectedIndex = count - 1;
    if (this.matcher.active && this.activeMatchIndex >= count) {
      this.activeMatchIndex = count - 1;
    }
  }

  private observeViewport(): void {
    if (!this.isConnected) {
      this.disconnectViewportObserver();
      return;
    }
    const viewport = this.viewportElement;
    if (viewport === this.observedViewport) return;
    this.disconnectViewportObserver();
    if (!viewport) return;
    this.observedViewport = viewport;
    const RO = this.ownerDocument?.defaultView?.ResizeObserver;
    if (typeof RO === 'function') {
      this.resizeObserver = new RO(() => {
        const nextHeight = viewport.clientHeight;
        if (nextHeight > 0 && nextHeight !== this.viewportHeight) {
          this.viewportHeight = nextHeight;
        }
        this.syncOverflowMetrics();
      });
      this.resizeObserver.observe(viewport);
    }
  }

  private disconnectViewportObserver(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.observedViewport = null;
  }

  private syncOverflowMetrics(): void {
    const viewport = this.viewportElement;
    if (!viewport) return;
    const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const atBottom = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;
    if (atBottom !== this.isAtBottom) this.isAtBottom = atBottom;
  }

  private jumpToBottomImmediate(): void {
    const count = this.filteredCount;
    const targetTop = Math.max(0, count * BASE_ROW_HEIGHT_PX - this.viewportHeight);
    this.viewportScrollTop = targetTop;
    this.isAtBottom = true;
    const viewport = this.viewportElement;
    if (!viewport) return;
    this.programmaticScroll = true;
    viewport.scrollTop = Math.max(viewport.scrollHeight, targetTop);
    this.scrollFrame.schedule(() => {
      this.programmaticScroll = false;
    });
  }

  private scheduleTailJump(): void {
    const count = this.filteredCount;
    const estimatedTop = Math.max(0, count * BASE_ROW_HEIGHT_PX - this.viewportHeight);
    if (estimatedTop !== this.viewportScrollTop) this.viewportScrollTop = estimatedTop;
    this.isAtBottom = true;
    this.scheduleTailDomScroll();
  }

  private scheduleTailDomScroll(): void {
    this.programmaticScroll = true;
    this.followTail.scheduleScrollToTail();
    this.scrollFrame.schedule(() => {
      const viewport = this.viewportElement;
      if (viewport && this.follow) {
        if (viewport.scrollTop !== this.viewportScrollTop) {
          this.viewportScrollTop = viewport.scrollTop;
        }
        this.isAtBottom = true;
      }
      this.programmaticScroll = false;
    });
  }

  private readonly onViewportUserInterrupt = (): void => {
    this.scrollingToLatest = false;
    this.programmaticScroll = false;
    this.smoothScrollWatch.cancel();
    this.followTail.cancel();
  };

  private watchSmoothScrollSettlement(viewport: HTMLElement, lastTop: number, idleFrames: number): void {
    this.smoothScrollWatch.schedule(() => {
      if (!this.scrollingToLatest) return;
      const currentTop = viewport.scrollTop;
      const distance = viewport.scrollHeight - currentTop - viewport.clientHeight;
      const atBottom = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;
      const nextIdle = Math.abs(currentTop - lastTop) < 1 ? idleFrames + 1 : 0;
      if (atBottom || nextIdle >= SMOOTH_SCROLL_IDLE_FRAMES) {
        this.scrollingToLatest = false;
        return;
      }
      this.watchSmoothScrollSettlement(viewport, currentTop, nextIdle);
    });
  }

  private readonly onViewportScroll = (event: Event): void => {
    const viewport = event.currentTarget as HTMLElement;
    const nextTop = viewport.scrollTop;
    const nextHeight = viewport.clientHeight || this.viewportHeight;
    const distance = viewport.scrollHeight - nextTop - nextHeight;
    const atBottom = !Number.isFinite(distance) || distance <= NEAR_TAIL_PX;

    if (atBottom && this.scrollingToLatest) {
      this.scrollingToLatest = false;
      this.smoothScrollWatch.cancel();
    }

    if (!this.programmaticScroll && !this.scrollingToLatest && this.follow && !atBottom) {
      this.follow = false;
      this.followPaused = true;
      this.emit('lr-follow-change', { following: false });
      this.announcements.announcePolite(this.localize('logViewerFollowPaused'));
    }

    this.isAtBottom = atBottom;
    if (nextHeight > 0 && nextHeight !== this.viewportHeight) this.viewportHeight = nextHeight;

    const nextSlice = rowWindow({
      scrollTop: nextTop,
      viewport: nextHeight,
      rowSize: BASE_ROW_HEIGHT_PX,
      count: this.filteredCount,
      overscan: VIRTUAL_OVERSCAN,
    });
    if (this.lastWindowStart !== nextSlice.start || this.lastWindowEnd !== nextSlice.endExclusive) {
      this.viewportScrollTop = nextTop;
    }
  };

  private readonly onJumpToLatestClick = (): void => {
    const wasFollowing = this.follow;
    this.follow = true;
    this.followPaused = false;
    this.isAtBottom = true;
    if (!wasFollowing) {
      this.emit('lr-follow-change', { following: true });
      this.announcements.announcePolite(this.localize('logViewerFollowResumed'));
    }
    const viewport = this.viewportElement;
    if (viewport) {
      const targetTop = Math.max(
        viewport.scrollHeight,
        this.filteredCount * BASE_ROW_HEIGHT_PX,
      );
      if (this.prefersReducedMotion || typeof viewport.scrollTo !== 'function') {
        this.jumpToBottomImmediate();
      } else {
        this.scrollingToLatest = true;
        viewport.scrollTo({ top: targetTop, behavior: 'smooth' });
        this.viewportScrollTop = Math.max(0, targetTop - this.viewportHeight);
        this.watchSmoothScrollSettlement(viewport, viewport.scrollTop, 0);
      }
      viewport.focus({ preventScroll: true });
    }
  };

  private get effectiveSearch(): string {
    return typeof this.search === 'string' ? this.search : '';
  }

  private emitFilterChange(): void {
    const count = this.filteredCount;
    const detail: LyraLogFilterChangeDetail = {
      levels: normalizeLogLevels(this.levels),
      search: this.effectiveSearch,
      regex: this.regex,
      regexError: this.matcher.regexError,
      matchCount: this.matcher.active ? count : 0,
      filteredCount: count,
    };
    this.emit('lr-filter-change', detail);
  }

  private readonly onSearchInput = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    this.search = input.value;
    const search = this.effectiveSearch;
    this.applyFilterUpdate(this.activeLevelsSet, compileLogMatcher(search, this.regex), search, this.regex, this.levels);
    this.emitFilterChange();
  };

  private readonly onSearchKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    if (event.key === 'Escape' && this.effectiveSearch.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      this.clearSearch();
    } else if (event.key === 'Enter' && this.matcher.active && this.filteredCount > 0) {
      event.preventDefault();
      this.stepSearchMatch(event.shiftKey ? -1 : 1);
    }
  };

  private readonly onSearchClear = (): void => {
    this.clearSearch();
    this.renderRoot.querySelector<HTMLInputElement>('[part="search-input"]')?.focus();
  };

  private clearSearch(): void {
    this.search = '';
    this.applyFilterUpdate(this.activeLevelsSet, compileLogMatcher('', this.regex), '', this.regex, this.levels);
    this.emitFilterChange();
  }

  private readonly onRegexToggle = (): void => {
    this.regex = !this.regex;
    const search = this.effectiveSearch;
    this.applyFilterUpdate(this.activeLevelsSet, compileLogMatcher(search, this.regex), search, this.regex, this.levels);
    this.emitFilterChange();
  };

  private stepSearchMatch(direction: 1 | -1): void {
    const total = this.filteredCount;
    const base = this.activeMatchIndex >= 0 ? this.activeMatchIndex : 0;
    const nextIndex = (base + direction + total) % total;
    this.activeMatchIndex = nextIndex;
    this.focusedIndex = nextIndex;
    this.scrollRowIntoView(nextIndex);
    this.announcements.announcePolite(
      this.localize('viewerSearchActiveMatch', undefined, {
        current: this.formatLocaleNumber(nextIndex + 1),
        total: this.formatLocaleNumber(total),
      }),
    );
  }

  private readonly onPrevMatch = (): void => {
    this.stepSearchMatch(-1);
  };

  private readonly onNextMatch = (): void => {
    this.stepSearchMatch(1);
  };

  private readonly onLevelToggle = (level: LyraLogLevel): void => {
    const nextSet = new Set(this.activeLevelsSet);
    if (nextSet.has(level)) nextSet.delete(level);
    else nextSet.add(level);
    const nextLevels = LOG_LEVELS.filter((item) => nextSet.has(item));
    this.levels = nextLevels;
    this.applyFilterUpdate(new Set(nextLevels), this.matcher, this.effectiveSearch, this.regex, this.levels);
    this.emitFilterChange();
  };

  private readonly onLevelKeyDown = (event: KeyboardEvent, index: number): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const nextIndex = resolveListMove(event, {
      count: LOG_LEVELS.length,
      current: index,
      orientation: 'horizontal',
      direction: this.effectiveDirection,
      wrap: true,
    });
    if (nextIndex === null) return;
    event.preventDefault();
    const buttons = this.renderRoot.querySelectorAll<HTMLButtonElement>('[part~="level-filter"]');
    buttons[nextIndex]?.focus();
  };

  private readonly onWrapToggle = (): void => {
    this.wrap = !this.wrap;
  };

  private readonly onFollowToggle = (): void => {
    const nextFollow = !this.follow;
    this.follow = nextFollow;
    this.followPaused = !nextFollow;
    this.emit('lr-follow-change', { following: nextFollow });
    this.announcements.announcePolite(
      this.localize(nextFollow ? 'logViewerFollowResumed' : 'logViewerFollowPaused'),
    );
    if (nextFollow) this.scheduleTailJump();
  };

  private readonly onExportClick = (): void => {
    const content = this.exportJsonl();
    const detail: LyraLogExportDetail = {
      format: 'jsonl',
      count: this.filteredCount,
      content,
    };
    const event = this.emit('lr-log-export', detail, { cancelable: true });
    if (!event.defaultPrevented && this.ownerDocument?.defaultView) {
      downloadBlob(content, 'logs.jsonl', 'application/x-ndjson', this.ownerDocument);
    }
  };

  private readonly onBaseKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const path = event.composedPath();
    const inInput = path.some((node) => node instanceof HTMLElement && node.localName === 'input');
    if (event.key === '/' && !inInput) {
      event.preventDefault();
      const input = this.renderRoot.querySelector<HTMLInputElement>('[part="search-input"]');
      if (input) {
        input.focus();
        input.select();
      }
      return;
    }
    if (event.key === 'Escape' && !inInput) {
      const focusedRecord = this.filteredAt(this.focusedIndex);
      if (focusedRecord && this.expandedKeys.has(focusedRecord.key)) {
        event.preventDefault();
        this.setRowExpanded(this.focusedIndex, false);
        return;
      }
      if (this.expandedKeys.size > 0) {
        event.preventDefault();
        this.expandedKeys.clear();
        this.revision += 1;
        this.announcements.announcePolite(this.localize('logViewerDetailCollapsed'));
        return;
      }
      if (this.effectiveSearch.length > 0) {
        event.preventDefault();
        this.clearSearch();
      }
    }
  };

  private setRowExpanded(index: number, expanded: boolean): void {
    const record = this.filteredAt(index);
    if (!record?.hasFields) return;
    if (this.expandedKeys.has(record.key) === expanded) return;
    if (expanded) this.expandedKeys.add(record.key);
    else this.expandedKeys.delete(record.key);
    this.selectedIndex = index;
    this.focusedIndex = index;
    this.revision += 1;
    this.emit('lr-log-select', { entry: record.entry, index, expanded });
    this.announcements.announcePolite(
      this.localize(expanded ? 'logViewerDetailExpanded' : 'logViewerDetailCollapsed'),
    );
  }

  private onRowActivate(index: number): void {
    const record = this.filteredAt(index);
    if (!record) return;
    this.focusedIndex = index;
    this.selectedIndex = index;
    if (record.hasFields) {
      this.setRowExpanded(index, !this.expandedKeys.has(record.key));
      return;
    }
    this.emit('lr-log-select', { entry: record.entry, index, expanded: false });
  }

  private onRowKeyDown(event: KeyboardEvent, index: number): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const count = this.filteredCount;

    const pageStep = Math.max(1, Math.floor(this.viewportHeight / BASE_ROW_HEIGHT_PX));
    let targetIndex: number | null = null;

    if (event.key === 'ArrowDown') {
      targetIndex = Math.min(count - 1, index + 1);
    } else if (event.key === 'ArrowUp') {
      targetIndex = Math.max(0, index - 1);
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = count - 1;
    } else if (event.key === 'PageDown') {
      targetIndex = Math.min(count - 1, index + pageStep);
    } else if (event.key === 'PageUp') {
      targetIndex = Math.max(0, index - pageStep);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const record = this.filteredAt(index);
      if (!record?.hasFields) return;
      const isRtl = this.effectiveDirection === 'rtl';
      const expandKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) {
        this.setRowExpanded(index, event.key === expandKey);
      }
      return;
    } else {
      return;
    }

    event.preventDefault();
    this.moveFocusToRow(targetIndex);
  }

  private readonly onListClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const copyButton = target.closest<HTMLButtonElement>('[part="copy-button"]');
    if (copyButton) {
      event.stopPropagation();
      const index = Number(copyButton.dataset['rowIndex']);
      const record = this.filteredAt(index);
      if (record) void this.copyRecord(record);
      return;
    }
    const rowButton = target.closest<HTMLButtonElement>('[part~="row"]');
    if (!rowButton) return;
    const index = Number(rowButton.dataset['rowIndex']);
    if (Number.isInteger(index)) this.onRowActivate(index);
  };

  private readonly onListFocusIn = (event: FocusEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const rowButton = target.closest<HTMLButtonElement>('[part~="row"]');
    if (!rowButton) return;
    const index = Number(rowButton.dataset['rowIndex']);
    if (Number.isInteger(index) && index >= 0 && index < this.filteredCount) {
      this.focusedIndex = index;
    }
  };

  private readonly onListKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest<HTMLElement>('[data-row-index]');
    if (!control) return;
    const index = Number(control.dataset['rowIndex']);
    if (Number.isInteger(index)) this.onRowKeyDown(event, index);
  };

  private moveFocusToRow(index: number): void {
    const target = clamp(index, 0, this.filteredCount - 1);
    this.focusedIndex = target;
    this.scrollRowIntoView(target);
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      const button = this.renderRoot.querySelector<HTMLButtonElement>(
        `[part~="row"][data-row-index="${target}"]`,
      );
      button?.focus({ preventScroll: true });
    });
  }

  private scrollRowIntoView(index: number): void {
    const viewport = this.viewportElement;
    const rowTop = index * BASE_ROW_HEIGHT_PX;
    const rowBottom = rowTop + BASE_ROW_HEIGHT_PX;
    const currentTop = viewport ? viewport.scrollTop : this.viewportScrollTop;
    const height = viewport?.clientHeight || this.viewportHeight;
    let nextTop = currentTop;
    if (rowTop < currentTop) {
      nextTop = rowTop;
    } else if (rowBottom > currentTop + height) {
      nextTop = Math.max(0, rowBottom - height);
    }
    if (nextTop !== this.viewportScrollTop) this.viewportScrollTop = nextTop;
    if (viewport && viewport.scrollTop !== nextTop) {
      this.programmaticScroll = true;
      viewport.scrollTop = nextTop;
      this.scrollFrame.schedule(() => {
        this.programmaticScroll = false;
      });
    }
  }

  private async copyRecord(record: NormalizedLogRecord): Promise<void> {
    const generation = ++this.copyGeneration;
    const owner = this.ownerDocument?.defaultView;
    const text = formatLogEntryCopyText(record, this.effectiveLocale);
    const outcome = await writeClipboardText(owner, text);
    if (!this.isConnected || generation !== this.copyGeneration) return;
    this.copyFeedback.show(record.key, outcome.ok);
    this.announcements.announcePolite(
      outcome.ok ? this.localize('copiedToClipboard') : this.localize('copyFailed'),
    );
    const detail: LyraLogCopyDetail = outcome.ok
      ? { ok: true, entry: record.entry, text }
      : { ok: false, entry: record.entry, text, reason: outcome.reason };
    this.emit('lr-log-copy', detail);
  }

  private readonly localizeLogKey = (
    key: LogViewerStringKey,
    values?: Record<string, string | number>,
  ): string => this.localize(key, undefined, values);

  private readonly formatNumber = (value: number): string => this.formatLocaleNumber(value);

  private formatMatchSummary(matchCount: number): string {
    if (matchCount === 0) return this.localize('viewerSearchNoMatches');
    return this.localize('viewerSearchActiveMatch', undefined, {
      current: this.formatLocaleNumber(Math.max(0, this.activeMatchIndex) + 1),
      total: this.formatLocaleNumber(matchCount),
    });
  }

  override render(): TemplateResult {
    // Reference revision so incremental append/expand updates always re-render cleanly.
    void this.revision;
    const totalFiltered = this.filteredCount;
    const regionLabel = resolveAccessibleName(
      this,
      typeof this.label === 'string' ? this.label : undefined,
      this.localize('logViewerLabel'),
    );
    const showLimit = this.totalDroppedCount > 0;
    const limitText = showLimit
      ? this.localize('logViewerLimit', undefined, {
          shown: this.formatLocaleNumber(this.retainedCount),
          total: this.formatLocaleNumber(this.retainedCount + this.totalDroppedCount),
        })
      : '';
    const emptyText =
      typeof this.emptyLabel === 'string' && this.emptyLabel.trim().length > 0
        ? this.emptyLabel
        : this.retainedCount > 0
          ? this.localize('logViewerNoMatches')
          : this.localize('logViewerEmpty');
    const showJump = !this.follow && totalFiltered > 0 && (this.followPaused || !this.isAtBottom);

    const slice = rowWindow({
      scrollTop: this.viewportScrollTop,
      viewport: this.viewportHeight,
      rowSize: BASE_ROW_HEIGHT_PX,
      count: totalFiltered,
      overscan: VIRTUAL_OVERSCAN,
      pinned: totalFiltered > 0 ? this.focusedIndex : undefined,
    });
    this.lastWindowStart = slice.start;
    this.lastWindowEnd = slice.endExclusive;
    const pinnedBefore = slice.pinned !== undefined && slice.pinned < slice.start ? slice.pinned : undefined;
    const pinnedAfter =
      slice.pinned !== undefined && slice.pinned >= slice.endExclusive ? slice.pinned : undefined;
    const topSpacerPx = Math.max(0, (slice.start - (pinnedBefore !== undefined ? 1 : 0)) * BASE_ROW_HEIGHT_PX);
    const bottomSpacerPx = Math.max(
      0,
      (totalFiltered - slice.endExclusive - (pinnedAfter !== undefined ? 1 : 0)) * BASE_ROW_HEIGHT_PX,
    );

    const locale = this.effectiveLocale;
    const timestampFormatter = this.showTimestamps && totalFiltered > 0 ? getLogTimestampFormatter(locale) : undefined;
    const levelLabels: Partial<Record<LyraLogLevel, string>> = {};
    let defaultCopyLabel: string | undefined;
    const renderRowAt = (index: number): TemplateResult => {
      const record = this.filteredRecords[this.filteredHead + index]!;
      const feedback = this.copyFeedback.for(record.key);
      const copyState = feedback ? (feedback.ok ? 'success' : 'error') : null;
      const copyLabel =
        copyState === 'success'
          ? this.localize('copied')
          : copyState === 'error'
            ? this.localize('copyFailed')
            : (defaultCopyLabel ??= this.localize('logViewerCopyEntry'));
      const levelLabel = (levelLabels[record.level] ??= localizedLevelLabel(record.level, this.localizeLogKey));
      return renderLogRow({
        record,
        index,
        isFocused: index === this.focusedIndex,
        isSelected: index === this.selectedIndex,
        isExpanded: this.expandedKeys.has(record.key),
        isMatch: this.matcher.active,
        isActiveMatch: this.matcher.active && index === this.activeMatchIndex,
        showTimestamps: this.showTimestamps,
        showSources: this.showSources,
        matcher: this.matcher,
        locale,
        timestampFormatter,
        levelLabel,
        copyState,
        copyLabel,
        detailId: `detail-${record.key}`,
        localize: this.localizeLogKey,
      });
    };

    const windowLength = slice.endExclusive - slice.start;
    const windowIndices = new Array<number>(windowLength);
    for (let offset = 0; offset < windowLength; offset += 1) {
      windowIndices[offset] = slice.start + offset;
    }
    const windowRows = repeat(windowIndices, (index) => this.filteredRecords[this.filteredHead + index]!.key, renderRowAt);

    const searchText = this.effectiveSearch;
    const matchCount = this.matcher.active ? totalFiltered : 0;
    const matchSummary = searchText.length > 0 ? this.formatMatchSummary(matchCount) : '';

    return html`
      <div part="base" role="region" aria-label=${regionLabel ?? ''} @keydown=${this.onBaseKeyDown}>
        ${renderLogToolbar({
          search: searchText,
          regex: this.regex,
          regexError: this.matcher.regexError,
          wrap: this.wrap,
          follow: this.follow,
          activeLevels: this.activeLevelsSet,
          levelCounts: this.levelCounts,
          matchCount,
          matchSummary,
          searchLabel: this.localize('search'),
          clearLabel: this.localize('clear'),
          filteredCount: totalFiltered,
          localize: this.localizeLogKey,
          formatNumber: this.formatNumber,
          onSearchInput: this.onSearchInput,
          onSearchKeyDown: this.onSearchKeyDown,
          onSearchClear: this.onSearchClear,
          onRegexToggle: this.onRegexToggle,
          onPrevMatch: this.onPrevMatch,
          onNextMatch: this.onNextMatch,
          onLevelToggle: this.onLevelToggle,
          onLevelKeyDown: this.onLevelKeyDown,
          onWrapToggle: this.onWrapToggle,
          onFollowToggle: this.onFollowToggle,
          onExportClick: this.onExportClick,
        })}
        ${this.matcher.regexError ? renderRegexWarning(this.localize('logViewerRegexInvalid')) : nothing}
        ${showLimit ? html`<p part="limit">${limitText}</p>` : nothing}
        <div part="viewport-wrap">
          <div
            part="viewport"
            tabindex="-1"
            @scroll=${this.onViewportScroll}
            @wheel=${this.onViewportUserInterrupt}
            @pointerdown=${this.onViewportUserInterrupt}
            @touchstart=${this.onViewportUserInterrupt}
          >
            ${totalFiltered === 0
              ? html`<div part="empty"><slot name="empty">${emptyText}</slot></div>`
              : html`
                  <div
                    part="list"
                    role="list"
                    aria-label=${this.localize('logViewerEntries')}
                    @click=${this.onListClick}
                    @focusin=${this.onListFocusIn}
                    @keydown=${this.onListKeyDown}
                  >
                    ${pinnedBefore !== undefined ? renderRowAt(pinnedBefore) : nothing}
                    ${topSpacerPx > 0
                      ? html`<div class="spacer" aria-hidden="true" style=${styleMap({ blockSize: `${topSpacerPx}px` })}></div>`
                      : nothing}
                    ${windowRows}
                    ${bottomSpacerPx > 0
                      ? html`<div class="spacer" aria-hidden="true" style=${styleMap({ blockSize: `${bottomSpacerPx}px` })}></div>`
                      : nothing}
                    ${pinnedAfter !== undefined ? renderRowAt(pinnedAfter) : nothing}
                  </div>
                `}
          </div>
          ${showJump
            ? html`
                <button
                  part="jump-to-latest"
                  type="button"
                  @click=${this.onJumpToLatestClick}
                >${this.localize('jumpToLatest')}</button>
              `
            : nothing}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-log-viewer': LyraLogViewer;
  }
}
