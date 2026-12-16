import { utf8Bytes } from './json-bytes.js';
import { readPointer } from './references.js';
import type { LyraGenSurfaceState, LyraGenViewStateSource } from './runtime.js';
import type { JsonValue, LyraGenDiagnostic, LyraGenNode, LyraGenResult, LyraGenView } from './types.js';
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
  /** Upper bound on exported tables. Default 256. */
  readonly maxTables?: number;
  /** Upper bound on exported cells over all tables. Default 200000. */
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
export interface CsvOptions {
  /** Use this locale's decimal comma when it has one (no digit grouping); digits and sign are always ASCII, so spreadsheets read numbers as numbers. Default: plain `String(n)`. */
  readonly locale?: string;
  /** Prefix a UTF-8 byte order mark so spreadsheet applications detect the encoding. */
  readonly bom?: boolean;
  /** Field delimiter, one character other than quote, CR or LF. Default `,`. */
  readonly delimiter?: string;
  /** Upper bound on the produced string length. Default 5000000. */
  readonly maxLength?: number;
}

const DEFAULT_HEADINGS: DataExportHeadings = Object.freeze({
  label: 'Label', value: 'Value', index: 'Index', stage: 'Stage', comparison: 'Comparison', unit: 'Unit', caption: 'Caption', delta: 'Change (%)',
  min: 'Minimum', max: 'Maximum', used: 'Used', limit: 'Limit', id: 'Id', parent: 'Parent', source: 'Source', target: 'Target', text: 'Text', weight: 'Weight', group: 'Group',
  q1: 'First quartile', median: 'Median', q3: 'Third quartile', x: 'X', y: 'Y', radius: 'Radius', status: 'Status', kind: 'Kind', start: 'Start', end: 'End',
  duration: 'Duration (ms)', time: 'Time', location: 'Location', longitude: 'Longitude', latitude: 'Latitude',
});
const DEFAULT_MAX_TABLES = 256;
const DEFAULT_MAX_CELLS = 200_000;
const DEFAULT_MAX_CSV = 5_000_000;
const MAX_NODES = 20_000;
const MAX_DEPTH = 64;

/** A caller cap: any number but NaN (which would compare false and disable the bound), else the default. */
const cap = (value: unknown, fallback: number): number => typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
const failure = <T>(code: string, message: string, path = ''): LyraGenResult<T> => ({ ok: false, diagnostics: [{ code, path, message, severity: 'error' } satisfies LyraGenDiagnostic] });
type Bag = Readonly<Record<string, JsonValue>>;
const isBag = (value: unknown): value is Bag => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown): readonly JsonValue[] => Array.isArray(value) ? value as readonly JsonValue[] : [];
const cell = (value: unknown): DataExportCell => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) ? value : null;
const text = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const own = (row: Bag, key: string): unknown => { const descriptor = Object.getOwnPropertyDescriptor(row, key); return descriptor && 'value' in descriptor ? descriptor.value : undefined; };

