import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, initialCatalog } from '../catalog.js';
import { buildCatalogPrompt, exportCatalogJsonSchema } from '../prompts.js';
import { validateView } from '../runtime.js';
import { expandKpiRow } from './blocks.js';
import { formatTableValue } from './formatting.js';
import { exactNumberText, formattingLocale, numberFormatProblem, numberFormatter } from './number-format.js';
import type { JsonObject, LyraGenCatalog, LyraGenNode } from '../types.js';

const view = (catalog: LyraGenCatalog, root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'format-test', revision: 0, root });
const dashboard = dashboardCatalog();
const euro: JsonObject = { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 };
const nbsp = (text: string): string => text.replace(/[  ]/gu, ' ');

/** Role -> the host-owned element property its `format` becomes, with the sample numeric used to probe it. */
const targets: Readonly<Record<string, string>> = {
  'series-chart': 'valueFormatter', chart: 'formatter', sankey: 'valueFormatter', chord: 'valueFormatter', funnel: 'valueFormatter', 'tile-map': 'valueFormatter',
  heatmap: 'valueFormatter', 'radial-bar': 'valueFormatter', 'category-bar': 'valueFormatter', 'budget-meter': 'valueFormatter', 'time-range': 'valueFormatter',
  'donut-chart': 'valueFormatter', 'radial-chart': 'valueFormatter', 'radar-chart': 'valueFormatter', 'horizontal-bar': 'valueFormatter', 'number-ticker': 'valueFormatter',
  'bar-list': 'valueFormatter', treemap: 'valueFormatter', slider: 'valueFormatter',
};

test('every numeric role takes the one shared format and maps it to its element formatter in the view locale', () => {
  const catalog = dashboard;
  const roles = { ...catalog.components };
  for (const [role, property] of Object.entries(targets)) {
    const definition = roles[role]!;
    const sample = definition.examples?.[0] ?? initialCatalog.components[role]!.examples![0]!;
    const props = { ...sample.props, format: euro };
    assert.equal(validateView(view(catalog, { ...sample, props } as LyraGenNode), catalog).ok, true, role);
    // Every numeric role rejects contradictory format fields at validation and preparation.
    assert.equal(validateView(view(catalog, { ...sample, props: { ...sample.props, format: { style: 'currency' } } } as LyraGenNode), catalog).ok, false, `${role}: contradictions fail at validation`);
    assert.throws(() => definition.prepareProperties!({ ...sample.props, format: { style: 'currency' } } as never), TypeError, role);
    for (const locale of ['en-US', 'de-DE']) {
      const prepared = definition.prepareProperties!(props as never, { locale });
      assert.equal(Object.hasOwn(prepared, 'format'), false, role);
      const formatter = prepared[property] as (input: never) => string;
      const expected = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(1234.5);
      assert.equal(nbsp(property === 'formatter' ? formatter({ value: 1234.5, surface: 'tick' } as never) : formatter(1234.5 as never)), nbsp(expected), `${role} ${locale}`);
      assert.ok(definition.hostProperties?.includes(property), role);
    }
    // Without a format nothing is added.
    assert.equal(Object.hasOwn(definition.prepareProperties!(sample.props as never), property), false, role);
  }
  const lite = roles['chart']!.prepareProperties!({ label: 'x', format: euro } as never, { locale: 'en-US' })['formatter'] as (input: unknown) => string | undefined;
  assert.equal(lite({ value: 5, surface: 'legend' }), undefined, 'the legend total stays the element default');
});

