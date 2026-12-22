import { formattingLocale, gaugeFormatProperties, numberFormat, numberFormatProblems, numberFormatProperties } from './number-format.js';
import { columnFormat, dataGridProperties, tableProblems } from './data.js';
import type { JsonValue, LyraGenComponent, LyraGenNode, LyraGenPropertyProblem, LyraGenSchema } from '../types.js';
import { formattedSeriesChartProperties } from './formatted-series.js';
import { appearance, array, boolean, choice, count, documentation, frame, label, number, object, scalar, size, string, variant } from './shared.js';
import { cellSelection, selectedCell, selectionKeys } from './selection.js';
import { literalAdapter } from '../literal-adapter.js';

/** Core live-dashboard roles with no optional-peer or rich-answer imports. */
const example = (id: string, type: string, props: Record<string, unknown>, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type, props, ...extra } as LyraGenNode);
const threshold = object({ at: number, variant }, ['at', 'variant']);
const funnelStage = object({ label, value: number }, ['label', 'value']);
const progress = (tag: 'lr-progress-bar' | 'lr-progress-ring', useWhen: string, sample: Record<string, unknown>): LyraGenComponent => ({
  tag,
  properties: { label, value: number, max: number, indeterminate: boolean, withValue: boolean, variant, size },
  required: ['label'],
  accessibleName: { required: true, properties: ['label'] },
  useWhen,
  examples: [example('progress', tag.slice(3), sample)],
  load: tag === 'lr-progress-bar' ? () => import('@aceshooting/lyra-ui/components/lr-progress-bar.js') : () => import('@aceshooting/lyra-ui/components/lr-progress-ring.js'),
  documentation: documentation(tag),
});

