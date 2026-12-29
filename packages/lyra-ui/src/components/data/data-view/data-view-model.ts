import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';

/** A view `<lr-data-view>` can show its rows in. */
export type LyraDataViewKind = 'table' | 'bar' | 'pie';

/** The data type of a column. Omitted, it is detected from the cells. */
export type LyraDataViewColumnType = 'text' | 'number';

/** One column of `<lr-data-view>` data. */
export interface LyraDataViewColumn {
  /** The row property this column reads: an own data property of each row. */
  readonly id: string;
  /** Header and series text (caller data). Defaults to `id`. */
  readonly label?: string | undefined;
  /** `'number'` or `'text'`. Omitted, a column is numeric when it has at least one present cell and every
   *  present cell is a finite number. Null, undefined and empty strings are missing. */
  readonly type?: LyraDataViewColumnType | undefined;
  /** Whether the column's values add up to a meaningful whole. Defaults to `true`; `false` (an
   *  average, a rate, a temperature) keeps the column out of the pie chart. */
  readonly additive?: boolean | undefined;
  /** Display text for a cell value in the table and the charts. Export always keeps raw values. */
  readonly format?: ((value: unknown) => string) | undefined;
}

/** One record. Each column reads its own data property `id`. */
export type LyraDataViewRow = Readonly<Record<string, unknown>>;

/** Views in their fixed presentation order. */
export const DATA_VIEW_KINDS: readonly LyraDataViewKind[] = Object.freeze(['table', 'bar', 'pie']);

/** Columns accepted from one assignment. */
export const MAX_DATA_VIEW_COLUMNS = 1_000;

/** Parses a space-separated view list into a unique subset in the fixed `table bar pie` order. */
export function parseDataViewKinds(value: unknown): LyraDataViewKind[] {
  const tokens = new Set(typeof value === 'string' ? value.split(/\s+/u) : []);
  return DATA_VIEW_KINDS.filter((kind) => tokens.has(kind));
}


/** A row's own value for `id`; inherited members, accessors and non-object rows read as missing. */
export function dataViewValue(row: LyraDataViewRow, id: string): unknown {
  return row !== null && typeof row === 'object' ? readOwnDataValue(row, id) : undefined;
}

/** Whether a cell is present: anything but `null`, `undefined` and `''`. */
export function isPresentCell(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '';
}

