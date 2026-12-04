import type { JsonObject, JsonValue, LyraGenComponent, LyraGenPropertyProblem, LyraGenSchema } from '../types.js';
import { formatTableValue, tableFormatProblem, tableNumberFormatter, tableSortValue, type TableValueFormat } from './formatting.js';
import { numberFormat, numberFormatUnits } from './number-format.js';
import { array, boolean, choice, count, documentation, label, number, object, scalar, string, variant } from './shared.js';
import { formattedLiteChartProperties } from './formatted-series.js';

/** Canonical field names keep table rows closed while converters preserve caller column keys. */
const tableFields = Object.freeze(Array.from({ length: 16 }, (_, i) => `c${i}`));
const tableRow = object(Object.fromEntries(tableFields.map(key => [key, scalar])));
const format: LyraGenSchema = { anyOf: [
  object({
    kind: choice('number'),
    style: choice('decimal', 'currency', 'percent', 'unit'),
    currency: { type: 'string', minLength: 3, maxLength: 3 },
    currencyKey: choice(...tableFields),
    currencyDisplay: choice('symbol', 'narrowSymbol', 'code', 'name'),
    unit: choice(...numberFormatUnits),
    unitDisplay: choice('short', 'long', 'narrow'),
    notation: choice('standard', 'compact'),
    minimumFractionDigits: count(20),
    maximumFractionDigits: count(20),
    // A BCP 47 tag (validated with Intl.getCanonicalLocales when the table is prepared).
    locale: { type: 'string', minLength: 1, maxLength: 35 },
  }, ['kind']),
  object({ kind: choice('date', 'datetime'), timeZone: choice('UTC') }, ['kind', 'timeZone']),
] };
/** The bounded column `format`, shared by the table and data-grid roles. */
export const columnFormat: LyraGenSchema = format;
const column = object({ key: choice(...tableFields), label, sortable: boolean, align: choice('start', 'end'), priority: choice('medium', 'low'), wrap: choice('wrap', 'nowrap'), format }, ['key', 'label']);
const nullableNumber: LyraGenSchema = { anyOf: [number, { type: 'null' }] };

/** Reads a row's own data field without running accessors. */
function field(row: unknown, key: string): JsonValue | undefined {
  if (row === null || typeof row !== 'object') return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(row, key);
  return descriptor && 'value' in descriptor ? descriptor.value as JsonValue : null;
}

/**
 * Host-owned display of one formatted column's cell value in the view's locale, shared by the table
 * and data-grid roles; `row` supplies a per-row `currencyKey`. `styled` marks a number column with a
 * `style`, whose digits align at the inline end.
 */
function formattedColumn(format: TableValueFormat, context: { readonly locale: string } | undefined): { readonly display: (value: JsonValue | undefined, row: unknown) => string; readonly styled: boolean } {
  if (!context) throw new TypeError('Formatted columns require a host locale.');
  const problem = tableFormatProblem(format);
  if (problem) throw new TypeError(problem);
  const locale = context.locale;
  if (format.kind !== 'number') return { styled: false, display: value => formatTableValue(value ?? null, format, locale) };
  const display = tableNumberFormatter(format, locale);
  const currencyKey = format.currencyKey;
  return { styled: format.style !== undefined, display: (value, row) => display(value ?? null, currencyKey === undefined ? undefined : field(row, currencyKey)) };
}

const FORMAT_HINT = 'Give a currency column "currency" (an ISO 4217 code such as "EUR") or "currencyKey", give a unit column "unit", and remove members the chosen style does not use.';

/** Column formats whose members contradict each other, reported at `/columns/<index>/format`. */
export function tableProblems(props: Readonly<Record<string, JsonValue>>): readonly LyraGenPropertyProblem[] {
  const columns = props['columns'];
  if (!Array.isArray(columns)) return [];
  return columns.flatMap((value, index): LyraGenPropertyProblem[] => {
    const format = value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject)['format'] as TableValueFormat | undefined : undefined;
    const message = tableFormatProblem(format);
    return message ? [{ path: `/columns/${index}/format`, message, hint: FORMAT_HINT }] : [];
  });
}

/** Whether a column's own row values are all numbers or null, with at least one number. */
function numericColumn(rows: unknown, key: string): boolean {
  if (!Array.isArray(rows)) return false;
  let numbers = 0;
  for (const row of rows) {
    const value = field(row, key);
    if (typeof value === 'number') numbers++;
    else if (value !== null && value !== undefined) return false;
  }
  return numbers > 0;
}

/**
 * Host-owned table preparation: formatted columns become a `cell` renderer in the view's locale, and
 * a column without its own `wrap` keeps each value on one line (`nowrap`) when it has a `format` or
 * holds only numbers, so short figures never break mid-value in a narrow panel. An explicit `wrap`
 * always wins; other columns keep the table's own wrapping.
 */
