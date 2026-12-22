import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog } from '../catalog.js';
import { validateView } from '../runtime.js';
import { chartExtraRoles } from './charts-extra.js';
import { withRoleIndexOf } from './role-index.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode } from '../types.js';

const catalog: LyraGenCatalog = createCatalog({ id: 'charts-extra-test', version: '1', components: { ...initialCatalog.components, ...chartExtraRoles } });
const reserved = ['id', 'slot', 'text', 'bindings', 'reads', 'liveReads', 'dataQuery', 'repeat', 'itemReads', 'action'];
const view = (root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'charts-extra-test', revision: 0, root });
const rejects = (root: LyraGenNode): void => assert.equal(validateView(view(root), catalog).ok, false, JSON.stringify(root).slice(0, 200));
const accepts = (root: LyraGenNode): void => { const checked = validateView(view(root), catalog); assert.ok(checked.ok, JSON.stringify(checked.diagnostics)); };
const one = [{ label: 'Visits', data: [3, 2] }];

test('chart roles are collision-free, reviewed and validate their examples', () => {
  assert.deepEqual(Object.keys(chartExtraRoles), ['donut-chart', 'radial-chart', 'radial-bar', 'radar-chart', 'horizontal-bar', 'bar-list', 'bubble-chart', 'category-bar', 'tracker', 'chord']);
  const dashboard = dashboardCatalog();
  for (const [role, component] of Object.entries(chartExtraRoles)) {
    // The dashboard overlay adds these roles unchanged; no other overlay or built-in role uses the name.
    assert.equal(dashboard.components[role], withRoleIndexOf(role, component), role);
    assert.equal(Object.hasOwn(initialCatalog.components, role), false, role);
    assert.ok(component.useWhen && component.examples?.length === 1, role);
    assert.ok(component.load && component.documentation?.endsWith(`${component.tag}.md`), role);
    for (const key of Object.keys(component.properties)) assert.equal(reserved.includes(key), false, `${role}.${key}`);
    for (const key of component.hostProperties ?? []) assert.equal(Object.hasOwn(component.properties, key), false, `${role}.${key}`);
    const checked = validateView(view(component.examples![0]!), catalog);
    assert.ok(checked.ok, `${role}: ${JSON.stringify(checked.diagnostics)}`);
  }
});

test('the roles compose into the dashboard overlay without collisions', () => {
  const dashboard = dashboardCatalog();
  const composed = createCatalog({ ...dashboard, components: { ...dashboard.components, ...chartExtraRoles } });
  for (const role of Object.keys(chartExtraRoles)) assert.equal(composed.components[role], chartExtraRoles[role]);
});

test('bar profiles pin the horizontal index axis through the trusted adapter', () => {
  const horizontal = chartExtraRoles['horizontal-bar']!;
  assert.deepEqual(horizontal.hostProperties, ['indexAxis', 'valueFormatter']);
  assert.deepEqual(horizontal.prepareProperties!({ label: 'Load', labels: ['a'], datasets: one as JsonValue }), { label: 'Load', labels: ['a'], datasets: one, indexAxis: 'y' });
  assert.equal(chartExtraRoles['bar-list']!.tag, 'lr-bar-list');
  const listProps = { label: 'Top', items: [{ label: 'First', value: 12 }] };
  assert.deepEqual(chartExtraRoles['bar-list']!.prepareProperties!(listProps), listProps);
  const formatted = chartExtraRoles['bar-list']!.prepareProperties!({ ...listProps, format: { style: 'percent' } }, { locale: 'en' });
  assert.equal(typeof formatted['valueFormatter'], 'function');
  assert.equal((formatted['valueFormatter'] as (value: number) => string)(0.12), '12%');
  assert.equal('format' in formatted, false);
  rejects({ id: 'h', type: 'horizontal-bar', props: { label: 'Load', labels: ['a'], datasets: one, indexAxis: 'x' } });
  rejects({ id: 'h', type: 'horizontal-bar', props: { label: 'Load', labels: ['a'], datasets: one, type: 'line' } });
  rejects({ id: 'b', type: 'bar-list', props: { label: 'Top', items: Array.from({ length: 51 }, (_, i) => ({ label: `i${i}`, value: i })) } });
  rejects({ id: 'b', type: 'bar-list', props: { label: 'Top', items: [{ label: 'a', value: 1 }], valueFormatter: 'x' } });
  rejects({ id: 'b', type: 'bar-list', props: { label: 'Top', items: [{ label: 'a', value: 1, variant: 'rainbow' }] } });
  rejects({ id: 'b', type: 'bar-list', props: { label: 'Top', items: [{ label: 'a', value: 1 }], sort: 'random' } });
  rejects({ id: 'r', type: 'radial-bar', props: { label: 'Goals', segments: Array.from({ length: 11 }, (_, i) => ({ label: `s${i}`, value: i })) } });
  rejects({ id: 'r', type: 'radial-bar', props: { label: 'Goals', segments: [{ label: 'a', value: 1, max: -1 }] } });
  rejects({ id: 'r', type: 'radial-bar', props: { label: 'Goals', segments: [{ label: 'a', value: 1, color: 'red' }] } });
  rejects({ id: 't', type: 'tracker', props: { categories: [{ id: 'up', color: 'var(--lr-color-success)' }], items: [{ id: '1', categoryId: 'up' }] } });
});

