import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, subsetCatalog } from './catalog.js';
import { buildCatalogPrompt, describeCatalogRole, exportCatalogJsonSchema } from './prompts.js';
import { applyViewPatch, validateView } from './runtime.js';
import type { JsonObject, LyraGenCatalog, LyraGenNode } from './types.js';

const catalog: LyraGenCatalog = createCatalog({ id: 'bounds', version: '1', components: {
  board: { tag: 'div', properties: {}, children: ['panel', 'metrics'], optionalChildren: ['metrics'], minChildren: 1, maxChildren: 3, childLimits: { panel: { min: 1, max: 2 }, metrics: { max: 1 } } },
  panel: { tag: 'section', properties: {}, children: ['stat'], minChildren: 1, maxChildren: 1, text: false },
  metrics: { tag: 'div', properties: {}, children: ['stat'], minChildren: 2, maxChildren: 4 },
  stat: { tag: 'p', properties: {}, text: true },
} });
const view = (root: LyraGenNode) => ({ version: '1' as const, catalog: { id: catalog.id, version: catalog.version }, surfaceId: 's', revision: 0, root });
const stat = (id: string): LyraGenNode => ({ id, type: 'stat', text: 'x' });
const panel = (id: string, count = 1): LyraGenNode => ({ id, type: 'panel', children: Array.from({ length: count }, (_, i) => stat(`${id}-${i}`)) });
const codes = (root: LyraGenNode): string[] => validateView(view(root), catalog).diagnostics.filter(item => item.severity === 'error').map(item => `${item.code}@${item.path}`);
const board = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'root', type: 'board', children });

test('child counts are enforced and reported at the children path', () => {
  assert.deepEqual(codes(board(panel('a'), panel('b'))), []);
  assert.deepEqual(codes(board(panel('a'), { id: 'm', type: 'metrics', children: [stat('m1'), stat('m2')] })), []);
  assert.deepEqual(codes(board()), ['children.min@/root/children', 'children.role-min@/root/children']);
  assert.deepEqual(codes({ id: 'root', type: 'board' }), ['children.min@/root/children', 'children.role-min@/root/children']);
  assert.deepEqual(codes(board(panel('a'), panel('b'), panel('c'))), ['children.role-max@/root/children']);
  assert.deepEqual(codes(board(panel('a'), panel('b'), { id: 'm', type: 'metrics', children: [stat('m1'), stat('m2')] })), []);
  assert.deepEqual(codes(board(panel('a'), panel('p', 0))), ['children.min@/root/children/1/children']);
  assert.deepEqual(codes(board(panel('a', 2))), ['children.max@/root/children/0/children']);
  assert.deepEqual(codes(board(panel('a'), { id: 'm', type: 'metrics', children: [stat('m1')] })), ['children.min@/root/children/1/children']);
  assert.match(validateView(view(board(panel('a'), panel('b'), panel('c'))), catalog).diagnostics[0]!.message, /at most 2 panel children; it has 3/u);
});

test('a repeat template is not a counted child', () => {
  const repeated: LyraGenNode = { id: 'm', type: 'metrics', repeat: { items: '/rows', key: '/id' }, children: [stat('t')] };
  assert.equal(codes({ id: 'root', type: 'board', children: [panel('a'), repeated] }).some(code => code.startsWith('children.min@/root/children/1')), false);
});

