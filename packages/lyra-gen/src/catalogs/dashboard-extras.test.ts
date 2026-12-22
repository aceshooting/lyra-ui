import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog, liveDashboardCatalog } from '../catalog.js';
import { buildCatalogPrompt } from '../prompts.js';
import { validateView } from '../runtime.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode } from '../types.js';

const view = (catalog: LyraGenCatalog, root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'extras', revision: 0, root });
const overlay = dashboardCatalog();
const accepts = (root: LyraGenNode, catalog = overlay): void => { const result = validateView(view(catalog, root), catalog); assert.ok(result.ok, `${root.type}: ${JSON.stringify(result.diagnostics)}`); };
const rejects = (root: LyraGenNode, catalog = overlay): void => assert.equal(validateView(view(catalog, root), catalog).ok, false, JSON.stringify(root));
const node = (type: string, props: Record<string, JsonValue>, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id: 'n', type, props, ...extra });

test('period-picker binds its period string and resolved ISO bounds', () => {
  const picker = node('period-picker', { ariaLabel: 'Reporting period', value: 'month:2026-11', min: '2024-01-01', granularities: 'year month' }, { bindings: { value: '/period/value', period: '/period/range' } });
  accepts({ id: 'root', type: 'stack', children: [picker, { id: 'echo', type: 'text', text: 'Since', visible: { source: 'state', pointer: '/period/range/start', op: 'truthy' } }] });
  accepts(node('period-picker', { ariaLabel: 'Period', period: { granularity: 'custom', start: '2026-01-05', end: null } }));
  rejects(node('period-picker', { value: 'all' }));
  rejects(node('period-picker', { ariaLabel: 'Period', min: '2026' }));
  rejects(node('period-picker', { ariaLabel: 'Period', period: { granularity: 'quarter', start: null, end: null } }));
});

test('an empty period form follows the authored one, and anything else stays as it is', () => {
  const prepare = (props: Record<string, JsonValue>) => { const { value, period } = overlay.components['period-picker']!.prepareProperties!(props); return { value, period }; };
  const days = (granularity: string, start: string | null, end: string | null = null) => ({ granularity, start, end });
  for (const [value, period] of [
    ['all', days('all', null)], ['year:2026', days('year', '2026-01-01')], ['month:2026-11', days('month', '2026-11-01')], ['week:2026-11-23', days('week', '2026-11-23')],
    ['day:2026-11-30', days('day', '2026-11-30')], ['custom:2026-01-05/2026-03-01', days('custom', '2026-01-05', '2026-03-01')],
  ] as const) {
    assert.deepEqual(prepare({ value, period: null }), { value, period });
    assert.deepEqual(prepare({ value: '', period }), { value, period });
    assert.deepEqual(prepare({ value }), { value, period: undefined });
    assert.deepEqual(prepare({ period }), { value: undefined, period });
    assert.deepEqual(prepare({ value: 'year:2020', period }), { value: 'year:2020', period });
  }
  for (const value of ['', 'soon', 'month:', 'month:2026', 'quarter:2026-10-01', 'custom:2026-01-05', '2026-11']) assert.deepEqual(prepare({ value, period: null }), { value, period: null });
  for (const period of [days('month', null), days('custom', '2026-01-05'), days('custom', null, '2026-03-01')]) assert.deepEqual(prepare({ value: '', period }), { value: '', period });
});

test('description-list, format-duration and histogram-core stay bounded', () => {
  accepts(node('description-list', { items: [{ label: 'Owner', value: 'Platform' }, { label: 'Hosts', value: 42, align: 'end' }], columns: '1' }));
  rejects(node('description-list', { items: [] }));
  rejects(node('description-list', { items: [{ label: 'Swatch', value: 'x', swatch: 'red' }] }));
  accepts(node('format-duration', { value: 93784, display: 'long', largestUnit: 'hour', smallestUnit: 'minute', maxUnits: 2 }));
  rejects(node('format-duration', { value: -1 }));
  rejects(node('format-duration', { value: 1, maxUnits: 5 }));
  accepts(node('histogram-core', { label: 'Latency', values: [1, 2, 3], binEdges: [0, 2, 4], zones: [{ from: 2, color: 'var(--lr-color-danger)' }] }));
  rejects(node('histogram-core', { label: 'Latency', values: [1], zones: [{ from: 2, color: 'red' }] }));
  rejects(node('histogram-core', { label: 'Latency', values: [1], binEdges: [0] }));
});

