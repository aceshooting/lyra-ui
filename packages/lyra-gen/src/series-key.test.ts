import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog } from './catalog.js';
import { keepSeriesKey, SERIES_KEY_CODE } from './normalization.js';
import { validateView } from './runtime.js';
import type { JsonObject, LyraGenNode } from './types.js';

const catalog = dashboardCatalog();
const view = (root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'series-key', revision: 0, root });
const two = [{ label: 'Paris', data: [1, 2] }, { label: 'Rome', data: [2, 3] }];
const one = two.slice(0, 1);
const points = (label: string) => ({ label, points: [{ x: 1, y: 2, r: 3 }] });
const node = (type: string, props: JsonObject): LyraGenNode => ({ id: 'c', type, props: { label: 'Chart', ...props } } as LyraGenNode);

const cases: [string, JsonObject, JsonObject][] = [
  ['series-chart', { labels: ['A', 'B'], datasets: two, withoutLegend: true }, { withoutLegend: false }],
  ['chart', { labels: ['A', 'B'], datasets: two }, { withLegend: true }],
  ['chart', { labels: ['A', 'B'], datasets: two, withLegend: false }, { withLegend: true }],
  ['radar-chart', { labels: ['A', 'B', 'C'], datasets: two, withoutLegend: true }, { withoutLegend: false }],
  ['bubble-chart', { datasets: [points('a'), points('b')], withoutLegend: true }, { withoutLegend: false }],
  ['horizontal-bar', { labels: ['A', 'B'], datasets: two, withoutLegend: true }, { withoutLegend: false }],
  ['donut-chart', { labels: ['A', 'B'], datasets: two, withoutLegend: true }, { withoutLegend: false }],
];

test('a multi-dataset chart that hides its legend is accepted with a warning, and normalization repairs it', () => {
  for (const [type, props, repaired] of cases) {
    const checked = validateView(view(node(type, props)), catalog);
    assert.ok(checked.ok, `${type}: ${JSON.stringify(checked.diagnostics)}`);
    const warnings = checked.diagnostics.filter(item => item.code === SERIES_KEY_CODE);
    assert.equal(warnings.length, 1, type);
    assert.equal(warnings[0]!.severity, 'warning');
    assert.equal(warnings[0]!.path, `/root/props/${Object.keys(repaired)[0]}`);
    const normalized = validateView(view(node(type, props)), catalog, { normalize: true });
    assert.ok(normalized.ok, `${type}: ${JSON.stringify(normalized.diagnostics)}`);
    assert.deepEqual(Object.fromEntries(Object.entries(normalized.value.root.props!).filter(([key]) => key in repaired)), repaired, type);
    assert.equal(normalized.diagnostics.filter(item => item.code === SERIES_KEY_CODE).length, 1, type);
  }
});

test('one dataset, a shown legend, a nested chart and roles without a key rule are untouched', () => {
  const legends = [
    node('series-chart', { labels: ['A', 'B'], datasets: one, withoutLegend: true }),
    node('series-chart', { labels: ['A', 'B'], datasets: two }),
    node('series-chart', { labels: ['A', 'B'], datasets: two, withoutLegend: false }),
    node('chart', { labels: ['A', 'B'], datasets: one }),
    node('chart', { labels: ['A', 'B'], datasets: two, withLegend: true }),
    node('scatter-chart', { datasets: [{ label: 'a', points: [{ x: 1, y: 2 }] }, { label: 'b', points: [{ x: 2, y: 3 }] }] }),
  ];
  for (const root of legends) {
    for (const options of [{}, { normalize: true }]) {
      const checked = validateView(view(root), catalog, options);
      assert.ok(checked.ok, JSON.stringify(checked.diagnostics));
      assert.deepEqual(checked.diagnostics, [], root.type);
      assert.deepEqual(checked.value.root.props, root.props);
    }
  }
  // A hidden legend inside a layout is found at its own path.
  const nested: LyraGenNode = { id: 'page', type: 'stack', children: [{ id: 'a', type: 'text', text: 'Hi' }, { ...node('series-chart', { labels: ['A', 'B'], datasets: two, withoutLegend: true }), id: 'chart' }] };
  const checked = validateView(view(nested), catalog);
  assert.ok(checked.ok);
  assert.deepEqual(checked.diagnostics.map(item => [item.code, item.path]), [[SERIES_KEY_CODE, '/root/children/1/props/withoutLegend']]);
});

test('keepSeriesKey returns the same props unless a legend is hidden, and the rule is validated by createCatalog', () => {
  const role = catalog.components['series-chart']!;
  const props = { label: 'x', datasets: one, withoutLegend: true };
  assert.equal(keepSeriesKey(role, props), props);
  assert.deepEqual(keepSeriesKey(role, { ...props, datasets: two }), { ...props, datasets: two, withoutLegend: false });
  assert.equal(keepSeriesKey(catalog.components['text']!, props), props);
  const base = { tag: 'lr-chart', properties: { datasets: { type: 'array' as const, items: { type: 'string' as const, maxLength: 4 }, maxItems: 4 }, withoutLegend: { type: 'boolean' as const } } };
  assert.doesNotThrow(() => createCatalog({ id: 'ok', version: '1', components: { c: { ...base, seriesKey: { property: 'withoutLegend', keep: false, collection: 'datasets' } } } }));
  for (const seriesKey of [{ property: 'missing', keep: false, collection: 'datasets' }, { property: 'withoutLegend', keep: false, collection: 'withoutLegend' }, { property: 'datasets', keep: true, collection: 'datasets' }, { property: 'withoutLegend', keep: 'no', collection: 'datasets' }]) {
    assert.throws(() => createCatalog({ id: 'bad', version: '1', components: { c: { ...base, seriesKey: seriesKey as never } } }), TypeError, JSON.stringify(seriesKey));
  }
});
