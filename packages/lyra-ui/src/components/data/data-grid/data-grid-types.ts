import type { TemplateResult } from 'lit';
import type { LyraFrame, LyraSize } from '../../../internal/variants.js';
export type { LyraFrame };
import type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import type { LyraCsvDecimalOption } from '../../../internal/csv.js';

/** A stable identity used by selection and expansion state. */
export type DataGridKey = string | number;

/** The two legacy container treatments supported by `<lr-data-grid>`.
 * @deprecated Use {@link LyraFrame} (`'card' | 'plain'`) via the `frame` property. */
export type DataGridAppearance = 'outlined' | 'plain';

/** Row-selection behavior. The empty spelling is the declarative alias for `multiple`. */
export type DataGridSelectable = '' | 'single' | 'multiple' | 'none';

/** The shared Lyra size ladder, excluding the intentionally unsupported `2xs` tier. */
export type DataGridSize = Exclude<LyraSize, '2xs'>;

/** Pinning side. `false` means unpinned.
 *
 *  `'left'` and `'right'` are **RTL-relative, not physical**: the pinning CSS is written in
 *  logical properties (`inset-inline-start`/`inset-inline-end`), so a column pinned `'left'`
 *  renders at the inline-start edge -- the physical *right* edge under `dir="rtl"` -- exactly
 *  like a column pinned `'start'` would. `'start'`/`'end'` are the newer, unambiguously-named
 *  spellings for the same two directions (mirroring `<lr-table>`'s `columns[].sticky:
 *  boolean | TableEdgeAlign`, normalized the same way by `stickyDirection()` in
 *  `table.class.ts`); `'left'` means `'start'` and `'right'` means `'end'` in the current writing
 *  direction. Both spellings are permanent and interchangeable -- neither is deprecated. */
export type DataGridPinSide = 'left' | 'right' | 'start' | 'end' | false;

export type DataGridSortAlgorithm =
  | 'alphanumeric'
  | 'alphanumericCaseSensitive'
  | 'text'
  | 'textCaseSensitive'
  | 'datetime'
  | 'basic';

export type DataGridFilterType =
  | 'text'
  | 'equals'
  | 'number-range'
  | 'date-range'
  | 'set'
  | 'includes-any'
  | 'includes-all';

export type DataGridAggregation<Row = unknown> =
  | 'sum'
  | 'min'
  | 'max'
  | 'mean'
  | 'median'
  | 'count'
  | 'unique'
  | 'uniqueCount'
  | 'extent'
  | ((rows: readonly Row[], values: readonly unknown[]) => unknown);

/** The native editor an editable column opens. */
export type DataGridEditorType = 'text' | 'number' | 'date' | 'select' | 'checkbox';

/** One choice of a `select` column editor; `label` is caller text shown as the option. */
export interface DataGridEditorOption {
  readonly value: string | number | boolean | null;
  readonly label: string;
}

/** A cell addressed by row identity and column id, independent of display position. */
export interface DataGridCellAddress {
  readonly rowKey: DataGridKey;
  readonly columnId: string;
}

/** One targeted cell value update for {@link LyraDataGrid.updateCells}. */
export interface DataGridCellPatch {
  readonly rowKey: DataGridKey;
  readonly columnId: string;
  readonly value: unknown;
}

/** A rectangular cell range between an anchor cell and a focus cell, resolved in display order. */
export interface DataGridCellRange {
  readonly anchor: DataGridCellAddress;
  readonly focus: DataGridCellAddress;
}

/** What proposed a cell edit. */
export type DataGridEditSource = 'editor' | 'paste' | 'cut' | 'clear' | 'undo' | 'redo';

/** One proposed cell value change. */
export interface DataGridCellChange<Row = Record<string, unknown>> {
  readonly rowKey: DataGridKey;
  readonly columnId: string;
  /** The same column identifier under `<lr-table>`'s `lr-cell-edit` detail name. */
  readonly columnKey: string;
  /** The row as it is before the change. */
  readonly row: Row;
  readonly previousValue: unknown;
  readonly value: unknown;
}

