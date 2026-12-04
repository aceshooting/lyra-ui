import type { JsonObject, JsonValue, LyraGenComponent, LyraGenSchema } from '../types.js';
import { formatTableValue, tableFormatProblem, tableNumberFormatter, tableSortValue, type TableValueFormat } from './formatting.js';
import { numberFormatUnits } from './number-format.js';
import { array, boolean, choice, count, documentation, label, number, object, scalar, string } from './shared.js';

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
const column = object({ key: choice(...tableFields), label, sortable: boolean, format }, ['key', 'label']);
const nullableNumber: LyraGenSchema = { anyOf: [number, { type: 'null' }] };

/** Reads a row's own data field without running accessors. */
function field(row: unknown, key: string): JsonValue | undefined {
  if (row === null || typeof row !== 'object') return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(row, key);
  return descriptor && 'value' in descriptor ? descriptor.value as JsonValue : null;
}

export function tableProperties(props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string }): Readonly<Record<string, unknown>> {
  const columns = props['columns'];
  if (!Array.isArray(columns)) throw new TypeError('Validated table columns are required.');
  return { ...props, columns: columns.map(value => {
    const column = value as JsonObject;
    const key = column['key'] as string;
    const { format: rawFormat, ...properties } = column;
    const format = rawFormat as TableValueFormat | undefined;
    if (format && !context) throw new TypeError('Formatted columns require a host locale.');
    const problem = tableFormatProblem(format);
    if (problem) throw new TypeError(problem);
    const locale = context?.locale ?? 'und';
    if (format?.kind !== 'number') return { ...properties,
      cell: (row: unknown): string => row === null || typeof row !== 'object' ? '' : formatTableValue(field(row, key) ?? null, format, locale),
      ...(format ? { sortValue: (row: unknown) => tableSortValue(field(row, key), format) } : {}),
    };
    const display = tableNumberFormatter(format, locale);
    const currencyKey = format.currencyKey;
    return { ...properties,
      // A styled number column aligns its digits at the inline end.
      ...(format.style === undefined ? {} : { align: 'end' }),
      cell: (row: unknown): string => row === null || typeof row !== 'object' ? '' : display(field(row, key) ?? null, currencyKey === undefined ? undefined : field(row, currencyKey)),
      sortValue: (row: unknown) => tableSortValue(field(row, key), format),
    };
  }) };
}

export const dataComponents: Readonly<Record<string, LyraGenComponent>> = {
  table: { tag: 'lr-table', prepareProperties: tableProperties, properties: { caption: label, columns: { ...array(column, 16), minItems: 1 } as LyraGenSchema, rows: array(tableRow, 200), loading: boolean, error: boolean, pageSize: count(100, 1), maxRows: count(200, 1) }, required: ['caption', 'columns', 'rows'], accessibleName: { required: true, properties: ['caption'] }, minimumBlockSize: '12rem', load: () => import('@aceshooting/lyra-ui/components/lr-table.js'), documentation: documentation('lr-table') },
  chart: { tag: 'lr-lite-chart', properties: { label, description: string(1024), type: { ...choice('bar', 'line'), default: 'bar' }, labels: array(string(256), 200), datasets: array(object({ label, data: array(nullableNumber, 200) }, ['label', 'data']), 8), withLegend: boolean, withDataTable: boolean, dataTableToggle: boolean, xLabel: string(256), yLabel: string(256), maxRecords: count(200, 1), valueAxisGutter: { anyOf: [count(1024), choice('auto')] }, maxLabels: { anyOf: [count(200, 1), choice('auto')] } }, required: ['label', 'labels', 'datasets'], accessibleName: { required: true, properties: ['label'] }, minimumBlockSize: '12rem', load: () => import('@aceshooting/lyra-ui/components/lr-lite-chart.js'), documentation: documentation('lr-lite-chart') },
};