test('chart roles bound generated data and refuse colours, callbacks and unknown members', () => {
  rejects({ id: 'd', type: 'donut-chart', props: { labels: ['a'], datasets: one } });
  rejects({ id: 'd', type: 'donut-chart', props: { label: 'Share', labels: ['a'], datasets: [{ label: 'x', data: [1], color: 'red' }] } });
  rejects({ id: 'd', type: 'donut-chart', props: { label: 'Share', labels: Array.from({ length: 51 }, (_, i) => `l${i}`), datasets: one } });
  rejects({ id: 'd', type: 'donut-chart', props: { label: 'Share', labels: ['a'], datasets: one, valueFormatter: 'x' } });
  rejects({ id: 'r', type: 'radar-chart', props: { label: 'Skills', labels: ['a'], datasets: Array.from({ length: 9 }, () => ({ label: 'x', data: [1] })) } });
  rejects({ id: 'b', type: 'bubble-chart', props: { label: 'Deals', datasets: [{ label: 'x', points: [{ x: 1, y: 2, r: -1 }] }] } });
  rejects({ id: 'c', type: 'category-bar', props: { label: 'Budget', values: [-1] } });
  rejects({ id: 'c', type: 'category-bar', props: { label: 'Budget', values: [1], variants: ['red'] } });
  rejects({ id: 'c', type: 'category-bar', props: { label: 'Budget', values: Array.from({ length: 13 }, () => 1) } });
  rejects({ id: 'c', type: 'category-bar', props: { label: 'Budget', values: [1], interactive: true } });
  rejects({ id: 't', type: 'tracker', props: { label: 'Up', categories: [{ id: 'up', color: 'red' }], items: [{ id: '1', categoryId: 'up' }] } });
  rejects({ id: 't', type: 'tracker', props: { label: 'Up', categories: [{ id: 'up', color: 'url(https://example.test/x)' }], items: [{ id: '1', categoryId: 'up' }] } });
  rejects({ id: 't', type: 'tracker', props: { label: 'Up', categories: [{ id: 'up', color: 'var(--lr-color-success)' }], items: Array.from({ length: 201 }, (_, i) => ({ id: `${i}`, categoryId: 'up' })) } });
  rejects({ id: 'k', type: 'chord', props: { label: 'Flows', entities: [{ id: 'a', label: 'A' }], matrix: [[-1]] } });
  rejects({ id: 'k', type: 'chord', props: { label: 'Flows', entities: Array.from({ length: 33 }, (_, i) => ({ id: `${i}`, label: `${i}` })), matrix: [] } });
});