/** A committed cell value change. */
export interface DataGridCommittedCellChange<Row = Record<string, unknown>> extends DataGridCellChange<Row> {
  /** The replacement row now in `data`. */
  readonly nextRow: Row;
}

/** Detail of the cancelable `lr-cell-edit-request`. */
export interface DataGridCellEditRequestDetail<Row = Record<string, unknown>> {
  readonly source: DataGridEditSource;
  readonly changes: readonly DataGridCellChange<Row>[];
}

/** Detail of `lr-cell-edit`, fired after a committed edit. */
export interface DataGridCellEditDetail<Row = Record<string, unknown>> {
  readonly source: DataGridEditSource;
  readonly changes: readonly DataGridCommittedCellChange<Row>[];
  readonly data: readonly Row[];
}

/** One proposed value a column rejected. */
export interface DataGridRejectedCellValue {
  readonly rowKey: DataGridKey;
  readonly columnId: string;
  readonly value: unknown;
  /** The caller's validation message, or the localized `valueInvalid` text. */
  readonly message: string;
}

/** Detail of `lr-cell-edit-invalid`. */
export interface DataGridCellEditInvalidDetail {
  readonly source: DataGridEditSource;
  readonly rejected: readonly DataGridRejectedCellValue[];
}

/** One column in a data grid. `field` accepts dot-separated property paths. */
export interface DataGridColumn<Row = Record<string, unknown>> {
  readonly id?: string;
  readonly field?: string;
  readonly label?: string;
  readonly align?: 'left' | 'center' | 'right' | 'start' | 'end';
  /** Alignment of one body cell, for a column that mixes texts and numbers. `undefined` keeps
   *  `align`, which the header and footer always follow. */
  readonly cellAlign?: (row: Row) => DataGridColumn<Row>['align'];
  readonly width?: number;
  readonly minWidth?: number;
  readonly maxWidth?: number;
  readonly flex?: number;
  readonly formatter?: (value: unknown, row: Row) => string | TemplateResult | Node | unknown; // oxlint-disable-line typescript/no-redundant-type-constituents -- the union documents the supported return kinds
  /** Applied as the generated cell's native `title`, symmetrical with `<lr-table>`'s
   *  `columns[].cellTitle` -- e.g. the untruncated text behind an ellipsized cell, or a formatted
   *  timestamp behind a relative one. Returning `undefined` (or an empty string) omits the
   *  attribute entirely rather than rendering `title=""`, which would suppress an ancestor's own
   *  tooltip. */
  readonly cellTitle?: (row: Row) => string | undefined;
  readonly value?: (row: Row) => unknown;
  readonly sortable?: boolean;
  /** How the column orders values without a `comparator`. Defaults to `'alphanumeric'`. Numbers and
   *  bigints sort by value with `'alphanumeric'`, `'alphanumericCaseSensitive'` and `'basic'`; a text
   *  cell among them, and every value under `'text'`/`'textCaseSensitive'`, compares as text. */
  readonly sortFn?: DataGridSortAlgorithm;
  readonly comparator?: (left: unknown, right: unknown, leftRow: Row, rightRow: Row) => number;
  readonly sortDescFirst?: boolean;
  readonly sortUndefined?: 'first' | 'last' | 1 | -1;
  readonly searchable?: boolean;
  readonly filterable?: boolean;
  readonly filterType?: DataGridFilterType;
  readonly filterFn?: (value: unknown, filter: unknown, row: Row) => boolean;
  readonly hidden?: boolean;
  readonly hideable?: boolean;
  readonly resizable?: boolean;
  readonly movable?: boolean;
  readonly pinnable?: boolean;
  readonly pinned?: DataGridPinSide;
  readonly footer?: string | ((rows: readonly Row[]) => unknown);
  readonly aggregation?: DataGridAggregation<Row>;
  readonly aggregatedFormatter?: (value: unknown, rows: readonly Row[]) => string | TemplateResult | Node | unknown; // oxlint-disable-line typescript/no-redundant-type-constituents -- the union documents the supported return kinds
  /** With the grid's `editable`, `false` (or a callback returning `false`) keeps this column's
   *  cells read-only. A column needs a `field` or a `valueSetter` to be editable. */
  readonly editable?: boolean | ((row: Row) => boolean) | undefined;
  /** The native editor this column opens. Defaults to `'text'`. */
  readonly editor?: DataGridEditorType | undefined;
  /** Choices of a `select` editor; pasted text matches an option's value text or label. The grid
   *  keeps a frozen copy of at most 10,000 well-formed `{ value, label }` records. An option whose
   *  value is `''` or `null` replaces the generic "No value" choice. */
  readonly editorOptions?: readonly DataGridEditorOption[] | undefined;
  /** Converts editor or pasted text to the cell value, replacing the editor type's conversion. */
  readonly parseValue?: ((text: string, row: Row) => unknown) | undefined;
  /** Returns the row that holds `value`; defaults to an immutable write at `field`. Runs after the
   *  edit request is accepted, on a shallow copy of the row: a setter may write the copy's own
   *  properties and return that copy, but nested objects are shared with the caller's row. */
  readonly valueSetter?: ((row: Row, value: unknown) => Row) | undefined;
  /** `false` rejects with the localized `valueInvalid` text; a string rejects with that message. */
  readonly validate?: ((value: unknown, row: Row) => boolean | string | null | undefined) | undefined;
}

