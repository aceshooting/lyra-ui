import { capOption, exportFailure as failure } from './data-export-csv.js';
import { tableValueFormatter, type TableValueFormat } from './catalogs/formatting.js';
import { numberFormatter } from './catalogs/number-format.js';
import { safeKey } from './json-admission.js';
import { utf8Bytes } from './json-bytes.js';
import { readPointer } from './references.js';
import type { LyraGenSurfaceState, LyraGenViewStateSource } from './runtime.js';
import type { JsonValue, LyraGenNode, LyraGenResult, LyraGenView } from './types.js';
import type { GenRenderedSnapshot } from './ssr.js';

/** One exported cell: plain JSON scalars only. */
export type DataExportCell = string | number | boolean | null;
/** The tabular data behind one node of a view. */
export interface DataExportTable {
  readonly nodeId: string;
  /** The node role, e.g. `table` or `series-chart`. */
  readonly role: string;
  /** The node's label, caption or summary; else the nearest labelled ancestor's label or heading; else the node id (empty under `untitled: 'empty'`). */
  readonly title: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly DataExportCell[])[];
}
/** Column headings for generated tables; hosts translate these. */
export interface DataExportHeadings {
  readonly label: string;
  readonly value: string;
  readonly index: string;
  readonly stage: string;
  readonly comparison: string;
  readonly unit: string;
  readonly caption: string;
  readonly delta: string;
  readonly min: string;
  readonly max: string;
  readonly used: string;
  readonly limit: string;
  readonly id: string;
  readonly parent: string;
  readonly source: string;
  readonly target: string;
  readonly text: string;
  readonly weight: string;
  readonly group: string;
  readonly q1: string;
  readonly median: string;
  readonly q3: string;
  readonly x: string;
  readonly y: string;
  readonly radius: string;
  readonly status: string;
  readonly kind: string;
  readonly start: string;
  readonly end: string;
  readonly duration: string;
  readonly time: string;
  readonly location: string;
  readonly longitude: string;
  readonly latitude: string;
}
export interface DataExportOptions {
  readonly headings?: Partial<DataExportHeadings>;
  /** Upper bound on exported tables. Default 256, at most 4096. */
  readonly maxTables?: number;
  /** Upper bound on exported cells over all tables. Default 200000, at most 2000000. */
  readonly maxCells?: number;
  /** Export only nodes of these roles (e.g. `['table', 'series-chart']`). Default: every exportable role. */
  readonly roles?: readonly string[];
  /** Skip nodes of these roles (e.g. the single-value `['stat', 'gauge']`); wins over `roles`. Their children are still visited. */
  readonly excludeRoles?: readonly string[];
  /**
   * What titles a table with no label, caption or summary and no labelled ancestor: its node `id`
   * (default) or an empty string so the host can supply a localized name.
   */
  readonly untitled?: 'id' | 'empty';
}

const DEFAULT_HEADINGS: DataExportHeadings = Object.freeze({
  label: 'Label', value: 'Value', index: 'Index', stage: 'Stage', comparison: 'Comparison', unit: 'Unit', caption: 'Caption', delta: 'Change (%)',
  min: 'Minimum', max: 'Maximum', used: 'Used', limit: 'Limit', id: 'Id', parent: 'Parent', source: 'Source', target: 'Target', text: 'Text', weight: 'Weight', group: 'Group',
  q1: 'First quartile', median: 'Median', q3: 'Third quartile', x: 'X', y: 'Y', radius: 'Radius', status: 'Status', kind: 'Kind', start: 'Start', end: 'End',
  duration: 'Duration (ms)', time: 'Time', location: 'Location', longitude: 'Longitude', latitude: 'Latitude',
});
const DEFAULT_MAX_TABLES = 256;
const HARD_MAX_TABLES = 4096;
const DEFAULT_MAX_CELLS = 200_000;
const HARD_MAX_CELLS = 2_000_000;
const DEFAULT_MAX_PRINT_BYTES = 10_000_000;
const HARD_MAX_PRINT_BYTES = 50_000_000;
const MAX_NODES = 20_000;
const MAX_DEPTH = 64;