function resolved(node: LyraGenNode, state?: LyraGenSurfaceState): Bag {
  const values: Record<string, JsonValue> = { ...node.props };
  if (!state) return values;
  for (const source of [node.bindings, node.reads]) for (const [key, pointer] of Object.entries(source ?? {})) {
    const value = readPointer(state.values, pointer);
    if (value.ok) values[key] = value.value;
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

/**
 * Table and grid columns. A per-row currency column keeps its raw amounts and, unless its
 * `currencyKey` field is itself an exported column, gains a companion column holding each row's
 * effective code: the row's valid code, else the column `currency`, else empty, as displayed.
 */
function tableColumns(columns: readonly Bag[], rows: readonly Bag[], field: 'key' | 'field', h: DataExportHeadings): Pick<DataExportTable, 'columns' | 'rows'> {
  const exported = new Set(columns.map(column => text(column[field])));
  const headers: string[] = [];
  const cells: ((row: Bag) => DataExportCell)[] = [];
  for (const column of columns) {
    const label = text(column['label']);
    const key = text(column[field]);
    headers.push(label + formatSuffix(column['format']));
    cells.push(row => cell(own(row, key)));
    const codeKey = currencyKey(column['format']);
    if (!codeKey || exported.has(codeKey)) continue;
    const fallback = text((column['format'] as Bag)['currency']).toUpperCase() || null;
    headers.push(`${label} (${h.unit})`);
    cells.push(row => { const code = own(row, codeKey); return typeof code === 'string' && CURRENCY_CODE.test(code) ? code : fallback; });
  }
  return { columns: headers, rows: rows.map(row => cells.map(read => read(row))) };
}

/**
 * Roles whose props carry tabular data and export through {@link exportViewData}. A role not listed
 * here (layout, form controls, prose, media, navigation) never produces a table.
 */
export const exportableRoles: ReadonlySet<string> = Object.freeze(new Set([
  'bar-list', 'bubble-chart', 'box-plot', 'budget-meter', 'calendar', 'category-bar', 'chart', 'chord', 'comparison', 'context-meter', 'data-grid', 'donut-chart',
  'funnel', 'gauge', 'graph', 'heatmap', 'histogram', 'histogram-core', 'horizontal-bar', 'kpi-row', 'map', 'mind-map', 'number-ticker', 'radar-chart', 'radial-bar', 'radial-chart',
  'sankey', 'scatter-chart', 'series-chart', 'span-waterfall', 'sparkline', 'stat', 'table', 'test-results', 'tile-map', 'timeline', 'trace-tree', 'tracker', 'tree',
  'treemap', 'word-cloud',
])) as ReadonlySet<string>;

function outline(items: readonly JsonValue[], parent: string | null, depth: number, rows: DataExportCell[][], row: (item: Bag, parent: string | null) => DataExportCell[]): void {
  if (depth > 4) return;
  for (const item of items) if (isBag(item)) { rows.push(row(item, parent)); outline(list(item['children']), text(item['id']), depth + 1, rows, row); }
}

function build(node: LyraGenNode, props: Bag, h: DataExportHeadings, state?: LyraGenSurfaceState): Pick<DataExportTable, 'columns' | 'rows'> | undefined {
  switch (node.type) {
    case 'table': case 'data-grid': {
      const grid = node.type === 'data-grid';
      return tableColumns(list(props['columns']).filter(isBag), list(props[grid ? 'data' : 'rows']).filter(isBag), grid ? 'field' : 'key', h);
    }
    case 'chart': case 'series-chart': case 'donut-chart': case 'radial-chart': case 'radar-chart': case 'horizontal-bar': {
      const labels = list(props['labels']);
      const datasets = list(props['datasets']).filter(isBag);
      return { columns: [h.label, ...datasets.map(dataset => text(dataset['label']))], rows: labels.map((label, index) => [cell(label), ...datasets.map(dataset => cell(list(dataset['data'])[index]))]) };
    }
    case 'heatmap': {
      const data = props['data'];
      if (!isBag(data)) return undefined;
      const columns = list(data['colLabels']);
      const values = list(data['values']);
      return { columns: ['', ...columns.map(text)], rows: list(data['rowLabels']).map((label, row) => [cell(label), ...columns.map((_, column) => cell(list(values[row])[column]))]) };
    }
    case 'funnel': {
      const stages = list(props['stages']).filter(isBag);
      const comparison = list(props['comparison']).filter(isBag);
      const compared = comparison.length > 0;
      return { columns: compared ? [h.stage, h.value, text(props['comparisonLabel']) || h.comparison] : [h.stage, h.value], rows: stages.map((stage, index) => compared ? [cell(stage['label']), cell(stage['value']), cell(comparison[index]?.['value'])] : [cell(stage['label']), cell(stage['value'])]) };
    }
    case 'stat': return { columns: [h.label, h.value, h.unit, h.caption, h.delta], rows: [[cell(props['label']), cell(props['value']), cell(props['unit']), cell(props['caption']), cell(props['deltaPercent'])]] };
    case 'gauge': return { columns: [h.label, h.value, h.min, h.max], rows: [[cell(props['label']), cell(props['value']), cell(props['min']), cell(props['max'])]] };
    case 'budget-meter': return { columns: [h.label, h.used, h.limit, h.unit], rows: [[cell(props['label']), cell(props['used']), cell(props['limit']), cell(props['unit'])]] };
    case 'number-ticker': return { columns: [h.value], rows: [[cell(props['value'])]] };
    case 'sparkline': return { columns: [h.index, h.value], rows: list(props['values']).map((value, index) => [index, cell(value)]) };
    case 'treemap': {
      const rows: DataExportCell[][] = [];
      outline(list(props['nodes']), null, 0, rows, (item, parent) => [cell(item['id']), cell(item['label']), cell(item['value']), parent]);
      return { columns: [h.id, h.label, h.value, h.parent], rows };
    }
    case 'sankey': {
      const names = new Map(list(props['nodes']).filter(isBag).map(item => [text(item['id']), text(item['label'])] as const));
      const name = (id: unknown): string => names.get(text(id)) ?? text(id);
      return { columns: [h.source, h.target, h.value], rows: list(props['links']).filter(isBag).map(link => [name(link['source']), name(link['target']), cell(link['value'])]) };
    }
    case 'kpi-row': return { columns: [h.label, h.value, h.caption, h.delta], rows: list(props['items']).filter(isBag).map(item => [cell(item['label']), cell(item['value']), cell(item['caption']), cell(item['deltaPercent'])]) };
    case 'comparison': {
      const columns = list(props['columns']);
      return { columns: [h.label, ...columns.map(text)], rows: list(props['rows']).filter(isBag).map(row => [cell(row['label']), ...columns.map((_, index) => cell(list(row['values'])[index]))]) };
    }
    case 'bar-list': return { columns: [h.label, h.value], rows: list(props['items']).filter(isBag).map(item => [cell(item['label']), cell(item['value'])]) };
    case 'radial-bar': return { columns: [h.label, h.value, h.max], rows: list(props['segments']).filter(isBag).map(item => [cell(item['label']), cell(item['value']), cell(item['max'] ?? props['max'])]) };
    case 'context-meter': return { columns: [h.label, h.value], rows: list(props['segments']).filter(isBag).map(item => [cell(item['label']), cell(item['value'])]) };
    case 'tile-map': return { columns: [h.id, h.label, text(props['valueLabel']) || h.value], rows: list(props['regions']).filter(isBag).map(item => [cell(item['code']), cell(item['label']), cell(item['value'])]) };
    case 'histogram': case 'histogram-core': return { columns: [h.index, h.value], rows: list(props['values']).map((value, index) => [index, cell(value)]) };
    case 'category-bar': {
      const variants = list(props['variants']);
      return variants.length ? { columns: [h.index, h.value, h.group], rows: list(props['values']).map((value, index) => [index, cell(value), cell(variants[index])]) } : { columns: [h.index, h.value], rows: list(props['values']).map((value, index) => [index, cell(value)]) };
    }
    case 'box-plot': {
      const labels = list(props['labels']);
      const rows: DataExportCell[][] = [];
      for (const dataset of list(props['datasets']).filter(isBag)) labels.forEach((label, index) => {
        const box = list(dataset['data'])[index];
        if (isBag(box)) rows.push([cell(label), cell(dataset['label']), cell(box['min']), cell(box['q1']), cell(box['median']), cell(box['q3']), cell(box['max'])]);
      });
      return { columns: [h.label, h.group, h.min, h.q1, h.median, h.q3, h.max], rows };
    }
    case 'scatter-chart': case 'bubble-chart': {
      const bubbles = node.type === 'bubble-chart';
      const rows: DataExportCell[][] = [];
      for (const dataset of list(props['datasets']).filter(isBag)) for (const point of list(dataset['points']).filter(isBag)) rows.push(bubbles ? [cell(dataset['label']), cell(point['label']), cell(point['x']), cell(point['y']), cell(point['r'])] : [cell(dataset['label']), cell(point['x']), cell(point['y'])]);
      return { columns: bubbles ? [h.group, h.label, h.x, h.y, h.radius] : [h.group, h.x, h.y], rows };
    }
    case 'tracker': {
      const names = new Map(list(props['categories']).filter(isBag).map(item => [text(item['id']), text(item['label']) || text(item['id'])] as const));
      return { columns: [h.id, h.label, h.group], rows: list(props['items']).filter(isBag).map(item => [cell(item['id']), cell(item['label']), names.get(text(item['categoryId'])) ?? cell(item['categoryId'])]) };
    }
    case 'chord': {
      const entities = list(props['entities']).filter(isBag);
      const matrix = list(props['matrix']);
      return { columns: ['', ...entities.map(entity => text(entity['label']))], rows: entities.map((entity, row) => [cell(entity['label']), ...entities.map((_, column) => cell(list(matrix[row])[column]))]) };
    }
    case 'graph': {
      const names = new Map(list(props['nodes']).filter(isBag).map(item => [text(item['id']), text(item['label'])] as const));
      const name = (id: unknown): string => names.get(text(id)) ?? text(id);
      return { columns: [h.source, h.target, h.label], rows: list(props['edges']).filter(isBag).map(edge => [name(edge['source']), name(edge['target']), cell(edge['label'])]) };
    }
    case 'tree': case 'mind-map': {
      const rows: DataExportCell[][] = [];
      outline(list(props[node.type === 'tree' ? 'data' : 'topics']), null, 0, rows, (item, parent) => [cell(item['id']), cell(item['label']), parent]);
      return { columns: [h.id, h.label, h.parent], rows };
    }
    case 'test-results': {
      const rows: DataExportCell[][] = [];
      for (const suite of list(props['suites']).filter(isBag)) for (const entry of list(suite['tests']).filter(isBag)) rows.push([cell(suite['name']), cell(entry['name']), cell(entry['status']), cell(entry['durationMs']), cell(entry['message'])]);
      return { columns: [h.group, h.label, h.status, h.duration, h.text], rows };
    }
    case 'trace-tree': case 'span-waterfall': return { columns: [h.id, h.label, h.parent, h.kind, h.start, h.end, h.status, h.text], rows: list(props['spans']).filter(isBag).map(span => [cell(span['id']), cell(span['name']), cell(span['parentId']), cell(span['kind']), cell(span['startMs']), cell(span['endMs']), cell(span['status']), cell(span['detail'])]) };
    case 'calendar': return { columns: [h.id, h.label, h.start, h.end, h.location, h.text], rows: list(props['events']).filter(isBag).map(event => [cell(event['id']), cell(event['title']), cell(event['start']), cell(event['end']), cell(event['location']), cell(event['description'])]) };
    case 'timeline': return { columns: [h.time, h.text, h.group], rows: (node.children ?? []).filter(child => child.type === 'timeline-item').map(child => { const item = resolved(child, state); return [cell(item['timestamp']), cell(child.text), cell(item['variant'])]; }) };
    case 'map': {
      // One table: a `kind` column (the literal `marker` or `region`) separates point rows from region values.
      const rows: DataExportCell[][] = [];
      for (const marker of list(props['markers']).filter(isBag)) { const at = list(marker['lngLat']); rows.push(['marker', cell(marker['id']), cell(marker['label']), cell(at[0]), cell(at[1]), null]); }
      const choropleth = props['choropleth'];
      if (isBag(choropleth) && isBag(choropleth['values'])) for (const [code, value] of Object.entries(choropleth['values'])) rows.push(['region', code, null, null, null, cell(value)]);
      return { columns: [h.kind, h.id, h.label, h.longitude, h.latitude, h.value], rows };
    }
    case 'word-cloud': return { columns: [h.text, h.weight, h.group], rows: list(props['words']).filter(isBag).map(word => [cell(word['text']), cell(word['weight']), cell(word['group'])]) };
    default: return undefined;
  }
}

/**
 * Whether a node would export a non-empty table (its role is in {@link exportableRoles} and its
 * props, bindings and reads against `state` yield at least one row), so a host can hide empty
 * export menu entries without building the tables.
 */
export function canExportNode(node: LyraGenNode, state?: LyraGenSurfaceState): boolean {
  if (!exportableRoles.has(node.type)) return false;
  const built = build(node, resolved(node, state), DEFAULT_HEADINGS, state);
  return built !== undefined && built.rows.length > 0;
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
}

function exportTables(view: LyraGenView, state: LyraGenSurfaceState | undefined, options: DataExportOptions): LyraGenResult<readonly DataExportTable[]> {
  const headings = { ...DEFAULT_HEADINGS, ...options.headings };
  const maxTables = cap(options.maxTables, DEFAULT_MAX_TABLES);
  const maxCells = cap(options.maxCells, DEFAULT_MAX_CELLS);
  const tables: DataExportTable[] = [];
  let cells = 0;
  let visited = 0;
  const only = options.roles ? new Set(options.roles) : undefined;
  const skip = new Set(options.excludeRoles);
  const pending: { readonly node: LyraGenNode; readonly depth: number; readonly heading: string }[] = [{ node: view.root, depth: 0, heading: '' }];
  while (pending.length) {
    const { node, depth, heading } = pending.pop()!;
    if (++visited > MAX_NODES || depth > MAX_DEPTH) return failure('export.limit', 'The view exceeds the exportable node or depth bounds.', `/nodes/${node.id}`);
    const props = resolved(node, state);
    const built = (!only || only.has(node.type)) && !skip.has(node.type) ? build(node, props, headings, state) : undefined;
    if (built) {
      cells += built.rows.length * built.columns.length;
      if (tables.length >= maxTables || cells > maxCells) return failure('export.limit', 'The view data exceeds the export table or cell bounds.', `/nodes/${node.id}`);
      tables.push({ nodeId: node.id, role: node.type, title: text(props['label']) || text(props['caption']) || text(props['summary']) || heading || (options.untitled === 'empty' ? '' : node.id), columns: built.columns, rows: built.rows });
    }
    const children = node.children ?? [];
    const nested = text(props['label']) || text(props['heading']) || heading;
    for (let index = children.length - 1; index >= 0; index--) pending.push({ node: children[index]!, depth: depth + 1, heading: nested });
  }
  return { ok: true, value: tables, diagnostics: [] };
}

/** One entry per exportable node of a view: what a host lists in a "Download data" menu. */
export interface ExportableNode {
  readonly nodeId: string;
  readonly role: string;
  /** The table title: the node label, caption or summary, else the nearest labelled ancestor's label, else its id. */
  readonly label: string;
  /** A filesystem-safe `.csv` name, unique within the list. */
  readonly suggestedFilename: string;
}
const slug = (value: string): string => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 64).replace(/-+$/u, '');

/** The nodes of a view that export at least one row, in document order, with a label and a unique file name. */
export function exportableNodes(view: LyraGenView, state?: LyraGenSurfaceState, options?: DataExportOptions): readonly ExportableNode[];
export function exportableNodes(source: ExportableViewElement | LyraGenViewStateSource, options?: DataExportOptions): readonly ExportableNode[];
export function exportableNodes(source: ExportSource | LyraGenViewStateSource, second?: LyraGenSurfaceState | DataExportOptions, third?: DataExportOptions): readonly ExportableNode[];
export function exportableNodes(source: ExportSource | LyraGenViewStateSource, second?: LyraGenSurfaceState | DataExportOptions, third: DataExportOptions = {}): readonly ExportableNode[] {
  const result = exportViewData(source, second, third);
  if (!result.ok) return [];
  const used = new Map<string, number>();
  const nodes: ExportableNode[] = [];
  for (const table of result.value) {
    if (!table.rows.length) continue;
    const base = slug(table.title) || slug(table.role) || 'data';
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    nodes.push({ nodeId: table.nodeId, role: table.role, label: table.title, suggestedFilename: `${count === 1 ? base : `${base}-${count}`}.csv` });
  }
  return nodes;
}

/**
 * Formula triggers, also after leading blanks or NUL characters some spreadsheet importers skip, and
 * in their full-width forms.
 */
const FORMULA_START = /^[\s\0]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]/u;
/** Neutralize spreadsheet formula injection: such text cells get a leading single quote. */
export function neutralizeCsvFormula(value: string): string { return FORMULA_START.test(value) ? `'${value}` : value; }