export interface DataGridSort {
  readonly id: string;
  readonly desc: boolean;
}

/** Public sorting-state spelling used by the mirrored data-grid contract. */
export type SortingState = readonly DataGridSort[];

/** Additive descriptive alias retained for callers that prefer a component-qualified name. */
export type DataGridSortingState = SortingState;

export interface DataGridFilter {
  readonly id: string;
  readonly value: unknown;
}

/** JSON-safe value vocabulary used by persisted data-grid state. */
export type DataGridJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly DataGridJsonValue[]
  | Readonly<{ [key: string]: DataGridJsonValue }>;

/** A filter after conversion to the explicit persistence vocabulary. */
export interface DataGridStateFilter {
  readonly id: string;
  readonly value: DataGridJsonValue;
}

export interface DataGridRequest {
  readonly sort: DataGridSortingState;
  readonly filters: readonly DataGridFilter[];
  readonly query: string;
  /** @deprecated Use `query`. */
  readonly search: string;
  /** One-based page index. */
  readonly page: number;
  readonly pageSize: number;
  /** Zero-based index of the page's first row, `(page - 1) * pageSize`, for offset/limit back ends. */
  readonly offset: number;
  readonly signal: AbortSignal | undefined;
}

export interface DataGridResponse<Row = Record<string, unknown>> {
  readonly rows: readonly Row[];
  readonly total: number;
}

export interface DataGridFacets {
  readonly uniqueValues: ReadonlyMap<unknown, number>;
  readonly minMax?: readonly [number, number];
}

export interface DataGridColumnState {
  readonly order?: readonly string[];
  readonly widths?: Readonly<Record<string, number>>;
  readonly visibility?: Readonly<Record<string, boolean>>;
  readonly pinning?: Readonly<Record<string, DataGridPinSide>>;
}

/** Serializable view state returned by `getState()`. */
export interface DataGridState extends DataGridColumnState {
  /** Number of the state format, written by `getState()` and ignored by `setState()`. A state without
   *  it was saved by version 38 or earlier, where `page` counts from 0; format 2 counts from 1. */
  readonly formatVersion?: number;
  readonly sort?: DataGridSortingState;
  readonly filters?: readonly DataGridStateFilter[];
  readonly query?: string;
  /** @deprecated Use `query`, which wins when both are set. */
  readonly search?: string;
  readonly selectedRowKeys?: readonly DataGridKey[];
  readonly expandedRowKeys?: readonly DataGridKey[];
  /** Mirrored compatibility alias for `selectedRowKeys`. */
  readonly selectedKeys?: readonly DataGridKey[];
  /** Mirrored compatibility alias for `expandedRowKeys`. */
  readonly expandedKeys?: readonly DataGridKey[];
  readonly page?: number;
  readonly pageSize?: number;
}