type Bag = Readonly<Record<string, JsonValue>>;
interface CellBudget { remaining: number }
class ExportLimitError extends Error {}
const reserve = (budget: CellBudget, needed: number): void => {
  if (needed > budget.remaining) throw new ExportLimitError();
  budget.remaining -= needed;
};
const reserveRows = (budget: CellBudget, rowCount: number, colCount: number): void => {
  reserve(budget, rowCount * Math.max(1, colCount));
};
const isBag = (value: unknown): value is Bag => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown): readonly JsonValue[] => Array.isArray(value) ? value as readonly JsonValue[] : [];
const cell = (value: unknown): DataExportCell => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) ? value : null;
const text = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const own = (row: Bag, key: string): unknown => { const descriptor = Object.getOwnPropertyDescriptor(row, key); return descriptor && 'value' in descriptor ? descriptor.value : undefined; };
function ownEntries(source: Bag): (readonly [string, JsonValue])[] {
  const entries: (readonly [string, JsonValue])[] = [];
  for (const key of Object.keys(source)) {
    if (!safeKey(key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor && 'value' in descriptor && descriptor.enumerable) entries.push([key, descriptor.value as JsonValue]);
  }
  return entries;
}

function resolved(node: LyraGenNode, state?: LyraGenSurfaceState): Bag {
  const values: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
  const rawProps = own(node as unknown as Bag, 'props');
  if (isBag(rawProps)) for (const [key, value] of ownEntries(rawProps)) values[key] = value;
  if (!state) return values;
  for (const field of ['bindings', 'reads'] as const) {
    const source = own(node as unknown as Bag, field);
    if (!isBag(source)) continue;
    for (const [key, pointer] of ownEntries(source)) {
      if (typeof pointer !== 'string') continue;
      const value = readPointer(state.values, pointer);
      if (value.ok) values[key] = value.value;
    }
  }
  return values;
}

const CURRENCY_CODE = /^[A-Z]{3}$/u;
/** The row field holding each row's currency code, for a per-row currency column. */
function currencyKey(format: unknown): string {
  return isBag(format) && format['kind'] === 'number' && format['style'] === 'currency' ? text(format['currencyKey']) : '';
}

/** ` (EUR)` or ` (kg)` for a column whose number format fixes one currency or unit for every row; cells stay raw numbers. */
function formatSuffix(format: unknown): string {
  if (!isBag(format) || format['kind'] !== 'number' || currencyKey(format)) return '';
  const unit = format['style'] === 'currency' ? text(format['currency']).toUpperCase() : format['style'] === 'unit' ? text(format['unit']) : '';
  return unit ? ` (${unit})` : '';
}

/** A column's cells as the reader sees them in `locale`. */
function displayedColumn(format: TableValueFormat, key: string, locale: string): (row: Bag) => DataExportCell {
  const show = tableValueFormatter(format, locale);
  const codeKey = format.kind === 'number' ? format.currencyKey : undefined;
  return row => show(cell(own(row, key)), codeKey === undefined ? undefined : own(row, codeKey));
}

/** The rows of a node with a number format of its own as the reader sees them; other columns, such as a change in percent, stay raw. */
function displayedRows(node: LyraGenNode, props: Bag, rows: DataExportTable['rows'], locale: string): DataExportTable['rows'] {
  const items = node.type === 'kpi-row' ? list(props['items']).filter(isBag) : undefined;
  const shared = displayedNumber(props['format'], locale);
  const first = node.type === 'number-ticker' ? 0 : 1;
  const last = node.type === 'stat' || items ? 1 : Infinity;
  return rows.map((row, index) => {
    const show = items ? displayedNumber(items[index]?.['format'], locale) : shared;
    return show ? row.map((value, column) => typeof value === 'number' && column >= first && column <= last ? show(value) : value) : row;
  });
}
function displayedNumber(format: unknown, locale: string): ((value: number) => string) | undefined {
  try { return isBag(format) ? numberFormatter(format, locale) : undefined; } catch { return undefined; }
}

/**
 * Table and grid columns. A per-row currency column keeps its raw amounts and, unless its
 * `currencyKey` field is itself an exported column, gains a companion column holding each row's
 * effective code: the row's valid code, else the column `currency`, else empty, as displayed.
 * With a `locale`, formatted columns hold their display text instead.
 */
function tableColumns(columns: readonly Bag[], rows: readonly Bag[], field: 'key' | 'field', h: DataExportHeadings, budget: CellBudget, locale?: string): Pick<DataExportTable, 'columns' | 'rows'> {
  const exported = new Set(columns.map(column => text(own(column, field))));
  const headers: string[] = [];
  const cells: ((row: Bag) => DataExportCell)[] = [];
  for (const column of columns) {
    const label = text(own(column, 'label'));
    const key = text(own(column, field));
    const format = own(column, 'format');
    if (locale !== undefined && isBag(format)) {
      headers.push(label);
      cells.push(displayedColumn(format as unknown as TableValueFormat, key, locale));
      continue;
    }
    headers.push(label + formatSuffix(format));
    cells.push(row => cell(own(row, key)));
    const codeKey = currencyKey(format);
    if (!codeKey || exported.has(codeKey)) continue;
    const fallback = text(own(format as Bag, 'currency')).toUpperCase() || null;
    headers.push(`${label} (${h.unit})`);
    cells.push(row => { const code = own(row, codeKey); return typeof code === 'string' && CURRENCY_CODE.test(code) ? code : fallback; });
  }
  reserveRows(budget, rows.length, headers.length);
  return { columns: headers, rows: rows.map(row => cells.map(read => read(row))) };
}

/**
 * Roles whose props carry tabular data and export through {@link exportViewData}. A role not listed
 * here (layout, form controls, prose, media, navigation) never produces a table.
 */
export const exportableRoles: ReadonlySet<string> = Object.freeze(new Set([
  'bar-list', 'bubble-chart', 'box-plot', 'budget-meter', 'calendar', 'category-bar', 'chart', 'chord', 'comment-thread', 'comparison', 'context-meter', 'data-grid', 'data-view', 'donut-chart',
  'flame-graph', 'funnel', 'gantt', 'gauge', 'graph', 'heatmap', 'histogram', 'histogram-core', 'horizontal-bar', 'kanban', 'kpi-row', 'log-viewer', 'map', 'mind-map', 'number-ticker', 'pivot-table',
  'radar-chart', 'radial-bar', 'radial-chart', 'sankey', 'scatter-chart', 'scheduler', 'series-chart', 'span-waterfall', 'sparkline', 'stat', 'table', 'test-results',
  'tile-map', 'time-strip', 'timeline', 'trace-tree', 'tracker', 'tree', 'treemap', 'waterfall-chart', 'word-cloud',
])) as ReadonlySet<string>;

function outline(items: readonly JsonValue[], parent: string | null, depth: number, rows: DataExportCell[][], budget: CellBudget, colWidth: number, row: (item: Bag, parent: string | null) => DataExportCell[], idKey = 'id'): void {
  if (depth > 4) return;
  for (const item of items) if (isBag(item)) {
    reserve(budget, colWidth);
    rows.push(row(item, parent));
    outline(list(own(item, 'children')), text(own(item, idKey)) || text(own(item, 'name')), depth + 1, rows, budget, colWidth, row, idKey);
  }
}

function build(node: LyraGenNode, props: Bag, h: DataExportHeadings, budget: CellBudget, state?: LyraGenSurfaceState, locale?: string): Pick<DataExportTable, 'columns' | 'rows'> | undefined {
  switch (node.type) {
    case 'table': case 'data-grid': {
      const grid = node.type === 'data-grid';
      return tableColumns(list(props['columns']).filter(isBag), list(props[grid ? 'data' : 'rows']).filter(isBag), grid ? 'field' : 'key', h, budget, locale);
    }
    case 'chart': case 'series-chart': case 'donut-chart': case 'radial-chart': case 'radar-chart': case 'horizontal-bar': {
      const labels = list(props['labels']);
      const datasets = list(props['datasets']).filter(isBag);
      const columns = [h.label, ...datasets.map(dataset => text(own(dataset, 'label')))];
      reserveRows(budget, labels.length, columns.length);
      return { columns, rows: labels.map((label, index) => [cell(label), ...datasets.map(dataset => cell(list(own(dataset, 'data'))[index]))]) };
    }
    case 'heatmap': {
      const data = props['data'];
      if (!isBag(data)) return undefined;
      const colLabels = list(own(data, 'colLabels'));
      const rowLabels = list(own(data, 'rowLabels'));
      const values = list(own(data, 'values'));
      const columns = ['', ...colLabels.map(text)];
      reserveRows(budget, rowLabels.length, columns.length);
      return { columns, rows: rowLabels.map((label, row) => [cell(label), ...colLabels.map((_, column) => cell(list(values[row])[column]))]) };
    }
    case 'funnel': {
      const stages = list(props['stages']).filter(isBag);
      const comparison = list(props['comparison']).filter(isBag);
      const compared = comparison.length > 0;
      const columns = compared ? [h.stage, h.value, text(props['comparisonLabel']) || h.comparison] : [h.stage, h.value];
      reserveRows(budget, stages.length, columns.length);
      return { columns, rows: stages.map((stage, index) => compared ? [cell(own(stage, 'label')), cell(own(stage, 'value')), cell(comparison[index] ? own(comparison[index]!, 'value') : undefined)] : [cell(own(stage, 'label')), cell(own(stage, 'value'))]) };
    }
    case 'stat': reserve(budget, 5); return { columns: [h.label, h.value, h.unit, h.caption, h.delta], rows: [[cell(props['label']), cell(props['value']), cell(props['unit']), cell(props['caption']), cell(props['deltaPercent'])]] };
    case 'gauge': reserve(budget, 4); return { columns: [h.label, h.value, h.min, h.max], rows: [[cell(props['label']), cell(props['value']), cell(props['min']), cell(props['max'])]] };
    case 'budget-meter': reserve(budget, 4); return { columns: [h.label, h.used, h.limit, h.unit], rows: [[cell(props['label']), cell(props['used']), cell(props['limit']), cell(props['unit'])]] };
    case 'number-ticker': reserve(budget, 1); return { columns: [h.value], rows: [[cell(props['value'])]] };
    case 'sparkline': {
      const values = list(props['values']);
      reserveRows(budget, values.length, 2);
      return { columns: [h.index, h.value], rows: values.map((value, index) => [index, cell(value)]) };
    }
    case 'treemap': {
      const rows: DataExportCell[][] = [];
      outline(list(props['nodes']), null, 0, rows, budget, 4, (item, parent) => [cell(own(item, 'id')), cell(own(item, 'label')), cell(own(item, 'value')), parent]);
      return { columns: [h.id, h.label, h.value, h.parent], rows };
    }
    case 'flame-graph': {
      const rows: DataExportCell[][] = [];
      const root = props['data'];
      if (isBag(root)) outline([root], null, 0, rows, budget, 5, (item, parent) => [cell(own(item, 'id')), cell(own(item, 'name')), cell(own(item, 'value')), parent, cell(own(item, 'category'))]);
      return { columns: [h.id, h.label, h.value, h.parent, h.group], rows };
    }
    case 'waterfall-chart': {
      const steps = list(props['steps']).filter(isBag);
      reserveRows(budget, steps.length, 5);
      return { columns: [h.id, h.label, h.value, h.kind, h.text], rows: steps.map(step => [cell(own(step, 'id')), cell(own(step, 'label')), cell(own(step, 'value')), cell(own(step, 'kind')), cell(own(step, 'note'))]) };
    }
    case 'log-viewer': {
      const entries = list(props['entries']).filter(isBag);
      reserveRows(budget, entries.length, 4);
      return { columns: [h.time, h.status, h.source, h.text], rows: entries.map(entry => [cell(own(entry, 'timestamp')), cell(own(entry, 'level')), cell(own(entry, 'source')), cell(own(entry, 'message'))]) };
    }
    case 'comment-thread': {
      const comments = list(props['comments']).filter(isBag);
      reserveRows(budget, comments.length, 5);
      return { columns: [h.id, h.parent, h.group, h.time, h.text], rows: comments.map(comment => [cell(own(comment, 'id')), cell(own(comment, 'parentId')), cell(own(comment, 'author')), cell(own(comment, 'timestamp')), cell(own(comment, 'body'))]) };
    }
    case 'sankey': {
      const names = new Map(list(props['nodes']).filter(isBag).map(item => [text(own(item, 'id')), text(own(item, 'label'))] as const));
      const name = (id: unknown): string => names.get(text(id)) ?? text(id);
      const links = list(props['links']).filter(isBag);
      reserveRows(budget, links.length, 3);
      return { columns: [h.source, h.target, h.value], rows: links.map(link => [name(own(link, 'source')), name(own(link, 'target')), cell(own(link, 'value'))]) };
    }
    case 'kpi-row': {
      const items = list(props['items']).filter(isBag);
      reserveRows(budget, items.length, 4);
      return { columns: [h.label, h.value, h.caption, h.delta], rows: items.map(item => [cell(own(item, 'label')), cell(own(item, 'value')), cell(own(item, 'caption')), cell(own(item, 'deltaPercent'))]) };
    }
    case 'comparison': {
      const colNames = list(props['columns']);
      const rows = list(props['rows']).filter(isBag);
      const columns = [h.label, ...colNames.map(text)];
      reserveRows(budget, rows.length, columns.length);
      return { columns, rows: rows.map(row => [cell(own(row, 'label')), ...colNames.map((_, index) => cell(list(own(row, 'values'))[index]))]) };
    }
    case 'bar-list': {
      const items = list(props['items']).filter(isBag);
      reserveRows(budget, items.length, 2);
      return { columns: [h.label, h.value], rows: items.map(item => [cell(own(item, 'label')), cell(own(item, 'value'))]) };
    }
    case 'radial-bar': {
      const segments = list(props['segments']).filter(isBag);
      reserveRows(budget, segments.length, 3);
      return { columns: [h.label, h.value, h.max], rows: segments.map(item => [cell(own(item, 'label')), cell(own(item, 'value')), cell(own(item, 'max') ?? props['max'])]) };
    }
    case 'context-meter': {
      const segments = list(props['segments']).filter(isBag);
      reserveRows(budget, segments.length, 2);
      return { columns: [h.label, h.value], rows: segments.map(item => [cell(own(item, 'label')), cell(own(item, 'value'))]) };
    }
    case 'tile-map': {
      const regions = list(props['regions']).filter(isBag);
      reserveRows(budget, regions.length, 3);
      return { columns: [h.id, h.label, text(props['valueLabel']) || h.value], rows: regions.map(item => [cell(own(item, 'code')), cell(own(item, 'label')), cell(own(item, 'value'))]) };
    }
    case 'histogram': case 'histogram-core': {
      const values = list(props['values']);
      reserveRows(budget, values.length, 2);
      return { columns: [h.index, h.value], rows: values.map((value, index) => [index, cell(value)]) };
    }
    case 'category-bar': {
      const values = list(props['values']);
      const variants = list(props['variants']);
      const columns = variants.length ? [h.index, h.value, h.group] : [h.index, h.value];
      reserveRows(budget, values.length, columns.length);
      return variants.length ? { columns, rows: values.map((value, index) => [index, cell(value), cell(variants[index])]) } : { columns, rows: values.map((value, index) => [index, cell(value)]) };
    }
    case 'box-plot': {
      const labels = list(props['labels']);
      const rows: DataExportCell[][] = [];
      for (const dataset of list(props['datasets']).filter(isBag)) {
        const data = list(own(dataset, 'data'));
        const groupLabel = own(dataset, 'label');
        labels.forEach((label, index) => {
          const box = data[index];
          if (isBag(box)) {
            reserve(budget, 7);
            rows.push([cell(label), cell(groupLabel), cell(own(box, 'min')), cell(own(box, 'q1')), cell(own(box, 'median')), cell(own(box, 'q3')), cell(own(box, 'max'))]);
          }
        });
      }
      return { columns: [h.label, h.group, h.min, h.q1, h.median, h.q3, h.max], rows };
    }
    case 'scatter-chart': case 'bubble-chart': {
      const bubbles = node.type === 'bubble-chart';
      const colWidth = bubbles ? 5 : 3;
      const rows: DataExportCell[][] = [];
      for (const dataset of list(props['datasets']).filter(isBag)) {
        const groupLabel = own(dataset, 'label');
        for (const point of list(own(dataset, 'points')).filter(isBag)) {
          reserve(budget, colWidth);
          rows.push(bubbles ? [cell(groupLabel), cell(own(point, 'label')), cell(own(point, 'x')), cell(own(point, 'y')), cell(own(point, 'r'))] : [cell(groupLabel), cell(own(point, 'x')), cell(own(point, 'y'))]);
        }
      }
      return { columns: bubbles ? [h.group, h.label, h.x, h.y, h.radius] : [h.group, h.x, h.y], rows };
    }
    case 'tracker': {
      const names = new Map(list(props['categories']).filter(isBag).map(item => [text(own(item, 'id')), text(own(item, 'label')) || text(own(item, 'id'))] as const));
      const items = list(props['items']).filter(isBag);
      reserveRows(budget, items.length, 3);
      return { columns: [h.id, h.label, h.group], rows: items.map(item => { const cat = own(item, 'categoryId'); return [cell(own(item, 'id')), cell(own(item, 'label')), names.get(text(cat)) ?? cell(cat)]; }) };
    }
    case 'chord': {
      const entities = list(props['entities']).filter(isBag);
      const matrix = list(props['matrix']);
      const columns = ['', ...entities.map(entity => text(own(entity, 'label')))];
      reserveRows(budget, entities.length, columns.length);
      return { columns, rows: entities.map((entity, row) => [cell(own(entity, 'label')), ...entities.map((_, column) => cell(list(matrix[row])[column]))]) };
    }
    case 'graph': {
      const names = new Map(list(props['nodes']).filter(isBag).map(item => [text(own(item, 'id')), text(own(item, 'label'))] as const));
      const name = (id: unknown): string => names.get(text(id)) ?? text(id);
      const edges = list(props['edges']).filter(isBag);
      reserveRows(budget, edges.length, 3);
      return { columns: [h.source, h.target, h.label], rows: edges.map(edge => [name(own(edge, 'source')), name(own(edge, 'target')), cell(own(edge, 'label'))]) };
    }
    case 'tree': case 'mind-map': {
      const rows: DataExportCell[][] = [];
      outline(list(props[node.type === 'tree' ? 'data' : 'topics']), null, 0, rows, budget, 3, (item, parent) => [cell(own(item, 'id')), cell(own(item, 'label')), parent]);
      return { columns: [h.id, h.label, h.parent], rows };
    }
    case 'test-results': {
      const rows: DataExportCell[][] = [];
      for (const suite of list(props['suites']).filter(isBag)) {
        const suiteName = own(suite, 'name');
        for (const entry of list(own(suite, 'tests')).filter(isBag)) {
          reserve(budget, 5);
          rows.push([cell(suiteName), cell(own(entry, 'name')), cell(own(entry, 'status')), cell(own(entry, 'durationMs')), cell(own(entry, 'message'))]);
        }
      }
      return { columns: [h.group, h.label, h.status, h.duration, h.text], rows };
    }
    case 'trace-tree': case 'span-waterfall': {
      const spans = list(props['spans']).filter(isBag);
      reserveRows(budget, spans.length, 8);
      return { columns: [h.id, h.label, h.parent, h.kind, h.start, h.end, h.status, h.text], rows: spans.map(span => [cell(own(span, 'id')), cell(own(span, 'name')), cell(own(span, 'parentId')), cell(own(span, 'kind')), cell(own(span, 'startMs')), cell(own(span, 'endMs')), cell(own(span, 'status')), cell(own(span, 'detail'))]) };
    }
    case 'calendar': {
      const events = list(props['events']).filter(isBag);
      reserveRows(budget, events.length, 6);
      return { columns: [h.id, h.label, h.start, h.end, h.location, h.text], rows: events.map(event => [cell(own(event, 'id')), cell(own(event, 'title')), cell(own(event, 'start')), cell(own(event, 'end')), cell(own(event, 'location')), cell(own(event, 'description'))]) };
    }
    case 'timeline': {
      const children = (node.children ?? []).filter(child => child.type === 'timeline-item');
      reserveRows(budget, children.length, 3);
      return { columns: [h.time, h.text, h.group], rows: children.map(child => { const item = resolved(child, state); return [cell(item['timestamp']), cell(own(child as unknown as Bag, 'text')), cell(item['variant'])]; }) };
    }
    case 'map': {
      // One table: a `kind` column (the literal `marker` or `region`) separates point rows from region values.
      const rows: DataExportCell[][] = [];
      for (const marker of list(props['markers']).filter(isBag)) {
        const at = list(own(marker, 'lngLat'));
        reserve(budget, 6);
        rows.push(['marker', cell(own(marker, 'id')), cell(own(marker, 'label')), cell(at[0]), cell(at[1]), null]);
      }
      const choropleth = props['choropleth'];
      const choroplethValues = isBag(choropleth) ? own(choropleth, 'values') : undefined;
      if (isBag(choroplethValues)) {
        for (const [code, value] of ownEntries(choroplethValues)) {
          reserve(budget, 6);
          rows.push(['region', code, null, null, null, cell(value)]);
        }
      }
      return { columns: [h.kind, h.id, h.label, h.longitude, h.latitude, h.value], rows };
    }
    case 'word-cloud': {
      const words = list(props['words']).filter(isBag);
      reserveRows(budget, words.length, 3);
      return { columns: [h.text, h.weight, h.group], rows: words.map(word => [cell(own(word, 'text')), cell(own(word, 'weight')), cell(own(word, 'group'))]) };
    }
    case 'pivot-table': {
      const fields = list(props['fields']).filter(isBag);
      const rows = list(props['data']).filter(isBag);
      const columns = fields.map(field => text(own(field, 'label')) || text(own(field, 'id')));
      reserveRows(budget, rows.length, columns.length);
      return {
        columns,
        rows: rows.map(row => fields.map(field => cell(own(row, text(own(field, 'id')))))),
      };
    }
    case 'data-view': {
      const colDefs = list(props['columns']).filter(isBag);
      const rows = list(props['rows']).filter(isBag);
      const columns = colDefs.map(column => text(own(column, 'label')) || text(own(column, 'id')));
      reserveRows(budget, rows.length, columns.length);
      return {
        columns,
        rows: rows.map(row => colDefs.map(column => cell(own(row, text(own(column, 'id')))))),
      };
    }
    case 'kanban': {
      const cols = new Map(list(props['columns']).filter(isBag).map(column => [text(own(column, 'id')), text(own(column, 'label')) || text(own(column, 'id'))] as const));
      const lanes = new Map(list(props['lanes']).filter(isBag).map(lane => [text(own(lane, 'id')), text(own(lane, 'label')) || text(own(lane, 'id'))] as const));
      const cards = list(props['cards']).filter(isBag);
      reserveRows(budget, cards.length, 5);
      return {
        columns: [h.id, h.label, h.status, h.group, h.text],
        rows: cards.map(card => {
          const col = own(card, 'column');
          const lane = own(card, 'lane');
          return [
            cell(own(card, 'id')),
            cell(own(card, 'label')),
            cols.get(text(col)) ?? cell(col),
            lane === undefined ? null : lanes.get(text(lane)) ?? cell(lane),
            cell(own(card, 'description')),
          ];
        }),
      };
    }
    case 'gantt': {
      const resources = new Map(list(props['resources']).filter(isBag).map(resource => [text(own(resource, 'id')), text(own(resource, 'name')) || text(own(resource, 'id'))] as const));
      const tasks = list(props['tasks']).filter(isBag);
      reserveRows(budget, tasks.length, 7);
      return {
        columns: [h.id, h.label, h.parent, h.start, h.end, h.value, h.group],
        rows: tasks.map(task => {
          const resourceId = own(task, 'resourceId');
          return [
            cell(own(task, 'id')),
            cell(own(task, 'title')),
            cell(own(task, 'parent')),
            cell(own(task, 'start')),
            cell(own(task, 'end')),
            cell(own(task, 'progress')),
            resourceId === undefined ? null : resources.get(text(resourceId)) ?? cell(resourceId),
          ];
        }),
      };
    }
    case 'scheduler': {
      const events = list(props['events']).filter(isBag);
      reserveRows(budget, events.length, 4);
      return {
        columns: [h.id, h.label, h.start, h.end],
        rows: events.map(event => [cell(own(event, 'id')), cell(own(event, 'title')), cell(own(event, 'date')), cell(own(event, 'end'))]),
      };
    }
    case 'time-strip': {
      const kinds = new Map(list(props['kinds']).filter(isBag).map(kind => [text(own(kind, 'kind')), text(own(kind, 'label')) || text(own(kind, 'kind'))] as const));
      const segments = list(props['segments']).filter(isBag);
      reserveRows(budget, segments.length, 4);
      return {
        columns: [h.start, h.end, h.kind, h.label],
        rows: segments.map(segment => {
          const kind = own(segment, 'kind');
          return [
            cell(own(segment, 'start')),
            cell(own(segment, 'end')),
            kinds.get(text(kind)) ?? cell(kind),
            cell(own(segment, 'label') ?? own(segment, 'shortLabel')),
          ];
        }),
      };
    }
    default: return undefined;
  }
}

/**
 * Whether a node would export a non-empty table (its role is in {@link exportableRoles} and its
 * props, bindings and reads against `state` yield at least one row), so a host can hide empty
 * export menu entries without building the tables.
 */
export function canExportNode(node: LyraGenNode, state?: LyraGenSurfaceState): boolean {
  try {
    if (!isBag(node) || typeof node.type !== 'string' || !exportableRoles.has(node.type)) return false;
    const built = build(node, resolved(node, state), DEFAULT_HEADINGS, { remaining: HARD_MAX_CELLS }, state);
    return built !== undefined && built.rows.length > 0;
  } catch { return false; }
}

/**
 * A live `lr-gen-view`: its `exportSnapshot()` is the view as displayed (resolved values, expanded
 * repeats, hidden nodes omitted). Passing it instead of a plain view exports what the reader sees.
 */
export interface ExportableViewElement { exportSnapshot(): LyraGenView | undefined; exportHeadings?(): DataExportHeadings }
/** What export reads: a plain view, or a live view element. */
export type ExportSource = LyraGenView | ExportableViewElement;
const isElement = (source: ExportSource): source is ExportableViewElement => typeof (source as ExportableViewElement).exportSnapshot === 'function';

/**
 * Extract the data of every data-bearing node of a view as named tables, in document order.
 * Local-state bindings and reads resolve against `state` when given; live data and host
 * formatters are never consulted. Needs no DOM.
 */
export function exportViewData(view: LyraGenView, state?: LyraGenSurfaceState, options?: DataExportOptions): LyraGenResult<readonly DataExportTable[]>;
/**
 * Export the current view of a source with its current state. A live `lr-gen-view` exports its
 * displayed snapshot (what the reader sees); a plain state source exports its accepted view and
 * state. Fails with `export.state` while the source has no accepted view.
 */
export function exportViewData(source: ExportableViewElement | LyraGenViewStateSource, options?: DataExportOptions): LyraGenResult<readonly DataExportTable[]>;
export function exportViewData(input: ExportSource | LyraGenViewStateSource, second?: LyraGenSurfaceState | DataExportOptions, third?: DataExportOptions): LyraGenResult<readonly DataExportTable[]>;
export function exportViewData(input: ExportSource | LyraGenViewStateSource, second?: LyraGenSurfaceState | DataExportOptions, third: DataExportOptions = {}): LyraGenResult<readonly DataExportTable[]> {
  try {
    if (!input || typeof input !== 'object') return failure('export.invalid', 'The export input must be an object.');
    if (isElement(input as ExportSource)) {
      const element = input as ExportableViewElement;
      const view = element.exportSnapshot();
      // A view element with nothing accepted fails like any state source; a bare snapshot source exports nothing.
      if (!view) return 'acceptedView' in element ? failure('export.state', 'The source has no accepted view and state.') : { ok: true, value: [], diagnostics: [] };
      const options = (second as DataExportOptions | undefined) ?? third;
      return exportTables(view, undefined, { ...options, headings: { ...element.exportHeadings?.(), ...options.headings } });
    }
    if ('acceptedView' in input) {
      const view = input.acceptedView, state = input.surfaceState;
      if (!view || !state) return failure('export.state', 'The source has no accepted view and state.');
      return exportTables(view, state, (second as DataExportOptions | undefined) ?? third);
    }
    return exportTables(input as LyraGenView, second as LyraGenSurfaceState | undefined, third);
  } catch {
    return failure('export.invalid', 'The export input could not be read safely.');
  }
}

/** With a `displayLocale`, numbers and dates that have a format read as on screen; without one, every cell is raw data. */
function exportTables(view: LyraGenView, state: LyraGenSurfaceState | undefined, options: DataExportOptions, displayLocale?: string): LyraGenResult<readonly DataExportTable[]> {
  if (!isBag(view) || !isBag(own(view as unknown as Bag, 'root'))) return failure('export.invalid', 'The view has no readable root node.');
  const headings = { ...DEFAULT_HEADINGS, ...options.headings };
  const maxTables = capOption(options.maxTables, DEFAULT_MAX_TABLES, HARD_MAX_TABLES);
  const maxCells = capOption(options.maxCells, DEFAULT_MAX_CELLS, HARD_MAX_CELLS);
  const tables: DataExportTable[] = [];
  const budget: CellBudget = { remaining: maxCells };
  let visited = 0;
  const only = options.roles ? new Set(options.roles) : undefined;
  const skip = new Set(options.excludeRoles);
  const pending: { readonly node: LyraGenNode; readonly depth: number; readonly heading: string }[] = [{ node: own(view as unknown as Bag, 'root') as unknown as LyraGenNode, depth: 0, heading: '' }];
  while (pending.length) {
    const { node, depth, heading } = pending.pop()!;
    if (!isBag(node)) return failure('export.invalid', 'The view contains an unreadable node.');
    const nodeId = text(own(node as unknown as Bag, 'id'));
    const nodeType = text(own(node as unknown as Bag, 'type'));
    if (++visited > MAX_NODES || depth > MAX_DEPTH) return failure('export.limit', 'The view exceeds the exportable node or depth bounds.', `/nodes/${nodeId}`);
    const props = resolved(node, state);
    let built: Pick<DataExportTable, 'columns' | 'rows'> | undefined;
    try {
      built = (!only || only.has(nodeType)) && !skip.has(nodeType) ? build(node, props, headings, budget, state, displayLocale) : undefined;
    } catch (error) {
      if (error instanceof ExportLimitError) return failure('export.limit', 'The view data exceeds the export table or cell bounds.', `/nodes/${nodeId}`);
      throw error;
    }
    if (built) {
      if (tables.length >= maxTables) return failure('export.limit', 'The view data exceeds the export table or cell bounds.', `/nodes/${nodeId}`);
      tables.push({ nodeId, role: nodeType, title: text(props['label']) || text(props['caption']) || text(props['summary']) || heading || (options.untitled === 'empty' ? '' : nodeId), columns: built.columns, rows: displayLocale === undefined ? built.rows : displayedRows(node, props, built.rows, displayLocale) });
    }
    const children = list(own(node as unknown as Bag, 'children'));
    const nested = text(props['label']) || text(props['heading']) || heading;
    for (let index = children.length - 1; index >= 0; index--) pending.push({ node: children[index] as unknown as LyraGenNode, depth: depth + 1, heading: nested });
  }
  return { ok: true, value: tables, diagnostics: [] };
}

/** One entry per exportable node of a view: what a host lists in a "Download data" menu. */
export interface ExportableNode {
  readonly nodeId: string;
  readonly role: string;
  /** The table title: the node label, caption or summary, else the nearest labelled ancestor's label, else its id. */
  readonly label: string;
  /** A filesystem-safe `.csv` name, unique within the list; a Windows device name stem (`con`, `nul`, `com1`...) gains `-data`. */
  readonly suggestedFilename: string;
}
const slug = (value: string): string => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 64).replace(/-+$/u, '');
/** Stems Windows reserves for devices whatever the extension, so `con.csv` cannot be saved there. */
const RESERVED_STEM = /^(?:con|prn|aux|nul|com\d|lpt\d)$/u;

