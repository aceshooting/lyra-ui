import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog } from '../catalog.js';
import { exportLyraTemplate } from '../export.js';
import { validateView } from '../runtime.js';
import { seriesAxisConfig, seriesVariants, variantColor, withDatasetColors } from './series-colors.js';
import type { JsonObject, LyraGenNode } from '../types.js';

const catalog = dashboardCatalog();
const view = (root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'series-colors', revision: 0, root });
const valid = (root: LyraGenNode): void => { const checked = validateView(view(root), catalog); assert.ok(checked.ok, JSON.stringify(checked.diagnostics)); };
const invalid = (root: LyraGenNode): void => assert.equal(validateView(view(root), catalog).ok, false, JSON.stringify(root).slice(0, 160));
const node = (type: string, props: JsonObject): LyraGenNode => ({ id: 'c', type, props: { label: 'Chart', ...props } } as LyraGenNode);
const tokens = { neutral: 'var(--lr-color-neutral)', brand: 'var(--lr-color-brand)', success: 'var(--lr-color-success)', warning: 'var(--lr-color-warning)', danger: 'var(--lr-color-danger)' };

test('dataset variants name the shared colour vocabulary and map to theme tokens, never raw colours', () => {
  assert.deepEqual(seriesVariants.map(variantColor), Object.values(tokens));
  const datasets: JsonObject[] = [{ label: 'Paris', data: [1, 2], variant: 'brand' }, { label: 'Rome', data: [2, 3] }];
  const roles: [string, JsonObject][] = [
    ['series-chart', { labels: ['A', 'B'], datasets }],
    ['chart', { labels: ['A', 'B'], datasets }],
    ['radar-chart', { labels: ['A', 'B', 'C'], datasets }],
    ['horizontal-bar', { labels: ['A', 'B'], datasets }],
    ['bubble-chart', { datasets: [{ label: 'a', points: [{ x: 1, y: 2, r: 3 }], variant: 'danger' }] }],
  ];
  for (const [type, props] of roles) {
    valid(node(type, props));
    const prepared = catalog.components[type]!.prepareProperties!(props as never, { locale: 'en' })['datasets'] as JsonObject[];
    assert.equal(Object.hasOwn(prepared[0]!, 'variant'), false, type);
    assert.equal(prepared[0]!['color'], type === 'bubble-chart' ? tokens.danger : tokens.brand, type);
    if (prepared[1]) assert.equal(Object.hasOwn(prepared[1], 'color'), false, `${type}: a dataset without a variant keeps its automatic colour`);
    for (const bad of ['red', '#f00', 'var(--lr-color-brand)', 'accent', '']) invalid(node(type, { ...props, datasets: [{ ...(props['datasets'] as JsonObject[])[0], variant: bad }] }));
  }
  for (const variant of seriesVariants) valid(node('series-chart', { labels: ['A'], datasets: [{ label: 'x', data: [1], variant }] }));
  // Slice charts colour per category, so a variant there is dropped instead of painting every slice alike.
  const pie = withDatasetColors({ type: 'pie', labels: ['A', 'B'], datasets: [{ label: 'x', data: [1, 2], variant: 'brand' }] });
  assert.deepEqual(pie['datasets'], [{ label: 'x', data: [1, 2] }]);
  const same = { labels: ['A'], datasets: [{ label: 'x', data: [1] }] };
  assert.equal(withDatasetColors(same), same);
});

test('tracker categories take a variant, keep the raw token strings as an alias, and default to neutral', () => {
  const tracker = (categories: JsonObject[]): LyraGenNode => node('tracker', { categories, items: [{ id: 'd1', categoryId: 'a' }] });
  valid(tracker([{ id: 'a', variant: 'success', label: 'Up' }]));
  valid(tracker([{ id: 'a', color: 'var(--lr-color-danger-quiet)' }]));
  valid(tracker([{ id: 'a' }]));
  for (const bad of [{ id: 'a', variant: 'red' }, { id: 'a', color: 'red' }, { id: 'a', color: '#f00' }, { id: 'a', color: 'url(#x)' }] as JsonObject[]) invalid(tracker([bad]));
  const prepare = catalog.components['tracker']!.prepareProperties!;
  const colors = (categories: JsonObject[]) => (prepare({ label: 'x', categories, items: [] } as never)['categories'] as JsonObject[]).map(category => [category['color'], Object.hasOwn(category, 'variant')]);
  assert.deepEqual(colors([{ id: 'a', variant: 'warning' }, { id: 'b', color: 'var(--lr-color-brand-quiet)' }, { id: 'c' }, { id: 'd', variant: 'danger', color: 'var(--lr-color-success)' }]), [
    [tokens.warning, false], ['var(--lr-color-brand-quiet)', false], [tokens.neutral, false], [tokens.danger, false],
  ]);
});