test('a gauge shows its formatted value as valueText unless the node supplies its own text', () => {
  const gauge = dashboard.components['gauge']!;
  assert.equal(validateView(view(dashboard, { id: 'g', type: 'gauge', props: { label: 'CPU', value: 0.72, min: 0, max: 1, format: { style: 'percent' } } }), dashboard).ok, true);
  assert.equal(validateView(view(dashboard, { id: 'g', type: 'gauge', props: { label: 'CPU', value: 0.72, format: { style: 'currency' } } }), dashboard).ok, false);
  assert.equal(gauge.prepareProperties!({ label: 'CPU', value: 0.72, format: { style: 'percent' } }, { locale: 'en-US' })['valueText'], '72%');
  assert.equal(gauge.prepareProperties!({ label: 'CPU', value: 0.72, valueText: 'high', format: { style: 'percent' } }, { locale: 'en-US' })['valueText'], 'high');
  assert.deepEqual(gauge.prepareProperties!({ label: 'CPU', value: 3 }, { locale: 'en-US' }), { label: 'CPU', value: 3 });
});

test('stat and kpi-row take numbers plus the shared format and keep accepting stored strings', () => {
  const stat = initialCatalog.components['stat']!;
  const checked = (props: Record<string, unknown>) => validateView(view(initialCatalog, { id: 's', type: 'stat', props: { label: 'Revenue', ...props } } as LyraGenNode), initialCatalog).ok;
  assert.equal(checked({ value: '1,204' }), true, 'stored strings validate');
  assert.equal(checked({ value: 1204000.5, format: { style: 'currency', currency: 'USD', notation: 'compact' } }), true);
  assert.equal(checked({ value: 1, format: { style: 'currency' } }), false, 'stat rejects contradictory format at validation');
  assert.equal(checked({ value: 1, format: { style: 'bogus' } }), false);
  assert.deepEqual(stat.prepareProperties!({ label: 'A', value: '1.2M' }, { locale: 'de-DE' }), { label: 'A', value: '1.2M' });
  for (const [locale, plain] of [['en-US', '1,204,000.5'], ['de-DE', '1.204.000,5']] as const) {
    assert.deepEqual(stat.prepareProperties!({ label: 'A', value: 1204000.5 }, { locale }), { label: 'A', value: plain });
  }
  assert.equal(stat.prepareProperties!({ label: 'A', value: 0.1 + 0.2 }, { locale: 'en-US' })['value'], '0.3');
  const compact = stat.prepareProperties!({ label: 'A', value: 1204000.5, format: { style: 'decimal', notation: 'compact', maximumFractionDigits: 1 } }, { locale: 'en-US' });
  assert.equal(compact['value'], '1.2M');
  assert.equal(compact['exactValue'], '1,204,000.5', 'a compact display carries its full-precision value');
  const money = stat.prepareProperties!({ label: 'A', value: 1234.5, format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 } }, { locale: 'de-DE' });
  assert.equal(nbsp(money['value'] as string), '1.235 €');
  assert.equal(nbsp(money['exactValue'] as string), '1.234,50 €');
  assert.equal(Object.hasOwn(stat.prepareProperties!({ label: 'A', value: 12, format: { style: 'decimal' } }, { locale: 'en-US' }), 'exactValue'), false, 'no exact value when nothing is hidden');
  assert.ok(stat.hostProperties?.includes('exactValue'));
  const row = expandKpiRow({ id: 'k', type: 'kpi-row', props: { items: [{ label: 'Revenue', value: 1200000, format: { style: 'decimal', notation: 'compact' } }, { label: 'Old', value: '2.1%' }] } });
  assert.deepEqual(row.children?.map(child => child.props), [{ label: 'Revenue', value: 1200000, format: { style: 'decimal', notation: 'compact' } }, { label: 'Old', value: '2.1%' }]);
});