export const liveDashboardTierOne: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ ((): Readonly<Record<string, LyraGenComponent>> => ({
  'tile-map': {
    tag: 'lr-tile-map',
    properties: {
      label, format: numberFormat, valueLabel: string(128), layout: choice('europe', 'world', 'us-states'), withDataTable: boolean,
      regions: array(object({ code: string(12), value: number, label: string(256) }, ['code', 'value']), 256),
      tiles: { type: 'object', properties: {}, additionalProperties: { type: 'array', items: count(63), minItems: 2, maxItems: 2 }, maxProperties: 256, propertyNames: { maxLength: 12 } },
    },
    required: ['label', 'regions'],
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: numberFormatProblems,
    accessibleName: { required: true, properties: ['label'] },
    useWhen: 'Compare regional values on equal-sized tiles without geometry or a basemap. Supply country codes, US postal state codes, or a custom code-to-grid-position record.',
    examples: [example('regional-volume', 'tile-map', { label: 'Regional orders', regions: [{ code: 'DE', value: 32 }, { code: 'FR', value: 24 }] })],
    load: () => import('@aceshooting/lyra-ui/components/lr-tile-map.js'),
    documentation: documentation('lr-tile-map'),
  },
  gauge: {
    tag: 'lr-gauge',
    properties: { label, format: numberFormat, value: number, min: number, max: number, valueText: string(64), shape: choice('radial', 'ring', 'linear'), variant, size, withoutValue: boolean, thresholds: array(threshold, 8), showThresholds: boolean, target: number, targetKind: choice('neutral', 'floor', 'ceiling') },
    required: ['label', 'value'],
    prepareProperties: gaugeFormatProperties,
    validateProperties: numberFormatProblems,
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '8rem',
    useWhen: 'Show one measured value against a known range, optionally coloured by up to 8 thresholds; target marks a goal, floor or ceiling on a linear track.',
    examples: [example('utilisation', 'gauge', { label: 'CPU utilisation', value: 72, min: 0, max: 100, valueText: '72%', thresholds: [{ at: 0, variant: 'success' }, { at: 80, variant: 'danger' }] })],
    load: () => import('@aceshooting/lyra-ui/components/lr-gauge.js'),
    documentation: documentation('lr-gauge'),
  },
  sparkline: {
    tag: 'lr-sparkline',
    properties: { label, values: { ...array(number, 500), minItems: 1 } as LyraGenSchema, mark: choice('line', 'bar'), curve: choice('linear', 'natural', 'step'), appearance: choice('gradient', 'line', 'solid'), trend: choice('positive', 'negative', 'neutral'), min: number, max: number },
    required: ['label', 'values'],
    accessibleName: { required: true, properties: ['label'] },
    useWhen: 'Show the shape of one short numeric trend (at most 500 points) inline beside a metric.',
    examples: [example('requests', 'sparkline', { label: 'Requests over the last hour', values: [12, 18, 15, 22, 30, 27], trend: 'positive' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-sparkline.js'),
    documentation: documentation('lr-sparkline'),
  },
  'progress-bar': progress('lr-progress-bar', 'Show completion of one bounded task as a horizontal bar.', { label: 'Import progress', value: 40, max: 100, withValue: true }),
  'progress-ring': progress('lr-progress-ring', 'Show completion of one bounded task compactly as a ring.', { label: 'Sync progress', value: 3, max: 4 }),
  'budget-meter': {
    tag: 'lr-budget-meter',
    properties: { label, format: numberFormat, used: number, limit: number, unit: string(64), frame, size },
    required: ['label', 'used', 'limit'],
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: numberFormatProblems,
    accessibleName: { required: true, properties: ['label'] },
    useWhen: 'Show consumption of a quota or budget against its limit.',
    examples: [example('quota', 'budget-meter', { label: 'Monthly storage', used: 42, limit: 100, unit: 'GB' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-budget-meter.js'),
    documentation: documentation('lr-budget-meter'),
  },
  'number-ticker': {
    tag: 'lr-number-ticker',
    properties: { format: numberFormat, value: number, startValue: number, type: choice('decimal', 'currency', 'percent'), currency: { type: 'string', minLength: 3, maxLength: 3 }, currencyDisplay: choice('symbol', 'narrowSymbol', 'code', 'name'), minimumFractionDigits: count(20), maximumFractionDigits: count(20), withoutGrouping: boolean, duration: count(10000) },
    required: ['value'],
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: numberFormatProblems,
    useWhen: 'Show one headline number that counts to its new value; motion stops under reduced motion.',
    examples: [example('revenue', 'number-ticker', { value: 1250000, type: 'currency', currency: 'EUR' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-number-ticker.js'),
    documentation: documentation('lr-number-ticker'),
  },
  funnel: {
    tag: 'lr-funnel',
    properties: { label, format: numberFormat, stages: { ...array(funnelStage, 12), minItems: 1 } as LyraGenSchema, comparison: array(funnelStage, 12), comparisonLabel: string(256), withoutDropoff: boolean, sharePrecision: count(3) },
    required: ['label', 'stages'],
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: numberFormatProblems,
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '10rem',
    useWhen: 'Show how a count narrows across up to 12 ordered stages, optionally against a comparison period.',
    examples: [example('signup', 'funnel', { label: 'Sign-up funnel', stages: [{ label: 'Visited', value: 1000 }, { label: 'Started', value: 420 }, { label: 'Completed', value: 180 }] })],
    load: () => import('@aceshooting/lyra-ui/components/lr-funnel.js'),
    documentation: documentation('lr-funnel'),
  },
  'poll-status': {
    tag: 'lr-poll-status',
    properties: { active: boolean, paused: boolean, nextInMs: count(86_400_000) },
    initialProperties: ['paused'],
    useWhen: 'Show whether a panel is refreshing automatically and when its next refresh is due.',
    examples: [example('freshness', 'poll-status', { active: true, nextInMs: 30000 })],
    load: () => import('@aceshooting/lyra-ui/components/lr-poll-status.js'),
    documentation: documentation('lr-poll-status'),
  },
}))();

const nullableNumber: LyraGenSchema = { anyOf: [number, { type: 'null' }] };
const identity = string(128);
const series = object({ label, data: array(nullableNumber, 200), fill: boolean, axis: choice('y', 'y2'), stack: string(64), variant }, ['label', 'data']);
const loadChart = () => import('@aceshooting/lyra-ui/components/lr-chart.js');
const panelSpan: LyraGenSchema = { anyOf: [count(2, 1), choice('full')] };

export const metricRowRole: LyraGenComponent = {
  tag: 'div',
  properties: {},
  children: ['stat'],
  useWhen: 'Place equally sized KPI cards across a responsive metric strip.',
  examples: [{ id: 'metrics', type: 'metric-row', children: [
    example('requests', 'stat', { label: 'Requests', value: 1204 }),
    example('errors', 'stat', { label: 'Error rate', value: 0.012, format: { style: 'percent', maximumFractionDigits: 1 } }),
  ] }],
};

export const boardRole: LyraGenComponent = {
  tag: 'div',
  properties: {},
  children: ['metric-row', 'panel'],
  optionalChildren: ['metric-row'],
  useWhen: 'Arrange a full-width metric strip and titled panels in a responsive dashboard grid of 3 columns on desktop (2 on medium, 1 on narrow). A panel takes 1 column; span 2 takes 2 for a wide visual or table; span full takes a whole row, as does metric-row. Plan rows that add up to 3 columns (1+1+1, 2+1, full) so no cell stays empty.',
  examples: [{ id: 'board', type: 'board', children: [
    { id: 'incidents', type: 'panel', props: { label: 'Recent incidents', span: 2 } },
  ] }],
};

/** Host-owned controls of the `panel` role; generated content can never set or remove them. */
export interface LyraGenDashboardPanelOptions {
  /** Show the maximize toggle that opens the card fullscreen and restores it. Defaults to `true`. */
  readonly expandable?: boolean;
  /** Show the collapse toggle that folds the card to its title bar. Defaults to `false`. */
  readonly collapsible?: boolean;
}

/** The titled dashboard card. Its maximize and collapse controls are host policy, assigned by the trusted adapter. */
export function dashboardPanelRole(options: LyraGenDashboardPanelOptions = {}): LyraGenComponent {
  const controls = Object.freeze({ expandable: options.expandable ?? true, collapsible: options.collapsible ?? false });
  return {
    tag: 'lr-widget',
    properties: { label, sublabel: string(256), span: panelSpan },
    required: ['label'],
    accessibleName: { required: true, properties: ['label'] },
    children: true,
    hostProperties: ['expandable', 'collapsible'],
    prepareProperties: literalAdapter(props => ({ ...props, ...controls })),
    useWhen: 'Frame one dashboard visual or a small group of them as a titled card, with an optional sublabel such as the period or data source; the host decides whether readers can maximize or collapse it.',
    examples: [{ id: 'revenue-panel', type: 'panel', props: { label: 'Revenue' }, children: [{ id: 'revenue-text', type: 'text', text: 'Revenue grew 4% over the previous period.' }] }],
    load: () => import('@aceshooting/lyra-ui/components/lr-widget.js'),
    documentation: documentation('lr-widget'),
  };
}

/** Tabs, details and series-chart roles shared by the lean live dashboard and full dashboard catalogs. */
export const liveDashboardTierTwo: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ ((): Readonly<Record<string, LyraGenComponent>> => ({
  tabs: {
    tag: 'lr-tab-group',
    properties: { label, placement: choice('top', 'bottom', 'start', 'end'), activation: choice('auto', 'manual') },
    required: ['label'],
    accessibleName: { required: true, properties: ['label'] },
    children: ['tab', 'tab-panel'],
    slots: ['', 'nav'],
    useWhen: 'Split related dashboard sections into named tabs; each tab (slot "nav") names the panel it shows.',
    examples: [{ id: 'sections', type: 'tabs', props: { label: 'Report sections' }, children: [
      { id: 'overview-tab', type: 'tab', slot: 'nav', props: { panel: 'overview' }, text: 'Overview' },
      { id: 'overview-panel', type: 'tab-panel', props: { name: 'overview' }, children: [{ id: 'overview-text', type: 'text', text: 'All systems nominal.' }] },
    ] }],
    load: () => import('@aceshooting/lyra-ui/components/lr-tab-group.js'),
    documentation: documentation('lr-tab-group'),
  },
  tab: {
    tag: 'lr-tab',
    properties: { panel: identity, disabled: boolean },
    required: ['panel'],
    text: true,
    accessibleName: { required: true, text: true },
    useWhen: 'Name one tab inside tabs; place it in slot "nav" and point panel at a tab-panel name.',
    examples: [{ id: 'usage-tab', type: 'tab', props: { panel: 'usage' }, text: 'Usage' }],
    load: () => import('@aceshooting/lyra-ui/components/lr-tab.js'),
    documentation: documentation('lr-tab'),
  },
  'tab-panel': {
    tag: 'lr-tab-panel',
    properties: { name: identity },
    required: ['name'],
    children: true,
    useWhen: 'Hold the content of one tab inside tabs; name matches its tab panel.',
    examples: [{ id: 'usage-panel', type: 'tab-panel', props: { name: 'usage' } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-tab-panel.js'),
    documentation: documentation('lr-tab-panel'),
  },
  details: {
    tag: 'lr-details',
    properties: { summary: label, open: boolean },
    initialProperties: ['open'],
    required: ['summary'],
    accessibleName: { required: true, properties: ['summary'] },
    children: true,
    useWhen: 'Keep secondary detail collapsible under a short summary.',
    examples: [{ id: 'method', type: 'details', props: { summary: 'How this is calculated' }, children: [{ id: 'method-text', type: 'text', text: 'Averages over the last 30 days.' }] }],
    load: () => import('@aceshooting/lyra-ui/components/lr-details.js'),
    documentation: documentation('lr-details'),
  },
  'series-chart': {
    tag: 'lr-chart',
    seriesKey: { property: 'withoutLegend', keep: false, collection: 'datasets' },
    properties: { label, format: numberFormat, description: string(1024), type: { ...choice('line', 'bar', 'pie', 'doughnut', 'radar', 'polarArea'), default: 'bar' }, labels: array(string(256), 200), datasets: { ...array(series, 8), minItems: 1 } as LyraGenSchema, stacked: boolean, area: boolean, indexAxis: choice('x', 'y'), scaleType: choice('linear', 'logarithmic'), xLabel: string(256), yLabel: string(256), y2Label: string(256), min: number, max: number, withDataTable: boolean, dataTableToggle: boolean, withoutLegend: boolean, legendDisplay: choice('auto', 'label', 'value', 'percentage', 'value-percentage'), grid: choice('x', 'y', 'both', 'none'), valueAxisGutter: { anyOf: [count(1024), choice('auto')] }, maxLabels: { anyOf: [count(200, 1), choice('auto')] } },
    required: ['label', 'labels', 'datasets'],
    hostProperties: ['config', 'valueFormatter'],
    prepareProperties: formattedSeriesChartProperties,
    validateProperties: numberFormatProblems,
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Show up to 8 series over at most 200 categories when chart needs more: area, stacked, horizontal, pie, radar or a second axis. Several datasets always keep their legend. A dataset variant colours a line, bar or radar series with a theme colour so one entity keeps one colour across charts; valueAxisGutter (value-axis width in pixels) and maxLabels (category labels shown) take a number or auto.',
    examples: [{ id: 'traffic', type: 'series-chart', props: { label: 'Traffic by channel', type: 'bar', stacked: true, labels: ['Mon', 'Tue'], datasets: [{ label: 'Search', data: [40, 52] }, { label: 'Direct', data: [22, 18] }] } }],
    load: loadChart,
    documentation: documentation('lr-chart'),
  },
}))();

/** Canonical grid fields keep generated rows closed, like the reviewed table role. */
const gridFields = Object.freeze(Array.from({ length: 16 }, (_, index) => `c${index}`));
const gridRow = object(Object.fromEntries(gridFields.map(key => [key, scalar])));
const gridColumn = object({ field: choice(...gridFields), label, sortable: boolean, align: choice('start', 'center', 'end'), format: columnFormat, width: count(960, 48), minWidth: count(960, 48) }, ['field', 'label']);
/** Row selection by a unique key column; `selectedKeys` holds the picked rows' key values. */
const gridSelection = { rowKey: choice(...gridFields), selectable: choice('none', 'single', 'multiple'), selectedKeys: selectionKeys } as const;
/** Epoch milliseconds (through the year 2255) fit the time-range axis; the shared default bound (1e12) stops in 2001. */
const epochOrNumber: LyraGenSchema = { type: 'number', minimum: -9e12, maximum: 9e12 };
/** Label the handles of an epoch-millisecond range as UTC dates or date-times. */
const rangeFormat = object({ kind: choice('date', 'datetime'), timeZone: choice('UTC') }, ['kind', 'timeZone']);
function timeRangeProblems(props: Readonly<Record<string, JsonValue>>): readonly LyraGenPropertyProblem[] {
  const format = props['format'];
  if (format !== undefined && format !== null && typeof format === 'object' && !Array.isArray(format) && 'kind' in format) return [];
  return numberFormatProblems(props);
}
function timeRangeProperties(props: Readonly<Record<string, JsonValue>>, context?: { readonly locale: string }): Readonly<Record<string, unknown>> {
  const { format, ...rest } = props;
  if (format === undefined) return rest;
  const kind = (format as { readonly kind?: unknown }).kind;
  // A number format (with style) shares the numeric adapters; a date format (with kind) labels epoch milliseconds.
  if (kind === undefined) return numberFormatProperties(props, context);
  const formatter = new Intl.DateTimeFormat(formattingLocale(context?.locale), kind === 'datetime' ? { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' } : { dateStyle: 'medium', timeZone: 'UTC' });
  return { ...rest, valueFormatter: (value: number): string => Number.isFinite(value) && Math.abs(value) <= 8.64e15 ? formatter.format(value) : '' };
}
const filterOption = object({ value: string(256), label }, ['value', 'label']);
const selectFilter = object({ filterId: identity, label, type: choice('select'), options: { ...array(filterOption, 50), minItems: 1 } as LyraGenSchema, clearable: boolean }, ['filterId', 'label', 'type', 'options']);
const filterValue: LyraGenSchema = { type: 'object', properties: {}, additionalProperties: string(256), maxProperties: 12, propertyNames: { maxLength: 128 } };

/** Data and driving controls: static plain data only; no server mode, callbacks or row hooks. */
export const liveDashboardTierThree: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ ((): Readonly<Record<string, LyraGenComponent>> => ({
  heatmap: {
    tag: 'lr-heatmap',
    properties: {
      label,
      format: numberFormat,
      description: string(1024),
      valueLabel: string(256),
      data: object({ kind: choice('matrix'), rowLabels: array(string(256), 50), colLabels: array(string(256), 50), values: array(array(number, 50), 50) }, ['kind', 'rowLabels', 'colLabels', 'values']),
      rowLabelWidth: { anyOf: [choice('auto'), { type: 'number', minimum: 0, maximum: 512 }] },
      fitToWidth: boolean,
      minCellSize: { type: 'number', minimum: 4, maximum: 128 },
      maxCellSize: { type: 'number', minimum: 4, maximum: 128 },
      cellRadius: { type: 'number', minimum: 0, maximum: 12 },
      colLabelInterval: count(12, 1),
      scale: choice('linear', 'sqrt'),
      legendPlacement: choice('top', 'bottom'),
      withoutLegend: boolean,
      accessibleCells: boolean,
      selectedCell,
    },
    required: ['label', 'data'],
    bindings: { selectedCell: cellSelection },
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: numberFormatProblems,
    accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] },
    minimumBlockSize: '14rem',
    useWhen: 'Show a value over two categorical axes (at most 50 by 50), such as load by weekday and hour.',
    examples: [{ id: 'load', type: 'heatmap', props: { label: 'Load by day and shift', data: { kind: 'matrix', rowLabels: ['Mon', 'Tue'], colLabels: ['Day', 'Night'], values: [[12, 4], [15, 6]] } } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-heatmap.js'),
    documentation: documentation('lr-heatmap'),
  },
  'data-grid': {
    tag: 'lr-data-grid',
    prepareProperties: dataGridProperties,
    validateProperties: tableProblems,
    hostProperties: ['sort'],
    initialProperties: ['sort', 'pageSize'],
    properties: { label, columns: { ...array(gridColumn, 16), minItems: 1 } as LyraGenSchema, data: array(gridRow, 500), sortKey: choice(...gridFields), sortDir: choice('asc', 'desc'), paginate: boolean, pageSize: count(100, 1), searchTerm: string(256), loading: boolean, error: boolean, errorHeading: label, errorDescription: string(512), ...gridSelection },
    required: ['label', 'columns', 'data'],
    hostState: ['loading', 'error', 'errorHeading', 'errorDescription'],
    bindings: { selectedKeys: { event: 'lr-row-select', property: 'selectedKeys', kind: 'selection' } },
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '16rem',
    useWhen: 'Show up to 500 rows of up to 16 columns the user may sort, search or page; prefer table for short lists. Keep numbers raw and give a column a format (as in table) to display currency, percent or unit values in the reader\'s locale; such columns sort by the number. width and minWidth are column widths in CSS pixels (48 to 960). sortKey (a column field) and sortDir set the initial sort the reader may change.',
    examples: [
      { id: 'hosts', type: 'data-grid', props: { label: 'Hosts', columns: [{ field: 'c0', label: 'Host', sortable: true }, { field: 'c1', label: 'CPU %', sortable: true, align: 'end' }], data: [{ c0: 'web-1', c1: 63 }, { c0: 'web-2', c1: 41 }], paginate: true, pageSize: 20 } },
      { id: 'orders', type: 'data-grid', props: { label: 'Orders', columns: [{ field: 'c0', label: 'Customer', width: 240 }, { field: 'c1', label: 'Total', sortable: true, format: { kind: 'number', style: 'currency', currency: 'EUR', currencyKey: 'c2' } }, { field: 'c3', label: 'Margin', sortable: true, format: { kind: 'number', style: 'percent', maximumFractionDigits: 1 } }], data: [{ c0: 'Acme', c1: 1250, c2: 'USD', c3: 0.183 }, { c0: 'Globex', c1: 980.5, c3: 0.241 }] } },
    ],
    load: () => import('@aceshooting/lyra-ui/components/lr-data-grid.js'),
    documentation: documentation('lr-data-grid'),
  },
  'time-range': {
    tag: 'lr-time-range',
    properties: { min: epochOrNumber, max: epochOrNumber, start: epochOrNumber, end: epochOrNumber, step: number, startLabel: label, endLabel: label, format: { anyOf: [rangeFormat, numberFormat] } as LyraGenSchema },
    required: ['startLabel', 'endLabel'],
    accessibleName: { required: true, properties: ['startLabel'] },
    bindings: { start: { event: 'lr-input', property: 'start' }, end: { event: 'lr-input', property: 'end' } },
    interactive: true,
    hostProperties: ['valueFormatter'],
    prepareProperties: timeRangeProperties,
    validateProperties: timeRangeProblems,
    fieldPurpose: 'general',
    useWhen: 'Let the user choose a numeric range (such as hours or days on a shared axis) that other panels read through reads; for dates use epoch milliseconds with format {kind:date|datetime,timeZone:UTC}.',
    examples: [{ id: 'window', type: 'time-range', props: { min: 0, max: 24, start: 8, end: 18, step: 1, startLabel: 'From hour', endLabel: 'To hour' } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-time-range.js'),
    documentation: documentation('lr-time-range'),
  },
  'filter-bar': {
    tag: 'lr-filter-bar',
    properties: { label, filters: { ...array(selectFilter, 12), minItems: 1 } as LyraGenSchema, value: filterValue },
    required: ['label', 'filters'],
    accessibleName: { required: true, properties: ['label'] },
    bindings: { value: { event: 'lr-input', property: 'value' } },
    interactive: true,
    fieldPurpose: 'general',
    useWhen: 'Offer up to 12 labelled select filters whose chosen values other panels read through reads.',
    examples: [{ id: 'filters', type: 'filter-bar', props: { label: 'Dashboard filters', filters: [{ filterId: 'region', label: 'Region', type: 'select', options: [{ value: 'eu', label: 'Europe' }, { value: 'us', label: 'Americas' }] }] } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-filter-bar.js'),
    documentation: documentation('lr-filter-bar'),
  },
}))();

const digits = count(20);
const currency = { type: 'string', minLength: 3, maxLength: 3 } as const;
const isoDate = string(64);

/** Formatting and status roles included in `liveDashboardRoles`, kept independent of rich/statistical answer roles. */
export const liveDashboardAnswerRoles: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ ((): Readonly<Record<string, LyraGenComponent>> => ({
  'format-number': {
    tag: 'lr-format-number',
    properties: { value: number, type: choice('decimal', 'currency', 'percent'), currency, currencyDisplay: choice('symbol', 'narrowSymbol', 'code', 'name'), notation: choice('standard', 'compact', 'scientific', 'engineering'), minimumFractionDigits: digits, maximumFractionDigits: digits, noGrouping: boolean },
    required: ['value'],
    useWhen: 'Show one raw number formatted for the reader locale (decimal, percent of 0-1, currency, compact).',
    examples: [example('arr', 'format-number', { value: 1250000, type: 'currency', currency: 'USD', notation: 'compact' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-format-number.js'),
    documentation: documentation('lr-format-number'),
  },
  'relative-time': {
    tag: 'lr-relative-time',
    properties: { date: isoDate, format: choice('long', 'short', 'narrow'), numeric: choice('always', 'auto'), unit: choice('second', 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year', 'auto'), sync: boolean },
    required: ['date'],
    useWhen: 'Show how long ago or until an ISO 8601 instant, such as a last update time.',
    examples: [example('updated', 'relative-time', { date: '2026-11-24T08:00:00Z', sync: true })],
    load: () => import('@aceshooting/lyra-ui/components/lr-relative-time.js'),
    documentation: documentation('lr-relative-time'),
  },
  callout: {
    tag: 'lr-callout',
    properties: { heading: label, variant, appearance, size, inline: boolean },
    text: true,
    accessibleName: { required: true, properties: ['heading'], text: true },
    useWhen: 'Highlight one note, tip or caveat inside an answer; use alert for a status that needs attention.',
    examples: [example('note', 'callout', { heading: 'Estimate', variant: 'neutral' }, { text: 'Figures exclude refunds issued this week.' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-callout.js'),
    documentation: documentation('lr-callout'),
  },
  tag: {
    tag: 'lr-tag',
    properties: { variant: choice('neutral', 'brand', 'success', 'warning', 'danger'), appearance, size, pill: boolean },
    text: true,
    accessibleName: { required: true, text: true },
    useWhen: 'Label an item with a short category or keyword.',
    examples: [example('env', 'tag', { variant: 'brand' }, { text: 'Production' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-tag.js'),
    documentation: documentation('lr-tag'),
  },
}))();

/** `lr-stat` breakdown members a dashboard stat may also set. */
const statRow = object({ label, value: string(256), exactValue: string(256) }, ['label', 'value']);

/**
 * The base `lr-stat` role extended for dashboards: a `sub` line, an `exactValue` title, up to 12
 * breakdown `rows`, and an optional `sparkline` child in slot `spark`.
 */
export function dashboardStat(stat: LyraGenComponent): LyraGenComponent {
  // Here `exactValue` is generated, so it leaves the base role's host-only list; the number adapter
  // still fills it from a numeric value unless the node sets its own.
  const hostProperties = stat.hostProperties?.filter(name => name !== 'exactValue');
  const { hostProperties: _baseHost, ...base } = stat;
  return {
    ...base,
    ...(hostProperties?.length ? { hostProperties } : {}),
    properties: { ...stat.properties, sub: string(512), exactValue: string(256), rows: array(statRow, 12) },
    children: ['sparkline'],
    optionalChildren: ['sparkline'],
    slots: [...new Set([...(stat.slots ?? []), 'spark'])],
    useWhen: `${stat.useWhen ?? 'Highlight one named metric.'} A sparkline child in slot spark shows its trend.`,
  };
}