test('series-chart takes the bounded valueAxisGutter and maxLabels the chart role has', () => {
  const props: JsonObject = { labels: ['A', 'B'], datasets: [{ label: 'x', data: [1, 2] }] };
  for (const extra of [{ valueAxisGutter: 80, maxLabels: 5 }, { valueAxisGutter: 'auto', maxLabels: 'auto' }, { valueAxisGutter: 0 }, { valueAxisGutter: 1024, maxLabels: 200 }] as JsonObject[]) valid(node('series-chart', { ...props, ...extra }));
  for (const extra of [{ valueAxisGutter: -1 }, { valueAxisGutter: 1025 }, { valueAxisGutter: 'wide' }, { valueAxisGutter: 1.5 }, { maxLabels: 0 }, { maxLabels: 201 }, { maxLabels: 'few' }] as JsonObject[]) invalid(node('series-chart', { ...props, ...extra }));
  const prepare = catalog.components['series-chart']!.prepareProperties!;
  const prepared = prepare({ label: 'x', ...props, valueAxisGutter: 64, maxLabels: 4 } as never, { locale: 'en' });
  assert.equal(Object.hasOwn(prepared, 'valueAxisGutter') || Object.hasOwn(prepared, 'maxLabels'), false);
  const scales = (prepared['config'] as { options: { scales: Record<string, { afterFit?: (scale: { width: number }) => void; ticks?: unknown }> } }).options.scales;
  const wide = { width: 20 }; scales['y']!.afterFit!(wide); assert.equal(wide.width, 64);
  const narrow = { width: 90 }; scales['y']!.afterFit!(narrow); assert.equal(narrow.width, 90, 'a wider axis keeps its own width');
  assert.deepEqual(scales['x']!.ticks, { autoSkip: true, maxTicksLimit: 4 });
  assert.deepEqual(catalog.components['series-chart']!.hostProperties, ['config', 'valueFormatter']);
  // Nothing to adapt, nothing assigned; radial charts and horizontal charts have no such axis.
  assert.equal(Object.hasOwn(prepare({ label: 'x', ...props } as never), 'config'), false);
  assert.equal(seriesAxisConfig({ ...props, type: 'pie', valueAxisGutter: 64, maxLabels: 4 } as never), undefined);
  assert.equal(seriesAxisConfig({ ...props, type: 'radar', maxLabels: 4 } as never), undefined);
  const horizontal = seriesAxisConfig({ ...props, indexAxis: 'y', valueAxisGutter: 64, maxLabels: 4 } as never) as { options: { scales: Record<string, unknown> } };
  assert.deepEqual(Object.keys(horizontal.options.scales), ['y']);
});

test('static export keeps series and tracker nodes that need no adapter and refuses the ones that do', () => {
  const policy = (tag: string, properties: string[]) => ({ components: Object.fromEntries(['series-chart', 'chart', 'radar-chart', 'bubble-chart', 'tracker'].map(role => [role, { tag: catalog.components[role]!.tag, import: `@aceshooting/lyra-ui/components/${catalog.components[role]!.tag}.js`, properties: Object.keys(catalog.components[role]!.properties) }])), allowText: () => true, allowProperty: () => true, tag, properties });
  const exported = (root: LyraGenNode) => exportLyraTemplate(view(root) as never, catalog, policy('', []));
  const datasets = [{ label: 'x', data: [1, 2] }];
  assert.ok(exported(node('series-chart', { labels: ['A', 'B'], datasets })).ok);
  assert.ok(exported(node('chart', { labels: ['A', 'B'], datasets, valueAxisGutter: 80, maxLabels: 4 })).ok);
  assert.ok(exported(node('tracker', { categories: [{ id: 'a', color: 'var(--lr-color-success)' }], items: [{ id: 'd1', categoryId: 'a' }] })).ok);
  for (const root of [
    node('series-chart', { labels: ['A', 'B'], datasets, valueAxisGutter: 80 }),
    node('series-chart', { labels: ['A', 'B'], datasets: [{ ...datasets[0]!, variant: 'brand' }] }),
    node('chart', { labels: ['A', 'B'], datasets: [{ ...datasets[0]!, variant: 'brand' }] }),
    node('tracker', { categories: [{ id: 'a', variant: 'success' }], items: [{ id: 'd1', categoryId: 'a' }] }),
  ]) assert.equal(exported(root).ok, false, root.type);
});
