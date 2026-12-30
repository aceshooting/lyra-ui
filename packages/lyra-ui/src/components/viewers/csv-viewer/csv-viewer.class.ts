import type { LyraTabularSource } from '../../../data-sources.js';
export type { LyraTabularColumn, LyraSourceCell, LyraTabularHit, LyraTabularReadRequest, LyraSourceSearchRequest, LyraSourceSearchResult } from '../../../data-sources.js';
/** Host-owned indexed or rectangular source for this viewer. */
export type CsvViewerSource = LyraTabularSource;
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import {
  applyTabularCellRangeAnchor,
  clearTabularSearch,
  createDelimitedParseDiagnostic,
  createLargeTabularIndexedRows,
  createTabularViewerHooks,
  createTabularViewerTransport,
  jumpTabularCell,
  releaseTabularDocument,
  replayTabularSearchAfterLoad,
  runTabularViewerLoad,
  stepTabularSearch,
  stopTabularInternalEvent,
  TABULAR_INDEXED_ROW_THRESHOLD,
  tabularIndexKey,
  TabularJumpTracker,
  tabularMaxRowColumns,
  type TabularIndexedRows,
} from '../../../internal/tabular-viewer-host.js';
import { TabularInputSnapshot, tabularInputLimits } from '../../../internal/tabular-viewer-target.js';
import { snapshotViewerRows } from '../../../internal/delimited-data.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import {
  DEFAULT_MAX_RESOURCE_BYTES,
  LyraUserFacingError,
  yieldViewerTask,
} from '../../../internal/resource-loader.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { TABLE_VIEWER_SOURCE_MESSAGE_KEYS, TableViewerSourceController, TableViewerController, type ResolvedCellHighlight, type TableViewerScrollMode, tableViewerScrollMode } from '../table-viewer-shared.js';
import {
  DocumentAnchorTargetBase as DocumentAnchorTarget,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import type { LyraAnchor, LyraAnchorKind } from '../../../internal/document-anchors.js';
import {
  loadPapaParseCached,
  type PapaParseApi,
} from '../../../internal/papaparse-loader.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { styles } from './csv-viewer.styles.js';
import {
  delimitedCellText as cell,
  parseDelimitedGridYielding,
} from '../../../internal/delimited-data.js';
import type { StyleInfo } from '../../../internal/style-map.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
export type {
  LyraViewerDiagnostic,
  LyraViewerDiagnosticCode,
  LyraViewerDiagnosticEventDetail,
  LyraViewerDiagnosticSeverity,
} from '../viewer-diagnostics.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import {
  viewerSemanticLabel,
  viewerSemanticRole,
} from '../viewer-semantic-owner.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_noData, LYRA_DEFAULT_sourceSearchUnavailable, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_cellHighlightWithLabel, LYRA_DEFAULT_csvViewerLabel, LYRA_DEFAULT_csvViewerUnavailable, LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

type CsvState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; rows: unknown[][] }
  | { kind: 'error'; message: () => string };

/** A rendered header row shifts every raw-grid (1-based, header row included) row number down by
 *  one to reach the matching index into the virtualized body array. */
function headerOffset(hasHeaderRow: boolean): number {
  return hasHeaderRow ? 1 : 0;
}

const EMPTY_ROWS: unknown[][] = [];

export interface LyraCsvViewerEventMap
  extends Omit<LyraAnchorTargetEventMap, 'lr-text-select'> {
  'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  /** Fired whenever the search query, match count, or active match index changes, from
   *  `search()`/`searchNext()`/`searchPrevious()`/`clearSearch()`. */
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
}

class LyraCsvViewerBase extends LyraElement<LyraCsvViewerEventMap> {}

