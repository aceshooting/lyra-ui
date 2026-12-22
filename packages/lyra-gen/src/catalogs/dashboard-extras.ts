import { literalAdapter } from '../literal-adapter.js';
import type { LyraGenComponent, LyraGenNode, LyraGenSchema } from '../types.js';
import { array, boolean, choice, count, documentation, label, number, object, size, string } from './shared.js';

/**
 * Dashboard roles for reporting periods, key facts, durations and a lighter histogram. Every role
 * renders from plain bounded JSON; dates stay ISO strings and the components format them with the
 * host locale.
 */
const example = (id: string, type: string, props: Record<string, unknown>): LyraGenNode => ({ id, type, props } as LyraGenNode);
const isoDay: LyraGenSchema = { type: 'string', minLength: 10, maxLength: 10 };
const periodEnd: LyraGenSchema = { anyOf: [isoDay, { type: 'null' }] };
const granularity = choice('all', 'year', 'month', 'week', 'day', 'custom');
/** The resolved period an `lr-period-picker` reports: inclusive ISO days, `null` for an open end. */
const period: LyraGenSchema = { anyOf: [object({ granularity, start: periodEnd, end: periodEnd }, ['granularity', 'start', 'end']), { type: 'null' }] };
/** The period texts `useWhen` lists. */
const periodText = /^(?:all|year:\d{4}|month:\d{4}-\d{2}|(?:week|day):\d{4}-\d{2}-\d{2}|custom:\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2})$/u;
/**
 * `value` and `period` are two forms of one period, and the element shows the one it was given last. A
 * bound form that state does not hold yet is empty, so it follows the other form instead of clearing it.
 */
const periodProperties = literalAdapter(props => {
  const { value: text, period: days } = props;
  if (days === null && typeof text === 'string' && periodText.test(text)) {
    const [kind, first, last = null] = text.split(/[:/]/u);
    return { ...props, period: { granularity: kind!, start: first ? `${first}-01-01`.slice(0, 10) : null, end: last } };
  }
  if (text === '' && days) {
    const { granularity: kind, start, end } = days as Readonly<Record<string, string | null>>;
    const value = kind === 'all' ? kind : `${kind}:${start?.slice(0, kind === 'year' ? 4 : kind === 'month' ? 7 : 10)}${kind === 'custom' ? `/${end}` : ''}`;
    if (periodText.test(value)) return { ...props, value };
  }
  return props;
});
const durationUnit = choice('day', 'hour', 'minute', 'second');
/** Histogram zone colours are theme tokens; raw colours are never generated. */
const zoneColors: readonly string[] = Object.freeze(['brand', 'success', 'warning', 'danger', 'neutral'].map(tone => `var(--lr-color-${tone})`));
/** Up to 12 zones colouring bars by their lower edge, and explicit increasing bin edges. */
export const histogramShape: Readonly<Record<string, LyraGenSchema>> = Object.freeze({
  zones: array(object({ from: number, color: choice(...zoneColors) }, ['from', 'color']), 12),
  binEdges: { ...array(number, 101), minItems: 2 } as LyraGenSchema,
});

export const dashboardExtraRoles: Readonly<Record<string, LyraGenComponent>> = Object.freeze({
  'period-picker': {
    tag: 'lr-period-picker',
    properties: {
      ariaLabel: label,
      value: string(64),
      period,
      granularities: string(64),
      min: isoDay,
      max: isoDay,
      toDate: boolean,
      firstDayOfWeek: choice('auto', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'),
      withWeekNumbers: boolean,
      withoutSteps: boolean,
    },
    required: ['ariaLabel'],
    accessibleName: { required: true, properties: ['ariaLabel'] },
    bindings: { value: { event: 'lr-change', property: 'value' }, period: { event: 'lr-change', property: 'period' } },
    prepareProperties: periodProperties,
    interactive: true,
    fieldPurpose: 'general',
    useWhen: 'Let the reader step or pick a reporting period. value is all, year:YYYY, month:YYYY-MM, week:YYYY-MM-DD, day:YYYY-MM-DD or custom:YYYY-MM-DD/YYYY-MM-DD; bind period for its {granularity,start,end} ISO days.',
    examples: [example('period', 'period-picker', { ariaLabel: 'Reporting period', value: 'month:2026-11', granularities: 'year month week' })],
    load: () => import('@aceshooting/lyra-ui/components/lr-period-picker.js'),
    documentation: documentation('lr-period-picker'),
  },
  'description-list': {
    tag: 'lr-description-list',
    properties: {
      items: { ...array(object({ label, value: { anyOf: [string(512), number] }, align: choice('start', 'end') }, ['label', 'value']), 50), minItems: 1 } as LyraGenSchema,
      columns: choice('auto', '1', '2'),
      size,
    },
    required: ['items'],
    useWhen: 'List up to 50 key facts as label and value pairs, such as a record summary or the data sources of a panel; numbers format in the reader locale.',
    examples: [example('facts', 'description-list', { items: [{ label: 'Owner', value: 'Platform team' }, { label: 'Hosts', value: 42 }, { label: 'Source', value: 'Billing export' }] })],
    load: () => import('@aceshooting/lyra-ui/components/lr-description-list.js'),
    documentation: documentation('lr-description-list'),
  },
  'format-duration': {
    tag: 'lr-format-duration',
    properties: { value: { type: 'number', minimum: 0, maximum: 1e12 }, display: choice('short', 'long', 'narrow'), largestUnit: durationUnit, smallestUnit: durationUnit, maxUnits: count(4, 1) },
    required: ['value'],
    useWhen: 'Show an elapsed time given in seconds as localized days, hours, minutes and seconds.',
    examples: [example('uptime', 'format-duration', { value: 93784, display: 'long', maxUnits: 2 })],
    load: () => import('@aceshooting/lyra-ui/components/lr-format-duration.js'),
    documentation: documentation('lr-format-duration'),
  },
  'histogram-core': {
    tag: 'lr-histogram-core',
    properties: { label, description: string(1024), xLabel: string(256), yLabel: string(256), withDataTable: boolean, dataTableToggle: boolean, values: { ...array(number, 2000), minItems: 1 } as LyraGenSchema, bins: count(100, 1), seriesLabel: string(256), roundedBars: boolean, ...histogramShape },
    required: ['label', 'values'],
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Like histogram but lighter (no chart engine): bin at most 2000 raw values; zones colour bars from a lower edge.',
    examples: [example('latency-bins', 'histogram-core', { label: 'Response times (ms)', values: [80, 95, 120, 130, 180, 240, 410], bins: 5, zones: [{ from: 0, color: 'var(--lr-color-success)' }, { from: 200, color: 'var(--lr-color-danger)' }] })],
    load: () => import('@aceshooting/lyra-ui/components/lr-histogram-core.js'),
    documentation: documentation('lr-histogram-core'),
  },
} satisfies Record<string, LyraGenComponent>);
