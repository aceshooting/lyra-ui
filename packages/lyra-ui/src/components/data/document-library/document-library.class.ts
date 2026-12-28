import { awaitLazyChildren, ensureLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import type { LyraCursorNavigationState } from '../../../data-sources.js';
import { setSourcePageScope, sourcePageScope, shareSourcePageQueries } from '../../../internal/source-page-scope.js';
import type { LibraryDocument, LibraryDocumentSortKey } from './document-library-types.js';
export type { LibraryDocument, LibraryDocumentFreshness, LibraryDocumentSortKey } from './document-library-types.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize } from '../../../internal/source-paging.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import { createRetryForwarder } from '../../../internal/retry-forwarder.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import type {
  LyraTable,
  TableSortCommitDetail,
  TableSortDirection,
  TableSortRequestDetail,
} from '../table/table.class.js';
import type { LyraCombobox } from '../../forms/combobox/combobox.class.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { styles } from './document-library.styles.js';
import {
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import {
  DOCUMENT_LIBRARY_SORT_DIR,
  DOCUMENT_LIBRARY_SORT_KEY,
  MAX_LIBRARY_COLLECTION_ENTRIES,
  MAX_TAG_FACETS,
  documentKey,
  snapshotLibraryDocuments,
  fitsSelectionText,
  snapshotLibraryIds,
  type DocumentLibrarySource,
  type DocumentLibraryCursorSource,
  type LyraDocumentLibraryEventMap,
} from './document-library-support.js';
import { DocumentLibraryCursorController } from './document-library-cursor-controller.js';
import { DocumentLibraryPageSourceController } from './document-library-page-source.js';
import { DocumentLibraryLocalProjection } from './document-library-local.js';
import { DocumentLibraryColumns } from './document-library-columns.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_documentLibraryClearSelection, LYRA_DEFAULT_documentLibraryCursorEmptyBatch, LYRA_DEFAULT_documentLibraryCursorEnd, LYRA_DEFAULT_documentLibraryCursorFailed, LYRA_DEFAULT_documentLibraryCursorHistoryLimit, LYRA_DEFAULT_documentLibraryCursorNavigation, LYRA_DEFAULT_documentLibraryCursorRestart, LYRA_DEFAULT_documentLibraryEmptyHeading, LYRA_DEFAULT_documentLibraryFilterByTag, LYRA_DEFAULT_documentLibraryFreshnessAging, LYRA_DEFAULT_documentLibraryFreshnessColumn, LYRA_DEFAULT_documentLibraryFreshnessFresh, LYRA_DEFAULT_documentLibraryFreshnessStale, LYRA_DEFAULT_documentLibraryLabel, LYRA_DEFAULT_documentLibraryNameColumn, LYRA_DEFAULT_documentLibraryNoMatchesHeading, LYRA_DEFAULT_documentLibraryOmitted, LYRA_DEFAULT_documentLibraryOwnerColumn, LYRA_DEFAULT_documentLibrarySearchPlaceholder, LYRA_DEFAULT_documentLibrarySelectAll, LYRA_DEFAULT_documentLibrarySelectColumn, LYRA_DEFAULT_documentLibrarySelectDocument, LYRA_DEFAULT_documentLibrarySelectPage, LYRA_DEFAULT_documentLibrarySelectedCount, LYRA_DEFAULT_documentLibraryTagsColumn, LYRA_DEFAULT_documentLibraryTypeColumn, LYRA_DEFAULT_documentLibraryUpdatedColumn, LYRA_DEFAULT_documentLibraryVersionColumn } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_next, LYRA_DEFAULT_previous, LYRA_DEFAULT_retrievalResultsSelectionLimit, LYRA_DEFAULT_retry, LYRA_DEFAULT_sourceSelectionFailed, LYRA_DEFAULT_sourceSelectionLoading, LYRA_DEFAULT_tagFacetLimit, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END
export type { DocumentLibrarySourceQuery, DocumentLibrarySource, DocumentLibraryCursorSource, DocumentLibraryQueryChangeDetail, DocumentLibraryFilterChangeDetail, DocumentLibrarySortRequestDetail, DocumentLibrarySortCommitDetail, DocumentLibrarySortDetail, DocumentLibrarySelectionChangeDetail, DocumentLibraryOpenDetail, LyraDocumentLibraryEventMap } from './document-library-support.js';
/**
 * `<lr-document-library>` — a searchable, filterable inventory of documents with versions, tags,
 * owners, freshness, and bulk selection. A controlled data view: it performs no upload, sync, or
 * mutation of its own, only presents `documents` and emits request/notification events, mirroring
 * this package's other orchestration-level list surfaces (`<lr-thread-list>`'s
 * `lr-thread-pin`/`-archive`/`-delete` convention).
 *
 * Composes `<lr-table>` for the inventory grid itself, since bulk selection, tags, and per-row
 * type icons all need arbitrary cell content rather than a stringified value.
 * `<lr-table>` supports arbitrary `cell()`/`headerCell()` content and `priority`-driven responsive
 * column hiding, which this component relies on for its 320px-allocation behavior. Search
 * (`<lr-input type="search">`) and the tag facet (`<lr-combobox multiple>`) are both self-managed
 * (client-side filtering against `documents`, like `<lr-thread-list>`'s own `searchable` field) —
 * override matching entirely via `filter`. Row selection uses `<lr-checkbox>` per cell. The
 * composed table stays in multiple-selection semantics so `selectedDocumentIds` reaches row
 * `aria-selected`, but its click-anywhere selection event is contained and rolled back because row
 * activation opens the document; checkbox controls remain the sole selection interaction.
 * `<lr-table>` is set to `sort-mode="server"` because this component owns ordering:
 * it already sorts against real values (timestamps for `updatedAt`, a rank for
 * `freshness`). Client mode would order the rows a second time from `String(cell(row))`, and these
 * `cell()`s render formatted dates and templates. `sortKey`/`sortDir` are still passed
 * down: they drive the header's sort affordance, not the order.
 * Each selection change the user makes announces the selected count through the document's
 * shared light-DOM polite sink; property assignments stay silent. The visible selection bar
 * remains ordinary, non-live content.
 * Document identity is a unique nonempty `id`: malformed records (including a missing/non-string
 * `name` or non-string `tags` entry), blank ids, and later duplicate records are omitted at
 * assignment, so the first valid occurrence owns filtering, counts, selection, rows, and events.
 * Internal search, tag-filter, and checkbox native/prefixed value-event aliases, the tag
 * combobox's show/hide lifecycle, plus table selection/pagination events, are consumed at their
 * translation boundary; hosts receive only the documented library-level events.
 *
 * A separate `error` state reports a failed load without discarding the toolbar/selection-bar
 * context around it: while `error` is set, the nested `<lr-table>` shows its own built-in
 * failed-load state (the same `error`-prefixed exported parts and `[part='retry-button']` as
 * `<lr-table>` itself) in place of the document rows, behind this component's own `error` slot.
 * `error` beats the empty state, matching `<lr-table>`'s own precedence. This component forwards
 * `error`/`errorHeading`/`errorDescription` to the nested table but owns the retry commit itself.
 *
 * Tag facets show the first 500 locale-sorted distinct tags, with a localized count of omitted tags.
 * Search and filtering continue to use the complete admitted inventory.
 *
 * With dataSource, the provider owns global filtering (AND tags), ordering and catalogue facets.
 * Source pages contain at most 500 rows; sourceTotal is the exact current-query total. Provider
 * records have at most 500 tags and 65,536 total display-text UTF-16 units per record. Source row
 * tags render as complete text lists, keeping tag-cell DOM bounded independently of tag count. Invalid
 * rows, keys, totals or missing facets fail visibly. Query callbacks are forwarded to the provider.
 * Page select-all selects only the loaded page and preserves off-page selected IDs. A checkbox that
 * would select more than 10,000 documents stays unchecked and announces the limit. Up to 10,000
 * selected IDs resolve in batches of 500; pending lookup disables selection changes. Only global
 * lookup absence prunes IDs, and only unavailableSelected prunes controlled tag filters. Source
 * replacement, explicit refresh and teardown revoke old work; ordinary named paints reuse it.
 *
 * With cursorSource, batches have unknown totals and opaque continuation tokens. This input is
 * mutually exclusive with dataSource. sourceTotal stays null; sourcePageNumber is inactive. The provider
 * owns the entire query and sort; no facet catalogue is inferred. Select page preserves off-page
 * selected-ID intent. A different scope clears selection; assign restored IDs after the source.
 * Cursor tag/selection inputs scan at most 10,000 raw entries and deduplicate stably, admitting
 * at most 500 unique tags or 10,000 unique selected IDs with 2,000,000 owned text units. Invalid
 * or oversized input fails atomically rather than truncating.
 * Previous refetches at most 32 retained visited cursors; Start over discards them. Retry repeats
 * the failed request. A callback ignoring abort holds the shared page permit until it settles.
 *
 * @event lr-query-change - Cursor-mode user search edit. Frozen readonly detail: { query, tags },
 *   without a match count. Programmatic assignments are silent.
 * @csspart cursor-navigation - Named cursor navigation region.
 * @csspart cursor-previous - Refetch the preceding retained batch.
 * @csspart cursor-next - Fetch the next available batch.
 * @csspart cursor-restart - Discard continuation history and start over.
 * @csspart cursor-status - End-of-results and retained-history boundary text.
 * @csspart selection-status - Provider selection loading/error text.
 * @csspart selection-retry - Retry the current provider selection lookup.
 * @customElement lr-document-library
 * @event lr-filter-change - The search term or tag facet changed. Frozen readonly
 *   `detail: { query, tags, matchCount }`. In both, `searchTerm` is a deprecated copy of `query`.
 *   The translated child `lr-input`/`change` event does not escape the library.
 * @event lr-sort-request - Cancelable sort proposal translated from the composed table. Frozen
 *   readonly `detail: { phase: 'request', sortKey, sortDir }`.
 * @event lr-sort - Accepted sort transaction. Frozen readonly
 *   `detail: { phase: 'commit', sortKey, sortDir }`.
 * @event lr-selection-change - The bulk selection changed (a row checkbox, the header
 *   select-all checkbox, or "Clear selection"). Frozen readonly
 *   `detail: { documentIds: readonly string[], selectedRowKeys: readonly string[] }`. Translated checkbox
 *   `lr-change` events do not escape the library.
 * @event lr-open - A document was activated (its name, or Enter/Space/click elsewhere on its
 *   row). Frozen readonly `detail: { documentId }`.
 * @event lr-retry-request - Cancelable retry proposal, `detail: null`, re-emitted by this
 *   component from the nested table's retry action. Vetoing it keeps both the parent and nested
 *   table in the error state.
 * @slot error - Replaces the nested table's built-in failed-load state, including its retry
 *   button, while `error` is set.
 * @csspart base - The root region.
 * @csspart load-error - Notice that the tag filter could not be loaded; the next update tries again.
 * @csspart toolbar - Wraps the search field and tag filter.
 * @csspart search - The `<lr-input>` search field.
 * @csspart tag-filter - The `<lr-combobox>` tag facet filter. Only rendered while at least one
 *   document declares a `tags` entry.
 * @csspart limit - A note counting what was left out: the documents omitted from a local
 *   inventory past `maxDocuments` (see `documentsTruncated`), or the distinct tags omitted from
 *   the facet. Each renders as its own `limit` note.
 * @csspart selection-bar - The ordinary, non-live "N selected" / "Clear selection" bar. Only
 *   rendered while `selectedDocumentIds` is non-empty; selection announcements use the shared light-DOM
 *   polite sink.
 * @csspart selection-count - The selected-count text inside `selection-bar`.
 * @csspart clear-selection - The "Clear selection" button inside `selection-bar`.
 * @csspart table - The `<lr-table>` inventory grid.
 * @csspart document-name - Each row's clickable document-name button.
 * @csspart row - Exported from `<lr-table>`'s own `row` part.
 * @csspart cell - Exported from `<lr-table>`'s own `cell` part.
 * @csspart header-cell - Exported from `<lr-table>`'s own `header-cell` part.
 * @csspart error-row - The nested table's single full-width row that replaces the document rows
 *   while `error` is set.
 * @csspart error-cell - The cell inside `error-row` that holds the failed-load content.
 * @csspart error - The nested table's built-in `<lr-empty>` host rendered while `error` is set.
 * @csspart error-base - Exported from the built-in error `<lr-empty>`'s own `base` part.
 * @csspart error-icon - Exported from the built-in error `<lr-empty>`'s own `icon` part.
 * @csspart error-heading - Exported from the built-in error `<lr-empty>`'s own `heading` part.
 * @csspart error-description - Exported from the built-in error `<lr-empty>`'s own `description` part.
 * @csspart error-actions - Exported from the built-in error `<lr-empty>`'s own `actions` part.
 * @csspart retry-button - The built-in retry control rendered into the error state's `actions`.
 * @status stable
 * @since 4.1.0
 */
export class LyraDocumentLibrary extends LyraElement<LyraDocumentLibraryEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    documentLibraryClearSelection: LYRA_DEFAULT_documentLibraryClearSelection,
    documentLibraryCursorEmptyBatch: LYRA_DEFAULT_documentLibraryCursorEmptyBatch,
    documentLibraryCursorEnd: LYRA_DEFAULT_documentLibraryCursorEnd,
    documentLibraryCursorFailed: LYRA_DEFAULT_documentLibraryCursorFailed,
    documentLibraryCursorHistoryLimit: LYRA_DEFAULT_documentLibraryCursorHistoryLimit,
    documentLibraryCursorNavigation: LYRA_DEFAULT_documentLibraryCursorNavigation,
    documentLibraryCursorRestart: LYRA_DEFAULT_documentLibraryCursorRestart,
    documentLibraryEmptyHeading: LYRA_DEFAULT_documentLibraryEmptyHeading,
    documentLibraryFilterByTag: LYRA_DEFAULT_documentLibraryFilterByTag,
    documentLibraryFreshnessAging: LYRA_DEFAULT_documentLibraryFreshnessAging,
    documentLibraryFreshnessColumn: LYRA_DEFAULT_documentLibraryFreshnessColumn,
    documentLibraryFreshnessFresh: LYRA_DEFAULT_documentLibraryFreshnessFresh,
    documentLibraryFreshnessStale: LYRA_DEFAULT_documentLibraryFreshnessStale,
    documentLibraryLabel: LYRA_DEFAULT_documentLibraryLabel,
    documentLibraryNameColumn: LYRA_DEFAULT_documentLibraryNameColumn,
    documentLibraryNoMatchesHeading: LYRA_DEFAULT_documentLibraryNoMatchesHeading,
    documentLibraryOmitted: LYRA_DEFAULT_documentLibraryOmitted,
    documentLibraryOwnerColumn: LYRA_DEFAULT_documentLibraryOwnerColumn,
    documentLibrarySearchPlaceholder: LYRA_DEFAULT_documentLibrarySearchPlaceholder,
    documentLibrarySelectAll: LYRA_DEFAULT_documentLibrarySelectAll,
    documentLibrarySelectColumn: LYRA_DEFAULT_documentLibrarySelectColumn,
    documentLibrarySelectDocument: LYRA_DEFAULT_documentLibrarySelectDocument,
    documentLibrarySelectPage: LYRA_DEFAULT_documentLibrarySelectPage,
    documentLibrarySelectedCount: LYRA_DEFAULT_documentLibrarySelectedCount,
    documentLibraryTagsColumn: LYRA_DEFAULT_documentLibraryTagsColumn,
    documentLibraryTypeColumn: LYRA_DEFAULT_documentLibraryTypeColumn,
    documentLibraryUpdatedColumn: LYRA_DEFAULT_documentLibraryUpdatedColumn,
    documentLibraryVersionColumn: LYRA_DEFAULT_documentLibraryVersionColumn,
    next: LYRA_DEFAULT_next,
    previous: LYRA_DEFAULT_previous,
    retrievalResultsSelectionLimit: LYRA_DEFAULT_retrievalResultsSelectionLimit,
    retry: LYRA_DEFAULT_retry,
    sourceSelectionFailed: LYRA_DEFAULT_sourceSelectionFailed,
    sourceSelectionLoading: LYRA_DEFAULT_sourceSelectionLoading,
    tagFacetLimit: LYRA_DEFAULT_tagFacetLimit,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = { searchTerm: 'query' };
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-filter-change',
    'lr-query-change',
    'lr-selection-change',
  ]);

  private _dataSource?: DocumentLibrarySource;
  private _cursorSource?: DocumentLibraryCursorSource;
  private explicitRefresh = 0;

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });

  // @renderController DocumentLibraryPageSourceController
  private readonly pageSource = new DocumentLibraryPageSourceController(this, {
    locale: () => this.effectiveLocale,
    localize: this.localize.bind(this),
    emit: this.emit.bind(this),
    isSourceMode: () => this.sourceMode,
    explicitRefresh: () => this.explicitRefresh,
    ensurePageScope: () => this.ensurePageScope(),
    readSelectedIds: () => this._selectedDocumentIds,
    writeSelectedIds: (ids) => {
      this._selectedDocumentIds = ids;
      this.selectionSource = ids;
    },
    selectionCountText: () => this.selectionCountText(),
    announce: (text) => this.announcements.announcePolite(text),
  });

  // @renderController DocumentLibraryCursorController
  private readonly cursor = new DocumentLibraryCursorController(this, {
    locale: () => this.effectiveLocale,
    localize: this.localize.bind(this),
    emit: this.emit.bind(this),
    explicitRefresh: () => this.explicitRefresh,
    ensurePageScope: () => this.ensurePageScope(),
    resetCountedSource: () => this.pageSource.resetForCursor(),
    readSelection: () => ({ current: this._selectedDocumentIds, source: this.selectionSource }),
    writeSelection: (ids) => {
      this._selectedDocumentIds = ids;
      this.selectionSource = ids;
    },
    readTagFilter: () => ({ current: this._tagFilter, source: this.tagFilterSource }),
    writeTagFilter: (tags) => {
      this._tagFilter = tags;
      this.tagFilterSource = tags;
    },
    announce: (text) => this.announcements.announcePolite(text),
  });

  private readonly defaultCompareDocuments = (a: LibraryDocument, b: LibraryDocument): number =>
    this.local.compare(a, b);

  private readonly local = new DocumentLibraryLocalProjection(
    this,
    () => this.effectiveLocale,
    () => this._documents,
    () => this.explicitRefresh,
    (value) => this.normalizeDate(value),
    () => this.compareDocuments,
    this.defaultCompareDocuments,
  );

  // @renderController DocumentLibraryColumns
  private readonly columnBuilder = new DocumentLibraryColumns(this, {
    locale: () => this.effectiveLocale,
    messageLocale: () => this.renderMessageLocale,
    localize: this.localize.bind(this),
    explicitRefresh: () => this.explicitRefresh,
    isProviderMode: () => this.providerMode,
    isSourceBlocked: () => this.sourceBlocked,
    isSelectionBlocked: () => this.sourceSelectionBlocked,
    documentDate: (document) => this.local.documentDate(document),
    stopOwnedEvent: (event) => this.stopOwnedEvent(event),
    onToggleSelectAll: (checked, visible) => this.toggleSelectAll(checked, visible),
    onToggleSelection: (document, checked) => this.toggleSelection(document, checked),
    onOpenDocument: (document) => this.openDocument(document),
  });

  /** @internal */
  protected get sourcePages() {
    return this.pageSource.pages;
  }

  /** Unknown-total, opaque-cursor batches. Mutually exclusive with dataSource. Reassignment or
   * keyless requestUpdate starts over. A new scope clears selection; assign restored IDs afterward. */
  @property({ attribute: false })
  get cursorSource(): DocumentLibraryCursorSource | undefined { return this._cursorSource; }
  set cursorSource(value: DocumentLibraryCursorSource | undefined) {
    const previous = this._cursorSource;
    this._cursorSource = value;
    this.cursor.onSourceAssigned(value);
    this.requestUpdate('cursorSource', previous);
  }
  private get cursorMode(): boolean { return this._cursorSource !== undefined; }

  /** Frozen navigation capabilities without totals, positions or continuation tokens. */
  get cursorNavigation(): LyraCursorNavigationState {
    return this.cursor.navigation;
  }

  /** Fetch the next batch. Resolves true only when this operation commits. */
  nextCursorPage(): Promise<boolean> {
    return this.cursor.next();
  }
  /** Refetch the preceding retained batch; at most 32 visited cursors are retained. */
  previousCursorPage(): Promise<boolean> {
    return this.cursor.previous();
  }
  /** Discard continuation history and request the first batch. External loading/error blocks it. */
  restartCursorSource(): Promise<boolean> {
    return this.cursor.restart();
  }

  private ensurePageScope(): void {
    if (!sourcePageScope(this)) setSourcePageScope(this, this);
    shareSourcePageQueries(this);
  }

  /** Host-owned full-source pages. Takes precedence over documents, including when invalid.
   * Reassign the same provider or call requestUpdate() to refresh; undefined restores documents. */
  @property({ attribute: false })
  get dataSource(): DocumentLibrarySource | undefined { return this._dataSource; }
  set dataSource(value: DocumentLibrarySource | undefined) {
    const previous = this._dataSource;
    this._dataSource = value;
    this.pageSource.epoch += 1;
    this.requestUpdate('dataSource', previous);
  }
  /** Provider page, from 1. */
  @property({ converter: blankNumberConverter(1), attribute: 'source-page-number' }) sourcePageNumber = 1;
  /** Provider rows per page, normalized to 1..500. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size' }) sourcePageSize = 100;
  /** Exact current-query total, or null while pending, invalid or outside provider mode. */
  get sourceTotal(): number | null { return this.pageSource.total; }
  private get sourceMode(): boolean { return !this.cursorMode && this.dataSource !== undefined; }
  private get providerMode(): boolean { return this.cursorMode || this.sourceMode; }
  private get sourceBlocked(): boolean {
    if (this.cursorMode) {
      return !this.isConnected || this.loading || this.error || this.cursorNavigation.status !== 'ready';
    }
    return this.sourceMode && (this.loading || this.error || this.pageSource.pages.state.pending || !!this.pageSource.pages.state.error || !!this.pageSource.failure);
  }
  private get sourceSelectionBlocked(): boolean {
    return this.sourceBlocked || (this.sourceMode && (this.pageSource.pages.state.selectionPending || !!this.pageSource.pages.state.selectionError));
  }

  private onSourcePage = (event: CustomEvent<{ page: number }>): void => {
    event.stopPropagation();
    if (!this.isCurrentTableEvent(event)) return;
    if (this.sourceMode) {
      this.sourcePageNumber = event.detail.page;
      return;
    }
    if (this.rendersTableContent) this.ensureTableLazyChildren();
  };

  private documentLimit = MAX_LIBRARY_COLLECTION_ENTRIES;
  private omittedDocuments = 0;
  /**
   * Maximum source positions inspected per assignment. Raising the limit re-admits the source.
   * @default 10000
   */
  @property({ converter: blankNumberConverter(MAX_LIBRARY_COLLECTION_ENTRIES), attribute: 'max-documents' })
  get maxDocuments(): number { return this.documentLimit; }
  set maxDocuments(value: number) {
    const limit = finiteInteger(value, MAX_LIBRARY_COLLECTION_ENTRIES, 0, 100_000);
    const previous = this.documentLimit;
    if (previous === limit) return;
    this.documentLimit = limit;
    if (this.documentsSource) this.admitDocuments(this.documentsSource);
    this.requestUpdate('maxDocuments', previous);
  }

  /** Source positions omitted by the limit, invalid records and duplicate document IDs. */
  get documentsTruncated(): number { return this.omittedDocuments; }

  private _documents: readonly LibraryDocument[] = Object.freeze([]);
  /** Clone-owned readonly inventory, bounded to the first maxDocuments source positions and 10,000 tags
   * per document. Document records, nested tag arrays, and dates are snapshotted at assignment
   * time; records without a string name or with non-string tag entries, blank ids, and later
   * duplicate ids are omitted first-wins before filters, counts, selection, rows, and events. Reads
   * return one stable detached snapshot per assignment, so even `Date` mutators cannot reach
   * retained state. Reassign a new collection to update. */
  @property({ attribute: false })
  get documents(): readonly LibraryDocument[] {
    return (this.documentsView ??= snapshotLibraryDocuments(this._documents, this.documentLimit).rows);
  }
  set documents(value: readonly LibraryDocument[]) {
    if (value === this.documentsSource || value === this.documentsView) return;
    this.documentsSource = value;
    this.admitDocuments(value);
  }
  private documentAssignment = 0;
  private admitDocuments(value: unknown): void {
    const assignment = ++this.documentAssignment;
    const previous = this._documents;
    const { rows, omitted } = snapshotLibraryDocuments(value, this.documentLimit);
    if (assignment !== this.documentAssignment) return;
    this.omittedDocuments = omitted;
    this._documents = rows;
    this.documentsView = undefined;
    this.requestUpdate('documents', previous);
  }
  private documentsSource?: unknown;
  private documentsView?: readonly LibraryDocument[];

  private _selectedDocumentIds: readonly string[] = Object.freeze([]);
  private selectionSource?: unknown;
  private selectionAssignment = 0;
  /** Selected document IDs, including selections outside the current page. Settable up front (pre-selection) and mutated internally by the
   *  row/select-all checkboxes and "Clear selection" — read it back, or listen for
   *  `lr-selection-change`, to persist the current selection. Automatically pruned of any id no
   *  longer present in `documents` (no event fires for that pruning -- only an actual selection
   *  interaction does). Assignment snapshots at most 10,000 unique ids; reassign to update. */
  @property({ attribute: false })
  get selectedDocumentIds(): readonly string[] {
    return this._selectedDocumentIds;
  }
  set selectedDocumentIds(value: readonly string[]) {
    if (
      !(this.cursorMode && this.cursor.selectionInvalid) &&
      (value === this.selectionSource || value === this._selectedDocumentIds)
    ) {
      this.selectionAssignment += 1;
      return;
    }
    if (this.cursorMode && this.cursor?.pages) {
      this.selectionAssignment += 1;
      this.cursor.writeSelection(value);
      return;
    }
    const assignment = ++this.selectionAssignment;
    const snapshot = snapshotLibraryIds(value);
    if (assignment !== this.selectionAssignment || this.cursorMode) return;
    this.cursor.selectionInvalid = false;
    this.pageSource.selectionEvent = undefined;
    this.selectionSource = value;
    const previous = this._selectedDocumentIds;
    this._selectedDocumentIds = snapshot;
    this.requestUpdate('selectedDocumentIds', previous);
  }

  private _tagFilter: readonly string[] = Object.freeze([]);
  private tagFilterSource?: unknown;
  private tagFilterAssignment = 0;
  /** Tags that constrain the document query. Currently-applied tag facet (`AND` semantics -- a document must carry every listed tag).
   *  Settable up front and mutated internally by the tag filter combobox. Assignment snapshots at
   *  most 10,000 unique tags; reassign to update. */
  @property({ attribute: false })
  get tagFilter(): readonly string[] {
    return this._tagFilter;
  }
  set tagFilter(value: readonly string[]) {
    if (
      !(this.cursorMode && this.cursor.tagInvalid) &&
      (value === this.tagFilterSource || value === this._tagFilter)
    ) {
      this.tagFilterAssignment += 1;
      return;
    }
    if (this.cursorMode && this.cursor?.pages) {
      this.tagFilterAssignment += 1;
      this.cursor.writeTagFilter(value);
      return;
    }
    const assignment = ++this.tagFilterAssignment;
    const snapshot = snapshotLibraryIds(value);
    if (assignment !== this.tagFilterAssignment || this.cursorMode) return;
    this.cursor.tagInvalid = false;
    this.tagFilterSource = value;
    const previous = this._tagFilter;
    this._tagFilter = snapshot;
    this.requestUpdate('tagFilter', previous);
  }

  /** Overrides the default case-insensitive name/owner/tag substring match. Receives the already
   *  trimmed, lowercased search text, mirroring `<lr-thread-list>`'s identical `filter` contract. */
  @property({ attribute: false }) filter?: (document: LibraryDocument, query: string) => boolean;

  private _sortKey: LibraryDocumentSortKey = 'name';
  /** Controlled sortable column key.
   * @default 'name' */
  @property({ attribute: 'sort-key', converter: DOCUMENT_LIBRARY_SORT_KEY })
  get sortKey(): LibraryDocumentSortKey {
    return this._sortKey;
  }
  set sortKey(value: LibraryDocumentSortKey) {
    const previous = this._sortKey;
    const next = DOCUMENT_LIBRARY_SORT_KEY.normalize(value);
    if (previous === next) return;
    this._sortKey = next;
    this.requestUpdate('sortKey', previous);
  }

  private _sortDir: TableSortDirection = 'asc';
  /** Controlled canonical sort direction shared with `<lr-table>`.
   * @default 'asc' */
  @property({ attribute: 'sort-dir', converter: DOCUMENT_LIBRARY_SORT_DIR })
  get sortDir(): TableSortDirection {
    return this._sortDir;
  }
  set sortDir(value: TableSortDirection) {
    const previous = this._sortDir;
    const next = DOCUMENT_LIBRARY_SORT_DIR.normalize(value);
    if (previous === next) return;
    this._sortDir = next;
    this.requestUpdate('sortDir', previous);
  }

  /** Controlled search query applied to document names, owners, and tags. Removing the
   * attribute clears filtering and restores the empty default. */
  @property({ converter: declaredDefaultConverter('') }) query = '';

  /** Former name of `query`. @deprecated Use `query`. */
  @property({ attribute: 'search-term', converter: declaredDefaultConverter('') }) searchTerm = '';

  /** Shows the library's loading state. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** Reports a failed document-list load. Forwarded to the nested `<lr-table>`, whose own
   *  built-in failed-load state renders in place of the document rows; `<lr-table>`'s own
   *  precedence applies (`error` beats the empty state). Reflected so `[error]` is selectable
   *  from outside. */
  @property({ type: Boolean, reflect: true }) error = false;

  /** Failed-load heading override, forwarded to the nested table. Omitted localizes the table's
   *  own `tableLoadFailed` default. */
  @property({ attribute: 'error-heading', converter: optionalStringConverter }) errorHeading?: string;

  /** Failed-load supporting copy, forwarded to the nested table. */
  @property({ attribute: 'error-description', converter: declaredDefaultConverter('') }) errorDescription = '';

  private readonly slotPresence = new SlotPresenceController(this, { observeLightDom: true });
  private get hasErrorSlot(): boolean { return this.slotPresence.has('error'); }

  /** Forward the nested table's retry as this component's request; a veto keeps both error states. */
  private onTableRetry = (event: CustomEvent<null>): void => {
    if (!this.isCurrentTableEvent(event)) { event.stopPropagation(); event.preventDefault(); return; }
    if (!this.cursorMode) { this.onCountedTableRetry(event); return; }
    event.stopPropagation();
    event.preventDefault();
    this.cursor.handleRetry();
  };

  private onCountedTableRetry = createRetryForwarder(
    (init) => this.emit('lr-retry-request', null, init),
    () => {
      this.error = false;
      this.pageSource.retry();
    },
  );

  /** Density tier for the toolbar's own search field and tag filter, on the library's one size
   *  ladder, in either spelling -- `2xs`/`xs`/`s`/`m`/`l`/`xl`, or Web Awesome's and Shoelace's
   *  `small`/`medium`/`large`. Forwarded verbatim to the composed `<lr-input>` and `<lr-combobox>`,
   *  which is the only way to reach them: each resolves its tier inside its own shadow root, so no
   *  custom property this component could publish would get there. Opt-in: with no size both keep
   *  their own `m` default, and the two stay on the same tier as
   *  each other at every setting so the toolbar row never goes ragged. Forwarded as a property
   *  rather than an attribute, because removing an already-written `size` attribute again would
   *  leave each child's own `size` at `null` instead of back at its own default. Unsupported
   *  values normalize to the omitted state and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter }) size?: LyraSize | undefined;

  /** Accessible name for the region and the inner grid. Defaults to the localized
   *  `documentLibraryLabel` when unset. An explicitly empty string renders as an empty label
   *  rather than falling back. */
  @property({ converter: optionalStringConverter }) label?: string;

  override connectedCallback(): void {
    super.connectedCallback();
    this.cursor.connect();
    if (this.hasUpdated) this.pageSource.connect();
  }

  override disconnectedCallback(): void {
    this.pageSource.invalidateSelection();
    this.cursor.disconnect();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.pageSource.invalidateSelection();
    super.adoptedCallback();
    this.announcements.adopted();
    this.pageSource.adopted();
    this.cursor.adopted();
  }

  /** Whether the latest render produced the tag facet or rendered table rows/headers needing deferred cell children. */
  private rendersTagFilter = false;
  private rendersTableContent = false;

  private ensureTableLazyChildren(): void {
    const table = this.renderRoot.querySelector<
      HTMLElement & { readonly renderRoot?: ParentNode; readonly updateComplete?: Promise<unknown> }
    >('[part="table"]');
    if (!table) return;
    trackLazyChildLoad(
      this,
      Promise.resolve(table.updateComplete).then(() => {
        if (this.isConnected && table.isConnected && table.renderRoot) ensureLazyChildren(this, 'document-library', true, table.renderRoot);
      }),
    );
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.rendersTagFilter) ensureLazyChildren(this, 'document-library', true);
    if (this.rendersTableContent) this.ensureTableLazyChildren();
    if (this.pageSource.announcementInitialized && !this.providerMode && this.documentsTruncated > 0 &&
      (changed.has('documents') || changed.has('maxDocuments'))) {
      this.announcements.announcePolite(
        this.localize('documentLibraryOmitted', undefined, {
          count: this.formatLocaleNumber(this.documentsTruncated),
          pluralCount: this.documentsTruncated,
        }),
      );
    }
    this.cursor.announceAfterUpdate();
    this.pageSource.announceSelectionStatus();
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.explicitRefresh = (this.explicitRefresh ?? 0) + 1;
    super.requestUpdate(...args);
    if (
      this.cursor &&
      !(this.cursor.sortBatch && (args[0] === 'sortKey' || args[0] === 'sortDir')) &&
      (args[0] === undefined ||
        ['cursorSource', 'dataSource', 'sourcePageSize', 'query', 'tagFilter', 'sortKey', 'sortDir', 'filter', 'locale', 'lang', 'loading', 'error'].includes(String(args[0])))
    ) {
      this.cursor.sync();
    }
    if (
      this.pageSource &&
      (args[0] === undefined ||
        ['dataSource', 'sourcePageNumber', 'sourcePageSize', 'query', 'tagFilter', 'sortKey', 'sortDir', 'filter'].includes(String(args[0])))
    ) {
      this.pageSource.sync();
    }
    if (this.pageSource && args[0] === 'selectedDocumentIds') this.pageSource.syncSelection();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.cursor.sync();
    this.pageSource.sync();
    if (this.cursorMode) { this.cursor.acceptPage(); return; }
    if (this.sourceMode) { this.pageSource.acceptPage(); this.pageSource.syncSelection(); return; }
    if (
      (changed.has('documents') || changed.has('selectedDocumentIds') || changed.has('dataSource') || changed.has('cursorSource')) &&
      this.selectedDocumentIds.length > 0
    ) {
      const existing = this.local.documentIdSet;
      const normalized = snapshotLibraryIds(this.selectedDocumentIds.filter((id) => existing.has(id)));
      if (
        normalized.length !== this.selectedDocumentIds.length ||
        normalized.some((id, index) => id !== this.selectedDocumentIds[index])
      ) {
        this.selectedDocumentIds = normalized;
      }
    }
    if (
      (changed.has('documents') || changed.has('tagFilter') || changed.has('dataSource') || changed.has('cursorSource')) &&
      this.tagFilter.length > 0
    ) {
      const availableTags = this.local.tagSet;
      const normalized = snapshotLibraryIds(this.tagFilter.filter((tag) => availableTags.has(tag)));
      if (
        normalized.length !== this.tagFilter.length ||
        normalized.some((tag, index) => tag !== this.tagFilter[index])
      ) {
        this.tagFilter = normalized;
      }
    }
    if (this.hasUpdated && (
      changed.has('query') || changed.has('tagFilter') || changed.has('filter') ||
      changed.has('sortKey') || changed.has('sortDir')
    )) {
      const table = this.renderRoot.querySelector<LyraTable>('[part="table"]');
      if (table) table.page = 1;
    }
  }

  private selectionCountText(): string {
    return this.localize('documentLibrarySelectedCount', undefined, {
      count: this.formatLocaleNumber(this.selectedDocumentIds.length),
      pluralCount: this.selectedDocumentIds.length,
    });
  }

  private normalizeDate(value: Date | string | undefined): Date | undefined {
    if (value === undefined) return undefined;
    const epoch = readDateEpochMs(value);
    if (epoch !== undefined) return Number.isFinite(epoch) ? new Date(epoch) : undefined;
    const date = new Date(value as string);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  private compareDocuments: (a: LibraryDocument, b: LibraryDocument) => number =
    this.defaultCompareDocuments;

  private emitFilterChange(): void {
    if (this.cursorMode) {
      this.emit('lr-query-change', Object.freeze({ query: this.query ?? '', searchTerm: this.query ?? '', tags: Object.freeze([...this.tagFilter]) }));
      return;
    }
    if (this.sourceMode) { this.pageSource.filterEvent = true; return; }
    const tags = Object.freeze([...this.tagFilter]);
    const matchCount = this.local.matchingDocuments.length;
    this.announcements.announcePolite(
      this.localize('viewerSearchMatchCount', undefined, {
        count: this.formatLocaleNumber(matchCount),
        pluralCount: matchCount,
      }),
    );
    this.emit(
      'lr-filter-change',
      Object.freeze({ query: this.query ?? '', searchTerm: this.query ?? '', tags, matchCount }),
    );
  }

  private onSearchInput = (event: CustomEvent<{ value?: unknown } | null | undefined>): void => {
    event.stopPropagation();
    const value = event.detail?.value;
    if (event.target !== event.currentTarget || typeof value !== 'string') return;
    this.query = value;
    if (this.cursorMode) this.cursor.announceTransition = true;
    this.emitFilterChange();
  };

  private onTagFilterChange = (event: Event): void => {
    event.stopPropagation();
    if (event.target !== event.currentTarget) return;
    const combobox = event.currentTarget as LyraCombobox;
    this.tagFilter = Array.isArray(combobox.value) ? combobox.value : [];
    this.emitFilterChange();
    const current = combobox.value;
    if (
      !Array.isArray(current) ||
      current.length !== this.tagFilter.length ||
      this.tagFilter.some((tag, index) => current[index] !== tag)
    ) {
      combobox.value = [...this.tagFilter];
    }
  };

  private isSortKey(value: string): value is LibraryDocumentSortKey {
    return value === 'name' || value === 'version' || value === 'owner' || value === 'freshness' || value === 'updatedAt';
  }

  private onTableSortRequest = (event: CustomEvent<TableSortRequestDetail>): void => {
    event.stopPropagation();
    if (!this.isCurrentTableEvent(event) || !this.isSortKey(event.detail.sortKey)) {
      event.preventDefault();
      return;
    }
    const detail = Object.freeze({
      phase: 'request',
      sortKey: event.detail.sortKey,
      sortDir: event.detail.sortDir,
    } as const);
    if (this.cursorMode) {
      this.cursor.handleSortRequest(event, detail);
      return;
    }
    if (this.emit('lr-sort-request', detail, { cancelable: true }).defaultPrevented) event.preventDefault();
  };

  private onTableSortCommit = (event: CustomEvent<TableSortCommitDetail>): void => {
    event.stopPropagation();
    if (!this.isCurrentTableEvent(event) || !this.isSortKey(event.detail.sortKey)) return;
    if (this.cursorMode || this.cursor.sortProposal) {
      this.cursor.handleSortCommit(event);
      return;
    }
    this.sortKey = event.detail.sortKey;
    this.sortDir = event.detail.sortDir;
    this.emit(
      'lr-sort',
      Object.freeze({ phase: 'commit', sortKey: this.sortKey, sortDir: this.sortDir } as const),
    );
  };

  private isCurrentTableEvent(event: Event): boolean {
    return this.isConnected && event.currentTarget === this.renderRoot.querySelector('[part="table"]');
  }

  private stopOwnedEvent = (event: Event): void => {
    event.stopPropagation();
  };

  /** Row activation opens a document; checkbox controls own selection. Keep the composed table in
   * multiple-selection semantics for truthful `aria-selected`, but contain and roll back its
   * click-anywhere selection behavior at this wrapper boundary. */
  private onTableSelectionChange = (event: CustomEvent): void => {
    event.stopPropagation();
    if (!this.isCurrentTableEvent(event)) return;
    const table = event.currentTarget as HTMLElement & { selectedRowKeys: Iterable<string> };
    table.selectedRowKeys = new Set(this.selectedDocumentIds);
  };

  private openDocument(document: LibraryDocument): void {
    if (this.cursor.documents.has(document) && (!this.cursorMode || !this.cursor.rows.includes(document))) return;
    if (this.sourceBlocked || (this.sourceMode && !this.pageSource.rows.includes(document)) || (this.cursorMode && !this.cursor.rows.includes(document))) return;
    this.emit('lr-open', Object.freeze({ documentId: document.id }));
  }

  /** Whether the selection took the change; a refused one leaves it, and the loaded rows, as they were. */
  private setSelected(ids: Iterable<string>): boolean {
    if (this.sourceSelectionBlocked) return false;
    const previous = this._selectedDocumentIds;
    const next = [...ids];
    const tooMany = next.length > MAX_LIBRARY_COLLECTION_ENTRIES;
    if (next.length > previous.length && (tooMany || (this.providerMode && !fitsSelectionText(next)))) {
      const limit = tooMany ? MAX_LIBRARY_COLLECTION_ENTRIES : previous.length;
      this.announcements.announcePolite(this.localize('retrievalResultsSelectionLimit', undefined, {
        count: this.formatLocaleNumber(limit),
        pluralCount: limit,
      }));
      return false;
    }
    this.selectedDocumentIds = next;
    if (this.cursorMode && (this.cursor.selectionInvalid || this._selectedDocumentIds === previous)) return false;
    if (this.sourceMode) { this.pageSource.selectionEvent = this._selectedDocumentIds; return true; }
    this.announcements.announcePolite(this.selectionCountText());
    const eventIds = Object.freeze([...this.selectedDocumentIds]);
    this.emit('lr-selection-change', Object.freeze({ documentIds: eventIds, selectedRowKeys: eventIds }));
    return true;
  }

  private toggleSelection(document: LibraryDocument, checked: boolean): boolean {
    if ((this.cursorMode || this.cursor.documents.has(document)) && !this.cursor.rows.includes(document)) return false;
    const next = new Set(this.selectedDocumentIds);
    if (checked) next.add(document.id);
    else next.delete(document.id);
    return this.setSelected(next);
  }

  private toggleSelectAll(checked: boolean, visible: LibraryDocument[]): boolean {
    if ((this.cursorMode || this.cursor.batches.has(visible)) && visible !== this.cursor.rows) return false;
    const next = new Set(this.selectedDocumentIds);
    for (const document of visible) {
      if (checked) next.add(document.id);
      else next.delete(document.id);
    }
    return this.setSelected(next);
  }

  private clearSelection = (): void => {
    this.setSelected([]);
  };

  /** @internal */
  protected get selectedIdSet(): ReadonlySet<string> {
    return this.local.selectedIdSet(this._selectedDocumentIds);
  }

  /** @internal */
  protected get allTags(): readonly string[] {
    return this.local.allTags;
  }

  private tagOptionsMemo?: { tags: string[]; options: TemplateResult[] };
  private renderTagOptions(tags: string[]): TemplateResult[] {
    if (this.tagOptionsMemo?.tags !== tags) {
      this.tagOptionsMemo = {
        tags,
        options: tags.slice(0, MAX_TAG_FACETS).map(
          (tag) => html`<lr-option value=${tag}>${this.sourceMode ? this.pageSource.facetLabels.get(tag) ?? tag : tag}</lr-option>`,
        ),
      };
    }
    return this.tagOptionsMemo.options;
  }

  override render(): TemplateResult {
    const authoredLabel = hostAriaLabel(this) ?? this.label;
    const label = authoredLabel === '' ? '' : normalizeLabel(authoredLabel) ?? this.localize('documentLibraryLabel');
    const visible = this.cursorMode ? this.cursor.rows : this.sourceMode ? this.pageSource.rows : this.local.sortedDocuments;
    // A cursor batch owns its composed row DOM, including the table's delegated activation.
    // Legacy routes keep their existing stable table identity; paints retain the accepted batch.
    const tableIdentity = this.cursorMode ? this.cursor.acceptedRows ?? this._cursorSource : undefined;
    const selected = this.local.selectedIdSet(this._selectedDocumentIds);
    const tags = this.cursorMode ? [] : this.sourceMode ? this.pageSource.tags : this.local.allTags;
    const facetTotal = this.sourceMode ? this.pageSource.result?.tags?.total ?? 0 : tags.length;
    const emptyHeading = this.cursorMode && !(this.cursor.pages.state.initial && this.cursorNavigation.atEnd)
      ? this.localize(this.cursorNavigation.atEnd ? 'documentLibraryCursorEnd' : 'documentLibraryCursorEmptyBatch')
      : (this.providerMode ? !this.query && this.tagFilter.length === 0 : this._documents.length === 0)
        ? this.localize('documentLibraryEmptyHeading')
        : this.localize('documentLibraryNoMatchesHeading');

    const omittedTags = this.sourceMode ? facetTotal - tags.length : tags.length - MAX_TAG_FACETS;
    const tableLoading = this.loading || (this.cursorMode && this.cursorNavigation.status === 'loading') || (this.sourceMode && this.pageSource.pages.state.pending);
    const tableError = this.error || (this.cursorMode && this.cursorNavigation.status === 'error') || (this.sourceMode && !!(this.pageSource.failure || this.pageSource.pages.state.error));
    this.rendersTagFilter = tags.length > 0 || (this.sourceMode && this.tagFilter.length > 0);
    this.rendersTableContent = !tableLoading && (visible.length > 0 || tableError);
    return html`<div part="base" role="region" aria-label=${label}>
        ${renderMissingNotice(this)}
        <div part="toolbar">
          <lr-input .strings=${this.strings}
            part="search"
            type="search"
            .size=${this.size ?? 'm'}
            .value=${live(this.query ?? '')}
            placeholder=${this.localize('documentLibrarySearchPlaceholder')}
            aria-label=${this.localize('documentLibrarySearchPlaceholder')}
            @input=${this.stopOwnedEvent}
            @change=${this.stopOwnedEvent}
            @focus=${this.stopOwnedEvent}
            @blur=${this.stopOwnedEvent}
            @lr-input=${this.onSearchInput}
            @lr-change=${this.stopOwnedEvent}
            @lr-change-request=${this.stopOwnedEvent}
            @lr-clear=${this.stopOwnedEvent}
            @lr-invalid=${this.stopOwnedEvent}
            @lr-input-settled=${this.stopOwnedEvent}
          ></lr-input>
          ${this.rendersTagFilter
            ? html`<lr-combobox .strings=${this.strings}
                part="tag-filter"
                multiple
                .size=${this.size ?? 'm'}
                .value=${this.tagFilter}
                placeholder=${this.localize('documentLibraryFilterByTag')}
                aria-label=${this.localize('documentLibraryFilterByTag')}
                @input=${this.stopOwnedEvent}
                @lr-input=${this.stopOwnedEvent}
                @lr-activate=${this.stopOwnedEvent}
                @change=${this.onTagFilterChange}
                @lr-change=${this.stopOwnedEvent}
                @lr-change-request=${this.stopOwnedEvent}
                @lr-show=${this.stopOwnedEvent}
                @lr-after-show=${this.stopOwnedEvent}
                @lr-hide=${this.stopOwnedEvent}
                @lr-after-hide=${this.stopOwnedEvent}
                @lr-filter=${this.stopOwnedEvent}
                @lr-clear=${this.stopOwnedEvent}
                @lr-invalid=${this.stopOwnedEvent}
                @lr-select=${this.stopOwnedEvent}
                @lr-option-change=${this.stopOwnedEvent}
                @lr-input-settled=${this.stopOwnedEvent}
                @focus=${this.stopOwnedEvent}
                @blur=${this.stopOwnedEvent}
              >${this.renderTagOptions(tags)}</lr-combobox>`
            : nothing}
        </div>
        ${!this.providerMode && this.documentsTruncated > 0
          ? html`<p part="limit" role="note">${this.localize('documentLibraryOmitted', undefined, {
              count: this.formatLocaleNumber(this.documentsTruncated),
              pluralCount: this.documentsTruncated,
            })}</p>` : nothing}
        ${omittedTags > 0
          ? html`<p part="limit" role="note">${this.localize('tagFacetLimit', undefined, {
              count: this.formatLocaleNumber(omittedTags), pluralCount: omittedTags,
            })}</p>` : nothing}
        ${this.selectedDocumentIds.length > 0
          ? html`<div part="selection-bar">
              <span part="selection-count">${this.selectionCountText()}</span>
              <button
                type="button"
                part="clear-selection"
                ?disabled=${this.sourceSelectionBlocked}
                @click=${this.clearSelection}
              >${this.localize('documentLibraryClearSelection')}</button>
            </div>`
          : nothing}
        ${this.pageSource.renderSelectionStatus()}
        ${keyed(tableIdentity, html`<lr-table
          part="table"
          exportparts="row, cell, header-cell, document-name, error-row, error-cell, error, error-base, error-icon, error-heading, error-description, error-actions, retry-button"
          aria-label=${label}
          .strings=${this.strings}
          .paginationMode=${this.sourceMode ? 'server' : 'client'}
          .page=${this.sourceMode ? normalizeSourcePageNumber(this.sourcePageNumber, this.sourcePageSize) : 1}
          .pageSize=${this.providerMode ? normalizeSourcePageSize(this.sourcePageSize) : 100}
          .totalItems=${this.sourceMode ? this.sourceTotal ?? 0 : -1}
          .unknownTotal=${this.sourceMode && this.sourceTotal === null}
          .hasNext=${!this.sourceMode || this.sourceTotal !== null}
          .columns=${this.columnBuilder.build(visible, selected)}
          .rows=${visible}
          .rowKey=${documentKey}
          .recycleRows=${true}
          .selectedRowKeys=${selected}
          selection-mode="multiple"
          .sortKey=${this.sortKey}
          .sortDir=${this.sortDir}
          sort-mode="server"
          ?loading=${this.loading || (this.cursorMode && this.cursorNavigation.status === 'loading') || (this.sourceMode && this.pageSource.pages.state.pending)}
          empty-heading=${emptyHeading}
          ?error=${this.error || (this.cursorMode && this.cursorNavigation.status === 'error') || (this.sourceMode && !!(this.pageSource.failure || this.pageSource.pages.state.error))}
          error-heading=${this.errorHeading ?? nothing}
          error-description=${this.errorDescription}
          @lr-sort-request=${this.onTableSortRequest}
          @lr-sort=${this.onTableSortCommit}
          @lr-before-page-change=${this.stopOwnedEvent}
          @lr-page-change=${this.onSourcePage}
          @lr-priority-columns-visibility-change=${this.stopOwnedEvent}
          @lr-selection-change=${this.onTableSelectionChange}
          @lr-retry-request=${this.onTableRetry}
          @lr-row-activate=${(event: CustomEvent<{ row: LibraryDocument }>) => {
            event.stopPropagation();
            if (this.isCurrentTableEvent(event)) this.openDocument(event.detail.row);
          }}
          @lr-row-click=${this.stopOwnedEvent}
        >${this.hasErrorSlot
          ? html`<div slot="error"><slot name="error"></slot></div>`
          : nothing}</lr-table>`)}
        ${this.cursorMode ? this.cursor.renderNavigation() : nothing}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-document-library': LyraDocumentLibrary;
  }
}
