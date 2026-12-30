import { captureFocusContinuity } from '../../../internal/active-element.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SettledAnnouncements } from '../../../internal/settled-announcement.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { writeClipboardText } from '../../../internal/clipboard.js';
import {
  collectionSupport,
  snapshotPublicCollection,
  warnRejectedEntries,
  type CollectionTruncation,
} from '../../../internal/collection-snapshot.js';
import {
  blankNumberConverter,
  literalSetConverter,
  trueDefaultBooleanConverter,
  declaredDefaultConverter,
  optionalStringConverter,
} from '../../../internal/converters.js';
import { downloadBlob } from '../../../internal/download.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { clamp, finiteInteger } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { KeyedCopyFeedback } from '../../../internal/record-copy-feedback.js';
import { safeNodeType } from '../../../internal/safe-dom-read.js';
import { renderWindowedRows } from '../../../internal/keyed-window.js';
import {
  DEFAULT_MAX_ENTRIES,
  DEFAULT_MAX_FIELD_DEPTH,
  DEFAULT_MAX_FIELD_LENGTH,
  DEFAULT_MAX_FIELD_ROWS,
  LOG_LEVELS,
  MAX_FIELD_LENGTH,
  MAX_FIELD_ROWS,
  MAX_REGEX_PASS_MS,
  MAX_RETAINED_ENTRIES,
  SNAPSHOT_DEPTH_LIMIT,
  SNAPSHOT_NODE_CEILING,
  compileLogMatcher,
  createLevelCounts,
  exportRecordsToJsonl,
  formatLogEntryCopyText,
  getLogTimestampFormatter,
  literalFallbackMatcher,
  matchesLogRecord,
  normalizeLogEntry,
  normalizeLogLevels,
  type CompiledLogMatcher,
  type LogViewerStringKey,
  type LyraLogCopyDetail,
  type LyraLogCopyErrorDetail,
  type LyraLogEntry,
  type LyraLogExportDetail,
  type LyraLogFilterChangeDetail,
  type LyraLogLevel,
  type LyraLogTimestampFormat,
  type LyraLogViewerEventMap,
  type NormalizedLogRecord,
} from './log-viewer-model.js';
import {
  localizedLevelLabel,
  renderLogRow,
  renderLogToolbar,
  renderRegexWarning,
} from './log-viewer-render.js';
import { isSameEntry } from './log-viewer-geometry.js';
import { LogScrollController } from './log-viewer-scroll.js';
import { styles } from './log-viewer.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_logViewerCircular, LYRA_DEFAULT_logViewerCopyEntry, LYRA_DEFAULT_logViewerDetailCollapsed, LYRA_DEFAULT_logViewerDetailExpanded, LYRA_DEFAULT_logViewerEmpty, LYRA_DEFAULT_logViewerEntries, LYRA_DEFAULT_logViewerEntryDetails, LYRA_DEFAULT_logViewerExport, LYRA_DEFAULT_logViewerFieldKey, LYRA_DEFAULT_logViewerFieldValue, LYRA_DEFAULT_logViewerFollow, LYRA_DEFAULT_logViewerFollowPaused, LYRA_DEFAULT_logViewerFollowResumed, LYRA_DEFAULT_logViewerLabel, LYRA_DEFAULT_logViewerLevelDebug, LYRA_DEFAULT_logViewerLevelError, LYRA_DEFAULT_logViewerLevelFatal, LYRA_DEFAULT_logViewerLevelFilters, LYRA_DEFAULT_logViewerLevelInfo, LYRA_DEFAULT_logViewerLevelTrace, LYRA_DEFAULT_logViewerLevelWarn, LYRA_DEFAULT_logViewerLimit, LYRA_DEFAULT_logViewerNextMatch, LYRA_DEFAULT_logViewerNoMatches, LYRA_DEFAULT_logViewerPreviousMatch, LYRA_DEFAULT_logViewerRegex, LYRA_DEFAULT_logViewerRegexInvalid, LYRA_DEFAULT_logViewerSearchPlaceholder, LYRA_DEFAULT_logViewerToolbar, LYRA_DEFAULT_logViewerValueTruncated, LYRA_DEFAULT_logViewerWrap } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_copied, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_jumpToLatest, LYRA_DEFAULT_logViewerFieldsTruncated, LYRA_DEFAULT_search, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const TIMESTAMP_FORMAT = literalSetConverter<LyraLogTimestampFormat>(['time', 'datetime'], 'time');
/** Pointer travel in CSS pixels from which a press on a row selects text instead of activating it. */
const TEXT_SELECTION_TRAVEL_PX = 4;