test('bounds reach the prompt, the role reference and the JSON Schema', () => {
  assert.ok(buildCatalogPrompt(catalog).includes('"maxChildren":3'));
  const signature = buildCatalogPrompt(catalog, { profile: 'signature' });
  assert.ok(signature.includes('children:panel[1..2]|metrics[..1] count:1..3'));
  assert.ok(signature.includes('count:min..max'));
  assert.equal(buildCatalogPrompt(createCatalog({ id: 'p', version: '1', components: { stat: catalog.components['stat']! } }), { profile: 'signature' }).includes('count:min..max'), false);
  const role = describeCatalogRole(catalog, 'board');
  assert.deepEqual([role['minChildren'], role['maxChildren']], [1, 3]);
  assert.deepEqual(role['childLimits'], { metrics: { max: 1 }, panel: { max: 2, min: 1 } });
  const definitions = exportCatalogJsonSchema(catalog, { inline: true })['$defs'] as Record<string, JsonObject>;
  const boardRules = (definitions['board']!['allOf'] as JsonObject[])[0]!;
  assert.deepEqual(boardRules['if'], { not: { required: ['repeat'] } });
  const children = ((boardRules['then'] as JsonObject)['properties'] as JsonObject)['children'] as JsonObject;
  assert.equal(children['minItems'], 1);
  assert.equal(children['maxItems'], 3);
  assert.deepEqual(children['allOf'], [{ contains: { $ref: '#/$defs/panel' }, minContains: 1, maxContains: 2 }, { contains: { $ref: '#/$defs/metrics' }, minContains: 0, maxContains: 1 }]);
  assert.deepEqual(boardRules['else'], { required: ['children'], properties: { children: { minItems: 1, maxItems: 1 } } });
  assert.equal(((definitions['stat']!['properties'] as JsonObject)['children'] as JsonObject)['maxItems'], 0);
});

test('invalid bounds fail closed and a subset drops limits of removed optional children', () => {
  const make = (extra: object) => () => createCatalog({ id: 'x', version: '1', components: { board: { tag: 'div', properties: {}, children: true, ...extra } } });
  for (const bad of ([{ minChildren: -1 }, { maxChildren: 1.5 }, { minChildren: 3, maxChildren: 2 }, { childLimits: { ghost: { max: 1 } }, children: ['stat'] }, { childLimits: { stat: {} }, children: ['stat'] }, { childLimits: { stat: { min: 2, max: 1 } }, children: ['stat'] }, { maxChildren: Number.NaN }] as object[])) {
    assert.throws(() => createCatalog({ id: 'x', version: '1', components: { stat: { tag: 'p', properties: {}, text: true }, board: { tag: 'div', properties: {}, children: ['stat'], ...(bad as object) } } }), TypeError, JSON.stringify(bad));
  }
  assert.throws(() => createCatalog({ id: 'x', version: '1', components: { board: { tag: 'div', properties: {}, maxChildren: 2 } } }), TypeError);
  assert.ok(make({ maxChildren: 2 })());
  const subset = subsetCatalog(catalog, ['board', 'panel', 'stat']);
  assert.ok(subset.ok);
  assert.deepEqual(subset.value.components['board']!.childLimits, { panel: { min: 1, max: 2 } });
  assert.equal(subset.value.components['board']!.maxChildren, 3);
});

test('an isolated child is reported for its own problem only, not again when the view is validated again', () => {
  const root = board({ id: 'bad', type: 'panel', reads: { title: '/nowhere' }, children: [stat('b')] } as LyraGenNode, panel('good'));
  const first = validateView(view(root), catalog, { recovery: 'isolate' });
  assert.ok(first.ok);
  const again = validateView(first.value, catalog, { recovery: 'isolate' });
  assert.ok(again.ok);
  assert.ok(first.diagnostics.length > 0 && first.diagnostics.every(item => item.path.startsWith('/root/children/0/reads') && item.severity === 'warning'), JSON.stringify(first.diagnostics));
  assert.deepEqual(again.diagnostics, [], 'the marker type is not reported as a child type that is not allowed');
  assert.deepEqual(again.value, first.value);
  const places = (result: { readonly isolated?: typeof first.isolated }) => result.isolated?.map(item => [item.nodeId, item.path]);
  assert.deepEqual(places(first), [['bad', '/root/children/0']]);
  assert.deepEqual(places(again), places(first));
});