test('time and duration styles show fractional hours as a clock and as an elapsed span', () => {
  const clock = (locale: string, format: JsonObject, value: number): string => nbsp(numberFormatter({ style: 'time', ...format }, locale)(value));
  assert.match(clock('en-US', {}, 8.5), /^8:30\sAM$/u);
  assert.equal(clock('en-US', { hourCycle: 'h23' }, 8.5).replace(/^0/u, ''), '8:30');
  assert.match(clock('de-DE', {}, 8.5), /^0?8:30$/u);
  assert.match(clock('de-DE', { unit: 'minute' }, 510), /^0?8:30$/u);
  assert.match(clock('de-DE', {}, 25.25), /^0?1:15$/u, 'a clock wraps every day');
  assert.equal(clock('de-DE', {}, -0.5), '23:30');
  assert.match(clock('de-DE', { unit: 'second' }, 30_615), /^0?8:30:15$/u);
  assert.match(clock('de-DE', {}, 23.999), /^(0?0:00|24:00)$/u, 'rounding to the minute carries over midnight');
  assert.equal(numberFormatter({ style: 'time' }, 'en-US')(Number.NaN), 'NaN');
  const span = (locale: string, format: JsonObject, value: number): string => nbsp(numberFormatter({ style: 'duration', ...format }, locale)(value));
  for (const locale of ['en-US', 'de-DE', 'fr']) {
    const text = span(locale, {}, 2.5);
    assert.ok(/2/u.test(text) && /30/u.test(text) && !/2[.,]5/u.test(text), `${locale}: ${text}`);
  }
  assert.match(span('en-US', { unitDisplay: 'long' }, 1.25), /1 hour.*15 minutes/u);
  assert.match(span('en-US', { unit: 'minute' }, 90.5), /1.*30.*30/u);
  assert.match(span('en-US', { unit: 'day', unitDisplay: 'long' }, 1.5), /1 day.*12 hours/u);
  assert.match(span('en-US', {}, 0), /0/u);
  assert.match(span('en-US', {}, -1.5), /^[-−]\s?1.*30/u);
  assert.match(span('en-US', { unit: 'millisecond' }, 1500), /1.*500/u);
});

test('time and duration formats validate their own fields', () => {
  assert.equal(numberFormatProblem({ style: 'time', unit: 'minute', hourCycle: 'h12' }), undefined);
  assert.equal(numberFormatProblem({ style: 'duration', unit: 'day', unitDisplay: 'narrow' }), undefined);
  const bads: JsonObject[] = [{ style: 'time', unit: 'day' }, { style: 'time', unitDisplay: 'long' }, { style: 'duration', unit: 'week' }, { style: 'decimal', hourCycle: 'h23' }, { style: 'decimal', currencyDisplay: 'code' }, { style: 'currency', currency: 'EUR', unit: 'hour' }];
  for (const bad of bads) {
    assert.notEqual(numberFormatProblem(bad), undefined, JSON.stringify(bad));
  }
  assert.throws(() => numberFormatter({ style: 'time', unit: 'day' }, 'en'), TypeError);
  const slider = initialCatalog.components['slider']!;
  const node = (format: JsonObject): LyraGenNode => ({ id: 'hours', type: 'slider', props: { label: 'Opening', min: 0, max: 24, value: 8.5, step: 0.5, withValue: true, format } });
  assert.equal(validateView(view(initialCatalog, node({ style: 'time' })), initialCatalog).ok, true);
  assert.equal(validateView(view(initialCatalog, node({ style: 'duration', unit: 'minute', unitDisplay: 'long' })), initialCatalog).ok, true);
  assert.equal(validateView(view(initialCatalog, node({ style: 'sundial' })), initialCatalog).ok, false);
  assert.equal(nbsp((slider.prepareProperties!(node({ style: 'time' }).props!, { locale: 'de-DE' })['valueFormatter'] as (value: number) => string)(8.5)).replace(/^0/u, ''), '8:30');
});

test('the shared format is currencyDisplay-aware and keeps exact text to twelve places', () => {
  assert.equal(nbsp(numberFormatter({ style: 'currency', currency: 'EUR', currencyDisplay: 'code' }, 'en-US')(5)), 'EUR 5.00');
  assert.equal(exactNumberText(undefined, 0.1 + 0.2, 'en-US'), '0.3');
  assert.equal(exactNumberText({ style: 'percent' }, 0.18312, 'en-US'), '18.312%');
});