test('chart roles accept full-size bounded data', () => {
  accepts({ id: 't', type: 'tracker', props: { label: 'Up', categories: [{ id: 'up', color: 'var(--lr-color-success)', label: 'Up' }], items: Array.from({ length: 200 }, (_, i) => ({ id: `${i}`, categoryId: 'up' })) } });
  accepts({ id: 'c', type: 'category-bar', props: { label: 'Budget', values: Array.from({ length: 12 }, (_, i) => i), variants: Array.from({ length: 12 }, () => 'brand'), marker: 5 } });
  accepts({ id: 'r', type: 'radial-bar', props: { label: 'Goals', segments: Array.from({ length: 10 }, (_, i) => ({ label: `s${i}`, value: i, max: 10, variant: 'brand' })), max: 10, withLegend: true } });
  accepts({ id: 'b', type: 'bar-list', props: { label: 'Top', items: [{ label: 'a', value: 1 }], labelWrap: true } });
  accepts({ id: 'b', type: 'bar-list', props: { label: 'Top', items: [{ label: 'a', value: 1 }], labelWrap: false } });
  rejects({ id: 'b', type: 'bar-list', props: { label: 'Top', items: [{ label: 'a', value: 1 }], labelWrap: 'yes' } });
  accepts({ id: 'b', type: 'bar-list', props: { label: 'Top', max: 100, sort: 'none', items: Array.from({ length: 50 }, (_, i) => ({ label: `i${i}`, value: i, variant: 'brand' })) } });
  accepts({ id: 'd', type: 'donut-chart', props: { label: 'Share', labels: Array.from({ length: 50 }, (_, i) => `l${i}`), datasets: [{ label: 'x', data: Array.from({ length: 50 }, () => 1) }] } });
  accepts({ id: 'hb', type: 'horizontal-bar', props: { label: 'Rates', labels: ['A'], datasets: one, legendDisplay: 'label' } });
  accepts({ id: 'rc', type: 'radar-chart', props: { label: 'Profile', labels: ['A', 'B', 'C'], datasets: [{ label: 'x', data: [1, 2, 3] }], legendDisplay: 'value' } });
  rejects({ id: 'hb', type: 'horizontal-bar', props: { label: 'Rates', labels: ['A'], datasets: one, legendDisplay: 'invalid' } });
});

test('chord and sankey data the elements would refuse is reported where it can be repaired', () => {
  const dashboard = dashboardCatalog();
  const problems = (type: string, props: Record<string, unknown>) => {
    const checked = validateView({ version: '1', catalog: { id: dashboard.id, version: dashboard.version }, surfaceId: 'flows', revision: 0, root: { id: 'flow', type, props: { label: 'Flows', ...props } } }, dashboard);
    return checked.ok ? [] : checked.diagnostics.map(diagnostic => diagnostic.path);
  };
  const ids = (...names: string[]) => names.map(id => ({ id, label: id }));
  const chord = (matrix: number[][], entities = ids('a', 'b', 'c')) => problems('chord', { entities, matrix });
  assert.deepEqual(chord([[0, 1, 2], [1, 0, 0.1 + 0.2], [2, 0.3, 5]]), []);
  assert.deepEqual(chord([[0, 1, 2], [1, 0, 3], [2, 4, 0]]), ['/root/props/matrix/2/1']);
  assert.deepEqual(chord([[0, 1], [1, 0]]), ['/root/props/matrix']);
  assert.deepEqual(chord([[0, 1, 2], [1, 0, 3], [2, 3]]), ['/root/props/matrix']);
  assert.deepEqual(chord([[0, 1, 2], [1, 0, 3], [2, 3, 0]], ids('a', 'b', 'a')), ['/root/props/entities/2/id']);
  const link = (source: string, target: string, value = 1) => ({ source, target, value });
  const sankey = (...links: ReturnType<typeof link>[]) => problems('sankey', { nodes: ids('a', 'b', 'c', 'd'), links });
  assert.deepEqual(sankey(link('a', 'b'), link('a', 'c'), link('b', 'd'), link('c', 'd')), []);
  assert.deepEqual(sankey(link('a', 'b'), link('b', 'c'), link('c', 'a')), ['/root/props/links/2']);
  assert.deepEqual(sankey(link('a', 'b'), link('b', 'b')), ['/root/props/links/1']);
  // The element leaves these out, so they close nothing.
  assert.deepEqual(sankey(link('a', 'b'), link('b', 'a', 0), link('b', 'elsewhere')), []);
});