test('a view with isolated children under a typed parent stays valid and patchable', () => {
  const damaged = view(board({ id: 'bad', type: 'panel', props: { nope: 1 }, children: [stat('b')] } as LyraGenNode, { id: 'm', type: 'metrics', children: [stat('m1'), stat('m2')] }));
  const isolated = validateView(damaged, catalog, { recovery: 'isolate' });
  assert.ok(isolated.ok, JSON.stringify(isolated.diagnostics));
  assert.deepEqual(isolated.isolated?.map(item => item.nodeId), ['bad']);
  // The only panel is isolated, and the board needs one: its place still counts.
  const again = validateView(isolated.value, catalog);
  assert.deepEqual([again.ok, again.diagnostics.filter(item => item.severity === 'error')], [true, []]);
  const patched = applyViewPatch(isolated.value, { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'm1', node: { id: 'm1', type: 'stat', text: 'y' } }] }, catalog);
  assert.deepEqual(patched.diagnostics.filter(item => item.severity === 'error'), []);
  // A marker counts for the role it replaced only: a board without any panel is refused, and so is a third panel.
  const m = { id: 'm', type: 'metrics', props: { nope: 1 }, children: [stat('m1'), stat('m2')] } as LyraGenNode;
  const other = validateView(view(board(panel('a'), m)), catalog, { recovery: 'isolate' });
  assert.ok(other.ok);
  assert.deepEqual(other.isolated?.map(item => item.nodeId), ['m']);
  const removed = applyViewPatch(other.value, { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'remove', nodeId: 'a' }] }, catalog);
  assert.deepEqual(removed.diagnostics.map(item => item.code), ['children.role-min']);
  const first = applyViewPatch(isolated.value, { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'm', node: panel('m') }] }, catalog);
  assert.ok(first.ok, JSON.stringify(first.diagnostics));
  const third = applyViewPatch(first.value, { surfaceId: 's', expectedRevision: 1, operations: [{ op: 'insert', parentId: 'root', node: panel('p3') }] }, catalog);
  assert.deepEqual(third.diagnostics.map(item => item.code), ['children.role-max']);
  // A marker that no validation produced is still refused.
  assert.equal(validateView(structuredClone(isolated.value), catalog).ok, false);
});

test('one replaced child does not stand in for two required roles', () => {
  const { board: parent, ...others } = catalog.components;
  const both = createCatalog({ id: catalog.id, version: catalog.version, components: { ...others, board: { ...parent!, optionalChildren: [], childLimits: { panel: { min: 1 }, metrics: { min: 1 } } } } });
  const start = view(board(panel('p'), { id: 'm', type: 'metrics', props: { nope: 1 }, children: [stat('m1'), stat('m2')] } as LyraGenNode));
  const isolated = validateView(start, both, { recovery: 'isolate' });
  assert.ok(isolated.ok);
  assert.deepEqual(isolated.isolated?.map(item => item.nodeId), ['m']);
  const removed = applyViewPatch(isolated.value, { surfaceId: 's', expectedRevision: 0, operations: [{ op: 'remove', nodeId: 'p' }] }, both);
  assert.deepEqual(removed.diagnostics.map(item => item.code), ['children.role-min']);
});

test('export requires children for positive total or per-role minima only', () => {
  for (const [bounds, required] of [
    [{ minChildren: 1 }, true],
    [{ childLimits: { stat: { min: 1 } } }, true],
    [{ childLimits: { stat: { min: 0, max: 1 } } }, false],
    [{ maxChildren: 1 }, false],
  ] as const) {
    const host = createCatalog({ id: catalog.id, version: catalog.version, components: {
      board: { tag: 'div', properties: {}, children: ['stat'], ...bounds },
      stat: catalog.components['stat']!,
    } });
    const definitions = exportCatalogJsonSchema(host, { inline: true })['$defs'] as Record<string, JsonObject>;
    const rule = (definitions['board']!['allOf'] as JsonObject[])[0]!;
    assert.deepEqual((rule['then'] as JsonObject)['required'], required ? ['children'] : undefined);
    assert.equal(validateView(view({ id: 'root', type: 'board' }), host).ok, !required);
  }
});