export interface DataGridCsvOptions {
  /** Field separator; defaults to `,`. `'auto'` picks `';'` when the grid's effective locale writes
   *  a decimal comma, else `','`. */
  readonly delimiter?: string | undefined;
  /** Decimal mark of finite numeric cells: `'.'`, `','` or `'auto'` (the effective locale's).
   *  Defaults to `'auto'` with the auto delimiter, else `'.'`. Numbers are never digit-grouped; a
   *  comma decimal under a comma delimiter is quoted. Formatter-supplied text is written as given. */
  readonly decimal?: LyraCsvDecimalOption | undefined;
  readonly includeHeaders?: boolean | undefined;
  readonly columnIds?: readonly string[] | undefined;
  readonly escapeFormulas?: boolean | undefined;
}

export interface DataGridCopyOptions {
  readonly columnIds?: readonly string[] | undefined;
  readonly includeHeaders?: boolean | undefined;
  readonly format?: 'tsv' | 'csv' | undefined;
  readonly escapeFormulas?: boolean | undefined;
  /** Overrides the delimiter that `format` would otherwise select; `'auto'` as in
   *  {@link DataGridCsvOptions.delimiter}. */
  readonly delimiter?: string | undefined;
  /** Decimal mark of finite numeric cells, as in {@link DataGridCsvOptions.decimal}. */
  readonly decimal?: LyraCsvDecimalOption | undefined;
}

export interface DataGridExportOptions extends DataGridCsvOptions {
  readonly fileName?: string | undefined;
}

export interface DataGridScrollOptions {
  readonly align?: 'start' | 'center' | 'end' | undefined;
}

export interface DataGridCellDetail<Row = Record<string, unknown>> {
  readonly rowKey: DataGridKey;
  readonly columnId: string;
  readonly column: DataGridColumn<Row>;
  readonly value: unknown;
  readonly row: Row;
  readonly index: number;
}

export interface DataGridCellContextMenuDetail<Row = Record<string, unknown>>
  extends DataGridCellDetail<Row> {
  readonly originalEvent: MouseEvent | KeyboardEvent;
}

export interface DataGridColumnMoveDetail {
  readonly columnOrder: readonly string[];
  readonly columnId: string;
  readonly finished: boolean;
}

export interface DataGridColumnResizeDetail {
  readonly columnId: string;
  /** The same column id under `<lr-table>`'s `lr-column-resize` detail name. */
  readonly columnKey: string;
  readonly width: number;
  readonly finished: boolean;
}


export interface DataGridColumnPinDetail {
  readonly columnId: string;
  readonly side: DataGridPinSide;
}

export interface DataGridColumnVisibilityDetail {
  readonly columnId: string;
  readonly visible: boolean;
}

export interface DataGridDataErrorDetail {
  readonly error: unknown;
  readonly request: DataGridRequest;
}

export interface DataGridPageDetail {
  /** One-based page index. */
  readonly page: number;
  readonly pageSize: number;
  /** Zero-based index of the page's first row, `(page - 1) * pageSize`, for offset/limit back ends. */
  readonly offset: number;
}

export interface DataGridRowDetail<Row = Record<string, unknown>> {
  readonly rowKey: DataGridKey;
  /** @deprecated Use `rowKey`. */
  readonly key: DataGridKey;
  readonly row: Row;
}

/** A user-expanded or collapsed client-side group. */
export interface DataGridGroupDetail<Row = Record<string, unknown>> {
  readonly key: string;
  readonly columnId: string;
  readonly value: unknown;
  readonly rows: readonly Row[];
}

export interface DataGridSelectionDetail<Row = Record<string, unknown>> {
  readonly selectedRowKeys: readonly DataGridKey[];
  /** Mirrored compatibility alias for `selectedRowKeys`. */
  readonly selectedKeys: readonly DataGridKey[];
  readonly selectedRows: readonly Row[];
}