/** Whether a cell is a finite number. */
export function isFiniteCell(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** @internal Bounded, first-wins columns with a nonempty trimmed `id`; malformed entries are skipped. */
export function normalizeDataViewColumns(value: unknown): readonly LyraDataViewColumn[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  const seen = new Set<string>();
  const columns: LyraDataViewColumn[] = [];
  const length = Math.min(value.length, MAX_DATA_VIEW_COLUMNS);
  for (let index = 0; index < length; index += 1) {
    const candidate = readOwnDataValue(value, String(index));
    if (candidate === null || typeof candidate !== 'object') continue;
    const id = readOwnDataValue(candidate, 'id');
    if (typeof id !== 'string' || id.trim() === '' || seen.has(id)) continue;
    seen.add(id);
    const label = readOwnDataValue(candidate, 'label');
    const type = readOwnDataValue(candidate, 'type');
    const additive = readOwnDataValue(candidate, 'additive');
    const format = readOwnDataValue(candidate, 'format');
    columns.push(Object.freeze({
      id,
      ...(typeof label === 'string' ? { label } : {}),
      ...(type === 'number' || type === 'text' ? { type } : {}),
      ...(additive === false ? { additive: false } : {}),
      ...(typeof format === 'function' ? { format: format as (value: unknown) => string } : {}),
    }));
  }
  return Object.freeze(columns);
}

/** Options steering which columns a model resolves. */
interface DataViewModelOptions {
  readonly labelColumn?: string | null | undefined;
  readonly valueColumn?: string | null | undefined;
}

/** Columns, roles and chart applicability derived from one rows/columns pair. */
export interface DataViewModel {
  readonly rows: readonly LyraDataViewRow[];
  readonly columns: readonly LyraDataViewColumn[];
  readonly labelColumn: LyraDataViewColumn | undefined;
  /** Every column detected or declared as numeric, including when no label column exists. */
  readonly allNumericColumns: readonly LyraDataViewColumn[];
  /** Numeric columns other than the label column: the value-column choices. */
  readonly numericColumns: readonly LyraDataViewColumn[];
  /** The requested value column when it is a choice, else the first choice. */
  readonly valueColumn: LyraDataViewColumn | undefined;
  /** Choices with at least one finite value. */
  readonly barColumns: readonly LyraDataViewColumn[];
  /** Additive choices whose finite values are all non-negative and not all zero. */
  readonly pieColumns: readonly LyraDataViewColumn[];
  /** The column each chart plots: the requested one when it suits that chart, else its first suitable one. */
  readonly barColumn: LyraDataViewColumn | undefined;
  readonly pieColumn: LyraDataViewColumn | undefined;
  /** `table`, then `bar` and `pie` when the data suits them. */
  readonly applicableViews: readonly LyraDataViewKind[];
}

function rowsOf(value: unknown): readonly LyraDataViewRow[] {
  return isRuntimeArray(value) ? (value as readonly LyraDataViewRow[]) : [];
}

/** Base column analysis independent of which `valueColumn` is currently selected. */
export interface DataViewBaseModel {
  readonly rows: readonly LyraDataViewRow[];
  readonly columns: readonly LyraDataViewColumn[];
  readonly labelColumn: LyraDataViewColumn | undefined;
  readonly allNumericColumns: readonly LyraDataViewColumn[];
  readonly numericColumns: readonly LyraDataViewColumn[];
  readonly barColumns: readonly LyraDataViewColumn[];
  readonly pieColumns: readonly LyraDataViewColumn[];
  readonly applicableViews: readonly LyraDataViewKind[];
}

interface ColumnScanState {
  readonly column: LyraDataViewColumn;
  readonly needNumericCheck: boolean;
  hasPresent: boolean;
  disqualified: boolean;
  finite: boolean;
  negative: boolean;
  total: number;
}

/** Resolves column roles and chart applicability independent of `valueColumn` in one row pass. */
export function resolveDataViewBaseModel(
  rowsInput: unknown,
  columnsInput: unknown,
  labelColumnId?: string | null,
): DataViewBaseModel {
  const rows = rowsOf(rowsInput);
  const columns = normalizeDataViewColumns(columnsInput);
  const states = new Map<LyraDataViewColumn, ColumnScanState>();
  const active: ColumnScanState[] = [];
  for (let i = 0; i < columns.length; i += 1) {
    const column = columns[i]!;
    if (column.type === 'text') continue;
    const state: ColumnScanState = {
      column,
      needNumericCheck: column.type !== 'number',
      hasPresent: false,
      disqualified: false,
      finite: false,
      negative: false,
      total: 0,
    };
    states.set(column, state);
    active.push(state);
  }
  let activeCount = active.length;
  for (let r = 0; r < rows.length && activeCount > 0; r += 1) {
    const row = rows[r]!;
    if (row === null || typeof row !== 'object') continue;
    for (let c = activeCount - 1; c >= 0; c -= 1) {
      const state = active[c]!;
      const value = readOwnDataValue(row, state.column.id);
      if (isFiniteCell(value)) {
        state.hasPresent = true;
        state.finite = true;
        if (value < 0) state.negative = true;
        else state.total += value;
      } else if (state.needNumericCheck && isPresentCell(value)) {
        state.disqualified = true;
        activeCount -= 1;
        active[c] = active[activeCount]!;
      }
    }
  }
  const allNumericColumns: LyraDataViewColumn[] = [];
  const numeric = new Set<LyraDataViewColumn>();
  for (let i = 0; i < columns.length; i += 1) {
    const column = columns[i]!;
    const state = states.get(column);
    if (!state) continue;
    if (!state.needNumericCheck || (!state.disqualified && state.hasPresent)) {
      allNumericColumns.push(column);
      numeric.add(column);
    }
  }
  const labelColumn = columns.find((column) => column.id === labelColumnId) ??
    columns.find((column) => !numeric.has(column));
  const numericColumns = labelColumn ? allNumericColumns.filter((column) => column !== labelColumn) : [];
  const barColumns: LyraDataViewColumn[] = [];
  const pieColumns: LyraDataViewColumn[] = [];
  for (let i = 0; i < numericColumns.length; i += 1) {
    const column = numericColumns[i]!;
    const state = states.get(column)!;
    if (state.finite) barColumns.push(column);
    if (state.total > 0 && Number.isFinite(state.total) && !state.negative && column.additive !== false) {
      pieColumns.push(column);
    }
  }
  const applicableViews: LyraDataViewKind[] = ['table'];
  if (barColumns.length > 0) applicableViews.push('bar');
  if (pieColumns.length > 0) applicableViews.push('pie');
  return Object.freeze({
    rows,
    columns,
    labelColumn,
    allNumericColumns: Object.freeze(allNumericColumns),
    numericColumns: Object.freeze(numericColumns),
    barColumns: Object.freeze(barColumns),
    pieColumns: Object.freeze(pieColumns),
    applicableViews: Object.freeze(applicableViews),
  });
}

/** Selects the active `valueColumn` against a previously resolved base model in O(columns). */
export function selectDataViewValueColumn(
  base: DataViewBaseModel,
  valueColumnId?: string | null,
): DataViewModel {
  const pick = (choices: readonly LyraDataViewColumn[]) =>
    choices.find((column) => column.id === valueColumnId) ?? choices[0];
  return Object.freeze({
    ...base,
    valueColumn: pick(base.numericColumns),
    barColumn: pick(base.barColumns),
    pieColumn: pick(base.pieColumns),
  });
}

/** @internal Resolves column roles and applicability. Reads rows; never writes them. */
export function resolveDataViewModel(
  rowsInput: unknown,
  columnsInput: unknown,
  options: DataViewModelOptions,
): DataViewModel {
  return selectDataViewValueColumn(
    resolveDataViewBaseModel(rowsInput, columnsInput, options.labelColumn),
    options.valueColumn,
  );
}

/** Category labels and values of one bar series, skipping rows without a finite value. */
export interface DataViewSeries {
  readonly labels: readonly string[];
  readonly values: readonly number[];
}

/** Pie slices: the series plus how many source rows the final `Others` slice groups (0 for none). */
export interface DataViewPieSlices extends DataViewSeries {
  readonly grouped: number;
}

/** Bar categories of `model.barColumn`: every row with a finite value, in source order. */
export function dataViewBarSeries(
  rows: readonly LyraDataViewRow[],
  model: DataViewModel,
  label: (value: unknown) => string,
): DataViewSeries {
  const labels: string[] = [];
  const values: number[] = [];
  if (model.labelColumn && model.barColumn) {
    const labelId = model.labelColumn.id;
    const valueId = model.barColumn.id;
    for (const row of rows) {
      const value = dataViewValue(row, valueId);
      if (!isFiniteCell(value)) continue;
      labels.push(label(dataViewValue(row, labelId)));
      values.push(value);
    }
  }
  return { labels, values };
}

/**
 * Pie slices of `model.pieColumn` over its finite non-negative values. Within `maxSlices` every slice keeps source
 * order; beyond it the `maxSlices - 1` largest (ties by source order) come first, largest first,
 * and one final `othersLabel` slice holds the sum of the rest.
 */
export function dataViewPieSlices(
  rows: readonly LyraDataViewRow[],
  model: DataViewModel,
  maxSlices: number,
  othersLabel: string,
  label: (value: unknown) => string,
): DataViewPieSlices {
  if (!model.labelColumn || !model.pieColumn) return { labels: [], values: [], grouped: 0 };
  const labelId = model.labelColumn.id;
  const pieId = model.pieColumn.id;
  const cap = Math.max(2, Math.floor(maxSlices));
  const keep = cap - 1;
  const initial: { row: LyraDataViewRow; value: number }[] = [];
  const top: { row: LyraDataViewRow; value: number }[] = [];
  let validCount = 0;
  let others = 0;

  for (const row of rows) {
    const value = dataViewValue(row, pieId);
    if (!isFiniteCell(value) || value < 0) continue;
    validCount += 1;
    if (validCount <= cap) initial.push({ row, value });
    if (top.length < keep || value > top[keep - 1]!.value) {
      if (top.length === keep) others += top.pop()!.value;
      let pos = top.length;
      while (pos > 0 && value > top[pos - 1]!.value) pos -= 1;
      top.splice(pos, 0, { row, value });
    } else {
      others += value;
    }
  }

  if (validCount <= cap) {
    return {
      labels: initial.map((entry) => label(dataViewValue(entry.row, labelId))),
      values: initial.map((entry) => entry.value),
      grouped: 0,
    };
  }
  return {
    labels: [...top.map((entry) => label(dataViewValue(entry.row, labelId))), othersLabel],
    values: [...top.map((entry) => entry.value), others],
    grouped: validCount - keep,
  };
}
