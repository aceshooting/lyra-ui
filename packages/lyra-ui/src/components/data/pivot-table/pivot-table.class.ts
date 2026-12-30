import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { activeElementIn, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { isDateObject, isHtmlElement } from '../../../internal/dom-guards.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi } from '../../../internal/bidi.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import {
  writeClipboardText,
  type LyraClipboardWriteFailure,
  type LyraClipboardWriteOutcome,
  type LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import { chevronIcon, sortIcon } from '../../../internal/icons.js';
import { getDateTimeFormat, getListFormat, getMessageNumberFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { finiteCount } from '../../../internal/numbers.js';
import {
  armClickSuppression,
  capturePointer,
  consumeSuppressedClick,
  releasePointer,
  togglePointerGesture,
} from '../../../internal/pointer-capture.js';
import { reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { statePart } from '../../../internal/state-part.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  ancestorAt,
  buildPivotGrid,
  buildPivotModel,
  columnHeaderText,
  pivotArrayEntries,
  pivotMatrix,
  PIVOT_MAX_AXIS_FIELDS,
  PIVOT_MAX_CONFIG_ENTRIES,
  PIVOT_MAX_RECORDS,
  sortPivotModel,
  type LyraPivotAggregation,
  type LyraPivotAxis,
  type LyraPivotField,
  type LyraPivotMeasure,
  type LyraPivotSort,
  type PivotColumn,
  type PivotGrid,
  type PivotMatrixText,
  type PivotMeasureInfo,
  type PivotModel,
  type PivotNode,
} from './pivot-table-model.js';
import { styles } from './pivot-table.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_pivotTableAggregationAverage, LYRA_DEFAULT_pivotTableAggregationDistinct, LYRA_DEFAULT_pivotTableAggregationLabel, LYRA_DEFAULT_pivotTableAggregationMax, LYRA_DEFAULT_pivotTableAggregationMin, LYRA_DEFAULT_pivotTableAggregationSum, LYRA_DEFAULT_pivotTableAverageOf, LYRA_DEFAULT_pivotTableBlank, LYRA_DEFAULT_pivotTableBooleanFalse, LYRA_DEFAULT_pivotTableBooleanTrue, LYRA_DEFAULT_pivotTableBuilder, LYRA_DEFAULT_pivotTableBuilderHelp, LYRA_DEFAULT_pivotTableChangeNotApplied, LYRA_DEFAULT_pivotTableColumnLimit, LYRA_DEFAULT_pivotTableCount, LYRA_DEFAULT_pivotTableCountOf, LYRA_DEFAULT_pivotTableDistinctOf, LYRA_DEFAULT_pivotTableEmpty, LYRA_DEFAULT_pivotTableFieldMoved, LYRA_DEFAULT_pivotTableFieldRemoved, LYRA_DEFAULT_pivotTableGrandTotal, LYRA_DEFAULT_pivotTableMaxOf, LYRA_DEFAULT_pivotTableMinOf, LYRA_DEFAULT_pivotTableRecordLimit, LYRA_DEFAULT_pivotTableRegion, LYRA_DEFAULT_pivotTableRowLimit, LYRA_DEFAULT_pivotTableSubtotal, LYRA_DEFAULT_pivotTableSumOf, LYRA_DEFAULT_pivotTableZoneColumns, LYRA_DEFAULT_pivotTableZoneEmpty, LYRA_DEFAULT_pivotTableZoneRows, LYRA_DEFAULT_pivotTableZoneValues } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_pivotTableZoneFields } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {
  LyraPivotAggregation,
  LyraPivotField,
  LyraPivotFieldType,
  LyraPivotMeasure,
  LyraPivotMemberOrder,
  LyraPivotSort,
  LyraPivotSortDirection,
} from './pivot-table-model.js';

/** Delimited formats `exportData()` and `copy()` produce. */
export type LyraPivotExportFormat = 'csv' | 'tsv';

/** The field builder's areas, in display order. */
export type LyraPivotZone = 'fields' | 'rows' | 'columns' | 'values';

/** Detail of `lr-pivot-config-request` and `lr-pivot-config-change`: the proposed layout. */
export interface LyraPivotConfigDetail {
  readonly rows: readonly string[];
  readonly columns: readonly string[];
  readonly measures: readonly LyraPivotMeasure[];
  /** The field (or, for a field-less count, the measure id) the change is about. */
  readonly field: string;
}

/** Detail of `lr-pivot-sort-request` and `lr-pivot-sort-change`. */
export interface LyraPivotSortDetail {
  readonly sort: LyraPivotSort | null;
}

/** Detail of `lr-pivot-toggle-request` and `lr-pivot-toggle`. */
export interface LyraPivotToggleDetail {
  /** The group's stable key, as stored in `collapsedKeys`. */
  readonly key: string;
  /** The group's member values from the outermost row field; `null` for a blank member. */
  readonly path: readonly unknown[];
  /** The proposed state. */
  readonly expanded: boolean;
}

export interface LyraPivotTableEventMap {
  /** Cancelable proposed layout; `preventDefault()` keeps `rows`, `columns` and `measures`. */
  'lr-pivot-config-request': CustomEvent<LyraPivotConfigDetail>;
  /** A layout the table applied. */
  'lr-pivot-config-change': CustomEvent<LyraPivotConfigDetail>;
  /** Cancelable proposed `sort`. */
  'lr-pivot-sort-request': CustomEvent<LyraPivotSortDetail>;
  'lr-pivot-sort-change': CustomEvent<LyraPivotSortDetail>;
  /** Cancelable proposed expand or collapse of a row group. */
  'lr-pivot-toggle-request': CustomEvent<LyraPivotToggleDetail>;
  'lr-pivot-toggle': CustomEvent<LyraPivotToggleDetail>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

const ZONES: readonly LyraPivotZone[] = Object.freeze(['fields', 'rows', 'columns', 'values']);
const ZONE_LABEL_KEYS = {
  fields: 'pivotTableZoneFields',
  rows: 'pivotTableZoneRows',
  columns: 'pivotTableZoneColumns',
  values: 'pivotTableZoneValues',
} as const;
const MEASURE_LABEL_KEYS = {
  sum: 'pivotTableSumOf',
  count: 'pivotTableCountOf',
  avg: 'pivotTableAverageOf',
  min: 'pivotTableMinOf',
  max: 'pivotTableMaxOf',
  distinct: 'pivotTableDistinctOf',
} as const;
const AGGREGATION_LABEL_KEYS = {
  sum: 'pivotTableAggregationSum',
  count: 'pivotTableCount',
  avg: 'pivotTableAggregationAverage',
  min: 'pivotTableAggregationMin',
  max: 'pivotTableAggregationMax',
  distinct: 'pivotTableAggregationDistinct',
} as const;
const NUMERIC_AGGREGATIONS: readonly LyraPivotAggregation[] = Object.freeze(['sum', 'avg', 'min', 'max', 'count', 'distinct']);
const TEXT_AGGREGATIONS: readonly LyraPivotAggregation[] = Object.freeze(['count', 'distinct']);
const COUNT_FORMAT: Intl.NumberFormatOptions = Object.freeze({ maximumFractionDigits: 0 });
const VALUE_FORMAT: Intl.NumberFormatOptions = Object.freeze({ maximumFractionDigits: 2 });
const DATE_FORMAT: Intl.DateTimeFormatOptions = Object.freeze({ dateStyle: 'medium', timeZone: 'UTC' });
/** Pointer travel, in CSS pixels, before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
const CLICK_KEY = 'lr-pivot-table';

/** One chip of the builder. */
interface Chip {
  readonly id: string;
  readonly zone: LyraPivotZone;
  readonly label: string;
  readonly field: string | undefined;
  readonly measure: PivotMeasureInfo | undefined;
}

interface Press {
  readonly pointerId: number;
  readonly chip: string;
  readonly x: number;
  readonly y: number;
  started: boolean;
  captured: boolean;
}

interface DropTarget {
  readonly zone: LyraPivotZone;
  readonly index: number;
}

interface HeaderCell {
  readonly id: string;
  readonly text: string;
  readonly kind: PivotColumn['kind'];
  colspan: number;
  readonly rowspan: number;
  readonly owner: PivotNode | null;
}

interface Layout {
  readonly levels: readonly HeaderCell[][];
  /** Column header ids covering each column group, outermost first. */
  readonly columnHeaders: readonly string[][];
}

const sameStrings = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((value, index) => value === right[index]);

/** Reads `key` of a caller object once; a throwing getter or proxy trap reads as missing. */
const readKey = (entry: unknown, key: string): unknown => {
  try {
    return (entry as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
};

/** The member keys of a row path key (a JSON array of strings), or `[]` when it is not one. */
const pathOf = (key: string): string[] => {
  try {
    const path: unknown = JSON.parse(key);
    return Array.isArray(path) && path.every((part) => typeof part === 'string') ? path as string[] : [];
  } catch {
    return [];
  }
};

/**
 * `<lr-pivot-table>` — a read-only cross-tab that aggregates host records into row and column
 * dimensions and measures, with subtotals, grand totals, collapsible row groups, sorting by a
 * measure, an optional field builder, and CSV/TSV export and clipboard copy. Everything runs on
 * the client; there is no server engine.
 *
 * Records go in `data` and are never mutated; the table re-aggregates when `data`, `fields`,
 * `rows`, `columns`, `measures`, `sort` or the locale change by reference, so publish a change
 * by assigning a new array. `fields` describes each field (`id`, `label`, `type`, `accessor`,
 * `format`, `order`); `rows` and `columns` list field ids from the outermost level in; `measures`
 * lists the aggregated values (`sum`, `count`, `avg`, `min`, `max`, `distinct`). Invalid, unknown
 * or repeated entries are skipped; with no valid measure the table counts records. Each axis nests
 * at most 32 fields (later ids are ignored), and at most 10,000 entries of `fields`, `measures`,
 * `rows`, `columns` and `collapsedKeys` are read. Arrays are read through their own data properties
 * only: an accessor-backed entry is skipped, and a revoked proxy or an unreadable array counts as
 * empty; each property of a field, measure or sort object is read once, and one that throws reads
 * as missing.
 *
 * Missing values (`null`, `undefined`, `NaN` and the empty string) are skipped by every
 * aggregation and grouped into one localized `(blank)` member, ordered last, also under a measure
 * sort. Dates group into calendar days in the field's `timeZone` (UTC by default), and the day is
 * labelled as such wherever the viewer is; an ISO string without an offset keeps the day it spells. `sum`, `avg`, `min` and `max` read finite numbers
 * only (numeric strings are not converted) and leave a cell empty when nothing qualifies, rather
 * than showing a zero. Totals and subtotals aggregate the underlying records, so an average total
 * is the average of the records, not of the averages. Only a sum whose
 * true total lies beyond the number range saturates, in whatever order the records come. A zero
 * result is always `0`, never `-0`, so `min` and `max` do not depend on which zero came first. At
 * most 100,000 records are aggregated, with a localized note. Many measures over many records or
 * members can pass a fixed work limit: the last measures are then left out whole, with a note.
 *
 * The table is a native `<table>`: multi-level column headers, one row-header column indented by
 * depth, and a `headers` list on every data cell naming its row, ancestor rows, every column level
 * and its measure. Group rows carry their subtotals and a disclosure button (`aria-expanded`); the
 * buttons form one tab stop (ArrowUp/ArrowDown, Home/End, ArrowRight to expand and ArrowLeft to
 * collapse or reach the parent, swapped under right-to-left layout). The measure headers of the
 * grand-total column sort the row members within each parent by that total (`aria-sort`). Header
 * row and row-header column stay pinned while the table scrolls inside its own scroller, which is
 * a labelled keyboard-scrollable region while it overflows. Rows past `max-rendered-rows` and value
 * columns past `max-rendered-columns` are not rendered (the grand totals always are), with notes.
 *
 * Every user change is proposed first: `lr-pivot-config-request`, `lr-pivot-sort-request` and
 * `lr-pivot-toggle-request` are cancelable. Unless prevented, the table assigns a NEW value to
 * `rows`/`columns`/`measures`, `sort` or `collapsedKeys` (your arrays are never mutated) and fires
 * the matching settled event. A host that prevents a request may apply it itself by assigning the
 * property. A listener that disconnects the table or reassigns the property retires the proposal.
 *
 * `with-builder` adds the field builder: Fields, Rows, Columns and Values lists of chips with one
 * tab stop. Arrow keys move between chips; Control or Command with ArrowUp/ArrowDown moves a chip
 * to the previous or next area and with ArrowLeft/ArrowRight reorders it (swapped under
 * right-to-left layout); Delete or Backspace removes it. A field moved into Values becomes a sum
 * (numbers) or count measure, with an aggregation select beside the area. Removing the measure
 * `sort` refers to also clears `sort` and fires `lr-pivot-sort-change`. Chips also drag by mouse,
 * pen or touch, so a touch that starts on a chip moves it instead of scrolling the page; Escape, a
 * cancelled pointer, a lost capture, turning `with-builder` off, or a change that removes the
 * dragged chip abandons the drag. When a change removes the focused chip or disclosure button,
 * focus moves to the same field's chip (else a neighbour) or to the nearest visible parent group,
 * unless focus has already moved to another control. Each change is
 * announced through the shared polite live region, and a prevented one is announced as not applied.
 *
 * `exportData('csv' | 'tsv')` serializes the rendered grid (raw numbers, one header row per column
 * field plus a measure row, one leading column per row field, spreadsheet formulas guarded);
 * `copy()` writes the TSV to the clipboard and fires `lr-copy` or `lr-copy-error`.
 * For a visible copy control, give an `<lr-copy-button>` a `valueProvider` that returns
 * `table.exportData('tsv')`.
 *
 * @customElement lr-pivot-table
 * @csspart base - The wrapper around the builder, notes and scroller.
 * @csspart builder - The field builder (`with-builder`), a named group.
 * @csspart zone - One builder area; also `zone-drop-target` while a dragged chip is over it.
 * @csspart zone-drop-target - Added to `zone` while a dragged chip would drop into it.
 * @csspart zone-label - An area's heading.
 * @csspart zone-list - An area's list of chips.
 * @csspart zone-empty - The text of an empty area.
 * @csspart chip - One field or measure chip; also `chip-dragging` while dragged.
 * @csspart chip-dragging - Added to `chip` while it is dragged.
 * @csspart chip-label - A chip's label.
 * @csspart aggregations - The aggregation selects of the Values area.
 * @csspart aggregation-field - One labelled aggregation select.
 * @csspart aggregation-label - The visible label of an aggregation select.
 * @csspart aggregation - A measure's aggregation `<select>`.
 * @csspart scroller - The scroll container around the table.
 * @csspart table - The `<table>`.
 * @csspart corner - The top-start corner cells.
 * @csspart row-fields-header - The header of the row-header column, listing the row fields.
 * @csspart column-header - A column member header; also `column-header-subtotal` and `column-header-total`.
 * @csspart column-header-subtotal - Added to `column-header` for a column subtotal.
 * @csspart column-header-total - Added to `column-header` for the grand-total column.
 * @csspart measure-header - A measure header; also `measure-header-sorted` while it sorts the rows.
 * @csspart measure-header-sorted - Added to `measure-header` while its measure sorts the rows.
 * @csspart sort-button - The sort control in a sortable measure header.
 * @csspart sort-icon - The sort direction glyph.
 * @csspart row - A body row; also `row-group` for a group row and `row-total` for the grand total.
 * @csspart row-group - Added to `row` for a row with child rows.
 * @csspart row-total - Added to `row` for the grand-total row.
 * @csspart row-header - A row header cell; also `row-header-total`.
 * @csspart row-header-total - Added to `row-header` for the grand-total row.
 * @csspart toggle - A row group's disclosure button.
 * @csspart toggle-icon - The disclosure chevron.
 * @csspart row-label - A leaf row's label.
 * @csspart cell - A data cell; also `cell-total` in a total row or column and `cell-empty` without a value.
 * @csspart cell-total - Added to `cell` in the grand-total row or a subtotal or total column.
 * @csspart cell-empty - Added to `cell` when it has no value.
 * @csspart limit - A note about records, rows or columns that are not shown.
 * @csspart empty - The text shown when there are no records.
 * @event lr-pivot-config-request - Cancelable. `detail: { rows, columns, measures, field }`, the proposed layout.
 * @event lr-pivot-config-change - `detail` as above, after the table assigned it.
 * @event lr-pivot-sort-request - Cancelable. `detail: { sort }`, the proposed sort or `null`.
 * @event lr-pivot-sort-change - `detail: { sort }`, after the table assigned it.
 * @event lr-pivot-toggle-request - Cancelable. `detail: { key, path, expanded }` for a row group.
 * @event lr-pivot-toggle - `detail` as above, after the table assigned `collapsedKeys`.
 * @event lr-copy - `copy()` wrote the clipboard. Frozen detail: `{ ok: true, text }`.
 * @event lr-copy-error - `copy()` failed. Frozen detail: `{ ok: false, text, reason, error }`.
 * @cssprop [--lr-pivot-table-max-block-size=none] - Block-size cap of the scroller.
 * @cssprop [--lr-pivot-table-border-color=var(--lr-color-border-subtle)] - Cell borders.
 * @cssprop [--lr-pivot-table-cell-padding=var(--lr-space-xs) var(--lr-space-s)] - Cell padding.
 * @cssprop [--lr-pivot-table-header-bg=var(--lr-color-surface-raised)] - Header cell fill (opaque; it pins over the body).
 * @cssprop [--lr-pivot-table-surface=var(--lr-color-surface)] - Body cell fill.
 * @cssprop [--lr-pivot-table-total-bg=var(--lr-color-neutral-fill-quiet)] - Total row and column fill.
 * @cssprop [--lr-pivot-table-indent=var(--lr-space-m)] - Row-header indent per level.
 * @cssprop [--lr-pivot-table-control-hover-bg=var(--lr-color-brand-quiet)] - Hovered toggle and sort button fill.
 * @cssprop [--lr-pivot-table-chip-bg=var(--lr-color-surface)] - Chip fill.
 * @cssprop [--lr-pivot-table-chip-hover-bg=var(--lr-color-surface-raised)] - Hovered chip fill.
 * @cssprop [--lr-pivot-table-chip-dragging-bg=var(--lr-color-brand-fill-quiet)] - Dragged chip fill.
 * @cssprop [--lr-pivot-table-zone-drop-bg=var(--lr-color-brand-quiet)] - Fill of the area a chip would drop into.
 * @status experimental
 * @since 36.2.0
 */
export class LyraPivotTable extends LyraElement<LyraPivotTableEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    copied: LYRA_DEFAULT_copied,
    copyFailed: LYRA_DEFAULT_copyFailed,
    pivotTableAggregationAverage: LYRA_DEFAULT_pivotTableAggregationAverage,
    pivotTableAggregationDistinct: LYRA_DEFAULT_pivotTableAggregationDistinct,
    pivotTableAggregationLabel: LYRA_DEFAULT_pivotTableAggregationLabel,
    pivotTableAggregationMax: LYRA_DEFAULT_pivotTableAggregationMax,
    pivotTableAggregationMin: LYRA_DEFAULT_pivotTableAggregationMin,
    pivotTableAggregationSum: LYRA_DEFAULT_pivotTableAggregationSum,
    pivotTableAverageOf: LYRA_DEFAULT_pivotTableAverageOf,
    pivotTableBlank: LYRA_DEFAULT_pivotTableBlank,
    pivotTableBooleanFalse: LYRA_DEFAULT_pivotTableBooleanFalse,
    pivotTableBooleanTrue: LYRA_DEFAULT_pivotTableBooleanTrue,
    pivotTableBuilder: LYRA_DEFAULT_pivotTableBuilder,
    pivotTableBuilderHelp: LYRA_DEFAULT_pivotTableBuilderHelp,
    pivotTableChangeNotApplied: LYRA_DEFAULT_pivotTableChangeNotApplied,
    pivotTableColumnLimit: LYRA_DEFAULT_pivotTableColumnLimit,
    pivotTableCount: LYRA_DEFAULT_pivotTableCount,
    pivotTableCountOf: LYRA_DEFAULT_pivotTableCountOf,
    pivotTableDistinctOf: LYRA_DEFAULT_pivotTableDistinctOf,
    pivotTableEmpty: LYRA_DEFAULT_pivotTableEmpty,
    pivotTableFieldMoved: LYRA_DEFAULT_pivotTableFieldMoved,
    pivotTableFieldRemoved: LYRA_DEFAULT_pivotTableFieldRemoved,
    pivotTableGrandTotal: LYRA_DEFAULT_pivotTableGrandTotal,
    pivotTableMaxOf: LYRA_DEFAULT_pivotTableMaxOf,
    pivotTableMinOf: LYRA_DEFAULT_pivotTableMinOf,
    pivotTableRecordLimit: LYRA_DEFAULT_pivotTableRecordLimit,
    pivotTableRegion: LYRA_DEFAULT_pivotTableRegion,
    pivotTableRowLimit: LYRA_DEFAULT_pivotTableRowLimit,
    pivotTableSubtotal: LYRA_DEFAULT_pivotTableSubtotal,
    pivotTableSumOf: LYRA_DEFAULT_pivotTableSumOf,
    pivotTableZoneColumns: LYRA_DEFAULT_pivotTableZoneColumns,
    pivotTableZoneEmpty: LYRA_DEFAULT_pivotTableZoneEmpty,
    pivotTableZoneFields: LYRA_DEFAULT_pivotTableZoneFields,
    pivotTableZoneRows: LYRA_DEFAULT_pivotTableZoneRows,
    pivotTableZoneValues: LYRA_DEFAULT_pivotTableZoneValues,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  static override styles = [LyraElement.styles, styles, srOnly];

  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-pivot-config-request',
    'lr-pivot-config-change',
    'lr-pivot-toggle-request',
    'lr-pivot-toggle',
  ]);
  /** Measures in a config detail are the host's own objects (or the new ones the builder made). */
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-pivot-config-request': Object.freeze(['measures']),
    'lr-pivot-config-change': Object.freeze(['measures']),
  });

  /** The records. Never mutated; assign a new array to re-aggregate. */
  @property({ attribute: false }) data: readonly unknown[] = [];

  /** The fields records are read through. */
  @property({ attribute: false }) fields: readonly LyraPivotField[] = [];

  /** Row field ids, outermost first; at most 32 are nested. */
  @property({ attribute: false }) rows: readonly string[] = [];

  /** Column field ids, outermost first; at most 32 are nested. */
  @property({ attribute: false }) columns: readonly string[] = [];

  /** The aggregated values. Empty (the default) counts records. */
  @property({ attribute: false }) measures: readonly LyraPivotMeasure[] = [];

  /** Orders row members within each parent by a measure's row total. Default `null`. */
  @property({ attribute: false }) sort: LyraPivotSort | null = null;

  /** Keys of collapsed row groups (`lr-pivot-toggle` details carry them). Stable across data
   *  changes for the same member path. Default `[]`. */
  @property({ attribute: false }) collapsedKeys: readonly string[] = [];

  /** Names the table and its scroll region. A host `aria-label` wins. */
  @property({ converter: optionalStringConverter }) label?: string | null;

  /** Shows the field builder. */
  @property({ type: Boolean, reflect: true, attribute: 'with-builder' }) withBuilder = false;

  /** Most row members rendered (the grand-total row is extra). At least 1. Default `500`. */
  @property({ converter: blankNumberConverter(500), attribute: 'max-rendered-rows' }) maxRenderedRows = 500;

  /** Most value columns rendered, counting every measure of each column. The grand-total columns
   *  always render. At least 1. Default `100`. */
  @property({ converter: blankNumberConverter(100), attribute: 'max-rendered-columns' }) maxRenderedColumns = 100;

  @state() private focusedToggle: string | null = null;
  @state() private activeChip: string | null = null;
  @state() private draggingChip: string | null = null;
  @state() private dropTarget: DropTarget | null = null;

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly scrollRegions: ReturnType<typeof trackScrollRegions>;
  private readonly scrollRegionFrame = new OwnedFrame(this);
  private scrollRegionsActive = false;
  private adoptedPendingScrollSync = false;
  private aggregatedMemo?: { inputs: readonly unknown[]; model: PivotModel };
  private sortedMemo?: { base: PivotModel; sort: unknown; locale: string; model: PivotModel };
  private gridMemo?: { inputs: readonly unknown[]; grid: PivotGrid };
  private collapsedMemo?: { source: unknown; set: ReadonlySet<string> };
  private layoutMemo?: {
    grid: PivotGrid; model: PivotModel; locale: string; messageLocale: string; catalog: string; strings: unknown; layout: Layout;
  };
  private pendingFocus: { kind: 'toggle' | 'chip'; id: string } | null = null;
  private press: Press | null = null;
  private disarmClick?: () => void;
  private copyGeneration = 0;
  private configGeneration = 0;

  constructor() {
    super();
    repairControlFocusOnUpdate(this, () => [this.renderRoot.querySelector<HTMLElement>('[part~="toggle"][tabindex="0"]'), this.renderRoot.querySelector<HTMLElement>('[part="base"]')], { nearest: true });
    const table = this;
    const noop = (): void => {};
    this.scrollRegions = trackScrollRegions(
      {
        addController: noop,
        removeController: noop,
        requestUpdate: noop,
        updateComplete: Promise.resolve(true),
        get isConnected() { return table.isConnected; },
      } as unknown as Parameters<typeof trackScrollRegions>[0],
      () => {
        if (this.model.recordCount === 0) return [];
        const scroller = this.renderRoot.querySelector<HTMLElement>('[part="scroller"]');
        return scroller ? [{ el: scroller, name: resolveAccessibleName(this, this.label) ?? this.localize('pivotTableRegion') }] : [];
      },
    );
  }

  private readonly flushScrollRegions = (): void => {
    if (!this.isConnected || this.model.recordCount === 0) return;
    this.scrollRegions.sync();
    this.scrollRegionsActive = true;
  };

  private scheduleScrollRegionsSync(): void {
    if (!this.scrollRegionFrame.pending) this.scrollRegionFrame.schedule(this.flushScrollRegions);
  }

  /** The aggregated model (sort-independent), rebuilt only when data, layout, measures or locale change. */
  private get aggregatedModel(): PivotModel {
    const inputs = [this.data, this.fields, this.rows, this.columns, this.measures, this.effectiveLocale];
    const memo = this.aggregatedMemo;
    if (memo && inputs.every((value, index) => value === memo.inputs[index])) return memo.model;
    const model = buildPivotModel({
      data: this.data, fields: this.fields, rows: this.rows, columns: this.columns,
      measures: this.measures, sort: null, locale: this.effectiveLocale,
    });
    this.aggregatedMemo = { inputs, model };
    return model;
  }

  /** The sorted display model; sort flips reorder only aggregated row groups without re-scanning raw records. */
  private get model(): PivotModel {
    const base = this.aggregatedModel;
    const sort = this.sort;
    const locale = this.effectiveLocale;
    const memo = this.sortedMemo;
    if (memo && memo.base === base && memo.sort === sort && memo.locale === locale) return memo.model;
    const model = sortPivotModel(base, sort, locale);
    this.sortedMemo = { base, sort, locale, model };
    return model;
  }

  private get collapsed(): ReadonlySet<string> {
    const source = this.collapsedKeys;
    if (this.collapsedMemo?.source === source) return this.collapsedMemo.set;
    const set = new Set(pivotArrayEntries(source, PIVOT_MAX_CONFIG_ENTRIES).filter((key): key is string => typeof key === 'string'));
    this.collapsedMemo = { source, set };
    return set;
  }

  private gridFor(model: PivotModel): PivotGrid {
    const maxRows = Math.max(1, finiteCount(this.maxRenderedRows, 500));
    const maxColumns = Math.max(1, finiteCount(this.maxRenderedColumns, 100));
    const inputs = [model, this.collapsed, maxRows, maxColumns];
    const memo = this.gridMemo;
    if (memo && inputs.every((value, index) => value === memo.inputs[index])) return memo.grid;
    const grid = buildPivotGrid(model, this.collapsed, { maxRows, maxColumns });
    this.gridMemo = { inputs, grid };
    return grid;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this.onClickCapture, true);
    if (this.hasUpdated && this.model.recordCount > 0) {
      if (this.adoptedPendingScrollSync) {
        this.adoptedPendingScrollSync = false;
        this.scrollRegions.sync();
        this.scrollRegionsActive = true;
      } else {
        this.scheduleScrollRegionsSync();
      }
    } else {
      this.adoptedPendingScrollSync = false;
    }
  }

  override disconnectedCallback(): void {
    this.removeEventListener('click', this.onClickCapture, true);
    this.disarmClick?.();
    this.disarmClick = undefined;
    this.adoptedPendingScrollSync = false;
    this.scrollRegionFrame.cancel();
    this.scrollRegionsActive = false;
    this.scrollRegions.hostDisconnected();
    // A gesture never survives a disconnect.
    this.endPress();
    this.draggingChip = null;
    this.dropTarget = null;
    this.pendingFocus = null;
    this.copyGeneration += 1;
    this.configGeneration += 1;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.scrollRegionFrame.cancel();
    this.scrollRegionsActive = false;
    this.scrollRegions.hostDisconnected();
    this.adoptedPendingScrollSync = true;
  }

  protected override willUpdate(changed: PropertyValues): void {
    const previous = this.sortedMemo?.model;
    super.willUpdate(changed);
    // A drag never outlives the builder or the chip it carries, so a hidden builder cannot drop.
    const press = this.press;
    if (press && (!this.withBuilder || !this.chipAt(this.model, press.chip))) this.cancelDrag();
    this.rescueFocus(previous);
  }

  /** Hands focus on from a focused toggle or chip this update removes: a toggle to its nearest
   *  visible ancestor group (else the first), a chip to the same field elsewhere (else a neighbour). */
  private rescueFocus(previous: PivotModel | undefined): void {
    if (this.pendingFocus) return;
    const active = shadowFocusTarget(this);
    if (!active) return;
    const model = this.model;
    const key = active.getAttribute('data-key');
    if (key !== null) {
      const groups = new Set(model.recordCount === 0 ? [] :
        this.gridFor(model).rows.filter((row) => row.children.length > 0).map((row) => row.key));
      if (groups.has(key)) return;
      const path = pathOf(key);
      let target: string | undefined;
      for (let depth = path.length - 1; depth > 0 && target === undefined; depth -= 1) {
        const ancestor = JSON.stringify(path.slice(0, depth));
        if (groups.has(ancestor)) target = ancestor;
      }
      target ??= groups.values().next().value;
      if (target === undefined) return;
      this.focusedToggle = target;
      this.pendingFocus = { kind: 'toggle', id: target };
      return;
    }
    const id = active.getAttribute('data-chip');
    if (id === null || !this.withBuilder) return;
    const chips = this.chips(model);
    const all = ZONES.flatMap((zone) => chips.get(zone)!);
    if (all.some((chip) => chip.id === id)) return;
    const old = previous ? this.chipAt(previous, id) : undefined;
    const position = old && previous ? this.chips(previous).get(old.zone)!.findIndex((chip) => chip.id === id) : -1;
    const neighbours = old ? chips.get(old.zone)! : [];
    const target = (old?.field !== undefined ? all.find((chip) => chip.field === old.field && !chip.measure) : undefined) ??
      neighbours[Math.min(Math.max(position, 0), neighbours.length - 1)] ?? all[0];
    if (!target) return;
    this.activeChip = target.id;
    this.pendingFocus = { kind: 'chip', id: target.id };
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.model.recordCount === 0) {
      this.scrollRegionFrame.cancel();
      if (this.scrollRegionsActive) {
        this.scrollRegionsActive = false;
        this.scrollRegions.sync();
      }
    } else if (
      !this.scrollRegionsActive ||
      changed.size > 0 && !(changed.size === 1 && (changed.has('focusedToggle') || changed.has('activeChip')))
    ) {
      this.scheduleScrollRegionsSync();
    }
    const pending = this.pendingFocus;
    if (!pending) return;
    this.pendingFocus = null;
    const selector = pending.kind === 'toggle' ? '[part~="toggle"]' : '[part~="chip"]';
    const attribute = pending.kind === 'toggle' ? 'data-key' : 'data-chip';
    const target = [...this.renderRoot.querySelectorAll<HTMLElement>(selector)]
      .find((element) => element.getAttribute(attribute) === pending.id);
    // Focus the user already moved to another control, in any tree, is left alone.
    if (!target || !mayRestoreHostFocus(this)) return;
    if (activeElementIn(this.renderRoot as ShadowRoot) !== target) target.focus();
  }

  /** Serializes the rendered grid: raw numbers, labelled header rows, guarded formulas. */
  exportData(format: LyraPivotExportFormat, options: LyraCsvTextOptions = {}): string {
    const model = this.model;
    const grid = this.gridFor(model);
    const matrix = pivotMatrix(model, grid, this.matrixText(model));
    const resolved = resolveCsvTextOptions(options, this.effectiveLocale);
    const delimiter = format === 'tsv' ? '\t' : resolved.delimiter;
    return csvLines(matrix.map((line) => csvRow(line.map((value) => value ?? ''), { ...resolved, delimiter })), resolved);
  }

  /** Copies the rendered grid to the clipboard as TSV (or CSV), announcing the outcome. */
  async copy(format: LyraPivotExportFormat = 'tsv'): Promise<LyraClipboardWriteOutcome> {
    const text = this.exportData(format);
    const owner = this.isConnected ? this.ownerDocument.defaultView : null;
    const generation = ++this.copyGeneration;
    const outcome = await writeClipboardText(owner, text);
    const current = (): boolean => this.isConnected && generation === this.copyGeneration;
    reportCopyOutcome({
      emit: (_name, detail) => {
        if (detail?.ok) this.emit('lr-copy', detail);
        else if (detail) this.emit('lr-copy-error', detail);
      },
      announce: (ok) => this.announcements.announcePolite(this.localize(ok ? 'copied' : 'copyFailed')),
    }, outcome, current);
    return outcome;
  }

  // ---- labels ---------------------------------------------------------------------------------

  private fieldLabel(field: { readonly id: string; readonly label: string | undefined }): string {
    return field.label ?? field.id;
  }

  private memberLabel(model: PivotModel, node: PivotNode, axis: LyraPivotAxis): string {
    if (node.depth === 0) return this.localize('pivotTableGrandTotal');
    if (node.blank) return this.localize('pivotTableBlank');
    const field = (axis === 'row' ? model.rowFields : model.columnFields)[node.depth - 1];
    const value = node.value;
    if (!field?.format && typeof value === 'string') return value;
    const fallback = (): string => {
      if (typeof value === 'number' || typeof value === 'bigint') return getMessageNumberFormat(this.effectiveLocale).format(value);
      if (typeof value === 'boolean') return this.localize(value ? 'pivotTableBooleanTrue' : 'pivotTableBooleanFalse');
      if (isDateObject(value)) return getDateTimeFormat(this.effectiveLocale, DATE_FORMAT).format(value);
      return String(value);
    };
    return field?.format ? callerFormattedText(field.format, [value], fallback) : fallback();
  }

  private measureLabel(measure: PivotMeasureInfo): string {
    if (measure.label !== undefined) return measure.label;
    if (!measure.field) return this.localize('pivotTableCount');
    return this.localize(MEASURE_LABEL_KEYS[measure.aggregation], undefined, { field: this.fieldLabel(measure.field) });
  }

  private measureFormatter(measure: PivotMeasureInfo): Intl.NumberFormat {
    const fallback = measure.aggregation === 'count' || measure.aggregation === 'distinct' ? COUNT_FORMAT : VALUE_FORMAT;
    try {
      return getNumberFormat(this.effectiveLocale, measure.format ?? fallback);
    } catch {
      // Invalid caller options (an unknown currency, say) fall back to the default presentation.
      return getNumberFormat(this.effectiveLocale, fallback);
    }
  }

  private matrixText(model: PivotModel): PivotMatrixText {
    return {
      member: (node, axis) => this.memberLabel(model, node, axis),
      measure: (index) => this.measureLabel(model.measures[index]!),
      field: (field) => this.fieldLabel(field),
      grandTotal: this.localize('pivotTableGrandTotal'),
      subtotal: (label) => this.localize('pivotTableSubtotal', undefined, { label }),
    };
  }

  // ---- table ----------------------------------------------------------------------------------

  /** Column header cells per level and the header ids covering each column group. */
  private layout(model: PivotModel, grid: PivotGrid): Layout {
    const memo = this.layoutMemo;
    // Header text resolves through the message locale; a private-use tag resolves its Intl locale
    // to another tag, so both key the memo.
    const locale = this.effectiveLocale;
    const messageLocale = this.renderMessageLocale;
    // Registering a catalog changes header text without changing any other input.
    const catalog = lyraLocaleCatalogVersion(messageLocale);
    if (memo && memo.grid === grid && memo.model === model && memo.locale === locale && memo.messageLocale === messageLocale &&
      memo.catalog === catalog && memo.strings === this.strings) {
      return memo.layout;
    }
    const C = model.columnFields.length;
    const M = model.measures.length;
    const text = this.matrixText(model);
    const levels: HeaderCell[][] = [];
    const columnHeaders: string[][] = grid.columns.map(() => []);
    for (let level = 0; level < C; level += 1) {
      const cells: HeaderCell[] = [];
      let previous: { cell: HeaderCell; column: number } | null = null;
      grid.columns.forEach((column, index) => {
        const depth = column.node.depth;
        let owner: PivotNode | null = null;
        let cell: HeaderCell | null = null;
        if (column.kind === 'total') {
          if (level === 0) cell = { id: `pt-c-${level}-${cells.length}`, text: text.grandTotal, kind: 'total', colspan: M, rowspan: C, owner: null };
        } else if (column.kind === 'subtotal' && level + 1 === depth) {
          cell = { id: `pt-c-${level}-${cells.length}`, text: columnHeaderText(column, level, text), kind: 'subtotal', colspan: M, rowspan: C - level, owner: null };
        } else if (level + 1 <= depth) {
          owner = ancestorAt(column.node, level + 1);
        }
        if (owner) {
          if (previous && previous.cell.owner === owner && previous.column === index - 1) {
            previous.cell.colspan += M;
            previous = { cell: previous.cell, column: index };
            columnHeaders[index]!.push(previous.cell.id);
            return;
          }
          cell = { id: `pt-c-${level}-${cells.length}`, text: text.member(owner, 'column'), kind: 'member', colspan: M, rowspan: 1, owner };
        }
        if (!cell) {
          previous = null;
          return;
        }
        cells.push(cell);
        columnHeaders[index]!.push(cell.id);
        previous = owner ? { cell, column: index } : null;
      });
      levels.push(cells);
    }
    const layout = { levels, columnHeaders };
    this.layoutMemo = { grid, model, locale, messageLocale, catalog, strings: this.strings, layout };
    return layout;
  }

  private renderHead(model: PivotModel, grid: PivotGrid, layout: Layout): TemplateResult {
    const C = model.columnFields.length;
    const R = model.rowFields.length;
    const list = (labels: string[]): string => labels.length ? getListFormat(this.effectiveLocale, { type: 'unit' }).format(labels) : '';
    const sortable = (column: PivotColumn, measure: PivotMeasureInfo): boolean => column.kind === 'total' && measure.source !== null;
    return html`<thead>
      ${layout.levels.map((cells, level) => html`<tr>
        ${level === 0 ? html`<td part="corner" rowspan=${C}>${list(model.columnFields.map((field) => this.fieldLabel(field)))}</td>` : nothing}
        ${cells.map((cell) => html`<th scope="col" id=${cell.id} colspan=${cell.colspan} rowspan=${cell.rowspan}
          part=${statePart('column-header', { subtotal: cell.kind === 'subtotal', total: cell.kind === 'total' })}
          >${cell.kind === 'total' ? cell.text : bdi(cell.text)}</th>`)}
      </tr>`)}
      <tr>
        ${R > 0
          ? html`<th scope="col" id="pt-row-fields" part="row-fields-header">${list(model.rowFields.map((field) => this.fieldLabel(field)))}</th>`
          : html`<td part="corner"></td>`}
        ${grid.columns.map((column, index) => model.measures.map((measure, m) => {
          const label = this.measureLabel(measure);
          if (!sortable(column, measure)) {
            return html`<th scope="col" id=${`pt-m-${index}-${m}`} part="measure-header">${label}</th>`;
          }
          const direction = model.sort?.measure === measure.id ? model.sort.direction : null;
          return html`<th scope="col" id=${`pt-m-${index}-${m}`}
            part=${statePart('measure-header', { sorted: direction !== null })}
            aria-sort=${direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'}
            ><button type="button" part="sort-button" @click=${() => this.requestSort(measure)}>${label}<span
              part="sort-icon" data-dir=${direction ?? nothing} aria-hidden="true">${direction ? chevronIcon() : sortIcon()}</span></button></th>`;
        }))}
      </tr>
    </thead>`;
  }

  private renderBody(model: PivotModel, grid: PivotGrid, layout: Layout): TemplateResult {
    const rowCount = grid.rows.length;
    const rowChainByNode = new Map<PivotNode, string>();
    const rowAncestorHeaders = new Array<string>(rowCount);
    const rowHeaderChains = new Array<string>(rowCount);
    let tabStop: string | null = null;
    let firstGroupKey: string | null = null;
    for (let index = 0; index < rowCount; index += 1) {
      const row = grid.rows[index]!;
      const id = `pt-r-${index}`;
      if (row.children.length > 0) {
        if (firstGroupKey === null) firstGroupKey = row.key;
        if (row.key === this.focusedToggle) tabStop = row.key;
      }
      const ancestors = row.parent && row.parent.depth > 0 ? (rowChainByNode.get(row.parent) ?? '') : '';
      const chain = ancestors ? `${ancestors} ${id}` : id;
      rowAncestorHeaders[index] = ancestors;
      rowHeaderChains[index] = chain;
      rowChainByNode.set(row, chain);
    }
    tabStop ??= firstGroupKey;
    const collapsed = this.collapsed;
    // Hoist Intl.NumberFormat instances, column header suffixes, and total flags out of the cell loop.
    const M = model.measures.length;
    const formatters = model.measures.map((measure) => this.measureFormatter(measure));
    const colSpecs: Array<{
      readonly column: PivotColumn;
      readonly m: number;
      readonly formatter: Intl.NumberFormat;
      readonly totalCol: boolean;
      readonly headerSuffix: string;
    }> = [];
    for (let index = 0; index < grid.columns.length; index += 1) {
      const column = grid.columns[index]!;
      const totalCol = column.kind !== 'member';
      const colPrefix = layout.columnHeaders[index]!.join(' ');
      for (let m = 0; m < M; m += 1) {
        const measureId = `pt-m-${index}-${m}`;
        colSpecs.push({
          column,
          m,
          formatter: formatters[m]!,
          totalCol,
          headerSuffix: colPrefix ? `${colPrefix} ${measureId}` : measureId,
        });
      }
    }
    const specCount = colSpecs.length;
    // A focus move renders the rows again, for their labels and the tab stop, but not the values.
    const renderCells = (row: PivotNode, rowHeaders: string, totalRow: boolean) => guard([grid, layout, ...formatters], () => {
      const out = new Array<TemplateResult>(specCount);
      for (let s = 0; s < specCount; s += 1) {
        const spec = colSpecs[s]!;
        const value = grid.value(row, spec.column, spec.m);
        const total = totalRow || spec.totalCol;
        const part = value === null
          ? (total ? 'cell cell-total cell-empty' : 'cell cell-empty')
          : (total ? 'cell cell-total' : 'cell');
        out[s] = html`<td headers=${`${rowHeaders} ${spec.headerSuffix}`} part=${part}
          >${value === null ? '' : spec.formatter.format(value)}</td>`;
      }
      return out;
    });
    return html`<tbody @keydown=${this.onTableKeyDown}>
      ${repeat(grid.rows, (row) => row.key, (row, index) => {
        const id = `pt-r-${index}`;
        const ancestors = rowAncestorHeaders[index]!;
        const label = this.memberLabel(model, row, 'row');
        const group = row.children.length > 0;
        const expanded = group && !collapsed.has(row.key);
        return html`<tr part=${group ? 'row row-group' : 'row'}>
          <th scope="row" id=${id} headers=${ancestors || nothing} part="row-header"
            style=${styleMap({ '--_lr-pivot-depth': String(row.depth - 1) })}>${group
              ? html`<button type="button" part="toggle" data-key=${row.key} tabindex=${row.key === tabStop ? '0' : '-1'}
                aria-expanded=${expanded ? 'true' : 'false'} @click=${() => this.requestToggle(row)}
                @focus=${() => { this.focusedToggle = row.key; }}><span part="toggle-icon"
                  ?data-expanded=${expanded} aria-hidden="true">${chevronIcon()}</span>${bdi(label)}</button>`
              : html`<span part="row-label"><span class="indent" aria-hidden="true">${chevronIcon()}</span>${bdi(label)}</span>`}</th>
          ${renderCells(row, rowHeaderChains[index]!, false)}
        </tr>`;
      })}
      <tr part="row row-total">
        <th scope="row" id="pt-r-total" part="row-header row-header-total">${this.localize('pivotTableGrandTotal')}</th>
        ${renderCells(model.rowRoot, 'pt-r-total', true)}
      </tr>
    </tbody>`;
  }

  private onTableKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const button = event.target as HTMLElement;
    if (!button.matches?.('[part~="toggle"]')) return;
    const toggles = [...this.renderRoot.querySelectorAll<HTMLElement>('[part~="toggle"]')];
    const index = toggles.indexOf(button);
    const key = button.getAttribute('data-key')!;
    const rtl = this.effectiveDirection === 'rtl';
    const expandKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const collapseKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    let target: HTMLElement | undefined;
    switch (event.key) {
      case 'ArrowDown': target = toggles[index + 1]; break;
      case 'ArrowUp': target = toggles[index - 1]; break;
      case 'Home': target = toggles[0]; break;
      case 'End': target = toggles.at(-1); break;
      case expandKey:
      case collapseKey: {
        event.preventDefault();
        if (isRepeatedActivationKey(event)) return;
        const row = this.gridFor(this.model).rows.find((node) => node.key === key);
        if (!row) return;
        const expanded = !this.collapsed.has(key);
        if (event.key === expandKey ? !expanded : expanded) this.requestToggle(row);
        else if (event.key === collapseKey && row.parent && row.parent.depth > 0) {
          target = toggles.find((toggle) => toggle.getAttribute('data-key') === row.parent!.key);
          if (target) this.moveToggleFocus(target);
        }
        return;
      }
      default:
        return;
    }
    event.preventDefault();
    if (target) this.moveToggleFocus(target);
  };

  private moveToggleFocus(target: HTMLElement): void {
    this.focusedToggle = target.getAttribute('data-key');
    target.focus();
  }

  private requestToggle(row: PivotNode): void {
    const before = this.collapsedKeys;
    const collapsed = this.collapsed;
    const expanded = collapsed.has(row.key);
    if (!expanded && collapsed.size >= PIVOT_MAX_CONFIG_ENTRIES) {
      // A key past the limit would not be read back, so the group would stay open.
      this.announcements.announcePolite(this.localize('pivotTableChangeNotApplied', undefined, {
        field: this.memberLabel(this.model, row, 'row'),
      }));
      return;
    }
    const next = expanded ? [...collapsed].filter((key) => key !== row.key) : [...collapsed, row.key];
    const path: unknown[] = [];
    for (let node: PivotNode | null = row; node && node.depth > 0; node = node.parent) path.unshift(node.blank ? null : node.value);
    const detail: LyraPivotToggleDetail = Object.freeze({ key: row.key, path: Object.freeze(path), expanded });
    this.focusedToggle = row.key;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) => this.emit('lr-pivot-toggle-request', requestDetail, init),
      commit: () => {
        if (!this.isConnected || this.collapsedKeys !== before) return;
        this.collapsedKeys = Object.freeze(next);
        this.emit('lr-pivot-toggle', detail);
      },
    });
  }

  private requestSort(measure: PivotMeasureInfo): void {
    const before = this.sort;
    const admitted = this.model.sort;
    const current = admitted?.measure === measure.id ? admitted.direction : null;
    const sort: LyraPivotSort | null = current === null
      ? Object.freeze({ measure: measure.id, direction: 'asc' })
      : current === 'asc' ? Object.freeze({ measure: measure.id, direction: 'desc' }) : null;
    const detail: LyraPivotSortDetail = Object.freeze({ sort });
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) => this.emit('lr-pivot-sort-request', requestDetail, init),
      commit: () => {
        if (!this.isConnected || this.sort !== before) return;
        this.sort = sort;
        this.emit('lr-pivot-sort-change', detail);
      },
    });
  }

  // ---- builder --------------------------------------------------------------------------------

  private chips(model: PivotModel): ReadonlyMap<LyraPivotZone, readonly Chip[]> {
    const used = new Set([...model.rowFields, ...model.columnFields].map((field) => field.id));
    const fieldChip = (zone: LyraPivotZone, prefix: string) => (field: { id: string; label: string | undefined }): Chip =>
      ({ id: `${prefix}:${field.id}`, zone, label: this.fieldLabel(field), field: field.id, measure: undefined });
    return new Map<LyraPivotZone, readonly Chip[]>([
      ['fields', [...model.fields.values()].filter((field) => !used.has(field.id)).map(fieldChip('fields', 'f'))],
      ['rows', model.rowFields.map(fieldChip('rows', 'r'))],
      ['columns', model.columnFields.map(fieldChip('columns', 'c'))],
      ['values', model.configuredMeasures.map((measure) => ({
        id: `v:${measure.id}`, zone: 'values' as const, label: this.measureLabel(measure), field: measure.field?.id, measure,
      }))],
    ]);
  }

  private renderBuilder(model: PivotModel): TemplateResult {
    const chips = this.chips(model);
    const all = ZONES.flatMap((zone) => chips.get(zone)!);
    const tabStop = all.some((chip) => chip.id === this.activeChip) ? this.activeChip : all[0]?.id ?? null;
    return html`<div part="builder" role="group" aria-label=${this.localize('pivotTableBuilder')}
      @keydown=${this.onBuilderKeyDown} @pointerdown=${this.onPointerDown}
      @focusin=${this.onBuilderFocusIn}>
      <span id="pt-help" class="sr-only">${this.localize('pivotTableBuilderHelp')}</span>
      ${ZONES.map((zone) => {
        const items = chips.get(zone)!;
        const drop = this.dropTarget?.zone === zone;
        return html`<div part=${drop ? 'zone zone-drop-target' : 'zone'} data-zone=${zone}>
          <span part="zone-label" id=${`pt-zone-${zone}`}>${this.localize(ZONE_LABEL_KEYS[zone])}</span>
          <ul part="zone-list" role=${items.length ? 'listbox' : 'list'} aria-orientation=${items.length ? 'horizontal' : nothing}
            aria-labelledby=${`pt-zone-${zone}`}>${repeat(items, (chip) => chip.id, (chip) => html`<li
            part=${statePart('chip', { dragging: this.draggingChip === chip.id })} role="option" data-chip=${chip.id}
            aria-selected=${chip.id === tabStop ? 'true' : 'false'}
            tabindex=${chip.id === tabStop ? '0' : '-1'} aria-describedby="pt-help"><span part="chip-label">${bdi(chip.label)}</span></li>`)}${items.length === 0
            ? html`<li part="zone-empty">${this.localize('pivotTableZoneEmpty')}</li>`
            : nothing}</ul>
          ${zone === 'values' ? this.renderAggregations(items) : nothing}
        </div>`;
      })}
    </div>`;
  }

  /** One labelled select per field-backed measure, beside the listbox: an option cannot own a control. */
  private renderAggregations(chips: readonly Chip[]): TemplateResult | typeof nothing {
    const backed = chips.filter((chip) => chip.measure?.field);
    if (backed.length === 0) return nothing;
    return html`<div part="aggregations">${repeat(backed, (chip) => chip.id, (chip) => {
      const measure = chip.measure!;
      const field = measure.field!;
      // Several measures of one field would share a name, so those carry their own label.
      const shared = backed.filter((entry) => entry.field === field.id).length > 1;
      const label = shared ? chip.label : this.fieldLabel(field);
      const options = field.type === 'number' ? NUMERIC_AGGREGATIONS : TEXT_AGGREGATIONS;
      const choices = options.includes(measure.aggregation) ? options : [measure.aggregation, ...options];
      // The selected attribute sets the server default. The select's live value restores a vetoed choice.
      return html`<label part="aggregation-field"><span part="aggregation-label">${bdi(label)}</span><select part="aggregation"
        aria-label=${this.localize('pivotTableAggregationLabel', undefined, { field: label })} .value=${live(measure.aggregation)}
        @input=${stopChildEvent}
        @change=${(event: Event) => this.changeAggregation(measure, (event.currentTarget as HTMLSelectElement).value)}
        >${choices.map((aggregation) => html`<option value=${aggregation} ?selected=${aggregation === measure.aggregation}>${this.localize(AGGREGATION_LABEL_KEYS[aggregation])}</option>`)}</select></label>`;
    })}</div>`;
  }

  private onBuilderFocusIn = (event: FocusEvent): void => {
    if (!isHtmlElement(event.target)) return;
    const chip = event.target.closest('[data-chip]');
    if (chip && event.target === chip) this.activeChip = chip.getAttribute('data-chip');
  };

  private chipAt(model: PivotModel, id: string): Chip | undefined {
    for (const list of this.chips(model).values()) {
      const chip = list.find((entry) => entry.id === id);
      if (chip) return chip;
    }
    return undefined;
  }

  private onBuilderKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.press) {
      if (shouldIgnoreNavigationKey(event) || event.shiftKey) return;
      event.preventDefault();
      this.cancelDrag();
      return;
    }
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return;
    const element = event.target as HTMLElement;
    const id = element.getAttribute?.('data-chip');
    if (!id) return;
    const model = this.model;
    const chips = this.chips(model);
    const chip = ZONES.flatMap((zone) => chips.get(zone)!).find((entry) => entry.id === id);
    if (!chip) return;
    const list = chips.get(chip.zone)!;
    const index = list.indexOf(chip);
    const zoneIndex = ZONES.indexOf(chip.zone);
    const rtl = this.effectiveDirection === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
    const modified = event.ctrlKey || event.metaKey;
    // A held key moves or removes one chip, not one per auto-repeat.
    if ((modified || event.key === 'Delete' || event.key === 'Backspace') && isRepeatedActivationKey(event)) {
      if (modified || chip.zone !== 'fields') event.preventDefault();
      return;
    }
    if (modified) {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const to = ZONES[zoneIndex + (event.key === 'ArrowUp' ? -1 : 1)];
        if (to) this.proposeMove(model, chip, to, chips.get(to)!.length);
      } else if ((event.key === forward || event.key === backward) && chip.zone !== 'fields') {
        event.preventDefault();
        const target = index + (event.key === forward ? 1 : -1);
        if (target >= 0 && target < list.length) this.proposeMove(model, chip, chip.zone, target);
      }
      return;
    }
    if (event.shiftKey) return;
    let next: Chip | undefined;
    switch (event.key) {
      case 'Delete':
      case 'Backspace':
        if (chip.zone === 'fields') return;
        event.preventDefault();
        this.proposeMove(model, chip, 'fields', 0);
        return;
      case 'Home':
        next = ZONES.flatMap((zone) => chips.get(zone)!)[0];
        break;
      case 'End':
        next = ZONES.flatMap((zone) => chips.get(zone)!).at(-1);
        break;
      case 'ArrowUp':
      case 'ArrowDown': {
        const step = event.key === 'ArrowUp' ? -1 : 1;
        for (let z = zoneIndex + step; z >= 0 && z < ZONES.length && !next; z += step) {
          const target = chips.get(ZONES[z]!)!;
          next = target[Math.min(index, target.length - 1)];
        }
        break;
      }
      default:
        if (event.key === forward) next = list[index + 1];
        else if (event.key === backward) next = list[index - 1];
        else return;
    }
    event.preventDefault();
    if (next) this.focusChip(next.id);
  };

  private focusChip(id: string): void {
    this.activeChip = id;
    const target = [...this.renderRoot.querySelectorAll<HTMLElement>('[part~="chip"]')].find((chip) => chip.getAttribute('data-chip') === id);
    target?.focus();
  }

  private uniqueMeasureId(model: PivotModel, base: string): string {
    // The admitted ids, so no caller getter runs again.
    const ids = new Set(model.configuredMeasures.map((measure) => measure.id));
    if (!ids.has(base)) return base;
    let n = 2;
    while (ids.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
  }

  /** Proposes moving `chip` into `zone` at `index`, then applies it unless the request is prevented. */
  private proposeMove(model: PivotModel, chip: Chip, zone: LyraPivotZone, index: number): void {
    const rows = model.rowFields.map((field) => field.id);
    const columns = model.columnFields.map((field) => field.id);
    const measures = model.configuredMeasures.map((measure) => measure.source!);
    const insert = <T>(list: T[], value: T): void => { list.splice(Math.max(0, Math.min(index, list.length)), 0, value); };
    let moved: { zone: LyraPivotZone; id: string } | null = null;
    if (chip.measure) {
      const source = chip.measure.source!;
      const at = measures.indexOf(source);
      measures.splice(at, 1);
      if (zone === 'values') {
        insert(measures, source);
        // The admitted id: a caller's object may no longer be readable.
        moved = { zone, id: `v:${chip.measure.id}` };
      } else if (zone === 'rows' || zone === 'columns') {
        const field = chip.measure.field?.id;
        if (field === undefined) return;
        for (const list of [rows, columns]) {
          const existing = list.indexOf(field);
          if (existing >= 0) list.splice(existing, 1);
        }
        insert(zone === 'rows' ? rows : columns, field);
        moved = { zone, id: `${zone === 'rows' ? 'r' : 'c'}:${field}` };
      }
    } else {
      const field = chip.field!;
      for (const list of [rows, columns]) {
        const existing = list.indexOf(field);
        if (existing >= 0) list.splice(existing, 1);
      }
      if (zone === 'rows' || zone === 'columns') {
        insert(zone === 'rows' ? rows : columns, field);
        moved = { zone, id: `${zone === 'rows' ? 'r' : 'c'}:${field}` };
      } else if (zone === 'values') {
        const info = model.fields.get(field)!;
        const aggregation: LyraPivotAggregation = info.type === 'number' ? 'sum' : 'count';
        const measure: LyraPivotMeasure = Object.freeze({ id: this.uniqueMeasureId(model, `${field}:${aggregation}`), field, aggregation });
        insert(measures, measure);
        moved = { zone, id: `v:${measure.id}` };
      } else if (chip.zone === 'fields') return;
    }
    // Check the resulting lists so a full zone still permits reordering without losing a field.
    if (rows.length > PIVOT_MAX_AXIS_FIELDS || columns.length > PIVOT_MAX_AXIS_FIELDS ||
      measures.length > PIVOT_MAX_CONFIG_ENTRIES) {
      this.announcements.announcePolite(this.localize('pivotTableChangeNotApplied', undefined, { field: chip.label }));
      return;
    }
    if (sameStrings(rows, model.rowFields.map((field) => field.id)) && sameStrings(columns, model.columnFields.map((field) => field.id)) &&
      measures.length === model.configuredMeasures.length &&
      measures.every((measure, position) => measure === model.configuredMeasures[position]!.source)) return;
    this.commitConfig(Object.freeze({
      rows: Object.freeze(rows),
      columns: Object.freeze(columns),
      measures: Object.freeze(measures),
      field: chip.field ?? chip.measure!.id,
    }), chip, moved);
  }

  private changeAggregation(measure: PivotMeasureInfo, value: string): void {
    const source = measure.source;
    if (!source || !Object.hasOwn(AGGREGATION_LABEL_KEYS, value) || value === measure.aggregation) return;
    const model = this.model;
    const aggregation = value as LyraPivotAggregation;
    let own: Partial<LyraPivotMeasure> = {};
    try {
      own = { ...source };
    } catch {
      // A measure whose own properties cannot be copied keeps only what the table admitted.
    }
    // The admitted values again: a copy lacks what the caller's class defines as getters.
    const updated: LyraPivotMeasure = Object.freeze({
      ...own, id: measure.id, aggregation,
      ...(measure.field && { field: measure.field.id }),
      ...(measure.label !== undefined && { label: measure.label }),
      ...(measure.format && { format: measure.format }),
    });
    const measures = model.configuredMeasures.map((entry) => (entry.source === source ? updated : entry.source!));
    const chip = this.chipAt(model, `v:${measure.id}`);
    if (!chip) return;
    this.commitConfig(Object.freeze({
      rows: Object.freeze(model.rowFields.map((field) => field.id)),
      columns: Object.freeze(model.columnFields.map((field) => field.id)),
      measures: Object.freeze(measures),
      field: measure.field?.id ?? measure.id,
    }), chip, { zone: 'values', id: chip.id }, true);
    // Re-render even when nothing was applied, so the select shows the aggregation in force.
    this.requestUpdate();
  }

  private commitConfig(detail: LyraPivotConfigDetail, chip: Chip, moved: { zone: LyraPivotZone; id: string } | null, silent = false): void {
    const before = [this.rows, this.columns, this.measures] as const;
    const sortBefore = this.sort;
    const generation = ++this.configGeneration;
    const previous = this.model;
    const position = this.chips(previous).get(chip.zone)!.findIndex((entry) => entry.id === chip.id);
    let committed = false;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) => this.emit('lr-pivot-config-request', requestDetail, init),
      commit: () => {
        if (!this.isConnected || generation !== this.configGeneration || this.rows !== before[0] ||
          this.columns !== before[1] || this.measures !== before[2]) return;
        this.rows = detail.rows;
        this.columns = detail.columns;
        this.measures = detail.measures;
        committed = true;
        // A sort on a measure this change removed has nothing left to order by. Ids are the admitted
        // ones where the table knows the measure, so a caller getter is not read again.
        const idOf = (entry: LyraPivotMeasure): unknown =>
          previous.configuredMeasures.find((info) => info.source === entry)?.id ?? readKey(entry, 'id');
        const unsorted = previous.sort !== null && this.sort === sortBefore &&
          !detail.measures.some((entry) => idOf(entry) === previous.sort!.measure);
        if (unsorted) this.sort = null;
        this.emit('lr-pivot-config-change', detail);
        if (unsorted && this.isConnected && this.sort === null) this.emit('lr-pivot-sort-change', Object.freeze({ sort: null }));
      },
    });
    if (!this.isConnected) return;
    // A host-applied layout reads the host's arrays, through snapshots so a hostile one reads as not applied.
    const hostApplied = (): boolean => {
      const rows = pivotArrayEntries(this.rows, PIVOT_MAX_CONFIG_ENTRIES);
      const columns = pivotArrayEntries(this.columns, PIVOT_MAX_CONFIG_ENTRIES);
      const measures = pivotArrayEntries(this.measures, PIVOT_MAX_CONFIG_ENTRIES);
      return sameStrings(rows as string[], detail.rows) && sameStrings(columns as string[], detail.columns) &&
        measures.length === detail.measures.length && measures.every((entry, index) => {
          const proposed = detail.measures[index]!;
          if (entry === proposed) return true;
          // Admitted values again, so an unreadable proposal never equals an unreadable entry.
          const info = previous.configuredMeasures.find((measure) => measure.source === proposed);
          const { id, aggregation, field } = info ? { ...info, field: info.field?.id } : proposed;
          return readKey(entry, 'id') === id && readKey(entry, 'aggregation') === aggregation && readKey(entry, 'field') === field;
        });
    };
    const applied = committed || hostApplied();
    if (!applied) {
      this.announcements.announcePolite(this.localize('pivotTableChangeNotApplied', undefined, { field: chip.label }));
      return;
    }
    if (silent) return;
    const model = this.model;
    if (!moved) {
      this.announcements.announcePolite(this.localize('pivotTableFieldRemoved', undefined, {
        field: chip.label, zone: this.localize(ZONE_LABEL_KEYS[chip.zone]),
      }));
      const chips = this.chips(model);
      const neighbours = chips.get(chip.zone)!;
      // Focus follows the field back to Fields; a chip without one hands focus to its neighbour.
      const fallback = chips.get('fields')!.find((entry) => entry.field === chip.field) ??
        neighbours[Math.min(position, neighbours.length - 1)] ?? ZONES.flatMap((zone) => chips.get(zone)!)[0];
      if (fallback) this.queueChipFocus(fallback.id);
      return;
    }
    const list = this.chips(model).get(moved.zone)!;
    const placed = list.findIndex((entry) => entry.id === moved.id);
    if (placed < 0) return;
    this.queueChipFocus(moved.id);
    this.announcements.announcePolite(this.localize('pivotTableFieldMoved', undefined, {
      field: list[placed]!.label,
      zone: this.localize(ZONE_LABEL_KEYS[moved.zone]),
      index: this.formatLocaleNumber(placed + 1),
      total: this.formatLocaleNumber(list.length),
    }));
  }

  private queueChipFocus(id: string): void {
    // Only a chip that held focus hands it on; a pointer drop from elsewhere leaves focus alone.
    const active = activeElementIn(this.renderRoot as ShadowRoot);
    if (!active?.hasAttribute('data-chip')) return;
    this.activeChip = id;
    this.pendingFocus = { kind: 'chip', id };
    this.requestUpdate();
  }

  // ---- pointer drag ---------------------------------------------------------------------------

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary || this.press) return;
    let chip: HTMLElement | null = null;
    for (const target of event.composedPath()) {
      // A brand check, not instanceof, so an element of another realm still starts a drag.
      if (!isHtmlElement(target)) continue;
      if (target.hasAttribute('data-chip')) { chip = target; break; }
    }
    if (!chip) return;
    this.press = { pointerId: event.pointerId, chip: chip.getAttribute('data-chip')!, x: event.clientX, y: event.clientY, started: false, captured: false };
    togglePointerGesture(this, true, this.onPointerMove, this.onPointerUp, this.onPointerCancel);
  };

  private onPointerMove = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    if ((event.buttons & 1) === 0) {
      this.cancelDrag();
      return;
    }
    if (!press.started) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
      press.started = true;
      press.captured = capturePointer(this, press.pointerId);
      this.draggingChip = press.chip;
    }
    event.preventDefault();
    this.dropTarget = this.hitTest(event.clientX, event.clientY, press.chip);
  };

  private onPointerUp = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    if (!this.withBuilder) {
      this.cancelDrag();
      return;
    }
    const started = press.started;
    const target = started ? this.hitTest(event.clientX, event.clientY, press.chip) ?? this.dropTarget : null;
    this.endPress();
    this.draggingChip = null;
    this.dropTarget = null;
    if (!started) return;
    const view = this.ownerDocument.defaultView;
    if (view) this.disarmClick = armClickSuppression(view, CLICK_KEY);
    const model = this.model;
    const chip = this.chipAt(model, press.chip);
    if (!chip || !target) return;
    if (target.zone === chip.zone && chip.zone === 'fields') return;
    this.proposeMove(model, chip, target.zone, target.index);
  };

  private onPointerCancel = (event: PointerEvent): void => {
    if (this.press && event.pointerId === this.press.pointerId) this.cancelDrag();
  };

  private onClickCapture = (event: MouseEvent): void => {
    consumeSuppressedClick(event, CLICK_KEY);
  };

  private cancelDrag(): void {
    const started = this.press?.started ?? false;
    this.endPress();
    this.draggingChip = null;
    this.dropTarget = null;
    const view = this.ownerDocument.defaultView;
    if (started && view) this.disarmClick = armClickSuppression(view, CLICK_KEY);
  }

  private endPress(): void {
    const press = this.press;
    if (!press) return;
    this.press = null;
    togglePointerGesture(this, false, this.onPointerMove, this.onPointerUp, this.onPointerCancel);
    if (press.captured) releasePointer(this, press.pointerId);
  }

  /** The area and insertion index under a viewport point, or `null` outside every area. */
  private hitTest(x: number, y: number, dragged: string): DropTarget | null {
    const hit = (this.renderRoot as ShadowRoot).elementFromPoint?.(x, y);
    const zoneElement = hit?.closest<HTMLElement>('[data-zone]');
    const zone = zoneElement?.getAttribute('data-zone') as LyraPivotZone | undefined;
    if (!zoneElement || !zone || !ZONES.includes(zone)) return null;
    const rtl = this.effectiveDirection === 'rtl';
    let index = 0;
    for (const chip of zoneElement.querySelectorAll<HTMLElement>('[part~="chip"]')) {
      if (chip.getAttribute('data-chip') === dragged) continue;
      const rect = chip.getBoundingClientRect();
      const middle = rect.left + rect.width / 2;
      const before = rect.bottom <= y || (rect.top <= y && (rtl ? middle > x : middle < x));
      if (before) index += 1;
    }
    return { zone, index };
  }

  // ---- render ---------------------------------------------------------------------------------

  private renderNotes(notes: readonly string[]): TemplateResult[] {
    return notes.map((note) => html`<p part="limit" role="note">${note}</p>`);
  }

  override render(): TemplateResult {
    const model = this.model;
    const name = resolveAccessibleName(this, this.label);
    const notes: string[] = [];
    if (model.recordLimited) {
      notes.push(this.localize('pivotTableRecordLimit', undefined, { count: this.formatLocaleNumber(PIVOT_MAX_RECORDS) }));
    }
    const builder = this.withBuilder ? this.renderBuilder(model) : nothing;
    if (model.recordCount === 0) {
      return html`<div part="base">${builder}${this.renderNotes(notes)}<p part="empty">${this.localize('pivotTableEmpty')}</p></div>`;
    }
    const grid = this.gridFor(model);
    if (grid.rows.length < grid.totalRows) {
      notes.push(this.localize('pivotTableRowLimit', undefined, {
        shown: this.formatLocaleNumber(grid.rows.length), total: this.formatLocaleNumber(grid.totalRows),
      }));
    }
    if (grid.shownValueColumns < grid.totalValueColumns) {
      notes.push(this.localize('pivotTableColumnLimit', undefined, {
        shown: this.formatLocaleNumber(grid.shownValueColumns), total: this.formatLocaleNumber(grid.totalValueColumns),
      }));
    }
    const layout = this.layout(model, grid);
    return html`<div part="base">
      ${builder}
      ${this.renderNotes(notes)}
      <div part="scroller">
        <table part="table" aria-label=${name ?? nothing}>
          ${this.renderHead(model, grid, layout)}
          ${this.renderBody(model, grid, layout)}
        </table>
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-pivot-table': LyraPivotTable;
  }
}