export interface LyraDataGridEventMap<Row = Record<string, unknown>> {
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-request': CustomEvent<LyraEventDetailSnapshot<DataGridRequest>>;
  /** Mirrored request event; `lr-request` carries equivalent detail. */
  request: CustomEvent<LyraEventDetailSnapshot<DataGridRequest>>;
  'lr-cell-click': CustomEvent<DataGridCellDetail<Row>>;
  'lr-cell-contextmenu': CustomEvent<DataGridCellContextMenuDetail<Row>>;
  'lr-column-move': CustomEvent<LyraEventDetailSnapshot<DataGridColumnMoveDetail>>;
  'lr-column-pin': CustomEvent<DataGridColumnPinDetail>;
  'lr-column-resize': CustomEvent<DataGridColumnResizeDetail>;
  /** Cancelable proposal of a committed width (a keyboard step or a pointer drag's final width);
   *  `columnKey` is the same id under `<lr-table>`'s detail name. */
  'lr-column-resize-request': CustomEvent<
    Readonly<{ columnId: string; columnKey: string; width: number }>
  >;
  'lr-column-visibility-change': CustomEvent<DataGridColumnVisibilityDetail>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  'lr-data-error': CustomEvent<LyraEventDetailSnapshot<DataGridDataErrorDetail>>;
  /** `exportDataAsCsv()` could not start its download. */
  'lr-export-error': CustomEvent<Readonly<{ format: 'csv'; error: unknown }>>;
  'lr-filter-change': CustomEvent<Readonly<{ filters: readonly DataGridFilter[] }>>;
  'lr-search-change': CustomEvent<
    Readonly<{
      query: string;
      /** @deprecated Use `query`. */
      searchTerm: string;
    }>
  >;
  'lr-group-collapse': CustomEvent<Readonly<DataGridGroupDetail<Row>>>;
  'lr-group-expand': CustomEvent<Readonly<DataGridGroupDetail<Row>>>;
  'lr-activate': CustomEvent<Readonly<{ value: number }>>;
  'lr-before-page-change': CustomEvent<DataGridPageDetail>;
  'lr-row-select-request': CustomEvent<Readonly<{ selectedRowKeys: readonly DataGridKey[] }>>;
  'lr-row-expand-request': CustomEvent<Readonly<DataGridRowDetail<Row> & { expanded: boolean }>>;
  'lr-page-change': CustomEvent<DataGridPageDetail>;
  'lr-row-collapse': CustomEvent<DataGridRowDetail<Row>>;
  'lr-row-expand': CustomEvent<DataGridRowDetail<Row>>;
  'lr-row-select': CustomEvent<Readonly<DataGridSelectionDetail<Row>>>;
  'lr-sort-request': CustomEvent<
    Readonly<{
      phase: 'request';
      sort: DataGridSortingState;
      sortKey: string;
      sortDir: 'asc' | 'desc';
    }>
  >;
  'lr-sort-change': CustomEvent<
    Readonly<{
      phase: 'commit';
      sort: DataGridSortingState;
      sortKey: string;
      sortDir: 'asc' | 'desc';
    }>
  >;
  /** The on-demand editing module failed to load; the grid stays read-only. */
  'lr-editing-error': CustomEvent<null>;
  /** Cancelable proposal of one or more cell value changes. */
  'lr-cell-edit-request': CustomEvent<Readonly<DataGridCellEditRequestDetail<Row>>>;
  /** One or more cell value changes were committed to `data`. */
  'lr-cell-edit': CustomEvent<Readonly<DataGridCellEditDetail<Row>>>;
  /** Proposed cell values were rejected by column validation or conversion. */
  'lr-cell-edit-invalid': CustomEvent<Readonly<DataGridCellEditInvalidDetail>>;
  /** The user changed the cell range. */
  'lr-cell-range-change': CustomEvent<Readonly<{ range: DataGridCellRange | null }>>;
  /** The built-in `[part='retry-button']` was activated, only rendered while `error` is set.
   *  Cancelable: the default action clears `error`; `preventDefault()` leaves it set instead. */
  'lr-retry-request': CustomEvent<null>;
}
