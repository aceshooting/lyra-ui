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
const MAX_DATA_VIEW_COLUMNS = 1_000;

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

/** Bounded, first-wins columns with a nonempty trimmed `id`; malformed entries are skipped. */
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
export interface DataViewModelOptions {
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

function isNumericColumn(column: LyraDataViewColumn, rows: readonly LyraDataViewRow[]): boolean {
  if (column.type) return column.type === 'number';
  let present = false;
  for (const row of rows) {
    const value = dataViewValue(row, column.id);
    if (!isPresentCell(value)) continue;
    if (!isFiniteCell(value)) return false;
    present = true;
  }
  return present;
}

/** Which charts one value column suits. */
function chartFit(column: LyraDataViewColumn, rows: readonly LyraDataViewRow[]): { bar: boolean; pie: boolean } {
  let finite = false;
  let negative = false;
  let total = 0;
  for (const row of rows) {
    const value = dataViewValue(row, column.id);
    if (!isFiniteCell(value)) continue;
    finite = true;
    if (value < 0) negative = true;
    else total += value;
  }
  return { bar: finite, pie: total > 0 && Number.isFinite(total) && !negative && column.additive !== false };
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

/** Resolves column roles and chart applicability independent of `valueColumn`. */
export function resolveDataViewBaseModel(
  rowsInput: unknown,
  columnsInput: unknown,
  labelColumnId?: string | null,
): DataViewBaseModel {
  const rows = rowsOf(rowsInput);
  const columns = normalizeDataViewColumns(columnsInput);
  const allNumericColumns = columns.filter((column) => isNumericColumn(column, rows));
  const numeric = new Set(allNumericColumns);
  const labelColumn = columns.find((column) => column.id === labelColumnId) ??
    columns.find((column) => !numeric.has(column));
  const numericColumns = labelColumn ? allNumericColumns.filter((column) => column !== labelColumn) : [];
  const fits = new Map(numericColumns.map((column) => [column, chartFit(column, rows)]));
  const barColumns = numericColumns.filter((column) => fits.get(column)!.bar);
  const pieColumns = numericColumns.filter((column) => fits.get(column)!.pie);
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

/** Resolves column roles and applicability. Reads rows; never writes them. */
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

function seriesOf(
  rows: readonly LyraDataViewRow[],
  labelColumn: LyraDataViewColumn | undefined,
  valueColumn: LyraDataViewColumn | undefined,
  label: (value: unknown) => string,
): DataViewSeries {
  const labels: string[] = [];
  const values: number[] = [];
  if (labelColumn && valueColumn) {
    for (const row of rows) {
      const value = dataViewValue(row, valueColumn.id);
      if (!isFiniteCell(value)) continue;
      labels.push(label(dataViewValue(row, labelColumn.id)));
      values.push(value);
    }
  }
  return { labels, values };
}

/** Bar categories of `model.barColumn`: every row with a finite value, in source order. */
export function dataViewBarSeries(
  rows: readonly LyraDataViewRow[],
  model: DataViewModel,
  label: (value: unknown) => string,
): DataViewSeries {
  return seriesOf(rows, model.labelColumn, model.barColumn, label);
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
  const series = seriesOf(rows, model.labelColumn, model.pieColumn, label);
  const entries = series.values
    .map((value, index) => ({ value, index }))
    .filter((entry) => entry.value >= 0);
  const cap = Math.max(2, Math.floor(maxSlices));
  if (entries.length <= cap) {
    return {
      labels: entries.map((entry) => series.labels[entry.index]!),
      values: entries.map((entry) => entry.value),
      grouped: 0,
    };
  }
  const ranked = [...entries].sort((a, b) => b.value - a.value || a.index - b.index);
  const kept = ranked.slice(0, cap - 1);
  let others = 0;
  for (const entry of ranked.slice(cap - 1)) others += entry.value;
  return {
    labels: [...kept.map((entry) => series.labels[entry.index]!), othersLabel],
    values: [...kept.map((entry) => entry.value), others],
    grouped: entries.length - kept.length,
  };
}
