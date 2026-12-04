import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog } from '../catalog.js';
import { buildCatalogPrompt } from '../prompts.js';
import { validateView } from '../runtime.js';
import { cellSelection, pointSelection } from './selection.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode } from '../types.js';

const view = (catalog: LyraGenCatalog, root: LyraGenNode) => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'selection', revision: 0, root });
const event = (detail: unknown, currentTarget: unknown = null): Event => ({ detail, currentTarget } as unknown as Event);
const pick = (binding: typeof cellSelection, detail: unknown, current: JsonValue | undefined, target?: unknown): unknown => binding.fromEvent!(event(detail, target), current);
const bars: LyraGenNode = { id: 'bars', type: 'bar-list', props: { label: 'Regions', selectable: true, items: [{ key: 'eu', label: 'Europe', value: 3 }, { key: 'us', label: 'Americas', value: 2 }] } };
const scope: LyraGenNode = { id: 'scope', type: 'text', text: 'Europe only', visible: { source: 'state', pointer: '/region', op: 'equals', value: 'eu' } };

test('data roles declare opt-in selection bindings', () => {
  const overlay = dashboardCatalog();
  const bindings = (role: string) => overlay.components[role]!.bindings!;
  assert.deepEqual(Object.keys(bindings('bar-list')), ['selected']);
  assert.deepEqual(Object.keys(bindings('data-grid')), ['selectedKeys']);
  assert.deepEqual(Object.keys(bindings('heatmap')), ['selectedCell']);
  assert.deepEqual(Object.keys(bindings('scatter-chart')), ['selectedPoints']);
  for (const role of ['bar-list', 'data-grid', 'heatmap', 'scatter-chart']) for (const binding of Object.values(bindings(role))) assert.equal(binding.kind, 'selection', role);
  // The reviewed base catalog is unchanged; a selection binding is no collected field.
  assert.equal(initialCatalog.components['chart']!.bindings, undefined);
  for (const role of ['bar-list', 'data-grid', 'heatmap', 'scatter-chart']) assert.equal(overlay.components[role]!.fieldPurpose, undefined, role);
});

test('a bound selection owns state other nodes can read, show by, or query with', () => {
  const overlay = dashboardCatalog();
  const root: LyraGenNode = { id: 'root', type: 'stack', children: [{ ...bars, bindings: { selected: '/region' } }, scope] };
  const checked = validateView(view(overlay, root), overlay);
  assert.ok(checked.ok, JSON.stringify(checked.diagnostics));
  for (const [type, props, property] of [
    ['data-grid', { label: 'Hosts', columns: [{ field: 'c0', label: 'Host' }], data: [{ c0: 'web-1' }], rowKey: 'c0', selectable: 'single' }, 'selectedKeys'],
    ['heatmap', { label: 'Load', data: { kind: 'matrix', rowLabels: ['Mon'], colLabels: ['Day'], values: [[1]] } }, 'selectedCell'],
    ['scatter-chart', { label: 'Cost', datasets: [{ label: 'All', points: [{ x: 1, y: 2, id: 'a' }] }] }, 'selectedPoints'],
  ] as const) {
    const node: LyraGenNode = { id: 'picker', type, props: props as never, bindings: { [property]: '/picked' } };
    const result = validateView(view(overlay, { id: 'root', type: 'stack', children: [node, { id: 'echo', type: 'text', text: 'Picked', visible: { source: 'state', pointer: '/picked', op: 'truthy' } }] }), overlay);
    assert.ok(result.ok, `${type}: ${JSON.stringify(result.diagnostics)}`);
  }
});

test('stored display nodes without a selection binding keep validating unchanged', () => {
  const overlay = dashboardCatalog();
  // Unbound selection roles stay non-interactive: decorative and live regions remain allowed.
  assert.ok(validateView(view(overlay, { ...bars, a11y: { live: 'polite' } }), overlay).ok);
  const bound = validateView(view(overlay, { ...bars, bindings: { selected: '/region' }, a11y: { live: 'polite' } }), overlay);
  assert.equal(bound.ok, false);
  assert.ok(!bound.ok && bound.diagnostics.some(diagnostic => diagnostic.code === 'a11y.interactive'));
  // Hosts that require approved fields keep accepting display roles that merely declare a selection.
  const strict = createCatalog({ ...overlay, fieldPolicy: { requireApprovedFields: true } });
  assert.ok(validateView(view(strict, bars), strict).ok);
  assert.ok(validateView(view(strict, { id: 'heat', type: 'heatmap', props: { label: 'Load', data: { kind: 'matrix', rowLabels: ['Mon'], colLabels: ['Day'], values: [[1]] } } }), strict).ok);
});

test('selection adapters toggle one pick and ignore malformed events', () => {
  assert.deepEqual(pick(cellSelection, { row: 1, col: 0, value: 4 }, null), { row: 1, col: 0 });
  assert.equal(pick(cellSelection, { row: 1, col: 0, value: 4 }, { row: 1, col: 0 }), null);
  assert.equal(pick(cellSelection, { date: '2026-01-01', value: 4 }, null), undefined);
  const chart = { datasets: [{ label: 'A', points: [{ x: 1, y: 1, id: 'p1' }, { x: 2, y: 2 }] }] };
  assert.deepEqual(pick(pointSelection, { datasetIndex: 0, index: 0 }, [], chart), ['p1']);
  assert.deepEqual(pick(pointSelection, { datasetIndex: 0, index: 0 }, ['p1'], chart), []);
  assert.equal(pick(pointSelection, { datasetIndex: 0, index: 1 }, [], chart), undefined);
  assert.equal(pick(pointSelection, { datasetIndex: 3, index: 0 }, [], chart), undefined);
  assert.equal(pick(pointSelection, { datasetIndex: 0, index: 0 }, [], null), undefined);
});

test('created catalogs reject malformed binding kinds and adapters', () => {
  const role = initialCatalog.components['input']!;
  const withBinding = (binding: unknown) => createCatalog({ id: 'host', version: '1', components: { input: { ...role, bindings: { value: binding as never } } } });
  assert.throws(() => withBinding({ event: 'lr-input', property: 'value', kind: 'pick' }), /Invalid binding input\.value/u);
  assert.throws(() => withBinding({ event: 'lr-input', property: 'value', fromEvent: 'detail.value' }), /Invalid binding input\.value/u);
  assert.ok(withBinding({ event: 'lr-input', property: 'value', kind: 'value' }));
});

test('the catalog prompt marks selection props bindable and states their use once', () => {
  const prompt = buildCatalogPrompt(dashboardCatalog(), { profile: 'signature', maxCharacters: 1e6 });
  assert.match(prompt, /selected~:/u);
  assert.match(prompt, /selectedKeys~:/u);
  assert.match(prompt, /selectedCell~:/u);
  assert.match(prompt, /selectedPoints~:/u);
  assert.equal(prompt.split('a bound selection prop writes what the reader picked').length, 2);
});