/** The nodes of a view that export at least one row, in document order, with a label and a unique file name. */
export function exportableNodes(view: LyraGenView, state?: LyraGenSurfaceState, options?: DataExportOptions): readonly ExportableNode[];
export function exportableNodes(source: ExportableViewElement | LyraGenViewStateSource, options?: DataExportOptions): readonly ExportableNode[];
export function exportableNodes(source: ExportSource | LyraGenViewStateSource, second?: LyraGenSurfaceState | DataExportOptions, third?: DataExportOptions): readonly ExportableNode[];
export function exportableNodes(source: ExportSource | LyraGenViewStateSource, second?: LyraGenSurfaceState | DataExportOptions, third: DataExportOptions = {}): readonly ExportableNode[] {
  const result = exportViewData(source, second, third);
  if (!result.ok) return [];
  // Each base remembers its last suffix; a candidate another title already produced is skipped.
  const next = new Map<string, number>();
  const taken = new Set<string>();
  const nodes: ExportableNode[] = [];
  for (const table of result.value) {
    if (!table.rows.length) continue;
    const stem = slug(table.title) || slug(table.role) || 'data';
    const base = RESERVED_STEM.test(stem) ? `${stem}-data` : stem;
    let count = next.get(base) ?? 1;
    let name = count === 1 ? base : `${base}-${count}`;
    while (taken.has(name)) name = `${base}-${++count}`;
    next.set(base, count + 1);
    taken.add(name);
    nodes.push({ nodeId: table.nodeId, role: table.role, label: table.title, suggestedFilename: `${name}.csv` });
  }
  return nodes;
}