test('existing roles expose the added element options behind bounded schemas', () => {
  accepts(node('stat', { label: 'Revenue', value: '1.2 M', sub: 'vs last month', exactValue: '1,204,331', rows: [{ label: 'EU', value: '0.7 M' }] }, { children: [{ id: 'trend', type: 'sparkline', slot: 'spark', props: { label: 'Revenue trend', values: [1, 2, 3] } }] }));
  rejects(node('stat', { label: 'Revenue', value: '1' }, { children: [{ id: 'trend', type: 'text', text: 'x' }] }));
  rejects(node('stat', { label: 'Revenue', value: '1', rows: Array.from({ length: 13 }, () => ({ label: 'a', value: 'b' })) }));
  accepts(node('scatter-chart', { label: 'Cost', colorScale: 'sequential', colorMin: 0, colorMax: 10, colorLabel: 'Load', datasets: [{ label: 'All', points: [{ x: 1, y: 2, colorValue: 4 }] }] }));
  rejects(node('scatter-chart', { label: 'Cost', colorScale: 'rainbow', datasets: [{ label: 'All', points: [] }] }));
  accepts(node('histogram', { label: 'Durations', values: [1, 5], zones: [{ from: 0, color: 'var(--lr-color-success)' }], binEdges: [0, 3, 6] }));
  accepts(node('gauge', { label: 'Load', value: 70, target: 80, targetKind: 'ceiling', showThresholds: true }));
  rejects(node('gauge', { label: 'Load', value: 70, targetKind: 'goal' }));
  accepts(node('panel', { label: 'Revenue', sublabel: 'Source: billing export' }));
  accepts(node('box-plot', { label: 'Latency', labels: ['EU'], datasets: [{ label: 'p', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }], dataTableToggle: true, withLegend: true }));
  // Epoch milliseconds (about 1.78e12 today) now fit the time-range axis and can label its handles as dates.
  accepts(node('time-range', { min: 1.7e12, max: 1.8e12, start: 1.75e12, end: 1.78e12, step: 86_400_000, startLabel: 'From', endLabel: 'To', format: { kind: 'date', timeZone: 'UTC' } }));
  rejects(node('time-range', { min: 0, max: 1e13, startLabel: 'From', endLabel: 'To' }));
  rejects(node('time-range', { startLabel: 'From', endLabel: 'To', format: { kind: 'date', timeZone: 'Europe/Paris' } }));
});

test('the time-range adapter formats epoch handles in UTC and the reviewed base stays unchanged', () => {
  const role = overlay.components['time-range']!;
  const prepared = role.prepareProperties!({ startLabel: 'From', endLabel: 'To', format: { kind: 'datetime', timeZone: 'UTC' } }, { locale: 'en-GB' });
  assert.equal(Object.hasOwn(prepared, 'format'), false);
  const format = prepared['valueFormatter'] as (value: number) => string;
  assert.match(format(Date.UTC(2026, 11, 4, 9, 30)), /4 Dec 2026.*09:30/u);
  assert.equal(format(Number.NaN), '');
  assert.equal(Object.hasOwn(role.prepareProperties!({ startLabel: 'From', endLabel: 'To' }), 'valueFormatter'), false);
  assert.equal(initialCatalog.components['stat']!.children, undefined);
  // A custom base stat with another element keeps its own definition.
  const custom = createCatalog({ id: 'host', version: '1', components: { stat: { tag: 'host-stat', properties: { label: { type: 'string' } } } } });
  assert.equal(dashboardCatalog(custom).components['stat'], custom.components['stat']);
});

test('the new roles stay out of the live preset and the prompts stay within budget', () => {
  for (const role of ['period-picker', 'description-list', 'format-duration', 'histogram-core']) {
    assert.ok(Object.hasOwn(overlay.components, role), role);
    assert.equal(Object.hasOwn(liveDashboardCatalog.components, role), false, role);
  }
  assert.ok(buildCatalogPrompt(liveDashboardCatalog).length < 60000);
  const signature = buildCatalogPrompt(overlay, { profile: 'signature', maxCharacters: 1e6 });
  assert.match(signature, /period-picker\(/u);
});

test('dashboardCatalog can omit the four extra roles and keeps them by default', () => {
  const extras = ['period-picker', 'description-list', 'format-duration', 'histogram-core'];
  for (const role of extras) assert.ok(overlay.components[role], role);
  const lean = dashboardCatalog(initialCatalog, { extras: false });
  for (const role of extras) assert.equal(lean.components[role], undefined, role);
  assert.ok(lean.components['stat'] && lean.components['board'] && lean.components['data-grid']);
  assert.equal(lean.id, overlay.id);
  assert.equal(dashboardCatalog(initialCatalog, { extras: true }).components['period-picker'], overlay.components['period-picker']);
});
