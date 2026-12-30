import { isDateObject } from '../../../internal/dom-guards.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import {
  applyTabularCellRangeAnchor,
  clearTabularSearch,
  createLargeTabularIndexedRows,
  createTabularViewerHooks,
  createTabularViewerTransport,
  jumpTabularCell,
  releaseTabularDocument,
  replayTabularSearchAfterLoad,
  runTabularViewerLoad,
  stepTabularSearch,
  stopTabularInternalEvent,
  supersededTabularInputs,
  TABULAR_INDEXED_ROW_THRESHOLD,
  tabularIndexKey,
  TabularJumpTracker,
  tabularMaxRowColumns,
  type TabularIndexedRows,
} from '../../../internal/tabular-viewer-host.js';
import type { LyraWorkbookSource } from '../../../data-sources.js';
export type { LyraTabularColumn, LyraSourceCell, LyraTabularHit, LyraTabularReadRequest, LyraSourceSearchRequest, LyraSourceSearchResult, LyraWorkbookHit } from '../../../data-sources.js';
/** Host-owned indexed or rectangular source for this viewer. */
export type SpreadsheetViewerSource = LyraWorkbookSource;
import { TabularInputSnapshot, tabularInputLimits, type TabularInputLimits } from '../../../internal/tabular-viewer-target.js';
import { snapshotViewerRows, ownTableValue } from '../../../internal/delimited-data.js';
import { utf8ByteLength } from '../../../internal/utf8.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { tag } from '../../../internal/prefix.js';
import { isDefinedForRoot, registerForRoot, scopeOf } from '../../../internal/definition-registry.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import {
  assertTableDimensions,
  DEFAULT_MAX_RESOURCE_BYTES,
  LyraResourceLimitError,
  LyraUserFacingError,
  yieldViewerTask,
} from '../../../internal/resource-loader.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { TABLE_VIEWER_SOURCE_MESSAGE_KEYS, TableViewerSourceController, TableViewerController, type ResolvedCellHighlight, type TableViewerScrollMode, tableViewerScrollMode } from '../table-viewer-shared.js';
import {
  DocumentAnchorTargetBase as DocumentAnchorTarget,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import { parseCellRange } from '../../../internal/cell-range.js';
import type { LyraAnchor, LyraAnchorKind } from '../../../internal/document-anchors.js';
import { loadSheetJsCached, type SheetJsApi } from './spreadsheet-loader.js';
import { isZipWorkbook, loadNativeXlsxReaderCached, warnNoSpreadsheetReader, type NativeXlsxReader } from './xlsx-native-support.js';
import { clockTimeDate, isTimeFormatCode } from './number-format-code.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { styles } from './spreadsheet-viewer.styles.js';
import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import {
  viewerSemanticLabel,
  viewerSemanticRole,
} from '../viewer-semantic-owner.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_noData, LYRA_DEFAULT_sourceSearchUnavailable, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_cellHighlightWithLabel, LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_spreadsheetViewerLabel, LYRA_DEFAULT_spreadsheetViewerUnavailable } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Parsed scalar-cell workbook accepted without loading a parser peer. */
export interface SpreadsheetViewerWorkbook {
  sheets: { name: string; rows: unknown[][] }[];
}

interface SpreadsheetSheet {
  name: string;
  rows: unknown[][];
  body: unknown[][];
  bodyLength?: number;
  indexedSource?: TabularIndexedRows;
  columns: number;
  /** Workbook position of the grid's first cell, 0-based; A1 for in-memory input. */
  startRow: number;
  startCol: number;
}
type SpreadsheetState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; sheets: SpreadsheetSheet[] }
  | { kind: 'error'; message: () => string };
const MAX_SPREADSHEET_SHEETS = 256;
const MAX_SPREADSHEET_CELLS = 1_000_000;
const MAX_XLSX_ROW = 1_048_576;
const EMPTY_SHEET_BODY: unknown[][] = [];

function buildSpreadsheetSheet(name: string, rows: unknown[][], startRow = 0, startCol = 0): SpreadsheetSheet {
  const bodyLength = Math.max(0, rows.length - 1);
  const indexedSource = createLargeTabularIndexedRows(rows, 1);
  return {
    name,
    rows,
    body: indexedSource ? EMPTY_SHEET_BODY : rows.slice(1),
    bodyLength,
    indexedSource,
    columns: tabularMaxRowColumns(rows),
    startRow,
    startCol,
  };
}

const GENERAL_NUMBER_STD_OPTIONS: Intl.NumberFormatOptions = Object.freeze({
  useGrouping: false,
  maximumSignificantDigits: 15,
});
const GENERAL_NUMBER_SCI_OPTIONS: Intl.NumberFormatOptions = Object.freeze({
  notation: 'scientific',
  maximumSignificantDigits: 15,
});

interface LocaleCellFormatters {
  readonly locale: string;
  readonly std: Intl.NumberFormat;
  sci?: Intl.NumberFormat;
  readonly dates: Array<Intl.DateTimeFormat | undefined>;
}

let cachedCellFormatters: LocaleCellFormatters | undefined;

function localeCellFormatters(locale: string): LocaleCellFormatters {
  if (cachedCellFormatters?.locale === locale) return cachedCellFormatters;
  cachedCellFormatters = {
    locale,
    std: getNumberFormat(locale, GENERAL_NUMBER_STD_OPTIONS),
    dates: new Array<Intl.DateTimeFormat | undefined>(8),
  };
  return cachedCellFormatters;
}