export function tableProperties(props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string }): Readonly<Record<string, unknown>> {
  const columns = props['columns'];
  if (!Array.isArray(columns)) throw new TypeError('Validated table columns are required.');
  return { ...props, columns: columns.map(value => {
    const column = value as JsonObject;
    const key = column['key'] as string;
    const { format: rawFormat, ...properties } = column;
    const format = rawFormat as TableValueFormat | undefined;
    const wrap = properties['wrap'] === undefined && (format !== undefined || numericColumn(props['rows'], key)) ? { wrap: 'nowrap' } : {};
    if (!format) {
      // Without a host locale an unformatted cell keeps its plain text; with one, numbers localize.
      if (!context) return { ...properties, ...wrap, cell: (row: unknown): string => {
        const value = row === null || typeof row !== 'object' ? undefined : field(row, key);
        return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
      } };
      const locale = context.locale;
      return { ...properties, ...wrap,
        cell: (row: unknown): string => row === null || typeof row !== 'object' ? '' : formatTableValue(field(row, key) ?? null, undefined, locale),
        // Numbers sort by value, never by their localized text.
        sortValue: (row: unknown) => tableSortValue(field(row, key), undefined),
      };
    }
    const { display, styled } = formattedColumn(format, context);
    return { ...properties, ...wrap,
      // A styled number column aligns its digits at the inline end unless the column sets `align`.
      ...(styled && properties['align'] === undefined ? { align: 'end' } : {}),
      cell: (row: unknown): string => row === null || typeof row !== 'object' ? '' : display(field(row, key), row),
      sortValue: (row: unknown) => tableSortValue(field(row, key), format),
    };
  }) };
}

/**
 * Maps data-grid column formats to a host-owned `formatter` in the view's locale. The grid keeps
 * sorting, searching and exporting the raw cell value: number formats sort numerically and date
 * formats chronologically, and a styled number column aligns at the end unless it sets `align`.
 * The initial `sortKey` (a column `field`) and `sortDir` become the grid's controlled `sort`; a key
 * that names no column is ignored. Views without formatted columns or a sort pass through unchanged.
 */
export function dataGridProperties(props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string }): Readonly<Record<string, unknown>> {
  const columns = props['columns'];
  if (!Array.isArray(columns)) throw new TypeError('Validated grid columns are required.');
  const { sortKey, sortDir, ...rest } = props;
  const sorted = typeof sortKey === 'string' && columns.some(value => (value as JsonObject)['field'] === sortKey);
  const sort = sorted ? { sort: [{ id: sortKey, desc: sortDir === 'desc' }] } : {};
  if (!columns.some(value => (value as JsonObject)['format'] !== undefined)) return sortKey === undefined && sortDir === undefined ? props : { ...rest, ...sort };
  return { ...rest, ...sort, columns: columns.map(value => {
    const { format: rawFormat, ...properties } = value as JsonObject;
    if (rawFormat === undefined) return value;
    const format = rawFormat as TableValueFormat;
    const { display, styled } = formattedColumn(format, context);
    return { ...properties,
      ...(styled && properties['align'] === undefined ? { align: 'end' } : {}),
      sortFn: format.kind === 'number' ? 'basic' : 'datetime',
      // The grid passes the raw cell value it also sorts, searches and exports.
      formatter: (value: unknown, row: unknown): string => display(value as JsonValue | undefined, row),
    };
  }) };
}

export const dataComponents: Readonly<Record<string, LyraGenComponent>> = {
  table: { tag: 'lr-table', prepareProperties: tableProperties, validateProperties: tableProblems, initialProperties: ['sortKey', 'sortDir'], properties: { caption: label, columns: { ...array(column, 16), minItems: 1 } as LyraGenSchema, rows: array(tableRow, 200), sortKey: choice(...tableFields), sortDir: choice('asc', 'desc'), emptyHeading: label, emptyDescription: string(512), loading: boolean, error: boolean, errorHeading: label, errorDescription: string(512), pageSize: count(100, 1), maxRows: count(200, 1) }, required: ['caption', 'columns', 'rows'], hostState: ['loading', 'error', 'errorHeading', 'errorDescription'], accessibleName: { required: true, properties: ['caption'] }, minimumBlockSize: '12rem', load: () => import('@aceshooting/lyra-ui/components/lr-table.js'), documentation: documentation('lr-table') },
  chart: { tag: 'lr-lite-chart', seriesKey: { property: 'withLegend', keep: true, collection: 'datasets' }, hostProperties: ['formatter'], prepareProperties: formattedLiteChartProperties, properties: { label, format: numberFormat, description: string(1024), type: { ...choice('bar', 'line'), default: 'bar' }, labels: array(string(256), 200), datasets: array(object({ label, data: array(nullableNumber, 200), variant }, ['label', 'data']), 8), withLegend: boolean, withDataTable: boolean, dataTableToggle: boolean, xLabel: string(256), yLabel: string(256), maxRecords: count(200, 1), valueAxisGutter: { anyOf: [count(1024), choice('auto')] }, maxLabels: { anyOf: [count(200, 1), choice('auto')] } }, required: ['label', 'labels', 'datasets'], accessibleName: { required: true, properties: ['label'] }, minimumBlockSize: '12rem', load: () => import('@aceshooting/lyra-ui/components/lr-lite-chart.js'), documentation: documentation('lr-lite-chart') },
};
