/** Views no model should send: every one is refused or contained with its own code, and a hint never needs a readable neighbour. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { createJsonViewStream } from './json-stream.js';
import { applyViewPatch, validateView } from './runtime.js';
import type { LyraGenCatalog, LyraGenDiagnostic, LyraGenNode, LyraGenView } from './types.js';

const text = { type: 'string' } as const;
const field = { tag: 'input', properties: { value: text, label: text }, bindings: { value: { event: 'input', property: 'value' } } };
const catalog = createCatalog({ id: 'odd', version: '1', components: {
  box: { tag: 'div', properties: { label: text }, children: true, accessibleName: { required: false, properties: ['label'] } },
  field, note: { tag: 'p', properties: { label: text }, text: true, accessibleName: { required: false, properties: ['label'] } },
  headline: { tag: 'h2', properties: {}, text: true, accessibleName: { required: true, text: true } },
  chart: { tag: 'div', properties: { label: text }, accessibleName: { required: true, properties: ['label'], fromAncestor: ['box'] } },
  clicky: { tag: 'span', properties: {}, text: true, events: ['click'] },
  block: { tag: 'div', properties: {}, expand: (node: LyraGenNode): LyraGenNode => ({ id: node.id, type: 'box', children: [{ id: `${node.id}--0`, type: 'note' }] }) },
  legend: { tag: 'p', properties: {}, text: true, accessibleName: { required: false, properties: ['gone'] } },
} } as unknown as LyraGenCatalog);
const view = (root: unknown, target: LyraGenCatalog = catalog): LyraGenView => ({ version: '1', catalog: { id: target.id, version: target.version }, surfaceId: 's', revision: 0, root } as LyraGenView);
const box = (...children: unknown[]): LyraGenNode => ({ id: 'root', type: 'box', children } as LyraGenNode);
const entry = (id: string, value: string): LyraGenNode => ({ id, type: 'field', bindings: { value } });
const find = (diagnostics: readonly LyraGenDiagnostic[], code: string): LyraGenDiagnostic | undefined => diagnostics.find(item => item.code === code);

test('each malformed member is named by its code, path and a hint', () => {
  const rows: [string, unknown, string, string, RegExp?][] = [
    ['an overlap beside a child that is no node', box('x', entry('a', '/p'), entry('b', '/p/q')), 'identity.binding', '/root/children/2/bindings/value', /binding of node "a"/u],
    ['an overlap reported on the node written first', box(entry('a', '/p/q'), entry('b', '/p')), 'identity.binding', '/root/children/1/bindings/value', /node "a"/u],
    ['a repeated id beside a child that is no node', box(7, { id: 'same', type: 'note' }, { id: 'same', type: 'note' }), 'identity.duplicate', '/root/children/2/id', /\/root\/children\/1/u],
    ['an id a block already made', box({ id: 'k', type: 'block' }, { id: 'k--0', type: 'note' }), 'identity.duplicate', '/root/children/1/id', /no other node/u],
    ['a query in a catalog without queries', { id: 'root', type: 'note', dataQuery: { name: 'sales' } }, 'query.unknown', '/root/dataQuery/name', /declares no queries/u],
    ['an action in a catalog without actions', { id: 'root', type: 'clicky', action: { name: 'save', payload: {} } }, 'action.unknown', '/root/action'],
    ['a heading without text', { id: 'root', type: 'headline' }, 'a11y.name', '/root'],
    ['children of a block', { id: 'root', type: 'block', children: [{ id: 'c', type: 'note' }] }, 'children.forbidden', '/root/children'],
    ['no node at all', 7, 'node.invalid', '/root'],
  ];
  for (const [name, root, code, path, hint] of rows) for (const recovery of ['strict', 'isolate'] as const) {
    const result = validateView(view(root), catalog, { recovery });
    const found = find(result.diagnostics, code);
    assert.equal(found?.path, path, `${name} (${recovery}): ${JSON.stringify(result.diagnostics)}`);
    if (hint) assert.match(found!.hint ?? '', hint, name);
    if (recovery === 'strict') assert.equal(result.ok, false, name);
  }
});

test('a block without children stays accepted when it says so, and an extra label is checked against its own property', () => {
  assert.equal(validateView(view({ id: 'root', type: 'block', children: [] }), catalog).ok, true);
  assert.equal(validateView(view({ id: 'root', type: 'legend', text: 'x', a11y: { label: 'Named' } }), catalog).ok, true);
  assert.equal(validateView(view({ id: 'root', type: 'note', props: 'none', a11y: { label: 'Named' } }), catalog).ok, false);
  const rich = createCatalog({ ...catalog, id: 'rich', queries: { any: { params: { anyOf: [{ type: 'object', properties: {} }, { type: 'null' }] } } } } as never);
  assert.equal(validateView(view({ id: 'root', type: 'note', dataQuery: { name: 'any', paramReads: { year: '/y' } } }, rich), rich).ok, false);
});

test('hiding content that can take focus is undone, also when part of it is unreadable', () => {
  const hidden = (...children: unknown[]) => ({ ...box({ id: 'inner', type: 'box', a11y: { hidden: true }, children }) });
  const focusable = validateView(view(hidden({ id: 'c', type: 'clicky', text: 'x' })), catalog);
  assert.ok(focusable.ok && find(focusable.diagnostics, 'a11y.hidden-focus') && focusable.value.root.children![0]!.a11y === undefined);
  const plain = validateView(view(hidden({ id: 'n', type: 'note' })), catalog);
  assert.ok(plain.ok && plain.value.root.children![0]!.a11y?.hidden === true);
  const odd = validateView(view(hidden('x', { id: 'g', type: 'gone' }, { id: 'n', type: 'note' })), catalog, { recovery: 'isolate' });
  assert.equal(find(odd.diagnostics, 'a11y.hidden-focus'), undefined);
  assert.ok(find(odd.diagnostics, 'catalog.component'));
});

test('one defective child is contained while children that are no nodes refuse or keep their place', () => {
  const contained = validateView(view(box({ id: 'g', type: 'gone' }, { id: 'n', type: 'note', text: 'kept' })), catalog, { recovery: 'isolate', maxIsolated: 1 });
  assert.ok(contained.ok);
  assert.deepEqual(contained.value.root.children!.map(node => node.type), ['lyra-gen:isolated', 'note']);
  assert.equal(validateView(view(7), catalog, { recovery: 'isolate', requireIntactSection: true }).ok, false);
  assert.equal(validateView(view(box({ id: 'g', type: 'gone' })), catalog, { recovery: 'isolate', maxIsolated: Number.NaN }).ok, false);
});

test('a patch is checked against what the unchanged nodes already own', () => {
  const current = validateView(view(box({ id: 'left', type: 'box', props: { label: 'Left' }, children: [entry('a', '/a'), { id: 'c', type: 'chart' }] }, { id: 'right', type: 'box', children: [entry('b', '/b')] })), catalog);
  assert.ok(current.ok, JSON.stringify(current.diagnostics));
  for (const limits of [undefined, { maxComponents: 20 }]) assert.equal(validateView(current.value, catalog, limits ? { limits } : {}).ok, true, 'a known view is accepted again under other limits');
  const patch = (operations: unknown[]) => applyViewPatch(current.value, { surfaceId: 's', expectedRevision: 0, operations } as never, catalog);
  const taken = patch([{ op: 'replace', nodeId: 'a', node: entry('a', '/b') }]);
  assert.deepEqual([taken.ok, taken.diagnostics[0]?.code], [false, 'identity.binding']);
  const renamed = patch([{ op: 'replace', nodeId: 'a', node: entry('b', '/x') }]);
  assert.equal(renamed.ok, false);
  const free = patch([{ op: 'replace', nodeId: 'a', node: entry('a', '/x') }]);
  assert.ok(free.ok, JSON.stringify(free.diagnostics));
  assert.equal(free.value.root.children![1], current.value.root.children![1], 'an unchanged branch keeps its identity');
});


test('actions, generated bindings and odd owners are named without a readable neighbour', () => {
  const active = createCatalog({ ...catalog, id: 'active', actions: { save: { payload: { type: 'object', properties: {} } } }, components: { ...catalog.components,
    preset: { tag: 'div', properties: {}, expand: (node: LyraGenNode): LyraGenNode => ({ id: node.id, type: 'box', children: [{ id: `${node.id}--0`, type: 'field', bindings: { value: '/made' } }] }) } } } as unknown as LyraGenCatalog);
  const codes = (root: unknown) => validateView(view(root, active), active).diagnostics;
  for (const action of ['save', null, { name: 'save', run: 1 }, { name: 5 }, { name: 'gone' }]) assert.equal(find(codes({ id: 'root', type: 'clicky', action }), 'action.unknown')?.path, '/root/action', JSON.stringify(action));
  const taken = find(codes(box({ id: 'p', type: 'preset' }, entry('a', '/made'))), 'identity.binding');
  assert.equal(taken?.path, '/root/children/1/bindings/value');
  assert.match(taken!.hint!, /exactly one binding/u, 'the other binding is not written in the view');
  const hidden = (...children: unknown[]) => codes({ id: 'root', type: 'box', visible: { source: 'state', pointer: '/a', op: 'truthy' }, children });
  assert.deepEqual(hidden({ id: 7, type: 'field', bindings: { value: '/a' } }).map(item => [item.code, item.path]), [['identity.invalid', '/root/children/0/id']], 'an owner without a readable id is refused for its id');
  const owned = hidden({ id: 'n', type: 'note' }, entry('own', '/a'));
  assert.deepEqual(owned.map(item => [item.code, item.path]), [['visible.self-owned', '/root/visible']]);
  assert.match(owned[0]!.message, /control own /u);
});

test('a chart in nested titled boxes takes the name of the nearest one, in previews and in the finished view', () => {
  const short = createCatalog({ ...catalog, components: { ...catalog.components, chart: { ...catalog.components['chart']!, properties: { label: { type: 'string', maxLength: 5 } } } } } as unknown as LyraGenCatalog);
  const streamed = (outer: string, inner: string) => {
    const stream = createJsonViewStream({ catalog: short, progressive: { minCodeUnits: 0 } });
    const source = JSON.stringify(view({ id: 'root', type: 'box', props: { label: outer }, children: [{ id: 'in', type: 'box', props: { label: inner }, children: [{ id: 'c', type: 'chart' }, { id: 'n', type: 'note', text: 'N' }] }] }, short));
    let charts = 0;
    for (const character of source) if (JSON.stringify(stream.push(character).partial?.view ?? null).includes('"chart"')) charts++;
    const finished = stream.finish();
    return { charts: charts > 0, status: finished.status, problems: finished.diagnostics.map(item => [item.code, item.path]) };
  };
  // Only the name the chart takes has to fit its own label.
  assert.deepEqual(streamed('Outer title', 'Inner'), { charts: true, status: 'complete', problems: [] });
  assert.deepEqual(streamed('Outer', 'Inner title'), { charts: false, status: 'error', problems: [['a11y.invalid', '/root/children/0/children/0']] });
});

test('binding and read conflicts follow admission order and keep escaped member paths', () => {
  const root = { ...entry('field', '/value'), reads: { value: '/value', 'x/y~z': '/missing' }, liveReads: { value: '/live' }, itemReads: { value: '' } };
  const result = validateView(view(root), catalog);
  assert.deepEqual(result.diagnostics.map(({ code, path }) => [code, path]), [
    ['read.conflict', '/root/reads/value'],
    ['read.unknown', '/root/reads/x~1y~0z'],
    ['live.conflict', '/root/liveReads/value'],
    ['item.outside', '/root/itemReads'],
  ]);
});

test('the empty pointer reads a whole item only within a repeat template', () => {
  const template = { id: 'item', type: 'note', itemReads: { label: '' } };
  assert.equal(validateView(view({ ...box(template), repeat: { items: '/rows', key: '/id' } }), catalog).ok, true);
  for (const [member, code] of [['bindings', 'binding.pointer'], ['reads', 'read.pointer'], ['liveReads', 'live.pointer']] as const) {
    const result = validateView(view({ id: 'field', type: 'field', [member]: { value: '' } }), catalog);
    assert.deepEqual(result.diagnostics.map(d => d.code), [code]);
  }
});