/**
 * Fetches CSV text, parses quoted fields with PapaParse, and virtualizes its rows.
 *
 * Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses the raw file grid, 1-based, with
 * the header row included unless `without-header-row` is set (matching how a spreadsheet app itself
 * labels `A1`) -- `scrollToAnchor()` scrolls the addressed row into view via the virtualized list's
 * `active-item-id`, then scrolls the first addressed column horizontally into view. A `sheet`-qualified
 * anchor never resolves here -- this viewer has no sheets. `highlights` paint as a
 * `part="cell-highlight"` structural cell wrapping a native `part="cell-highlight-action"` button
 * on membership, recomputed per row inside `renderRow()` so a row scrolled out and back in
 * reconstructs its highlight for free, with no persistent DOM to keep in sync.
 * `search()` is a locale-aware case-insensitive substring match over the same stringified cell
 * values `cell()` already renders, ordered row then column.
 *
 * By default, a quote-aware structural scan enforces the 10,000-raw-row, 1,000-column, 1,000,000-cell, and
 * 100-diagnostic ceilings before PapaParse can materialize an amplified result. The peer then runs
 * with streaming row callbacks and the same limits as a second boundary.
 *
 * Row and column ceilings default to 10,000 and 1,000; maxRows/maxColumns can raise them to
 * 100,000 and 10,000. maxBytes defaults to 25 MiB and is bounded at 250 MiB. The 1,000,000-cell
 * ceiling remains independent. The owned `rows` input bypasses fetch and peer parsing; undefined
 * restores src. Header and body columns are windowed together, and anchors reveal hidden columns.
 * Remote parsing yields between admission/materialization passes; parsing itself remains synchronous.
 *
 * @customElement lr-csv-viewer
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or parsing fails, a parser is unavailable, or the
 *   bounded parse exceeds a resource ceiling.
 * @event lr-viewer-diagnostic - Structured, non-fatal PapaParse diagnostics when a partial grid
 *   remains rendered. `detail.diagnostic.cause` contains the bounded diagnostic array.
 * @event lr-highlight-activate - A `highlights` cell was clicked, or activated via Enter/Space
 *   while focused. `detail: { highlightId }`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation. `detail: { query,
 *   matchCount, matchCountExact, activeIndex }`. Search accepts at most 4,096 query code units,
 *   scans at most 4,000,000 cell code units, and retains at most 1,000 matches;
 *   `matchCountExact=false` identifies a ceiling-truncated lower bound.
 * @csspart base - The root wrapper with explicit `aria-busy` loading state.
 * @csspart body - The wrapper around the fetched-state content, capped by `max-height`.
 * @csspart sheet - The named `role="table"` wrapper around the header row and virtualized body. It
 *   scrolls both axes, unless `scroll-mode="page"` leaves that to the page.
 * @csspart rows - The virtualized row list.
 * @csspart header-row - The persistent header, pinned above the scrolling rows, rendered unless
 *   `without-header-row` is set.
 * @csspart data-row - One virtualized data row.
 * @csspart cell - One rendered cell.
 * @csspart cell-highlight - A structural cell covered by a `highlights` entry.
 * @csspart cell-highlight-action - The native button filling a highlighted cell; emits
 *   `lr-highlight-activate` when activated. Its accessible name localizes the complete cell-value
 *   and annotation message through separate `{value}` and `{label}` placeholders.
 * @csspart spinner - The visible tokenized loading treatment and ordinary text label.
 * @csspart error - The error message region.
 * @cssprop --lr-csv-viewer-bg - Background of the viewer frame.
 * @cssprop --lr-csv-viewer-border - Border of the viewer frame.
 * @cssprop --lr-csv-viewer-radius - Corner radius of the viewer frame.
 * @cssprop --lr-csv-viewer-header-row-bg - Background of the column headings.
 * @cssprop [--lr-csv-viewer-highlight-color=var(--lr-color-brand)] - Outline color of a highlighted
 *   cell. The active highlight changes a private warning-color default; an inherited or direct
 *   public value remains authoritative.
 * @cssprop [--lr-csv-viewer-max-height=none] - Maximum block size allocated to `[part="body"]`;
 *   the rows scroll within it below the persistent header. While the token is unset the body is
 *   uncapped but the table, header included, still caps at `var(--lr-size-20rem)`; `fill` lifts both caps. The `maxHeight` property sets this token inline on `[part="base"]`.
 * @cssprop [--lr-csv-viewer-sticky-header-offset=0] - Distance the sticky header row pins below the
 *   top (block-start) edge of the page scrollport under `scroll-mode="page"`, such as the height of
 *   an app shell's own sticky top bar. Ignored in `self` mode, where the header pins at the top of
 *   the viewer's own scrolling body, which nothing outside can cover.
 * @csspart search-status - Notice when a data source has no global search capability.
 * @cssprop [--lr-csv-viewer-cell-action-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a highlighted cell's `[part="cell-highlight-action"]`.
 * @cssprop --lr-csv-viewer-cell-action-active-bg - Pressed background of that action. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraCsvViewer extends DocumentAnchorTarget(LyraCsvViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    cellHighlightWithLabel: LYRA_DEFAULT_cellHighlightWithLabel,
    csvViewerLabel: LYRA_DEFAULT_csvViewerLabel,
    csvViewerUnavailable: LYRA_DEFAULT_csvViewerUnavailable,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    noData: LYRA_DEFAULT_noData,
    sourceSearchUnavailable: LYRA_DEFAULT_sourceSearchUnavailable,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [
    LyraElement.styles,
    styles,
    srOnly,
    viewerLoadingStyles,
  ];

  protected static override readonly identityCollectionObjectProperties = Object.freeze(['dataSource']);
  private _dataSource?: CsvViewerSource;
  /** Optional host-owned full logical source. Takes precedence over legacy inputs; undefined restores
   * them. Reassign, including the same source, or call requestUpdate() after source mutation.
   * Source rows use fixed live --lr-size-3rem geometry; legacy row sizing is unchanged.
   * Column labels are separate from body rows; body row zero appears at display row one without a header and row two with a header.
   * Global search requires the source search capability. */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get dataSource(): CsvViewerSource | undefined { return this._dataSource; }
  set dataSource(value: CsvViewerSource | undefined) {
    const previous = this._dataSource;
    if (value === undefined && previous === undefined) return;
    this._dataSource = value;
    this.provider?.refresh();
    this.transport?.cancel();
    this.requestUpdate('dataSource', previous);
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined && this._dataSource !== undefined) this.provider?.refresh();
    super.requestUpdate(...args);
  }

  /** URL to fetch and parse. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Maximum admitted rows; defaults to 10,000 and can be raised to 100,000. */
  // numeric-guard-exempt: tabularInputLimits bounds the row count before admission.
  @property({ converter: blankNumberConverter(10000), attribute: 'max-rows' }) maxRows = 10000;
  /** Maximum admitted columns; defaults to 1,000 and can be raised to 10,000. */
  // numeric-guard-exempt: tabularInputLimits bounds the column count before admission.
  @property({ converter: blankNumberConverter(1000), attribute: 'max-columns' }) maxColumns = 1000;
  /** Maximum source bytes; defaults to 25 MiB and can be raised to 250 MiB.
   * @default 26214400 */
  // numeric-guard-exempt: tabularInputLimits bounds the byte budget before reading or snapshotting.
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' }) maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;
  private get limits() { return tabularInputLimits(this.maxRows, this.maxColumns, this.maxBytes); }
  private readonly input = new TabularInputSnapshot<unknown[][]>({
    snapshot: (value, limits) => snapshotViewerRows(value, limits.rows, limits.columns, limits.bytes),
    invalid: () => [],
  });
  private get parseLimits() { const { rows, columns } = this.limits; return { maxRows: rows, maxColumns: columns }; }
  /** Owned scalar-cell grid, including its header. Takes precedence over src; undefined restores fetching.
   * Invalid or oversized inputs produce lr-render-error and the localized error state. Replace the array to refresh. */
  @property({ attribute: false, noAccessor: true })
  get rows(): unknown[][] | undefined { return this.input.value; }
  set rows(value: unknown[][] | undefined) {
    const previous = this.input.value;
    // Owned rows supersede `src` at once, so an in-flight fetch can no longer commit or fail.
    if (value !== undefined) this.transport?.cancel();
    if (this.input.assign(value, this.limits)) this.requestUpdate('rows', previous);
  }

  /** Source filename or display name used on the shadow viewer owner when host `aria-label` is
   *  absent. A non-empty host label remains on the host; an explicitly empty one is preserved on
   *  the shadow owner. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  private _withoutHeaderRow = false;
  /** Renders the first parsed row as an ordinary data row instead of the persistent header.
   * In source mode, hides the separate labels and clears the search.
   * @default false
   */
  @property({ type: Boolean, attribute: 'without-header-row', noAccessor: true })
  get withoutHeaderRow(): boolean { return this._withoutHeaderRow; }
  set withoutHeaderRow(value: boolean) {
    const previous = this._withoutHeaderRow;
    if (value === previous) return;
    this._withoutHeaderRow = value;
    if (this.provider?.enabled) this.provider.clearSearch(true);
    else if (typeof this.table?.activeRowKey === 'number') {
      // The active body row keeps its raw row: hiding the header shifts it down one, showing it
      // shifts it up one, and the first row becomes the header itself.
      const key = this.table.activeRowKey + (value ? 1 : -1);
      this.table.activeRowKey = key >= 0 ? key : '';
    }
    this.requestUpdate('withoutHeaderRow', previous);
  }
  /** CSS length that caps the scrollable body; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and `[part="body"]` takes
   * the rest and becomes the single scroller, replacing the `max-height` cap while set. Without it
   * the viewer sits at its content height. Needs a definite parent height: like any percentage,
   * `block-size: 100%` resolves to `auto` against an auto-height parent. Ignored under
   * `scroll-mode="page"`, where the page scrolls. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Select the viewer's scrollport (default) or use the page for both axes. */
  @property({ reflect: true, attribute: 'scroll-mode', converter: tableViewerScrollMode }) scrollMode: TableViewerScrollMode = 'self';

  /** Anchor kinds this viewer resolves via `scrollToAnchor()`. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['cell-range'];

  @state() private fetchState: CsvState = { kind: 'idle' };
  private readonly transport = createTabularViewerTransport(this, {
    lastLoadSrc: () => this.table.lastLoadSrc,
    load: (response, token) => this.readDocument(response, token),
    localize: this.localize.bind(this),
    onError: (failure, message) => {
      this.fetchState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
  });
  private loadLibrary: () => Promise<PapaParseApi | null> = loadPapaParseCached;
  // @renderController TableViewerController
  private readonly table = new TableViewerController<{ row: number; col: number }>(
    this,
    createTabularViewerHooks(this, {
      repaint: () => super.requestUpdate(),
      emitSearch: (detail) => this.emit('lr-search-change', detail),
      emitActivate: (highlightId) => this.emit('lr-highlight-activate', { highlightId }),
      localize: this.localize.bind(this),
      locale: () => this.effectiveLocale,
      schedule: (callback, key) => this.scheduleAfterUpdate(callback, key),
      load: (limitsOnly) => this.load(limitsOnly),
      jump: (match, current) => this.jump.moveForSearch(
        this.movedAnchorGeneration,
        () => current() && this.claimFromAnchors(this.jump.mark),
        (wanted) => this.jumpToCell(match.row, match.col, wanted),
      ),
      tracker: () => this.jump,
      // A genuine disconnect drops the document; the query survives and runs again after the reload.
      teardown: () => this.releaseDocument(),
      ownInput: () => this.input.value,
      ownInputKey: 'rows',
    }),
  );

  // @renderController TableViewerSourceController
  private readonly provider = new TableViewerSourceController(this, this.table, {
    source: () => this.dataSource,
    cancelAnchor: () => this.cancelPendingAnchor(),
    yieldAnchor: () => this.yieldAnchor(),
    beginSearch: () => this.jump.beginSearch(this.anchorMark()),
    claimForSearch: () => this.claimFromAnchors(this.jump.mark),
    workbook: false,
    header: () => !this.withoutHeaderRow,
    columnLimit: () => this.limits.columns,
    locale: () => this.effectiveLocale,
    pageScroll: () => this.scrollMode === 'page',
    localize: key => this.localize(TABLE_VIEWER_SOURCE_MESSAGE_KEYS[key]),
    repaint: () => super.requestUpdate(),
    error: error => this.emit('lr-render-error', { error }),
    emitSearch: detail => this.emit('lr-search-change', detail),
    label: () => hostAriaLabel(this) ?? normalizeLabel(this.name) ?? this.localize('csvViewerLabel'),
    colorVar: '--_lr-csv-viewer-highlight-color',
    headerPart: 'cell',
    activeHighlight: () => this.activeHighlightId,
  });

  constructor() {
    super();
    trackScrollRegions(this, () => {
      const el = this.scrollMode === 'page' ? null : this.renderRoot.querySelector<HTMLElement>('[part="sheet"]');
      return [el && { el, role: false }];
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.table.connected();
    if (this.fetchState.kind === 'loading') this.scheduleAfterUpdate(() => { void this.load(); });
  }

  override disconnectedCallback(): void {
    this.table.disconnecting();
    super.disconnectedCallback();
    this.table.disconnected();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.provider.adopted();
    this.table.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    this.provider.update();
    super.willUpdate(changed); // reaches DocumentAnchorTarget's own willUpdate (declarative `anchor`)
    this.table.willUpdate(changed, this.highlights, this.activeHighlightId, false, this.fetchState); // csv has no sheets
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.table.updated(changed, this.fetchState);
    if (this.isConnected && changed.has('fetchState') && this.dataSource === undefined && this.fetchState.kind === 'loaded') this.emit('lr-load', null);
  }

  private releaseDocument(): void {
    releaseTabularDocument({
      jump: this.jump,
      transport: this.transport,
      table: this.table,
      resetState: () => {
        if (this.fetchState.kind !== 'idle') this.fetchState = { kind: 'idle' };
      },
      onCleared: () => { this.virtualListInputsCache = undefined; },
    });
  }

  private load(limitsOnly = false): Promise<void> {
    this.jump.keepSearch(this.movedAnchorGeneration);
    return runTabularViewerLoad({
      dataSource: this.dataSource,
      src: this.src,
      limitsOnly,
      limits: this.limits,
      input: this.input,
      transport: this.transport,
      table: this.table,
      localize: this.localize.bind(this),
      onRelease: () => this.releaseDocument(),
      onAdmitted: (rows) => {
        this.fetchState = { kind: 'loaded', rows };
      },
      onInputError: (error, message) => {
        this.fetchState = { kind: 'error', message };
        this.emit('lr-render-error', { error });
      },
      onBeginSrc: (src) => {
        this.fetchState = src ? { kind: 'loading' } : { kind: 'idle' };
      },
    });
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const library = await this.loadLibrary();
    if (this.transport.isStale(token)) return;
    if (!library) {
      const message = () => this.localize('csvViewerUnavailable');
      const error = new LyraUserFacingError(message());
      this.fetchState = { kind: 'error', message };
      this.emit('lr-render-error', { error });
      return;
    }
    const source = await this.transport.readText(response, this.limits.bytes);
    if (this.transport.isStale(token)) return;
    const result = await parseDelimitedGridYielding(library, source, this.parseLimits, () => yieldViewerTask(this.ownerDocument.defaultView, () => !this.transport.isStale(token)));
    if (this.transport.isStale(token)) return;
    this.fetchState = { kind: 'loaded', rows: result.data };
    if (!(await replayTabularSearchAfterLoad({ host: this, jump: this.jump, table: this.table, transport: this.transport, token, awaitRender: true }))) return;
    if (result.errors.length) {
      this.emit('lr-viewer-diagnostic', { diagnostic: createDelimitedParseDiagnostic(result.errors) });
    }
  }

  // -- cell highlights -----------------------------------------------------------------------------

  private renderCell(
    value: unknown,
    colIndex: number,
    rowHighlights: ResolvedCellHighlight[],
    role: 'cell' | 'columnheader',
    columnCount: number
  ): TemplateResult {
    return this.table.renderCell(
      cell(value), colIndex, rowHighlights, role, 'cell',
      '--_lr-csv-viewer-highlight-color', this.activeHighlightId, columnCount,
    );
  }

  private renderRow(
    row: unknown[],
    count: number,
    part: 'header-row' | 'data-row',
    rawRow: number,
    window: { columns: number[]; style: StyleInfo },
  ): TemplateResult {
    const rowHighlights = this.table.highlightsForRow(rawRow);
    const header = part === 'header-row';
    return html`<div
      part=${part}
      role=${header ? 'row' : 'presentation'}
      aria-rowindex=${header ? '1' : nothing}
      style=${styleMap(window.style)}
    >
      ${guard([row, window.columns, rowHighlights, this.activeHighlightId, this.effectiveLocale, this.strings, this.localize('highlightWithLabel'), this.localize('cellHighlightWithLabel')], () => window.columns.map((index) =>
        this.renderCell(
          row[index],
          index,
          rowHighlights,
          header ? 'columnheader' : 'cell',
          count
        )
      ))}
    </div>`;
  }

  // -- anchor resolution ---------------------------------------------------------------------------

  /** Identifies the newest cell jump; an older one resuming after an await stops there. */
  private readonly jump = new TabularJumpTracker();

  /** Scrolls raw-grid `(rawRow, col)` into view -- shared by `applyAnchor()` and every search
   *  navigation method, so both stay byte-identical in how a coordinate becomes a scroll. */
  private jumpToCell(rawRow: number, col: number, wanted = (): boolean => true): Promise<boolean> {
    const loadedState = this.fetchState;
    if (loadedState.kind !== 'loaded') return Promise.resolve(false);
    const { rows } = loadedState;
    const header = !this.withoutHeaderRow;
    const columnCount = this.ensureVirtualListCache(rows, header).count;
    if (rawRow < 1 || rawRow > rows.length || col < 0 || col >= columnCount) return Promise.resolve(false);
    return jumpTabularCell({
      host: this,
      table: this.table,
      jump: this.jump,
      isStateCurrent: () => this.fetchState === loadedState && header !== this.withoutHeaderRow && wanted(),
      bodyIndex: rawRow - 1 - headerOffset(header),
      col,
      columnScope: loadedState,
      scrollerSelector: '[part="sheet"]',
      headerRowSelector: '[part="header-row"]',
      scrollColumn: () => this.scrollColumnIntoView(col),
    });
  }

  private async scrollColumnIntoView(col: number): Promise<void> {
    await this.table.scrollColumnIntoView(this.renderRoot, tag('virtual-list'), col);
  }

  protected override anchorSource(): unknown { return this.dataSource ?? this.input.identity ?? this.src; }

  protected override applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const generation = this.anchorGeneration;
    if (this.jump.precedes(generation)) return Promise.resolve(false);
    const wanted = (): boolean => this.claimForAnchor(generation);
    return applyTabularCellRangeAnchor({
      anchor,
      wanted,
      dataSource: this.dataSource,
      provider: this.provider,
      onParsed: (parsed) => this.jumpToCell(parsed.startRow + 1, parsed.startCol, wanted),
    });
  }

  // -- search ---------------------------------------------------------------------------------------

  /** Case-insensitive substring search over every raw-grid cell's stringified value (the same
   *  stringification `cell()` renders), ordered row then column -- the header row is included when
   *  present, the same raw-grid convention `cell-range` anchors use. An empty/whitespace-only query
   *  behaves like `clearSearch()` and resolves `0`. Returns at most 1,000 retained matches;
   *  `lr-search-change.detail.matchCountExact=false` identifies that return as a lower bound. */
  async search(query: string): Promise<number> {
    if (this.dataSource !== undefined) return this.provider.search(query);
    this.jump.beginSearch(this.anchorMark());
    return this.table.runSearch(query, this.fetchState.kind === 'loaded', (visit) => {
      const { rows } = this.fetchState as Extract<CsvState, { kind: 'loaded' }>;
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r]!;
        for (let c = 0; c < row.length; c++)
          if (!visit(cell(row[c]), { row: r + 1, col: c })) return;
      }
    }, this.fetchState);
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `false` (no-op)
   *  when there are no matches. */
  searchNext(): Promise<boolean> {
    this.jump.beginSearch(this.anchorMark());
    return stepTabularSearch(this.dataSource, this.provider, this.table, 1);
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `false` (no-op)
   *  when there are no matches. */
  searchPrevious(): Promise<boolean> {
    this.jump.beginSearch(this.anchorMark());
    return stepTabularSearch(this.dataSource, this.provider, this.table, -1);
  }

  /** Clears the query, matches, and active index, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    clearTabularSearch(this.dataSource, this.provider, this.table, this.jump);
  }

  /** Memoized `<lr-virtual-list>` inputs, keyed on the exact `rows` array reference and whether the
   *  header row renders. Above 10,000 body rows an indexed source wraps `rows` directly without
   *  copying 100k references via `rows.slice(1)`. */
  private virtualListInputsCache?: {
    rows: unknown[][];
    hasHeaderRow: boolean;
    body: unknown[][];
    bodyLength: number;
    indexedSource: TabularIndexedRows | undefined;
    count: number;
  };

  private ensureVirtualListCache(rows: unknown[][], hasHeaderRow: boolean) {
    let cached = this.virtualListInputsCache;
    if (!cached || cached.rows !== rows || cached.hasHeaderRow !== hasHeaderRow) {
      const offset = headerOffset(hasHeaderRow);
      const bodyLength = Math.max(0, rows.length - offset);
      const indexedSource = createLargeTabularIndexedRows(rows, offset);
      cached = {
        rows,
        hasHeaderRow,
        body: indexedSource ? EMPTY_ROWS : hasHeaderRow ? rows.slice(1) : rows,
        bodyLength,
        indexedSource,
        count: tabularMaxRowColumns(rows),
      };
      this.virtualListInputsCache = cached;
    }
    return cached;
  }

  private virtualListInputs(
    rows: unknown[][],
    hasHeaderRow: boolean,
  ) {
    const { body, bodyLength, indexedSource, count } = this.ensureVirtualListCache(rows, hasHeaderRow);
    const window = this.table.columnWindow(this.fetchState, count);
    return {
      body,
      bodyLength,
      indexedSource,
      count,
      window,
      renderItem: this.table.rowRenderer(rows, [count, hasHeaderRow, window.columns, this.activeHighlightId, this.strings], (row, index) =>
        this.renderRow(row as unknown[], count, 'data-row', index + 1 + headerOffset(hasHeaderRow), window)),
    };
  }

  override render(): TemplateResult {
    const label = viewerSemanticLabel(
      this,
      normalizeLabel(this.name) ?? this.localize('csvViewerLabel')
    );
    // Cleared, empty and failed documents never ask for the list, so they must not keep the old rows.
    if (this.fetchState.kind !== 'loaded' || this.fetchState.rows !== this.virtualListInputsCache?.rows)
      this.virtualListInputsCache = undefined;
    let content: TemplateResult;
    if (this.dataSource !== undefined) content = this.provider.render();
    else if (this.fetchState.kind === 'loaded') {
      const rows = this.fetchState.rows;
      if (!rows.length)
        content = html`<p class="empty-note">${this.localize('noData')}</p>`;
      else {
        const hasHeaderRow = !this.withoutHeaderRow;
        const header = hasHeaderRow ? rows[0] : undefined;
        const { body, bodyLength, indexedSource, count, window, renderItem } = this.virtualListInputs(
          rows,
          hasHeaderRow,
        );
        const tableLabel = hostAriaLabel(this)
          ?? normalizeLabel(this.name) ?? this.localize('csvViewerLabel');
        content = html`<div
          part="sheet"
          @scroll=${(event: Event) => this.table.scrollColumns(this.fetchState, event.currentTarget as HTMLElement)}
          role="table"
          aria-label=${tableLabel}
          aria-rowcount=${rows.length}
          aria-colcount=${count}
        >
          ${header
            ? this.renderRow(header, count, 'header-row', 1, window)
            : nothing}<lr-virtual-list
            part="rows"
            style=${styleMap({ 'min-inline-size': window.style['min-inline-size'] })}
            exportparts="data-row:data-row, cell:cell, cell-highlight:cell-highlight, cell-highlight-action:cell-highlight-action"
            .items=${bodyLength <= TABULAR_INDEXED_ROW_THRESHOLD ? body : nothing}
            .source=${indexedSource}
            .renderItem=${renderItem}
            .keyFunction=${bodyLength <= TABULAR_INDEXED_ROW_THRESHOLD ? tabularIndexKey : undefined}
            .activeItemId=${this.table.activeRowKey}
            item-role="row"
            row-index-offset=${hasHeaderRow ? '1' : '0'}
            @lr-load-more=${stopTabularInternalEvent}
            @lr-visible-range-change=${stopTabularInternalEvent}
            @lr-virtual-scroll=${stopTabularInternalEvent}
          ></lr-virtual-list>
        </div>`;
      }
    } else if (this.fetchState.kind === 'loading')
      content = renderViewerLoading(this.localize('loadingDocument'));
    else if (this.fetchState.kind === 'error')
      content = html`<div part="error">${this.fetchState.message()}</div>`;
    else
      content = html`<p class="empty-note">${this.localize(
        'documentPreviewEmpty',
        undefined,
        { type: this.localize('documentPreviewTypeDocument') }
      )}</p>`;
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div
      part="base"
      role=${viewerSemanticRole(this, 'region') ?? nothing}
      style=${styleMap(maxHeight ? { '--lr-csv-viewer-max-height': maxHeight } : {})}
      aria-label=${label ?? nothing}
      aria-busy=${(this.dataSource !== undefined ? this.provider.busy : this.fetchState.kind === 'loading') ? 'true' : 'false'}
    >
      <div part="body">${content}</div>
      ${this.renderAnchorLiveRegion()}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-csv-viewer': LyraCsvViewer;
  }
}