/** RFC 4180 CSV (CRLF records) of one exported table, with formula-injection protection on text cells. */
export function toCsv(table: Pick<DataExportTable, 'columns' | 'rows'>, options: CsvOptions = {}): LyraGenResult<string> {
  const delimiter = options.delimiter ?? ',';
  if (delimiter.length !== 1 || /["\r\n]/u.test(delimiter)) return failure('csv.delimiter', 'The delimiter must be one character other than a quote or line break.');
  const maxLength = cap(options.maxLength, DEFAULT_MAX_CSV);
  let numbers: ((value: number) => string) | undefined;
  if (options.locale !== undefined) {
    try {
      // Digits, sign and decimal mark stay spreadsheet-readable: Latin digits and an ASCII sign always,
      // the locale's decimal comma when it uses one, otherwise a point; direction marks never.
      const formatter = new Intl.NumberFormat(options.locale, { numberingSystem: 'latn', useGrouping: false, maximumFractionDigits: 20 });
      // Non-finite values keep their plain spelling; negative zero prints as zero.
      numbers = value => !Number.isFinite(value) ? String(value) : value === 0 ? '0' : formatter.formatToParts(value).map(part => part.type === 'minusSign' ? '-' : part.type === 'decimal' ? (part.value === ',' ? ',' : '.') : part.type === 'integer' || part.type === 'fraction' ? part.value.replace(/\D/gu, '') : '').join('');
    } catch { return failure('csv.locale', 'Invalid locale.'); }
  }
  const field = (value: DataExportCell): string => {
    if (value === null) return '';
    const raw = typeof value === 'number' ? (numbers ? numbers(value) : String(value)) : typeof value === 'boolean' ? String(value) : neutralizeCsvFormula(value.replace(/\0/gu, ''));
    return raw.includes(delimiter) || /["\r\n]/u.test(raw) ? `"${raw.replace(/"/gu, '""')}"` : raw;
  };
  const lines: string[] = [];
  let length = options.bom ? 1 : 0;
  for (const record of [table.columns, ...table.rows]) {
    const line = record.map(value => field(value)).join(delimiter);
    length += line.length + 2;
    if (length > maxLength) return failure('csv.limit', 'The CSV exceeds the size limit.');
    lines.push(line);
  }
  return { ok: true, value: `${options.bom ? '﻿' : ''}${lines.join('\r\n')}\r\n`, diagnostics: [] };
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
const ALLOWED_TAGS = new Set(['section', 'div', 'span', 'p', 'h1', 'h2', 'h3', 'small', 'pre', 'form', 'fieldset', 'label', 'input', 'select', 'option', 'button', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td']);
const VOID_TAGS = new Set(['input']);
const DROPPED_CONTENT = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript', 'svg', 'math', 'title', 'textarea', 'head', 'xmp', 'noembed', 'noframes']);
/** Raw-text and escapable raw-text elements: their content is text, so only their own end tag closes them and nothing nests. */
const RAW_TEXT = new Set(['script', 'style', 'iframe', 'noscript', 'title', 'textarea', 'xmp', 'noembed', 'noframes']);
const VOID_DROPPED = new Set(['embed']);
/** Foreign-content roots, the only dropped elements whose trailing slash really self-closes them. */
const SELF_CLOSING_DROPPED = new Set(['svg', 'math']);
const ALLOWED_ATTRIBUTES = /^(?:data-gen-id|data-gen-type|data-surface-id|data-revision|lang|dir|type|name|value|disabled|readonly|checked|selected|required|role|scope|for|id|colspan|rowspan|aria-[a-z]+)$/u;
const escapeText = (value: string): string => value.replace(/&(?!(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/giu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const escapeAttribute = (value: string): string => escapeText(value).replace(/"/gu, '&quot;');
const escapeRawText = (value: string): string => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const escapeRawAttribute = (value: string): string => escapeRawText(value).replace(/"/gu, '&quot;');
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/yu;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const PRINT_STYLES = '@page{margin:16mm}*{box-sizing:border-box}body{font:11pt/1.4 system-ui,sans-serif;color:#000;background:#fff;margin:0}[data-gen-type=row]{display:flex;flex-wrap:wrap;gap:1rem}section,table,figure{break-inside:avoid}table{border-collapse:collapse;width:100%;margin:.5rem 0}caption{text-align:start;font-weight:600}th,td{border:1px solid #666;padding:.25rem .5rem;text-align:start}input,select,button,pre{font:inherit;max-width:100%}pre{white-space:pre-wrap}';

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
    for (const attribute of (match[3] ?? '').matchAll(ATTRIBUTE)) {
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

const CONTROL_ROLES = new Set(['input', 'textarea', 'select', 'checkbox', 'switch', 'slider', 'number-input', 'date-input', 'radio-group', 'segmented', 'toggle', 'toggle-group', 'checkbox-group']);

/**
 * Printable markup for a live view: its displayed snapshot (resolved state, live data, expanded repeats,
 * hidden nodes omitted) as headings, text, form values and one table per data-bearing node. Charts
 * print as their data tables, so the page needs no images or scripts. The result still passes through
 * the same allowlist reduction as server markup.
 */
function markupFromView(element: ExportableViewElement, options: PrintableHtmlOptions, locale?: string): LyraGenResult<string> {
  const view = element.exportSnapshot();
  if (!view) return failure('print.empty', 'The view has nothing to print.');
  // Tables come from the same snapshot that is printed, so text and tables cannot disagree.
  const tables = exportTables(view, undefined, { headings: { ...element.exportHeadings?.(), ...options.headings } });
  if (!tables.ok) return tables as LyraGenResult<never>;
  const byNode = new Map(tables.value.map(table => [table.nodeId, table] as const));
  let numberFormatter: Intl.NumberFormat | undefined;
  if (locale) {
    try { numberFormatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }); } catch { numberFormatter = undefined; }
  }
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
  const render = (node: LyraGenNode, depth: number): string => {
    if (++visited > MAX_NODES || depth > MAX_DEPTH) throw new RangeError('limit');
    const props = node.props ?? {};
    const table = byNode.get(node.id);
    if (table && table.rows.length) {
      const head = table.columns.map(column => `<th scope="col">${escapeRawText(column)}</th>`).join('');
      const body = table.rows.map(row => `<tr>${row.map(value => `<td>${escapeRawText(formatDisplay(value))}</td>`).join('')}</tr>`).join('');
      return `<table${attributes(node)}><caption>${escapeRawText(table.title)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    }
    if (node.type === 'heading') return node.text ? `<h2${attributes(node)}>${escapeRawText(node.text)}</h2>` : '';
    if (CONTROL_ROLES.has(node.type)) {
      const label = formatDisplay(props['label']) || formatDisplay(props['accessibleLabel']);
      const value = node.type === 'checkbox' || node.type === 'switch' ? formatDisplay(props['checked'] === true) : formatDisplay(props['value']) || formatDisplay(props['checked']);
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
 * `options.render`.
 */
export async function exportPrintableHtml(input: string | GenRenderedSnapshot | ExportableViewElement, options: PrintableHtmlOptions = {}): Promise<LyraGenResult<string>> {
  let locale: string | undefined;
  if (options.locale !== undefined) {
    try { locale = Intl.getCanonicalLocales(options.locale)[0]; } catch { locale = undefined; }
    if (!locale) return failure('print.locale', 'Invalid locale.');
  }
  let markup: string;
  if (typeof input === 'string') markup = input;
  else if (isElement(input as ExportSource)) {
    const built = markupFromView(input as ExportableViewElement, options, locale);
    if (!built.ok) return built;
    markup = built.value;
  }
  else {
    if (!options.render) return failure('print.render', 'Rendering a snapshot requires a render function.');
    try { markup = await options.render((input as GenRenderedSnapshot).template); }
    catch { return failure('print.render', 'The snapshot could not be rendered.'); }
  }
  if (typeof markup !== 'string') return failure('print.render', 'The renderer must return a string.');
  const direction = options.direction === 'rtl' ? 'rtl' : options.direction === 'ltr' ? 'ltr' : undefined;
  const maxBytes = cap(options.maxBytes, 10_000_000);
  // Input larger than the output ceiling is refused before it is tokenized.
  if (markup.length > maxBytes) return failure('print.limit', 'The document exceeds the size limit.');
  const body = reduceMarkup(markup);
  const document = `<!doctype html>\n<html${locale ? ` lang="${escapeAttribute(locale)}"` : ''}${direction ? ` dir="${direction}"` : ''}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeRawText(options.title ?? '')}</title><style>${PRINT_STYLES}</style></head><body>${body}</body></html>\n`;
  if (utf8Bytes(document) > maxBytes) return failure('print.limit', 'The document exceeds the size limit.');
  return { ok: true, value: document, diagnostics: [] };
}