function formatCellWith(value: unknown, formatters: LocaleCellFormatters): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    const magnitude = value < 0 ? -value : value;
    if (magnitude > 0 && magnitude < 1e-18) {
      formatters.sci ??= getNumberFormat(formatters.locale, GENERAL_NUMBER_SCI_OPTIONS);
      return formatters.sci.format(value);
    }
    return formatters.std.format(value);
  }
  if (isDateObject(value)) {
    // An unparseable date cell has no time to format.
    if (!Number.isFinite(value.getTime())) return '';
    // Date cells carry their wall-clock time in UTC fields. A time-only value falls on day zero,
    // which readers place on 30 or 31 December 1899; any other early day is a real date.
    const dated = value.getUTCFullYear() !== 1899 || value.getUTCMonth() !== 11 || value.getUTCDate() < 30;
    const seconds = value.getUTCSeconds() > 0;
    const timed = !dated || seconds || value.getUTCHours() + value.getUTCMinutes() > 0;
    const mask = (dated ? 4 : 0) | (timed ? 2 : 0) | (seconds ? 1 : 0);
    let df = formatters.dates[mask];
    if (!df) {
      df = getDateTimeFormat(formatters.locale, {
        timeZone: 'UTC',
        dateStyle: dated ? 'medium' : undefined,
        timeStyle: timed ? (seconds ? 'medium' : 'short') : undefined,
      });
      formatters.dates[mask] = df;
    }
    return df.format(value);
  }
  return String(value);
}

export interface LyraSpreadsheetViewerEventMap
  extends Omit<LyraAnchorTargetEventMap, 'lr-text-select'> {
  'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  /** Fired whenever the search query, match count, or active match index changes, from
   *  `search()`/`searchNext()`/`searchPrevious()`/`clearSearch()`. */
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
}

class LyraSpreadsheetViewerBase extends LyraElement<LyraSpreadsheetViewerEventMap> {}