export interface PrintableHtmlOptions {
  /** Column headings when printing a live view element (default: its localized `exportHeadings()`). */
  readonly headings?: Partial<DataExportHeadings>;
  readonly title?: string;
  readonly locale?: string;
  readonly direction?: 'ltr' | 'rtl';
  /** Required when a rendered snapshot is passed: renders its Lit template to a string (the host's SSR renderer). */
  readonly render?: (template: GenRenderedSnapshot['template']) => string | Promise<string>;
  readonly maxBytes?: number;
}
const ALLOWED_TAGS = new Set(['section', 'div', 'span', 'p', 'h1', 'h2', 'h3', 'small', 'pre', 'code', 'form', 'fieldset', 'label', 'input', 'select', 'option', 'button', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td']);
const VOID_TAGS = new Set(['input']);
const DROPPED_CONTENT = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript', 'svg', 'math', 'title', 'textarea', 'head', 'xmp', 'noembed', 'noframes']);
/** Raw-text and escapable raw-text elements: their content is text, so only their own end tag closes them and nothing nests. */
const RAW_TEXT = new Set(['script', 'style', 'iframe', 'noscript', 'title', 'textarea', 'xmp', 'noembed', 'noframes']);
const VOID_DROPPED = new Set(['embed']);
/** Foreign-content roots, the only dropped elements whose trailing slash really self-closes them. */
const SELF_CLOSING_DROPPED = new Set(['svg', 'math']);
const ALLOWED_ATTRIBUTES = /^(?:data-gen-id|data-gen-type|data-surface-id|data-revision|lang|dir|type|name|value|disabled|readonly|checked|selected|required|role|scope|for|id|colspan|rowspan|aria-[a-z]+)$/u;
/** Escapes text for markup that may already hold character references: an existing `&amp;` or `&#38;` is kept, so the input is treated as markup, never as plain text. */
const escapeText = (value: string): string => value.replace(/&(?!(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/giu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const escapeAttribute = (value: string): string => escapeText(value).replace(/"/gu, '&quot;');
const escapeRawText = (value: string): string => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const escapeRawAttribute = (value: string): string => escapeRawText(value).replace(/"/gu, '&quot;');
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/yu;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const PRINT_STYLES = '@page{margin:16mm}*{box-sizing:border-box}body{font:11pt/1.4 system-ui,sans-serif;color:#000;background:#fff;margin:0}[data-gen-type=row]{display:flex;flex-wrap:wrap;gap:1rem}section,table,figure{break-inside:avoid}table{border-collapse:collapse;width:100%;margin:.5rem 0}caption{text-align:start;font-weight:600}th,td{border:1px solid #666;padding:.25rem .5rem;text-align:start}input,select,button,pre{font:inherit;max-width:100%}pre{white-space:pre-wrap}';

export { neutralizeCsvFormula, toCsv, toCsvBundle } from './data-export-csv.js';
export type { CsvBundleOptions, CsvBundleTable, CsvOptions } from './data-export-csv.js';

/** Where an HTML comment starting at `start` ends, including the abrupt `<!-->` and `<!--->` forms and a `--!>` close. */
function commentEnd(markup: string, start: number): number {
  if (markup.startsWith('<!-->', start)) return start + 5;
  if (markup.startsWith('<!--->', start)) return start + 6;
  const close = markup.indexOf('-->', start + 4), bang = markup.indexOf('--!>', start + 4);
  if (close === -1 && bang === -1) return markup.length;
  return close !== -1 && (bang === -1 || close < bang) ? close + 3 : bang + 4;
}

/** Reduce markup to a closed, inert subset: allowed tags and attributes only, rebuilt from tokens. */
function reduceMarkup(markup: string): string {
  let out = '';
  let index = 0;
  const open: string[] = [];
  let skipping: string | undefined;
  let skipDepth = 0;
  while (index < markup.length) {
    const lt = markup.indexOf('<', index);
    const chunk = lt === -1 ? markup.slice(index) : markup.slice(index, lt);
    if (chunk && !skipping) out += escapeText(chunk);
    if (lt === -1) break;
    index = lt;
    if (!skipping && markup.startsWith('<!--', index)) { index = commentEnd(markup, index); continue; }
    TAG.lastIndex = index;
    const match = TAG.exec(markup);
    if (!match) { if (!skipping) out += '&lt;'; index += 1; continue; }
    index = TAG.lastIndex;
    const closing = match[1] === '/';
    const name = match[2]!.toLowerCase();
    if (skipping) {
      if (name === skipping) { if (closing) { if (--skipDepth === 0 || RAW_TEXT.has(name)) { skipping = undefined; skipDepth = 0; } } else if (!RAW_TEXT.has(name)) skipDepth++; }
      continue;
    }
    if (DROPPED_CONTENT.has(name)) { if (!closing && !VOID_DROPPED.has(name) && !(SELF_CLOSING_DROPPED.has(name) && /\/\s*>$/u.test(match[0]))) { skipping = name; skipDepth = 1; } continue; }
    if (!ALLOWED_TAGS.has(name)) continue;
    if (closing) {
      const position = open.lastIndexOf(name);
      if (position === -1) continue;
      while (open.length > position) out += `</${open.pop()!}>`;
      continue;
    }
    let attributes = '';
    for (const attribute of match[3]!.matchAll(ATTRIBUTE)) {
      const key = attribute[1]!.toLowerCase();
      if (!ALLOWED_ATTRIBUTES.test(key)) continue;
      const value = attribute[2] ?? attribute[3] ?? attribute[4];
      attributes += value === undefined ? ` ${key}` : ` ${key}="${escapeAttribute(value)}"`;
    }
    out += `<${name}${attributes}>`;
    if (!VOID_TAGS.has(name)) open.push(name);
  }
  while (open.length) out += `</${open.pop()!}>`;
  return out;
}

const CONTROL_ROLES = new Set([
  'input', 'textarea', 'select', 'checkbox', 'switch', 'slider', 'number-input', 'date-input',
  'radio-group', 'segmented', 'toggle', 'toggle-group', 'checkbox-group',
  'filter-bar', 'period-picker', 'time-range', 'search', 'chat-composer',
  'tree-select', 'search-query-input', 'key-value-input', 'transfer-list',
]);
const TEXT_LABEL_CONTROLS = new Set(['checkbox', 'switch', 'toggle']);

function formatRangeEndpoint(value: unknown, format: unknown, locale: string, fallback: (v: unknown) => string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback(value);
  if (isBag(format) && (format['kind'] === 'date' || format['kind'] === 'datetime') && Math.abs(value) <= 8.64e15) {
    return new Intl.DateTimeFormat(locale, format['kind'] === 'datetime' ? { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' } : { dateStyle: 'medium', timeZone: 'UTC' }).format(value);
  }
  const show = displayedNumber(format, locale);
  return show ? show(value) : fallback(value);
}

/**
 * Printable markup for a live view: its displayed snapshot (resolved state, live data, expanded repeats,
 * hidden nodes omitted) as headings, text, form values and one table per data-bearing node. Charts
 * print as their data tables, so the page needs no images or scripts. Values with a number or date
 * format read as on screen, in `locale` or else English. The result still passes through
 * the same allowlist reduction as server markup.
 */
function markupFromView(element: ExportableViewElement, options: PrintableHtmlOptions, locale?: string): LyraGenResult<string> {
  const view = element.exportSnapshot();
  if (!view) return failure('print.empty', 'The view has nothing to print.');
  // Tables come from the same snapshot that is printed, so text and tables cannot disagree.
  const displayLocale = locale ?? 'en';
  const tables = exportTables(view, undefined, { headings: { ...element.exportHeadings?.(), ...options.headings } }, displayLocale);
  if (!tables.ok) return tables as LyraGenResult<never>;
  const byNode = new Map(tables.value.map(table => [table.nodeId, table] as const));
  // The caller canonicalized the locale, so the formatter accepts it.
  const numberFormatter = locale ? new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }) : undefined;
  const formatDisplay = (value: unknown): string => Array.isArray(value)
    ? value.map(formatDisplay).join(', ')
    : typeof value === 'string'
      ? value
      : typeof value === 'number' && Number.isFinite(value)
        ? (numberFormatter ? numberFormatter.format(value) : String(value))
        : typeof value === 'boolean'
          ? (value ? '✓' : '✗')
          : '';
  let visited = 0;
  const attributes = (node: LyraGenNode): string => ` data-gen-id="${escapeRawAttribute(node.id)}" data-gen-type="${escapeRawAttribute(node.type)}"`;
  const controlLabel = (node: LyraGenNode, props: Bag): string => {
    const direct = formatDisplay(props['label']) || formatDisplay(props['accessibleLabel']) || formatDisplay(props['ariaLabel']);
    if (direct) return direct;
    if (TEXT_LABEL_CONTROLS.has(node.type)) return formatDisplay(node.text);
    if (node.type === 'time-range') {
      const start = formatDisplay(props['startLabel']);
      const end = formatDisplay(props['endLabel']);
      return start && end ? `${start} – ${end}` : start || end;
    }
    return '';
  };
  const controlValue = (node: LyraGenNode, props: Bag): string => {
    if (node.type === 'checkbox' || node.type === 'switch') return formatDisplay(props['checked'] === true);
    if (node.type === 'number-input') {
      const raw = typeof props['valueAsNumber'] === 'number' ? props['valueAsNumber'] : props['value'];
      const show = typeof raw === 'number' ? displayedNumber(props['format'], displayLocale) : undefined;
      return show ? show(raw as number) : formatDisplay(raw);
    }
    if (node.type === 'time-range') {
      const start = formatRangeEndpoint(props['start'], props['format'], displayLocale, formatDisplay);
      const end = formatRangeEndpoint(props['end'], props['format'], displayLocale, formatDisplay);
      return start && end ? `${start} – ${end}` : start || end;
    }
    if (node.type === 'filter-bar') {
      const val = props['value'];
      if (!isBag(val)) return '';
      const labels = new Map(list(props['filters']).filter(isBag).map(filter => [text(own(filter, 'filterId')), text(own(filter, 'label')) || text(own(filter, 'filterId'))] as const));
      return ownEntries(val).filter(([, entry]) => typeof entry === 'string' && entry.length > 0).map(([key, entry]) => `${labels.get(key) ?? key}: ${entry as string}`).join(', ');
    }
    if (node.type === 'period-picker') {
      const direct = formatDisplay(props['value']);
      if (direct) return direct;
      const period = props['period'];
      if (!isBag(period)) return '';
      const start = formatDisplay(own(period, 'start'));
      const end = formatDisplay(own(period, 'end'));
      return start && end ? `${start} – ${end}` : start || formatDisplay(own(period, 'granularity'));
    }
    if (node.type === 'tree-select') {
      const multi = list(props['values']);
      return multi.length ? formatDisplay(multi) : formatDisplay(props['value']);
    }
    if (node.type === 'key-value-input') {
      const direct = formatDisplay(props['value']);
      if (direct) return direct;
      return list(props['entries']).filter(isBag).filter(entry => own(entry, 'enabled') !== false && text(own(entry, 'key'))).map(entry => `${text(own(entry, 'key'))}=${own(entry, 'secret') === true ? '•••' : text(own(entry, 'value'))}`).join(', ');
    }
    const show = typeof props['value'] === 'number' ? displayedNumber(props['format'], displayLocale) : undefined;
    return show ? show(props['value'] as number) : formatDisplay(props['value']) || formatDisplay(props['checked']);
  };
  const render = (node: LyraGenNode, depth: number): string => {
    if (++visited > MAX_NODES || depth > MAX_DEPTH) throw new RangeError('limit');
    const props = resolved(node);
    const table = byNode.get(node.id);
    if (table && table.rows.length) {
      const head = table.columns.map(column => `<th scope="col">${escapeRawText(column)}</th>`).join('');
      const body = table.rows.map(row => `<tr>${row.map(value => `<td>${escapeRawText(formatDisplay(value))}</td>`).join('')}</tr>`).join('');
      return `<table${attributes(node)}><caption>${escapeRawText(table.title)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    }
    if (node.type === 'heading') return node.text ? `<h2${attributes(node)}>${escapeRawText(node.text)}</h2>` : '';
    if (node.type === 'markdown') {
      const content = typeof props['content'] === 'string' ? props['content'].trim() : '';
      if (!content) return '';
      const paragraphs = content.split(/\r?\n\s*\r?\n/u).map(part => part.trim()).filter(Boolean).map(part => `<p>${escapeRawText(part)}</p>`).join('');
      return `<section${attributes(node)}>${paragraphs}</section>`;
    }
    if (node.type === 'code-block' || node.type === 'diagram-viewer') {
      const code = typeof props['code'] === 'string' ? props['code'] : '';
      const title = formatDisplay(props['label']) || formatDisplay(props['filename']);
      if (!code && !title) return '';
      return `<section${attributes(node)}>${title ? `<h3>${escapeRawText(title)}</h3>` : ''}${code ? `<pre><code>${escapeRawText(code)}</code></pre>` : ''}</section>`;
    }
    if (CONTROL_ROLES.has(node.type)) {
      const label = controlLabel(node, props);
      const value = controlValue(node, props);
      return label || value ? `<p${attributes(node)}><span>${escapeRawText(label)}</span>${label && value ? ': ' : ''}<span>${escapeRawText(value)}</span></p>` : '';
    }
    const inner = (node.text ? `<p>${escapeRawText(node.text)}</p>` : '') + (node.children ?? []).map(child => render(child, depth + 1)).join('');
    const title = formatDisplay(props['label']) || formatDisplay(props['heading']);
    if (!inner && !title) return '';
    return node.children?.length || title ? `<section${attributes(node)}>${title ? `<h3>${escapeRawText(title)}</h3>` : ''}${inner}</section>` : inner.replace(/^<p>/u, `<p${attributes(node)}>`);
  };
  try { return { ok: true, value: render(view.root, 0), diagnostics: [] }; }
  catch { return failure('print.limit', 'The view exceeds the printable node or depth bounds.'); }
}

/**
 * Build a standalone, print-styled HTML document from a static snapshot's server markup so a
 * host can print it to PDF or rasterize it. The output has no scripts, no event handlers, no
 * links and no external references: markup is rebuilt from an allowlist of inert tags and
 * attributes, the restoration payload is dropped, and a `default-src 'none'` policy is embedded.
 * Pass the markup string rendered by the host's Lit SSR renderer, or a rendered snapshot plus
 * `options.render`. A string is always read as markup, never as text: `<` opens a tag and existing
 * character references (`&amp;`, `&#60;`) are kept, so escape plain text (`&`, `<`, `>`) before
 * passing it. The reduction keeps the output inert either way; unescaped text only loses content.
 */
export async function exportPrintableHtml(input: string | GenRenderedSnapshot | ExportableViewElement, options: PrintableHtmlOptions = {}): Promise<LyraGenResult<string>> {
  let locale: string | undefined;
  if (options.locale !== undefined) {
    try { locale = Intl.getCanonicalLocales(options.locale)[0]; } catch { locale = undefined; }
    if (!locale) return failure('print.locale', 'Invalid locale.');
  }
  let markup: string;
  if (typeof input === 'string') markup = input;
  else {
    let elementSource = false;
    try { elementSource = Boolean(input && typeof input === 'object' && isElement(input as ExportSource)); }
    catch { return failure('print.render', 'The printable input could not be read safely.'); }
    if (elementSource) {
      let built: LyraGenResult<string>;
      try { built = markupFromView(input as ExportableViewElement, options, locale); }
      catch { return failure('print.render', 'The printable input could not be read safely.'); }
      if (!built.ok) return built;
      markup = built.value;
    } else {
      if (!options.render) return failure('print.render', 'Rendering a snapshot requires a render function.');
      try { markup = await options.render((input as GenRenderedSnapshot).template); }
      catch { return failure('print.render', 'The snapshot could not be rendered.'); }
    }
  }
  if (typeof markup !== 'string') return failure('print.render', 'The renderer must return a string.');
  const direction = options.direction === 'rtl' ? 'rtl' : options.direction === 'ltr' ? 'ltr' : undefined;
  const maxBytes = capOption(options.maxBytes, DEFAULT_MAX_PRINT_BYTES, HARD_MAX_PRINT_BYTES);
  // Input larger than the output ceiling is refused before it is tokenized.
  if (markup.length > maxBytes) return failure('print.limit', 'The document exceeds the size limit.');
  const body = reduceMarkup(markup);
  const document = `<!doctype html>\n<html${locale ? ` lang="${escapeAttribute(locale)}"` : ''}${direction ? ` dir="${direction}"` : ''}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeRawText(options.title ?? '')}</title><style>${PRINT_STYLES}</style></head><body>${body}</body></html>\n`;
  if (utf8Bytes(document) > maxBytes) return failure('print.limit', 'The document exceeds the size limit.');
  return { ok: true, value: document, diagnostics: [] };
}