test('prompts spell the shared format once and the JSON schema accepts it on every role', () => {
  const prompt = buildCatalogPrompt(dashboard, { maxCharacters: 400_000 });
  assert.ok(prompt.split('"hourCycle"').length - 1 <= 3, 'the number format schema is not repeated per role');
  assert.ok(prompt.includes('{"$ref":"numberFormat"}'));
  const signature = buildCatalogPrompt(dashboard, { profile: 'signature', maxCharacters: 400_000 });
  assert.match(signature, /\nnumberFormat=\{/u);
  assert.ok(exportCatalogJsonSchema(dashboard));
});

test('clock and duration formats of huge finite inputs format instead of throwing', () => {
  assert.doesNotThrow(() => numberFormatter({ style: 'time' }, 'en-US')(1e305));
  assert.equal(numberFormatter({ style: 'time' }, 'en-US')(24 * 1e10 + 1).replace(/\s/gu, ' '), '1:00 AM');
  for (const unit of ['hour', 'second', 'day', 'millisecond']) {
    let text = '';
    assert.doesNotThrow(() => { text = numberFormatter({ style: 'duration', unit }, 'en-US')(1e305); }, unit);
    assert.ok(text.length > 0 && !/NaN|Infinity/u.test(text), `${unit}: ${text}`);
  }
});

test('formats a malformed or private-use locale as English instead of throwing', () => {
  for (const locale of ['x-acme', '', 'not a locale', 'und', 'und-Latn']) {
    assert.equal(formattingLocale(locale), 'en', locale);
    assert.equal(numberFormatter({ style: 'percent' }, locale)(0.5), '50%', locale);
    assert.equal(exactNumberText(undefined, 1234.5, locale), '1,234.5', locale);
    assert.equal(numberFormatter({ style: 'duration', unit: 'second' }, locale)(61_000).length > 0, true, locale);
  }
  assert.equal(formattingLocale('de-de'), 'de-DE');
  assert.equal(formattingLocale('fr_FR'), 'fr-FR');
  const noon = Date.UTC(2024, 2, 5, 12);
  const range = dashboard.components['time-range']!;
  const rangeText = (kind: string, locale: string): string => {
    const prepared = range.prepareProperties!({ startLabel: 'From', endLabel: 'To', format: { kind, timeZone: 'UTC' } }, { locale });
    return nbsp((prepared['valueFormatter'] as (value: number) => string)(noon));
  };
  const english = ['03/05/2024', '03/05/2024, 12:00:00', '1,234.5', 'Mar 5, 2024', 'Mar 5, 2024, 12:00 PM'];
  for (const [locale, expected] of [
    ['x-acme', english], ['und', english], ['und-Latn', english],
    ['fr_FR', ['05/03/2024', '05/03/2024 12:00:00', '1 234,5', '5 mars 2024', '5 mars 2024, 12:00']],
  ] as const) {
    assert.deepEqual([
      formatTableValue('2024-03-05', { kind: 'date', timeZone: 'UTC' }, locale),
      formatTableValue('2024-03-05T12:00:00Z', { kind: 'datetime', timeZone: 'UTC' }, locale),
      formatTableValue(1234.5, undefined, locale),
      rangeText('date', locale),
      rangeText('datetime', locale),
    ].map(nbsp), expected, locale);
  }
  const stat = initialCatalog.components['stat']!;
  assert.equal(stat.prepareProperties!({ label: 'A', value: 0.5, format: { style: 'percent' } }, { locale: 'x-acme' })['value'], '50%');
});

test('without a native duration format a negative dual keeps its sign', () => {
  const native = Object.getOwnPropertyDescriptor(Intl, 'DurationFormat');
  try {
    Object.defineProperty(Intl, 'DurationFormat', { value: undefined, configurable: true, writable: true });
    const format = numberFormatter({ style: 'duration', unit: 'hour', unitDisplay: 'long' }, 'ar');
    assert.notEqual(format(-2), format(2));
    assert.ok(format(-2).endsWith(format(2)));
  } finally { if (native) Object.defineProperty(Intl, 'DurationFormat', native); else delete (Intl as { DurationFormat?: unknown }).DurationFormat; }
});