/**
 * Fetches and renders Excel workbooks (`.xlsx`, `.xlsm`, `.xlsb`, legacy `.xls`) and `.ods` files with
 * virtualized rows and sheet tabs.
 * Parsing uses the optional `xlsx` (SheetJS) peer. If it cannot load, a built-in `.xlsx`/`.xlsm`
 * reader on the optional `fflate` and `saxes` peers reads strings, numbers, booleans, error codes
 * and number-format dates, rendering other number formats as plain numbers.
 *
 * Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses one sheet's cells, 1-based, with
 * its (always-present) header row included. For a loaded file the address is the one the workbook
 * itself uses, also when the used range of the sheet starts below or beside `A1`; for `workbook`
 * and `dataSource`, `A1` is the first cell of the supplied rows.
 * The target sheet resolves from the anchor's own `sheet` field (falling back to a `Sheet!`-prefixed
 * `range`, then the currently active sheet when neither is set); `scrollToAnchor()` switches
 * `<lr-tab-group>`'s `active` tab first when the resolved sheet isn't already active, then scrolls the
 * addressed row into view via the virtualized list's `active-item-id`, then scrolls the first addressed
 * column horizontally into view. `highlights` paint a structural `part="cell-highlight"` cell
 * wrapping a focusable native `part="cell-highlight-action"` button, recomputed per row inside
 * `renderRow()` so a row scrolled out and back in reconstructs its highlight for free, with no
 * persistent DOM to keep in sync. `search()` is a case-insensitive
 * substring match over every sheet's stringified cell values (the same stringification `cell()`
 * already renders), ordered sheet then row then column, switching tabs as navigation crosses sheets.
 * Cells render through their number formats; dates and General numbers use the effective locale,
 * General numbers at up to 15 significant digits; a non-finite number renders as a blank cell.
 * By default, each sheet's used range is limited to 10,000 rows and 1,000 columns before it is expanded; a
 * workbook additionally retains at most 256 sheets and 1,000,000 aggregate cells. Internal tab and
 * virtual-list lifecycle events stay contained inside the viewer.
 *
 * Row and column ceilings default to 10,000 and 1,000; maxRows/maxColumns can raise them to
 * 100,000 and 10,000. maxBytes defaults to 25 MiB and is bounded at 250 MiB. The 1,000,000-cell
 * ceiling remains independent. The owned `workbook` input bypasses fetch and peer parsing; undefined
 * restores src. Header and body columns are windowed together, and anchors reveal hidden columns.
 * Remote parsing yields between admission/materialization passes; parsing itself remains synchronous.
 *
 * @customElement lr-spreadsheet-viewer
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or parsing fails.
 * @event lr-highlight-activate - A `highlights` cell was clicked, or activated via Enter/Space
 *   while focused. `detail: { highlightId }`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation. `detail: { query,
 *   matchCount, matchCountExact, activeIndex }`. Search accepts at most 4,096 query code units,
 *   scans at most 4,000,000 cell code units, and retains at most 1,000 matches;
 *   `matchCountExact=false` identifies a ceiling-truncated lower bound.
 * @csspart base - The root wrapper.
 * @csspart body - The scrollable wrapper around the fetched-state content, capped by `max-height`.
 * @csspart tabs - The sheet-switching `<lr-tab-group>`, rendered only for a multi-sheet workbook;
 *   its `lr-tab-show`/`lr-tab-hide` lifecycle events do not escape this viewer.
 * @csspart sheet - The wrapper around one sheet's header row and virtualized body. It scrolls both
 *   axes, unless `scroll-mode="page"` leaves that to the page.
 * @csspart rows - The virtualized row list.
 * @csspart header-row - A sheet's header row.
 * @csspart data-row - One virtualized data row.
 * @csspart cell - One rendered cell.
 * @csspart cell-highlight - A structural cell covered by a `highlights` entry.
 * @csspart cell-highlight-action - The native button filling a highlighted cell -- focusable,
 *   emits `lr-highlight-activate` on click or Enter/Space. Its accessible name localizes the
 *   complete cell-value and annotation message through separate `{value}` and `{label}`
 *   placeholders.
 * @csspart spinner - Visible ordinary loading content with a motion-safe progress indicator.
 * @csspart error - The error message region, and the notice, above the content, that a part of the viewer could not be loaded.
 * @cssprop --lr-spreadsheet-viewer-bg - Background of the viewer frame.
 * @cssprop --lr-spreadsheet-viewer-border - Border of the viewer frame.
 * @cssprop --lr-spreadsheet-viewer-radius - Corner radius of the viewer frame.
 * @cssprop --lr-spreadsheet-viewer-header-row-bg - Background of the column headings.
 * @cssprop [--lr-spreadsheet-viewer-highlight-color=var(--lr-color-brand)] - Outline color of a
 *   highlighted cell. The active highlight changes a private warning-color default; an inherited
 *   or direct public value remains authoritative.
 * @cssprop [--lr-spreadsheet-viewer-highlight-outline-offset=calc(-1 * var(--lr-border-width-medium))] -
 *   Outline offset of a highlighted cell.
 * @cssprop [--lr-spreadsheet-viewer-max-height=none] - Maximum block size of `[part="body"]`
 *   before it scrolls internally. The `maxHeight` property sets this token inline on
 *   `[part="base"]`.
 * @cssprop [--lr-spreadsheet-viewer-sticky-header-offset=0] - Distance the sticky header row pins below the
 *   top (block-start) edge of the page scrollport under `scroll-mode="page"`, such as the height of
 *   an app shell's own sticky top bar. Ignored in `self` mode, where the header pins at the top of
 *   the viewer's own scrolling body, which nothing outside can cover.
 * @csspart search-status - Notice when a data source has no global search capability.
 * @cssprop [--lr-spreadsheet-viewer-cell-action-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a highlighted cell's `[part="cell-highlight-action"]`.
 * @cssprop --lr-spreadsheet-viewer-cell-action-active-bg - Pressed background of that action. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraSpreadsheetViewer extends DocumentAnchorTarget(
  LyraSpreadsheetViewerBase
) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    cellHighlightWithLabel: LYRA_DEFAULT_cellHighlightWithLabel,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    noData: LYRA_DEFAULT_noData,
    sourceSearchUnavailable: LYRA_DEFAULT_sourceSearchUnavailable,
    spreadsheetViewerLabel: LYRA_DEFAULT_spreadsheetViewerLabel,
    spreadsheetViewerUnavailable: LYRA_DEFAULT_spreadsheetViewerUnavailable,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerLoadingStyles, srOnly];
  protected static override readonly identityCollectionObjectProperties = Object.freeze(['dataSource']);
  private _dataSource?: SpreadsheetViewerSource;
  /** Optional host-owned full logical source. Takes precedence over legacy inputs; undefined restores
   * them. Reassign, including the same source, or call requestUpdate() after source mutation.
   * Source rows use fixed live --lr-size-3rem geometry; legacy row sizing is unchanged.
   * Column labels are separate from body rows; body row zero appears at display row two.
   * Global search requires the source search capability. */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get dataSource(): SpreadsheetViewerSource | undefined { return this._dataSource; }
  set dataSource(value: SpreadsheetViewerSource | undefined) {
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
  private readonly input = new TabularInputSnapshot<SpreadsheetViewerWorkbook>({
    snapshot: (value, limits) => this.snapshotWorkbook(value, limits),
    invalid: () => ({ sheets: [] }),
  });
  /** Owned parsed workbook of scalar-cell grids. Takes precedence over src; undefined restores fetching.
   * At most 256 sheets and 1,000,000 aggregate cells are accepted. Invalid input reports lr-render-error. */
  @property({ attribute: false, noAccessor: true })
  get workbook(): SpreadsheetViewerWorkbook | undefined { return this.input.value; }
  set workbook(value: SpreadsheetViewerWorkbook | undefined) {
    const previous = this.input.value;
    // An owned workbook supersedes a fetch still in flight; retire it before that fetch can paint.
    if (value !== undefined) this.transport?.cancel();
    if (this.input.assign(value, this.limits)) this.requestUpdate('workbook', previous);
  }
  private snapshotWorkbook(value: SpreadsheetViewerWorkbook, limits: TabularInputLimits): SpreadsheetViewerWorkbook {
    const source = ownTableValue(value, 'sheets');
    if (!Array.isArray(source)) throw new TypeError('Invalid workbook sheets.');
    if (source.length > MAX_SPREADSHEET_SHEETS) throw new LyraResourceLimitError();
    const budget = { cells: 0, bytes: 0 };
    const sheets: SpreadsheetViewerWorkbook['sheets'] = [];
    for (let index = 0; index < source.length; index++) {
      const sheet = ownTableValue(source, String(index));
      const name = ownTableValue(sheet, 'name');
      if (typeof name !== 'string') throw new TypeError('Invalid sheet name.');
      if (name.length > limits.bytes - budget.bytes) throw new LyraResourceLimitError();
      budget.bytes += utf8ByteLength(name);
      if (budget.bytes > limits.bytes) throw new LyraResourceLimitError();
      const rows = snapshotViewerRows(ownTableValue(sheet, 'rows'), limits.rows, limits.columns, limits.bytes, budget);
      sheets.push(Object.freeze({ name, rows }));
    }
    return Object.freeze({ sheets: Object.freeze(sheets) as SpreadsheetViewerWorkbook['sheets'] });
  }

  /** Source filename or display name, used as the viewer's accessible name. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** A CSS `max-height`; invalid values are ignored. */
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

  @state() private fetchState: SpreadsheetState = { kind: 'idle' };
  /** Index into `fetchState.sheets` of the sheet currently shown -- bound to `<lr-tab-group>`'s own
   *  `active` (as `sheet-${index}`), and switched by `scrollToAnchor()`/search navigation whenever
   *  a match lives on a different sheet. */
  @state() private activeSheetIndex = 0;
  /** The sheet that owns `table.activeRowKey`, the row last scrolled into view. */
  @state() private activeRowSheet = 0;
  /** Identifies the newest cell jump; an older one resuming after an await stops there. */
  private readonly jump = new TabularJumpTracker();
  /** Inputs a higher-precedence input currently supersedes, so writing them neither reloads nor resets. */
  private supersededInputs(): readonly string[] {
    return supersededTabularInputs(this.dataSource, this.input.value, 'workbook');
  }
  private readonly transport = createTabularViewerTransport(this, {
    lastLoadSrc: () => this.table.lastLoadSrc,
    load: (response, token) => this.readDocument(response, token),
    localize: this.localize.bind(this),
    onError: (failure, message) => {
      this.fetchState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
  });
  private loadLibrary: () => Promise<SheetJsApi | null> = loadSheetJsCached;
  /** The built-in reader, consulted only when the SheetJS peer is unavailable. */
  private loadNativeReader: () => Promise<NativeXlsxReader | null> = loadNativeXlsxReaderCached;
  // @renderController TableViewerController
  private readonly table = new TableViewerController<{ sheetIndex: number; row: number; col: number }>(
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
        (wanted) => this.jumpToCell(match.sheetIndex, match.row, match.col, wanted),
      ),
      tracker: () => this.jump,
      // A genuine disconnect drops the grid (the query survives and re-runs after the reload).
      teardown: () => this.releaseDocument(),
      ownInput: () => this.input.value,
      ownInputKey: 'workbook',
    }),
  );

  private readonly lazyParts = new LazyPartFailures(this, () => this.table.announcements, () => this.localize('agentQuestionFormLoadFailed'));
  // @renderController TableViewerSourceController
  private readonly provider = new TableViewerSourceController(this, this.table, {
    source: () => this.dataSource,
    cancelAnchor: () => this.cancelPendingAnchor(),
    yieldAnchor: () => this.yieldAnchor(),
    beginSearch: () => this.jump.beginSearch(this.anchorMark()),
    claimForSearch: () => this.claimFromAnchors(this.jump.mark),
    workbook: true,
    // The active sheet's table renders inside its own panel, as on the in-memory path, so the
    // selected tab controls the panel that holds it.
    renderSheetTabs: (names, active, select, content) => html`<lr-tab-group ?fill-body=${this.scrollMode !== 'page'} part="tabs" .active=${`source-${active}`}
      .strings=${this.strings}
      @lr-activate=${stopTabularInternalEvent} @lr-tab-hide=${stopTabularInternalEvent} @lr-tab-group-select-request=${stopTabularInternalEvent}
      @lr-tab-show=${(event: CustomEvent<{ name: string }>) => {
        event.stopPropagation(); select(Number(event.detail.name.slice(7)));
      }}>${names.map((name, index) => html`<lr-tab panel=${`source-${index}`} .strings=${this.strings}>${normalizeLabel(name) ?? getNumberFormat(this.effectiveLocale).format(index + 1)}</lr-tab>`)}${names.map((_name, index) =>
        html`<lr-tab-panel ?fill=${this.scrollMode !== 'page'} name=${`source-${index}`}>${index === active ? content : nothing}</lr-tab-panel>`)}</lr-tab-group>`,
    header: () => true,
    columnLimit: () => this.limits.columns,
    locale: () => this.effectiveLocale,
    pageScroll: () => this.scrollMode === 'page',
    localize: key => this.localize(TABLE_VIEWER_SOURCE_MESSAGE_KEYS[key]),
    repaint: () => super.requestUpdate(),
    error: error => this.emit('lr-render-error', { error }),
    emitSearch: detail => this.emit('lr-search-change', detail),
    format: value => formatCellWith(value, localeCellFormatters(this.effectiveLocale)),
    label: () => hostAriaLabel(this) ?? normalizeLabel(this.name) ?? this.localize('spreadsheetViewerLabel'),
    colorVar: '--_lr-spreadsheet-viewer-highlight-color',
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
    this.table.willUpdate(changed, this.highlights, this.activeHighlightId, true, this.fetchState);
    const superseded = this.supersededInputs();
    if (['src', 'workbook', 'dataSource'].some(key => changed.has(key) && !superseded.includes(key))) this.activeSheetIndex = 0;
    // A reload of the same input (a limit change, a refresh) can yield fewer sheets.
    if (this.fetchState.kind === 'loaded' && this.activeSheetIndex >= this.fetchState.sheets.length) this.activeSheetIndex = 0;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.dataSource !== undefined || this.fetchState.kind === 'loaded') {
      void this.lazyParts.children('spreadsheet-viewer');
    } else if (this.fetchState.kind !== 'loading') this.lazyParts.forget('children');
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
      onCleared: () => { this.activeSheetIndex = 0; },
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
      onAdmitted: (workbook) => {
        this.fetchState = { kind: 'loaded', sheets: workbook.sheets.map(sheet => buildSpreadsheetSheet(sheet.name, sheet.rows)) };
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
    // SheetJS stays the reader whenever it loads; the built-in reader only replaces a missing peer.
    const nativeReader = library ? null : await this.loadNativeReader();
    if (this.transport.isStale(token)) return;
    if (!library && !nativeReader) {
      this.showUnavailable();
      return;
    }
    const received = await this.transport.readArrayBuffer(response, this.limits.bytes);
    if (this.transport.isStale(token)) return;
    // The built-in reader parses Office Open XML only; a legacy binary workbook still needs SheetJS.
    if (!library && !isZipWorkbook(new Uint8Array(received, 0, Math.min(4, received.byteLength)))) {
      this.showUnavailable();
      return;
    }
    const maxUncompressedBytes = Math.max(100 * 1024 * 1024, this.limits.bytes);
    const maxXmlNodes = this.limits.rows > 10_000
      ? Math.min(4_000_000, this.limits.rows * 40)
      : 1_000_000;
    const { assertXlsxArchiveWithinLimits, readableSpreadsheetSource, requiresSheetJsZipReader } =
      await import('./xlsx-resource-guard.js');
    if (this.transport.isStale(token)) return;
    const source = readableSpreadsheetSource(received, this.limits.bytes);
    const isPackage = await assertXlsxArchiveWithinLimits(source, undefined, maxUncompressedBytes, {
      signal: token.signal,
      maxRows: this.limits.rows,
      maxXmlNodes,
    });
    await yieldViewerTask(this.ownerDocument.defaultView, () => !this.transport.isStale(token));
    if (this.transport.isStale(token)) return;
    if (!library) {
      // Binary .xlsb and OpenDocument .ods workbooks require SheetJS; only XML .xlsx/.xlsm workbooks
      // can fall back to the built-in reader.
      if (requiresSheetJsZipReader(source)) {
        this.showUnavailable();
        return;
      }
      await this.readNativeWorkbook(nativeReader!, source, token);
      return;
    }
    const read = (sheetRows: number, sheets?: number[]) => library.read(source, {
      type: 'array',
      cellDates: true,
      cellNF: true,
      sheetRows,
      sheets,
    });
    const { rows: maxRows, columns: maxColumns } = this.limits;
    if (isPackage) {
      const { assertSheetPartsWithinLimits } = await import('./xlsx-sheet-guard.js');
      if (this.transport.isStale(token)) return;
      assertSheetPartsWithinLimits(library.read(source, { type: 'array', sheets: [], bookFiles: true }), {
        sheets: MAX_SPREADSHEET_SHEETS, nodes: maxXmlNodes, bytes: maxUncompressedBytes,
      });
    }
    const workbook = read(maxRows + 1);
    if (this.transport.isStale(token)) return;
    const sheetNames = workbook.SheetNames;
    if (
      !Array.isArray(sheetNames) ||
      !sheetNames.every((name) => typeof name === 'string')
    ) {
      throw new Error('The xlsx peer returned a malformed workbook.');
    }
    if (sheetNames.length > MAX_SPREADSHEET_SHEETS) {
      throw new LyraResourceLimitError(
        'The spreadsheet contains too many sheets.'
      );
    }
    const sheetOf = (book: typeof workbook, name: string): Record<string, unknown> => {
      const own = typeof book.Sheets === 'object' && book.Sheets !== null && Object.hasOwn(book.Sheets, name)
        ? book.Sheets[name] : undefined;
      return (typeof own === 'object' && own !== null ? own : {}) as Record<string, unknown>;
    };
    // SheetJS counts from row 1, even when the table starts lower. Re-read only clipped
    // tables that fit the limits, in one pass ending at their last worksheet row.
    const tables = sheetNames.map((name) => sheetOf(workbook, name));
    const shifted: number[] = [];
    let lastRow = 0;
    for (const [index, sheet] of tables.entries()) {
      if (typeof sheet['!fullref'] !== 'string') continue;
      const full = parseCellRange(sheet['!fullref']);
      if (!full || full.startRow === 0 || full.endRow <= maxRows) continue;
      const rows = full.endRow - full.startRow + 1;
      const columns = full.endCol - full.startCol + 1;
      // When even the first row is beyond the read window, SheetJS can report an empty A1.
      if (full.startRow > maxRows) assertTableDimensions(rows, columns, maxRows, maxColumns);
      if (rows > maxRows || columns > maxColumns || full.endRow >= MAX_XLSX_ROW) continue;
      shifted.push(index);
      lastRow = Math.max(lastRow, full.endRow + 1);
    }
    if (shifted.length) {
      const complete = read(lastRow, shifted);
      if (this.transport.isStale(token)) return;
      for (const index of shifted) tables[index] = sheetOf(complete, sheetNames[index]!);
    }
    const sheets: SpreadsheetSheet[] = [];
    let totalCells = 0;
    for (const [index, name] of sheetNames.entries()) {
      await yieldViewerTask(this.ownerDocument.defaultView, () => !this.transport.isStale(token));
      const sheet = tables[index]!;
      // `sheet_to_json` visits every cell of `!ref`; when `sheetRows` actually hits the row ceiling
      // on a sheet starting past row 1, `!ref` can span <= `limits.rows` rows while `!fullref` holds
      // the truncated range (unlike a bloated `<dimension>` with few populated cells, where `endRow`
      // stays below the ceiling).
      const range = parseCellRange(String(sheet['!ref'] ?? 'A1'));
      if (!range) throw new Error('The xlsx peer returned a malformed workbook.');
      const rowCount = range.endRow - range.startRow + 1;
      const columnCount = range.endCol - range.startCol + 1;
      assertTableDimensions(rowCount, columnCount, this.limits.rows, this.limits.columns);
      if (typeof sheet['!fullref'] === 'string' && range.endRow >= this.limits.rows) {
        const full = parseCellRange(sheet['!fullref']);
        if (!full) throw new Error('The xlsx peer returned a malformed workbook.');
        assertTableDimensions(full.endRow - full.startRow + 1, full.endCol - full.startCol + 1, this.limits.rows, this.limits.columns);
      }
      totalCells += rowCount * columnCount;
      if (totalCells > MAX_SPREADSHEET_CELLS) {
        throw new LyraResourceLimitError(
          'The spreadsheet contains too many expanded cells.'
        );
      }
      // Formatted numbers render as the workbook shows them; General numbers stay numeric.
      for (const value of Object.values(sheet)) {
        if (typeof value !== 'object' || value === null) continue;
        const formatted = value as { t?: unknown; z?: unknown; w?: unknown; v?: unknown };
        // An unparseable date keeps the text the workbook itself displays for it.
        if (formatted.t === 'd' && !(isDateObject(formatted.v) && Number.isFinite(formatted.v.getTime())) && typeof formatted.w === 'string') {
          formatted.t = 's';
          formatted.v = formatted.w;
          continue;
        }
        if (isDateObject(formatted.v) && typeof formatted.z === 'string' && isTimeFormatCode(formatted.z)) {
          formatted.v = clockTimeDate(formatted.v);
          continue;
        }
        if (formatted.t === 'n' && formatted.z !== undefined && formatted.z !== 'General' && typeof formatted.w === 'string') {
          formatted.t = 's';
          formatted.v = formatted.w;
        }
      }
      const rows = library.utils.sheet_to_json(sheet, {
        header: 1,
        UTC: true,
      }) as unknown[][];
      sheets.push(buildSpreadsheetSheet(name, rows, range.startRow, range.startCol));
    }
    if (!this.transport.isStale(token)) {
      await this.ensureLoadedChildDefinitions(sheets);
      if (this.transport.isStale(token)) return;
      this.fetchState = { kind: 'loaded', sheets };
      await replayTabularSearchAfterLoad({ host: this, jump: this.jump, table: this.table, transport: this.transport, token });
    }
  }

  /** Ensures deferred child definitions are registered before loaded content renders them. */
  private async ensureLoadedChildDefinitions(
    sheets: readonly { readonly rows: readonly unknown[] }[],
  ): Promise<void> {
    const defined = (name: string): boolean => isDefinedForRoot(this.renderRoot, tag(name));
    const missingVirtualList = sheets.some((sheet) => sheet.rows.length > 0) && !defined('virtual-list');
    const missingTabs = sheets.length > 1 && !(defined('tab-group') && defined('tab') && defined('tab-panel'));
    if (!missingVirtualList && !missingTabs) return;
    // A scope brings its own definitions; without them the document cannot be shown.
    if (scopeOf(this.renderRoot)) {
      await registerForRoot(this.renderRoot, [...(missingVirtualList ? ['virtual-list'] : []), ...(missingTabs ? ['tab-group', 'tab', 'tab-panel'] : [])].map((name) => tag(name)), () => Promise.resolve());
      return;
    }
    const probe = this.ownerDocument.createElement('div');
    if (missingVirtualList) probe.append(this.ownerDocument.createElement(tag('virtual-list')));
    if (missingTabs) {
      probe.append(
        this.ownerDocument.createElement(tag('tab-group')),
        this.ownerDocument.createElement(tag('tab')),
        this.ownerDocument.createElement(tag('tab-panel')),
      );
    }
    const pending = this.lazyParts.children('spreadsheet-viewer', probe);
    if (pending) await pending;
  }

  /** Neither SheetJS nor the built-in reader can read this workbook. */
  private showUnavailable(): void {
    warnNoSpreadsheetReader();
    const message = () => this.localize('spreadsheetViewerUnavailable');
    const error = new LyraUserFacingError(message());
    this.fetchState = { kind: 'error', message };
    this.emit('lr-render-error', { error });
  }

  private async readNativeWorkbook(reader: NativeXlsxReader, source: ArrayBuffer, token: ViewerSourceToken): Promise<void> {
    const parsed = await reader.read(source, {
      maxRows: this.limits.rows,
      maxColumns: this.limits.columns,
      maxCells: MAX_SPREADSHEET_CELLS,
      maxSheets: MAX_SPREADSHEET_SHEETS,
      maxExpandedBytes: Math.max(100 * 1024 * 1024, this.limits.bytes),
    }, async () => {
      await yieldViewerTask(this.ownerDocument.defaultView, () => !this.transport.isStale(token));
      return !this.transport.isStale(token);
    });
    if (!parsed || this.transport.isStale(token)) return;
    await this.ensureLoadedChildDefinitions(parsed);
    if (this.transport.isStale(token)) return;
    this.fetchState = {
      kind: 'loaded',
      sheets: parsed.map(({ name, rows, startRow, startCol }) => buildSpreadsheetSheet(name, rows, startRow, startCol)),
    };
    await replayTabularSearchAfterLoad({ host: this, jump: this.jump, table: this.table, transport: this.transport, token });
  }

  // -- cell highlights -----------------------------------------------------------------------------

  private renderCell(
    value: unknown,
    colIndex: number,
    rowHighlights: ResolvedCellHighlight[],
    role: 'cell' | 'columnheader',
    columnCount: number,
    formatters: LocaleCellFormatters,
    startCol: number,
  ): TemplateResult {
    return this.table.renderCell(
      formatCellWith(value, formatters), colIndex, rowHighlights, role, 'cell',
      '--_lr-spreadsheet-viewer-highlight-color', this.activeHighlightId, columnCount, startCol,
    );
  }

  private renderRow(
    row: unknown[],
    count: number,
    part: 'header-row' | 'data-row',
    rawRow: number,
    sheet: SpreadsheetSheet,
    window: { columns: number[]; style: StyleInfo },
    formatters: LocaleCellFormatters,
  ): TemplateResult {
    const rowHighlights = this.table.highlightsForRow(rawRow + sheet.startRow, sheet.name);
    const header = part === 'header-row';
    return html`<div
      part=${part}
      role=${header ? 'row' : 'presentation'}
      aria-rowindex=${header ? '1' : nothing}
      style=${styleMap(window.style)}
      >${guard([row, window.columns, rowHighlights, this.activeHighlightId, this.effectiveLocale, this.strings, this.localize('highlightWithLabel'), this.localize('cellHighlightWithLabel')], () => window.columns.map((index) =>
        this.renderCell(
          row[index],
          index,
          rowHighlights,
          header ? 'columnheader' : 'cell',
          count,
          formatters,
          sheet.startCol,
        )
      ))}</div
    >`;
  }

  private renderSheet(sheet: SpreadsheetSheet, index: number): TemplateResult {
    const header = sheet.rows[0];
    if (!header)
      return html`<p class="empty-note">${this.localize('noData')}</p>`;
    const count = sheet.columns;
    const window = this.table.columnWindow(sheet.name, count);
    const formatters = localeCellFormatters(this.effectiveLocale);
    const bodyLength = sheet.bodyLength ?? sheet.body.length;
    const indexedSource = sheet.indexedSource ?? this.table.indexedSource(sheet.body);
    return html`<div
      part="sheet"
      @scroll=${(event: Event) => this.table.scrollColumns(sheet.name, event.currentTarget as HTMLElement)}
      data-sheet-index=${index}
      role="table"
      aria-label=${normalizeLabel(sheet.name) ?? hostAriaLabel(this) ?? this.localize('spreadsheetViewerLabel')}
      aria-rowcount=${sheet.rows.length}
      aria-colcount=${count}
    >
      ${this.renderRow(
        header,
        count,
        'header-row',
        1,
        sheet,
        window,
        formatters,
      )}<lr-virtual-list
        part="rows"
        style=${styleMap({ 'min-inline-size': window.style['min-inline-size'] })}
        exportparts="data-row:data-row, cell:cell, cell-highlight:cell-highlight, cell-highlight-action:cell-highlight-action"
        data-sheet-index=${index}
        .items=${guard([sheet.body], () => bodyLength <= TABULAR_INDEXED_ROW_THRESHOLD ? sheet.body : nothing)}
        .source=${indexedSource}
        .renderItem=${this.table.rowRenderer(sheet, [window.columns, this.activeHighlightId, this.strings], (row: unknown, bodyIndex: number) =>
          this.renderRow(
            row as unknown[],
            count,
            'data-row',
            bodyIndex + 2,
            sheet,
            window,
            formatters,
          ))}
        .keyFunction=${bodyLength <= TABULAR_INDEXED_ROW_THRESHOLD ? tabularIndexKey : undefined}
        .activeItemId=${index === this.activeRowSheet ? this.table.activeRowKey : ''}
        item-role="row"
        row-index-offset="1"
        @lr-load-more=${stopTabularInternalEvent}
        @lr-visible-range-change=${stopTabularInternalEvent}
        @lr-virtual-scroll=${stopTabularInternalEvent}
      ></lr-virtual-list>
    </div>`;
  }

  private renderLoaded(sheets: SpreadsheetSheet[]): TemplateResult {
    if (!sheets.length)
      return html`<p class="empty-note">${this.localize('noData')}</p>`;
    if (sheets.length === 1) return this.renderSheet(sheets[0]!, 0);
    return html`<lr-tab-group
      ?fill-body=${this.scrollMode !== 'page'}
      .strings=${this.strings}
      @lr-activate=${stopTabularInternalEvent}
      @lr-tab-group-select-request=${stopTabularInternalEvent}
      part="tabs"
      .active=${`sheet-${this.activeSheetIndex}`}
      @lr-tab-hide=${stopTabularInternalEvent}
      @lr-tab-show=${this.onTabsChange}
      >${sheets.map(
        (sheet, index) =>
          html`<lr-tab panel=${`sheet-${index}`} .strings=${this.strings}>${normalizeLabel(sheet.name) ?? getNumberFormat(this.effectiveLocale).format(index + 1)}</lr-tab>`
      )}${sheets.map(
        (sheet, index) =>
          html`<lr-tab-panel ?fill=${this.scrollMode !== 'page'} name=${`sheet-${index}`}
            >${index === this.activeSheetIndex ? this.renderSheet(sheet, index) : nothing}</lr-tab-panel
          >`
      )}</lr-tab-group
    >`;
  }

  private onTabsChange = (e: CustomEvent<{ name: string }>): void => {
    e.stopPropagation();
    const match = /^sheet-(\d+)$/.exec(e.detail.name);
    if (!match || Number(match[1]) === this.activeSheetIndex) return;
    // A reader's tab choice supersedes a jump still resolving on another sheet.
    this.jump.cancel();
    this.activeSheetIndex = Number(match[1]);
  };

  // -- anchor resolution ---------------------------------------------------------------------------

  /** Switches to `sheetIndex` (if needed) then scrolls raw-grid `(rawRow, col)` into view -- shared
   *  by `applyAnchor()` and every search navigation method, so both stay byte-identical in how a
   *  coordinate becomes a scroll. */
  private jumpToCell(sheetIndex: number, rawRow: number, col: number, wanted = (): boolean => true): Promise<boolean> {
    const loadedState = this.fetchState;
    if (loadedState.kind !== 'loaded') return Promise.resolve(false);
    const { sheets } = loadedState;
    if (sheetIndex < 0 || sheetIndex >= sheets.length) return Promise.resolve(false);
    const sheet = sheets[sheetIndex]!;
    if (rawRow < 1 || rawRow > sheet.rows.length || col < 0 || col >= sheet.columns) return Promise.resolve(false);
    return jumpTabularCell({
      host: this,
      table: this.table,
      jump: this.jump,
      isStateCurrent: () => this.fetchState === loadedState && wanted(),
      bodyIndex: rawRow - 2,
      col,
      columnScope: sheet.name,
      scrollerSelector: `[part="sheet"][data-sheet-index="${sheetIndex}"]`,
      headerRowSelector: `[part="sheet"][data-sheet-index="${sheetIndex}"] [part="header-row"]`,
      scrollColumn: () => this.scrollColumnIntoView(sheetIndex, col),
      beforeUpdate: () => { this.activeSheetIndex = sheetIndex; },
      beforeActiveRow: () => { this.activeRowSheet = sheetIndex; },
    });
  }

  private async scrollColumnIntoView(sheetIndex: number, col: number): Promise<void> {
    await this.table.scrollColumnIntoView(
      this.renderRoot,
      `${tag('virtual-list')}[data-sheet-index="${sheetIndex}"]`,
      col,
    );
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
      allowSheet: true,
      onParsed: (parsed, sheet) => {
        if (this.fetchState.kind !== 'loaded') return Promise.resolve(false);
        const sheetName = sheet ?? parsed.sheet;
        const sheetIndex = sheetName
          ? this.fetchState.sheets.findIndex((s) => s.name === sheetName)
          : this.activeSheetIndex;
        const target = this.fetchState.sheets[sheetIndex];
        // A range can begin before the first cell of the grid, but it has to reach it.
        if (!target || parsed.endRow < target.startRow || parsed.endCol < target.startCol) return Promise.resolve(false);
        return this.jumpToCell(
          sheetIndex,
          Math.max(0, parsed.startRow - target.startRow) + 1,
          Math.max(0, parsed.startCol - target.startCol),
          wanted,
        );
      },
    });
  }

  // -- search ---------------------------------------------------------------------------------------

  /** Case-insensitive substring search over every sheet's raw-grid cells (the same stringification
   *  `cell()` renders), ordered sheet then row then column -- each sheet's header row is included,
   *  the same raw-grid convention `cell-range` anchors use. An empty/whitespace-only query behaves
   *  like `clearSearch()` and resolves `0`. Returns at most 1,000 retained matches;
   *  `lr-search-change.detail.matchCountExact=false` identifies that return as a lower bound. */
  async search(query: string): Promise<number> {
    if (this.dataSource !== undefined) return this.provider.search(query);
    this.jump.beginSearch(this.anchorMark());
    return this.table.runSearch(query, this.fetchState.kind === 'loaded', (visit) => {
      const { sheets } = this.fetchState as Extract<SpreadsheetState, { kind: 'loaded' }>;
      const formatters = localeCellFormatters(this.effectiveLocale);
      for (let sheetIndex = 0; sheetIndex < sheets.length; sheetIndex++) {
        const sheet = sheets[sheetIndex]!;
        for (let r = 0; r < sheet.rows.length; r++) {
          const row = sheet.rows[r]!;
          for (let c = 0; c < row.length; c++)
            if (!visit(formatCellWith(row[c], formatters), { sheetIndex, row: r + 1, col: c })) return;
        }
      }
    }, this.fetchState);
  }

  /** Advances to the next match, wrapping to the first after the last, switching sheets when the
   *  next match lives on a different one. Resolves `false` (no-op) when there are no matches. */
  searchNext(): Promise<boolean> {
    this.jump.beginSearch(this.anchorMark());
    return stepTabularSearch(this.dataSource, this.provider, this.table, 1);
  }

  /** Moves to the previous match, wrapping to the last before the first, switching sheets when the
   *  previous match lives on a different one. Resolves `false` (no-op) when there are no matches. */
  searchPrevious(): Promise<boolean> {
    this.jump.beginSearch(this.anchorMark());
    return stepTabularSearch(this.dataSource, this.provider, this.table, -1);
  }

  /** Clears the query, matches, and active index, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    clearTabularSearch(this.dataSource, this.provider, this.table, this.jump);
  }

  override render(): TemplateResult {
    const body = this.dataSource !== undefined ? this.provider.render() :
      this.fetchState.kind === 'loaded'
        ? this.renderLoaded(this.fetchState.sheets)
        : this.fetchState.kind === 'loading'
        ? renderViewerLoading(this.localize('loadingDocument'))
        : this.fetchState.kind === 'error'
        ? html`<div part="error">${this.fetchState.message()}</div>`
        : html`<p class="empty-note">${this.localize(
            'documentPreviewEmpty',
            undefined,
            { type: this.localize('documentPreviewTypeDocument') }
          )}</p>`;
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div
      part="base"
      role=${viewerSemanticRole(this, 'region') ?? nothing}
      style=${styleMap(maxHeight ? { '--lr-spreadsheet-viewer-max-height': maxHeight } : {})}
      aria-label=${viewerSemanticLabel(
        this,
        normalizeLabel(this.name) ?? this.localize('spreadsheetViewerLabel')
      ) ?? nothing}
      aria-busy=${(this.dataSource !== undefined ? this.provider.busy : this.fetchState.kind === 'loading') ? 'true' : 'false'}
    >
      ${this.lazyParts.render()}<div part="body">${body}</div>
      ${this.renderAnchorLiveRegion()}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-spreadsheet-viewer': LyraSpreadsheetViewer;
  }
}