export type {
  LyraLogCopyDetail,
  LyraLogCopyErrorDetail,
  LyraLogEntry,
  LyraLogExportDetail,
  LyraLogFilterChangeDetail,
  LyraLogFollowChangeDetail,
  LyraLogLevel,
  LyraLogSelectDetail,
  LyraLogTimestampFormat,
  LyraLogViewerEventMap,
} from './log-viewer-model.js';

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
 * @event lr-filter-change - `detail: { levels, query, regex, regexError, matchCount, filteredCount }` —
 *   fired when user search, regex mode, or level filters change. `search` is a deprecated copy of `query`.
 * @event lr-copy - `detail: { ok: true, text, entry }` — a log entry reached the clipboard.
 * @event lr-copy-error - `detail: { ok: false, text, reason, error, entry }` — copying an entry failed.
 * @event lr-export-request - `detail: { format: 'jsonl', count, content }` — cancelable; fired when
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
 * @csspart row-header - Horizontal wrapper holding the row and its copy button.
 * @csspart row - One log row: focusable, selectable text; a click on it selects it and toggles its details.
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
 * @csspart expand-button - Disclosure button showing or hiding the details of a row that has `fields`.
 * @csspart expand-icon - Chevron wrapper inside `expand-button`.
 * @csspart timestamp - Formatted timestamp, a `<time>` with the exact moment in `datetime`.
 * @csspart level - Severity badge inside a log row.
 * @csspart level-trace - Alias on a `trace` severity badge.
 * @csspart level-debug - Alias on a `debug` severity badge.
 * @csspart level-info - Alias on an `info` severity badge.
 * @csspart level-warn - Alias on a `warn` severity badge.
 * @csspart level-error - Alias on an `error` severity badge.
 * @csspart level-fatal - Alias on a `fatal` severity badge.
 * @csspart source - Source label inside a log row.
 * @csspart note - Short remark of an entry, shown in its row before the message.
 * @csspart message - Log message text inside a log row.
 * @csspart match - Highlighted `<mark>` span for a search match.
 * @csspart match-active - Alias on the first `<mark>` of the active search match row.
 * @csspart copy-button - Per-row copy-to-clipboard icon button.
 * @csspart detail - Expanded inline structured field inspector region.
 * @csspart fields-table - Structured key/value `<table>` inside `detail`.
 * @csspart field-row - One key/value row inside `fields-table`.
 * @csspart field-key - Field name header cell inside `fields-table`.
 * @csspart field-value - Field value cell inside `fields-table`.
 * @csspart field-value-truncated - Notice inside `field-value` when a string was cut at `max-field-length`.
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
 * @since 38.3.0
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
    logViewerValueTruncated: LYRA_DEFAULT_logViewerValueTruncated,
    logViewerWrap: LYRA_DEFAULT_logViewerWrap,
    search: LYRA_DEFAULT_search,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    repairControlFocusOnUpdate(this, (control) => [
      control.hasAttribute('data-row-index') ? null : this.renderRoot.querySelector<HTMLElement>('[part="search-input"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="viewport"]'),
    ], { nearest: true });
  }

  static {
    installServerControlSupport();
  }

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['levels']);
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-log-select',
    'lr-filter-change',
    'lr-copy',
    'lr-copy-error',
  ]);
  /** The clipboard error is a platform object, which the detail snapshot cannot copy. */
  protected static override readonly identityEventDetailProperties = Object.freeze({ 'lr-copy-error': Object.freeze(['error']) });

  static override styles = [LyraElement.styles, srOnly, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    search: 'query',
    showTimestamps: ['withoutTimestamps', (value) => !value, (value) => !value],
    showSources: ['withoutSources', (value) => !value, (value) => !value],
  };

  /** Active severity level filter; an empty array displays all levels. */
  @property({ attribute: false }) levels: readonly LyraLogLevel[] = [];

  /** Filter query applied as substring match or safe regular expression when `regex` is set. */
  @property({ converter: declaredDefaultConverter('') }) query = '';

  /** Former name of `query`. @deprecated Use `query`. */
  @property({ converter: declaredDefaultConverter('') }) search = '';

  /** Enables regular-expression matching for `query`; unsafe or invalid patterns fail closed to literal matching.
   *  A pattern may hold one open-ended quantifier (`+`, `*`, `{n,}`); bound the others, as in `\w{1,40}`.
   *  A pattern that can split the same text in too many ways, such as `.*\w{1,40}`, is refused too. */
  @property({ type: Boolean, reflect: true }) regex = false;

  /** Enables live-tail auto-scroll; pauses automatically when the user scrolls away from the latest entry. */
  @property({ type: Boolean, reflect: true }) follow = false;

  /** Wraps long log messages across multiple lines instead of horizontal scrolling. */
  @property({ type: Boolean, reflect: true }) wrap = false;

  /** Leaves out the formatted entry timestamps. */
  @property({ type: Boolean, attribute: 'without-timestamps' }) withoutTimestamps = false;

  /** Leaves out the entry source names. */
  @property({ type: Boolean, attribute: 'without-sources' }) withoutSources = false;

  /**
   * Displays formatted entry timestamps.
   * @deprecated Use `without-timestamps` (`withoutTimestamps`), which has the opposite meaning.
   */
  @property({ type: Boolean, attribute: 'show-timestamps', converter: trueDefaultBooleanConverter })
  showTimestamps = true;

  /** What a timestamp shows: the time of day (`time`) or the date as well (`datetime`). */
  @property({ attribute: 'timestamp-format', converter: TIMESTAMP_FORMAT })
  timestampFormat: LyraLogTimestampFormat = 'time';

  /**
   * Displays entry source names when present.
   * @deprecated Use `without-sources` (`withoutSources`), which has the opposite meaning.
   */
  @property({ type: Boolean, attribute: 'show-sources', converter: trueDefaultBooleanConverter })
  showSources = true;

  /** Maximum number of newest entries retained in memory (clamped to `1..10,000`). */
  @property({ converter: blankNumberConverter(10_000), attribute: 'max-entries' })
  maxEntries = 10_000;

  /** Characters of one string value shown in the details (clamped to `1..100,000`). A longer value is
   *  cut and marked with the shown and the total length; copying and exporting keep it whole. */
  @property({ converter: blankNumberConverter(2000), attribute: 'max-field-length' })
  maxFieldLength = 2000;

  /** Levels of nested values shown in the details below the first (clamped to `0..12`). A deeper value is
   *  shown as `{…}` or `[…]`. */
  @property({ converter: blankNumberConverter(6), attribute: 'max-field-depth' })
  maxFieldDepth = 6;

  /** Rows shown in the details of one entry (clamped to `1..5,000`). */
  @property({ converter: blankNumberConverter(200), attribute: 'max-field-rows' })
  maxFieldRows = 200;

  /** Leaves out the export control. `exportJsonl()` stays available to the application. */
  @property({ type: Boolean, attribute: 'without-export' }) withoutExport = false;

  /** Leaves out the copy button of every entry. Selecting text in the browser stays possible. */
  @property({ type: Boolean, attribute: 'without-copy', reflect: true }) withoutCopy = false;

  /** Leaves out the whole toolbar: search, level filters, wrap, follow and export. The matching
   *  properties keep working, and Escape no longer clears a `query` set by the application. */
  @property({ type: Boolean, attribute: 'without-toolbar', reflect: true }) withoutToolbar = false;

  /** Accessible label for the outer log-viewer region; host `aria-label` takes precedence. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Custom empty-state text shown when no log entries are visible. */
  @property({ attribute: 'empty-label', converter: optionalStringConverter }) emptyLabel?: string;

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
  private totalDroppedCount = 0;
  private entriesReadbackCache?: readonly LyraLogEntry[];
  private lastEntriesSource?: WeakRef<object>;
  private readonly expandedKeys = new Set<string>();
  private copyGeneration = 0;
  private pressedAt?: { readonly x: number; readonly y: number };
  /** Row state before the last pointer click, for the second click of a double-click. */
  private beforeClick?: { readonly index: number; readonly key: string; readonly selectedIndex: number; readonly expanded: boolean };

  @state() private followPaused = false;
  @state() private focusedIndex = 0;
  /** The row that a key press asked to focus, until the next update has rendered it. */
  private requestedRow?: { readonly index: number; readonly mayFocus: () => boolean };
  @state() private selectedIndex = -1;
  @state() private activeMatchIndex = -1;
  @state() private revision = 0;

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly settled = new SettledAnnouncements((message) => this.announcements.announcePolite(message));
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
  );
  private readonly copyFeedback = new KeyedCopyFeedback(this);
  private readonly scroller = new LogScrollController(this, {
    viewport: () => this.viewportElement,
    following: () => this.follow,
    prefersReducedMotion: () => prefersReducedMotion(this),
    isExpanded: (record) => this.expandedKeys.has(record.key),
    onLeaveTail: () => {
      this.follow = false;
      this.followPaused = true;
      this.reportFollow(false);
    },
  });

  /** Log entries retained by the viewer. Assigning snapshots and freezes entries bounded by `maxEntries`. */
  @property({ attribute: false, noAccessor: true })
  get entries(): readonly LyraLogEntry[] {
    const count = this.admittedCount;
    if (this.entriesReadbackCache?.length !== count) {
      const out = new Array<LyraLogEntry>(count);
      const start = this.records.length - count;
      for (let index = 0; index < count; index += 1) {
        out[index] = this.records[start + index]!.entry;
      }
      this.entriesReadbackCache = Object.freeze(out);
    }
    return this.entriesReadbackCache;
  }

  set entries(value: readonly LyraLogEntry[]) {
    if (this.entriesReadbackCache && Object.is(value, this.entriesReadbackCache) && value.length === this.admittedCount) return;
    if (
      this.lastEntriesSource &&
      typeof value === 'object' &&
      value !== null &&
      Object.is(value, this.lastEntriesSource.deref())
    ) {
      return;
    }
    const previous = this.entriesReadbackCache;
    this.lastEntriesSource =
      typeof value === 'object' && value !== null ? new WeakRef(value as object) : undefined;
    const cap = this.effectiveMaxEntries;
    let truncation: CollectionTruncation | undefined;
    const snapshot = snapshotPublicCollection(value, this.ownerDocument?.defaultView, {
      retain: 'newest',
      ceilings: { entries: MAX_RETAINED_ENTRIES, nodes: SNAPSHOT_NODE_CEILING },
      limits: { entries: cap, depth: SNAPSHOT_DEPTH_LIMIT },
      onReject: (report) => warnRejectedEntries(this, 'entries', report),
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
        if (normalized.level) nextCounts[normalized.level] += 1;
      }
    }
    const anchor = this.scroller.geometry.carryHeights(
      this.records,
      this.recordHead,
      nextRecords,
      this.scroller.capture(),
      (record) => this.expandedKeys.has(record.key),
    );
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
    this.scroller.markLayoutDirty();
    this.revision += 1;
    this.requestUpdate('entries', previous);
    if (!this.follow || !this.scroller.pinIncoming()) this.scroller.restore(anchor);
  }

  private get effectiveMaxEntries(): number {
    return finiteInteger(this.maxEntries, DEFAULT_MAX_ENTRIES, 1, MAX_RETAINED_ENTRIES);
  }

  private get retainedCount(): number {
    return this.records.length - this.recordHead;
  }

  /** How many entries `maxEntries` admits, also when it was lowered since the last update. */
  private get admittedCount(): number {
    return Math.min(this.retainedCount, this.effectiveMaxEntries);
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
      if (typeof Node !== 'undefined') {
        isNode = safeNodeType(first) !== undefined;
      } else {
        const OwnerNode = this.ownerDocument?.defaultView?.Node;
        isNode = typeof OwnerNode === 'function' && first instanceof OwnerNode;
      }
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
      onReject: (report) => warnRejectedEntries(this, 'entries', report),
      onTruncate: (report) => {
        truncation = report;
      },
    });
    if (!Array.isArray(snapshot)) return;

    const added: NormalizedLogRecord[] = [];
    for (let index = 0; index < snapshot.length; index += 1) {
      const normalized = normalizeLogEntry(snapshot[index], this.nextSequence++);
      if (normalized) added.push(normalized);
    }
    const prevDropped = this.totalDroppedCount;
    // Rejected rows leave holes. A shorter snapshot means the scan itself was cut.
    if (truncation && (added.length > 0 || snapshot.length < truncation.source)) {
      this.totalDroppedCount += Math.max(0, truncation.source - truncation.retained);
    }
    if (added.length === 0) {
      if (this.totalDroppedCount !== prevDropped) {
        this.lastEntriesSource = undefined;
        this.scroller.markLayoutDirty();
        this.revision += 1;
      }
      return;
    }

    this.lastEntriesSource = undefined;
    this.entriesReadbackCache = undefined;
    const retainedBefore = this.retainedCount;
    const prevLevelCounts = this.withoutToolbar ? undefined : { ...this.levelCounts };

    let appendedMatches = 0;
    const deadline = this.regexDeadline();
    let overrun = false;
    for (let index = 0; index < added.length; index += 1) {
      const record = added[index]!;
      this.records.push(record);
      if (record.level) this.levelCounts[record.level] += 1;
      if (!overrun && matchesLogRecord(record, this.activeLevelsSet, this.matcher)) {
        this.filteredRecords.push(record);
        appendedMatches += 1;
      }
      overrun ||= deadline !== Infinity && performance.now() > deadline;
    }

    const excess = this.retainedCount - cap;
    const willEvictFiltered =
      excess > 0 &&
      this.filteredHead < this.filteredRecords.length &&
      this.filteredRecords[this.filteredHead]!.sequence < this.records[this.recordHead + excess]!.sequence;
    const anchor = willEvictFiltered && !this.follow ? this.scroller.capture() : undefined;

    const evicted = this.enforceRetentionCap(cap);
    this.dataVersion += 1;
    this.syncedFilterDataVersion = this.dataVersion;
    let evictedFiltered = 0;
    if (evicted > 0) {
      this.totalDroppedCount += evicted;
      evictedFiltered = this.evictFilteredRecords();
    }
    if (overrun) {
      this.matcher = literalFallbackMatcher(this.matcher.query);
      this.rebuildFilterState();
      this.revision += 1;
      if (this.follow) this.scroller.pinIncoming();
      return;
    }

    const rowsChanged = appendedMatches > 0 || evictedFiltered > 0;
    if (!rowsChanged) {
      const limitChanged =
        this.totalDroppedCount !== prevDropped ||
        (this.totalDroppedCount > 0 && this.retainedCount !== retainedBefore);
      const emptyStateChanged = this.filteredCount === 0 && retainedBefore === 0 && this.retainedCount > 0;
      const toolbarChanged =
        prevLevelCounts !== undefined &&
        LOG_LEVELS.some((level) => this.levelCounts[level] !== prevLevelCounts[level]);
      if (limitChanged || emptyStateChanged || toolbarChanged) {
        const limitBannerMounted = prevDropped === 0 && this.totalDroppedCount > 0;
        if (this.hasUpdated && !limitBannerMounted) {
          this.scroller.markNonRowUpdate();
        } else {
          this.scroller.markLayoutDirty();
        }
        this.revision += 1;
      }
      return;
    }

    this.syncRows();
    if (appendedMatches > 0 && this.matcher.active && this.activeMatchIndex < 0 && this.filteredCount > 0) {
      this.activeMatchIndex = 0;
    }

    this.clampRowPointers();
    this.scroller.markLayoutDirty();
    this.revision += 1;
    if (this.follow) this.scroller.pinIncoming();
    else if (anchor) this.scroller.restore(anchor);
  }

  /** Clears all retained entries and resets selection, expansion, and scroll position. */
  clear(): void {
    this.copyGeneration += 1;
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
    this.followPaused = false;
    this.syncRows();
    this.scroller.reset();
    this.revision += 1;
  }

  /** Scrolls immediately to the newest visible entry and enables `follow`. */
  scrollToLatest(): void {
    this.follow = true;
    this.followPaused = false;
    this.scroller.pinToTail();
  }

  /** Serializes the currently filtered log entries into newline-delimited JSON (JSONL). */
  exportJsonl(): string {
    const [records, head] = this.recordsForExport();
    return exportRecordsToJsonl(records, head);
  }

  private recordsForExport(): readonly [readonly NormalizedLogRecord[], number] {
    // Read pending cap and filter changes without updating the rendered rows.
    const count = this.admittedCount;
    if (this.retainedCount === count && !this.filterChanged) return [this.filteredRecords, this.filteredHead];
    const [records] = this.selectRecords(
      new Set(normalizeLogLevels(this.levels)), this.nextMatcher(), this.records.length - count,
    );
    return [records, 0];
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.requestedRow = undefined;
    this.copyGeneration += 1;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
    this.scroller.hostDisconnected();
    this.scroller.hostConnected();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.size > 1 || !changed.has('revision')) {
      this.scroller.markLayoutDirty();
    }
    const capChanged = changed.has('maxEntries');
    const contentChanged = ['withoutTimestamps', 'withoutSources', 'timestampFormat'].some((name) => changed.has(name));
    if (this.hasUpdated && (changed.has('wrap') || (this.wrap && contentChanged))) {
      // Every row can change height, mounted or not.
      const anchor = this.scroller.capture();
      this.scroller.geometry.forgetAll();
      this.scroller.restore(anchor);
    }

    let evicted = 0;
    const capAnchor = capChanged ? this.scroller.capture() : undefined;
    if (capChanged) {
      evicted = this.enforceRetentionCap(this.effectiveMaxEntries);
      if (evicted > 0) {
        this.totalDroppedCount += evicted;
        this.dataVersion += 1;
        this.entriesReadbackCache = undefined;
      }
    }
    if (this.filterChanged) {
      this.applyFilter();
    } else if (evicted > 0) {
      this.evictFilteredRecords();
      this.syncRows();
      this.syncedFilterDataVersion = this.dataVersion;
      this.clampRowPointers();
      this.scroller.restore(capAnchor);
    }
    if (changed.has('follow')) {
      if (this.follow) {
        this.followPaused = false;
        if (!this.scroller.smooth) this.scroller.pinToTail();
      } else {
        this.scroller.release();
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.focusRequestedRow();
    const warningMessage = this.matcher.regexError ? this.localize('logViewerRegexInvalid') : '';
    this.announcements.transition(
      'regex-warning',
      warningMessage ? 'invalid' : 'valid',
      warningMessage,
      'polite',
      true,
    );
  }

  private enforceRetentionCap(cap: number): number {
    const excess = this.retainedCount - cap;
    if (excess <= 0) return 0;
    for (let index = 0; index < excess; index += 1) {
      const dropped = this.records[this.recordHead + index]!;
      if (dropped.level) this.levelCounts[dropped.level] = Math.max(0, this.levelCounts[dropped.level] - 1);
      this.expandedKeys.delete(dropped.key);
    }
    this.recordHead += excess;
    if (this.recordHead > 256 && this.recordHead * 2 >= this.records.length) {
      this.records = this.records.slice(this.recordHead);
      this.recordHead = 0;
    }
    return excess;
  }

  /** Drops the evicted front of the filtered rows; focus, selection and match stay on their entries. */
  private evictFilteredRecords(): number {
    let evicted = 0;
    const minSequence = this.records[this.recordHead]!.sequence;
    while (
      this.filteredHead < this.filteredRecords.length &&
      this.filteredRecords[this.filteredHead]!.sequence < minSequence
    ) {
      this.filteredHead += 1;
      evicted += 1;
    }
    this.focusedIndex = Math.max(0, this.focusedIndex - evicted);
    this.selectedIndex = Math.max(-1, this.selectedIndex - evicted);
    if (this.activeMatchIndex >= 0) this.activeMatchIndex = Math.max(0, this.activeMatchIndex - evicted);
    if (this.filteredHead >= this.filteredRecords.length) {
      this.filteredRecords = [];
      this.filteredHead = 0;
    } else if (this.filteredHead > 256 && this.filteredHead * 2 >= this.filteredRecords.length) {
      this.filteredRecords = this.filteredRecords.slice(this.filteredHead);
      this.filteredHead = 0;
    }
    return evicted;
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

  private get filterChanged(): boolean {
    return this.levels !== this.syncedLevelsRef || this.effectiveSearch !== this.syncedSearch || this.regex !== this.syncedRegex;
  }

  private nextMatcher(): CompiledLogMatcher {
    // An unchanged search keeps its matcher: a slow expression that gave way to plain text stays that way.
    return this.effectiveSearch === this.syncedSearch && this.regex === this.syncedRegex
      ? this.matcher
      : compileLogMatcher(this.effectiveSearch, this.regex);
  }

  /** Filters by the current `query`, `regex` and `levels`, also those written since the last update. */
  private applyFilter(): void {
    const { effectiveSearch: search, regex, levels } = this;
    const nextLevels = new Set(normalizeLogLevels(levels));
    const nextMatcher = this.nextMatcher();
    const canNarrow = this.isFilterNarrowing(this.activeLevelsSet, nextLevels, this.matcher, nextMatcher);
    this.activeLevelsSet = nextLevels;
    this.matcher = nextMatcher;
    this.syncedSearch = search;
    this.syncedRegex = regex;
    this.syncedLevelsRef = levels;
    this.rebuildFilterState(canNarrow);
  }

  /** When a pass with a regular expression stops the page for too long and gives way to plain text. */
  private regexDeadline(matcher = this.matcher): number {
    return matcher.testPattern ? performance.now() + MAX_REGEX_PASS_MS : Infinity;
  }

  /** The records that pass the filter, and the matcher that chose them. */
  private selectRecords(
    levels: ReadonlySet<LyraLogLevel>,
    matcher: CompiledLogMatcher,
    head = this.recordHead,
    narrowed = false,
  ): [NormalizedLogRecord[], CompiledLogMatcher] {
    if (levels.size === 0 && !matcher.active) return [this.records.slice(head), matcher];
    const source = narrowed ? this.filteredRecords : this.records;
    const next: NormalizedLogRecord[] = [];
    const deadline = this.regexDeadline(matcher);
    for (let index = narrowed ? this.filteredHead : head; index < source.length; index += 1) {
      const record = source[index]!;
      if (matchesLogRecord(record, levels, matcher)) next.push(record);
      if (deadline !== Infinity && performance.now() > deadline) {
        return this.selectRecords(levels, literalFallbackMatcher(matcher.query), head);
      }
    }
    return [next, matcher];
  }

  private syncRows(): void {
    this.scroller.markLayoutDirty();
    this.scroller.geometry.sync(this.filteredRecords, this.filteredHead);
  }

  private rebuildFilterState(fromCurrentFiltered = false): void {
    const selected = this.filteredAt(this.selectedIndex);
    const focused = this.filteredAt(this.focusedIndex);
    [this.filteredRecords, this.matcher] =
      this.selectRecords(this.activeLevelsSet, this.matcher, this.recordHead, fromCurrentFiltered);
    this.filteredHead = 0;
    // The selection stays on its entry, and ends when the filter hides that entry.
    this.selectedIndex = selected ? this.filteredRecords.indexOf(selected) : -1;
    // The tab stop stays on its entry too, also while that is outside the rendered rows.
    const focusedIndex = focused ? this.filteredRecords.indexOf(focused) : -1;
    if (focusedIndex >= 0) this.focusedIndex = focusedIndex;
    this.syncRows();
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
  }

  private readonly onJumpToLatestClick = (): void => {
    const wasFollowing = this.follow;
    this.follow = true;
    this.followPaused = false;
    if (!wasFollowing) this.reportFollow(true);
    this.scroller.scrollToTail();
    this.viewportElement?.focus({ preventScroll: true });
  };

  private get effectiveSearch(): string {
    return typeof this.query === 'string' ? this.query : '';
  }

  private emitFilterChange(): void {
    const count = this.filteredCount;
    const detail: LyraLogFilterChangeDetail = {
      levels: normalizeLogLevels(this.levels),
      query: this.effectiveSearch,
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
    this.query = input.value;
    this.applyFilter();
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
    this.query = '';
    this.applyFilter();
    this.emitFilterChange();
  }

  private readonly onRegexToggle = (): void => {
    this.regex = !this.regex;
    this.applyFilter();
    this.emitFilterChange();
  };

  private stepSearchMatch(direction: 1 | -1): void {
    const total = this.filteredCount;
    const base = Math.max(0, this.activeMatchIndex);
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
    const nextSet = new Set(normalizeLogLevels(this.levels));
    if (nextSet.has(level)) nextSet.delete(level);
    else nextSet.add(level);
    this.levels = LOG_LEVELS.filter((item) => nextSet.has(item));
    this.applyFilter();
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

  private reportFollow(following: boolean): void {
    this.settled.after(
      'follow',
      () => this.emit('lr-follow-change', { following }),
      () => this.follow === following
        ? this.localize(following ? 'logViewerFollowResumed' : 'logViewerFollowPaused')
        : undefined,
    );
  }

  private readonly onFollowToggle = (): void => {
    const nextFollow = !this.follow;
    this.follow = nextFollow;
    this.followPaused = !nextFollow;
    this.reportFollow(nextFollow);
  };

  private readonly onExportClick = (): void => {
    if (this.withoutExport) return;
    const [records, head] = this.recordsForExport();
    const content = exportRecordsToJsonl(records, head);
    const detail: LyraLogExportDetail = {
      format: 'jsonl',
      count: records.length - head,
      content,
    };
    const event = this.emit('lr-export-request', detail, { cancelable: true });
    if (!event.defaultPrevented && this.ownerDocument?.defaultView) {
      downloadBlob(content, 'logs.jsonl', 'application/x-ndjson', this.ownerDocument);
    }
  };

  private readonly onBaseKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const path = event.composedPath();
    const inInput = path.some((node) => isHtmlElement(node) && node.localName === 'input');
    if (event.key === '/' && !inInput) {
      const input = this.renderRoot.querySelector<HTMLInputElement>('[part="search-input"]');
      if (input) {
        event.preventDefault();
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
        const anchor = this.scroller.capture();
        this.scroller.geometry.forget(this.records.filter((record) => this.expandedKeys.has(record.key)));
        this.expandedKeys.clear();
        this.scroller.restore(anchor);
        this.revision += 1;
        this.announcements.announcePolite(this.localize('logViewerDetailCollapsed'));
        return;
      }
      if (!this.withoutToolbar && this.effectiveSearch.length > 0) {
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
    // The opened row stays where the reader clicked it, even while following.
    this.scroller.release();
    this.scroller.markLayoutDirty();
    this.selectedIndex = index;
    this.focusedIndex = index;
    this.revision += 1;
    this.settled.after(
      `row:${record.key}`,
      () => this.emit('lr-log-select', { entry: record.entry, index, expanded }),
      () => this.expandedKeys.has(record.key) === expanded
        ? this.localize(expanded ? 'logViewerDetailExpanded' : 'logViewerDetailCollapsed')
        : undefined,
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

  private onRowKeyDown(event: KeyboardEvent, index: number, onRow: boolean): void {
    if (shouldIgnoreNavigationKey(event)) return;
    // The buttons inside a row activate themselves.
    if (onRow && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) this.onRowActivate(index);
      return;
    }
    const count = this.filteredCount;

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
      targetIndex = this.scroller.pageFrom(index, 1);
    } else if (event.key === 'PageUp') {
      targetIndex = this.scroller.pageFrom(index, -1);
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
    if (!isElementNode(target)) return;
    const copyButton = target.closest<HTMLButtonElement>('[part="copy-button"]');
    if (copyButton) {
      event.stopPropagation();
      const index = Number(copyButton.dataset['rowIndex']);
      const record = this.filteredAt(index);
      if (record) void this.copyRecord(record);
      return;
    }
    const row = target.closest<HTMLElement>('[part~="row"]');
    if (!row) return;
    const index = Number(row.dataset['rowIndex']);
    const onButton = !!target.closest('[part="expand-button"]');
    const before = this.beforeClick;
    this.beforeClick = undefined;
    if (!onButton && this.isTextSelection(event)) {
      if (event.detail === 2 && before?.index === index) this.undoRowClick(before);
      return;
    }
    const record = this.filteredAt(index);
    if (!record) return;
    if (!onButton && event.detail === 1) {
      const { selectedIndex } = this;
      this.beforeClick = { index, key: record.key, selectedIndex, expanded: this.expandedKeys.has(record.key) };
    }
    this.onRowActivate(index);
  };

  /** A double-click selects a word, so its second click takes back what the first one did. */
  private undoRowClick(before: NonNullable<LyraLogViewer['beforeClick']>): void {
    if (this.filteredAt(before.index)?.key !== before.key) return;
    this.setRowExpanded(before.index, before.expanded);
    this.selectedIndex = before.selectedIndex;
  }

  private readonly onListPointerDown = (event: PointerEvent): void => {
    this.pressedAt = { x: event.clientX, y: event.clientY };
  };

  /** Whether a click ended a drag, a double or an extending click over the row's text. */
  private isTextSelection(event: MouseEvent): boolean {
    if (event.detail === 0) return false;
    if (event.detail > 1 || event.shiftKey) return true;
    const from = this.pressedAt;
    return !!from && Math.hypot(event.clientX - from.x, event.clientY - from.y) >= TEXT_SELECTION_TRAVEL_PX;
  }

  private readonly onListFocusIn = (event: FocusEvent): void => {
    const target = event.target;
    if (!isElementNode(target)) return;
    // The Copy button stands beside its row.
    const control = target.closest<HTMLElement>('[data-row-index]');
    if (!control) return;
    const index = Number(control.dataset['rowIndex']);
    if (Number.isInteger(index) && index >= 0 && index < this.filteredCount) {
      this.focusedIndex = index;
    }
  };

  private readonly onListKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (!isElementNode(target)) return;
    const control = target.closest<HTMLElement>('[data-row-index]');
    if (!control) return;
    const index = Number(control.dataset['rowIndex']);
    if (Number.isInteger(index)) this.onRowKeyDown(event, index, control.matches('[part~="row"]'));
  };

  private moveFocusToRow(index: number): void {
    const target = clamp(index, 0, this.filteredCount - 1);
    this.focusedIndex = target;
    this.scrollRowIntoView(target);
    this.requestedRow = { index: target, mayFocus: captureFocusContinuity(this) };
    if (!this.isUpdatePending) this.requestUpdate();
  }

  /** Runs in `updated()`: the rows are rendered, and the focus repair of this update has not run yet.
   *  It would move the focus to another row when the render removed the focused one. */
  private focusRequestedRow(): void {
    const request = this.requestedRow;
    this.requestedRow = undefined;
    if (!request || this.focusedIndex !== request.index || !request.mayFocus()) return;
    this.renderRoot.querySelector<HTMLElement>(`[part~="row"][data-row-index="${request.index}"]`)?.focus({ preventScroll: true });
  }

  private scrollRowIntoView(index: number): void {
    const record = this.filteredAt(index);
    if (record) this.scroller.reveal(index, record);
  }

  private get timestampFormatter(): Intl.DateTimeFormat {
    return getLogTimestampFormatter(this.effectiveLocale, this.timestampFormat);
  }

  private async copyRecord(record: NormalizedLogRecord): Promise<void> {
    if (this.withoutCopy) return;
    const generation = ++this.copyGeneration;
    const owner = this.ownerDocument?.defaultView;
    const formatter = this.timestampFormatter;
    const text = formatLogEntryCopyText(record, formatter);
    const outcome = await writeClipboardText(owner, text);
    if (!this.isConnected || this.withoutCopy || generation !== this.copyGeneration) return;
    // A new `entries` array gives the same line a new record.
    const retained = this.records.slice(this.recordHead);
    const shown = retained.includes(record)
      ? record
      : retained.find((other) => isSameEntry(other, record) && formatLogEntryCopyText(other, formatter) === text);
    if (!shown) return;
    this.copyFeedback.show(shown.key, outcome.ok);
    this.announcements.announcePolite(
      outcome.ok ? this.localize('copiedToClipboard') : this.localize('copyFailed'),
    );
    const { entry } = shown;
    if (outcome.ok) this.emit('lr-copy', { ...outcome, entry } satisfies LyraLogCopyDetail);
    else this.emit('lr-copy-error', { ...outcome, entry } satisfies LyraLogCopyErrorDetail);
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
    const showJump = !this.follow && totalFiltered > 0 && (this.followPaused || !this.scroller.atTail);

    const slice = this.scroller.window(totalFiltered > 0 ? this.focusedIndex : undefined);
    const { geometry } = this.scroller;
    const timestampFormatter = !this.withoutTimestamps && totalFiltered > 0 ? this.timestampFormatter : undefined;
    const levelLabels: Partial<Record<LyraLogLevel, string>> = {};
    const maxFieldLength = finiteInteger(this.maxFieldLength, DEFAULT_MAX_FIELD_LENGTH, 1, MAX_FIELD_LENGTH);
    const maxFieldDepth = finiteInteger(this.maxFieldDepth, DEFAULT_MAX_FIELD_DEPTH, 0, 12);
    const maxFieldRows = finiteInteger(this.maxFieldRows, DEFAULT_MAX_FIELD_ROWS, 1, MAX_FIELD_ROWS);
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
      const { level } = record;
      const levelLabel = level && (levelLabels[level] ??= localizedLevelLabel(level, this.localizeLogKey));
      return renderLogRow({
        record,
        index,
        isFocused: index === this.focusedIndex,
        isSelected: index === this.selectedIndex,
        isExpanded: this.expandedKeys.has(record.key),
        isMatch: this.matcher.active,
        isActiveMatch: this.matcher.active && index === this.activeMatchIndex,
        showSources: !this.withoutSources,
        withoutCopy: this.withoutCopy,
        maxFieldLength,
        maxFieldDepth,
        maxFieldRows,
        matcher: this.matcher,
        timestampFormatter,
        levelLabel,
        copyState,
        copyLabel,
        detailId: `detail-${record.key}`,
        localize: this.localizeLogKey,
        formatNumber: this.formatNumber,
      });
    };

    const mounted: NormalizedLogRecord[] = [];
    const rows = totalFiltered === 0 ? nothing : renderWindowedRows({
      window: slice,
      count: totalFiltered,
      offsetOf: (index) => geometry.offsetOf(index),
      keyOf: (index) => {
        const record = this.filteredRecords[this.filteredHead + index]!;
        mounted.push(record);
        return record.key;
      },
      row: renderRowAt,
    });
    this.scroller.setRendered(mounted);

    const searchText = this.effectiveSearch;
    const matchCount = this.matcher.active ? totalFiltered : 0;
    const matchSummary = searchText.length > 0 ? this.formatMatchSummary(matchCount) : '';

    return html`
      <div part="base" role="region" aria-label=${regionLabel ?? ''} @keydown=${this.onBaseKeyDown}>
        ${this.withoutToolbar ? nothing : renderLogToolbar({
          search: searchText,
          regex: this.regex,
          regexError: this.matcher.regexError,
          wrap: this.wrap,
          follow: this.follow,
          withoutExport: this.withoutExport,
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
            @scroll=${this.scroller.onScroll}
            @keydown=${this.scroller.onKeyInterrupt}
            @wheel=${this.scroller.passiveUserInterrupt}
            @pointerdown=${this.scroller.passiveUserInterrupt}
            @touchstart=${this.scroller.passiveUserInterrupt}
          >
            ${totalFiltered === 0
              ? html`<div part="empty"><slot name="empty">${emptyText}</slot></div>`
              : html`
                  <div
                    part="list"
                    role="list"
                    aria-label=${this.localize('logViewerEntries')}
                    @pointerdown=${this.onListPointerDown}
                    @click=${this.onListClick}
                    @focusin=${this.onListFocusIn}
                    @keydown=${this.onListKeyDown}
                  >
                    ${rows}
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
