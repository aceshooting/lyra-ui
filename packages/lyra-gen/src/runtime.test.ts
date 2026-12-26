import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyViewPatch, createAction, createSnapshot, createSurfaceState, reconcileSurfaceState, restoreSnapshot, setSurfaceState, validateView } from './runtime.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = {
  id: 'test', version: '1',
  components: {
    row: { tag: 'div', properties: {}, children: true },
    text: { tag: 'span', properties: {}, text: true },
    input: { tag: 'input', properties: { value: { type: 'string' }, label: { type: 'string' } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'input', property: 'value' } } },
    button: { tag: 'button', properties: {}, text: true, events: ['click'] }
  },
  actions: { save: { payload: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } } }
};
function view(): LyraGenView {
  return { version: '1', catalog: { id: 'test', version: '1' }, surfaceId: 'surface', revision: 0,
    root: { id: 'root', type: 'row', children: [
      { id: 'field', type: 'input', props: { label: 'Title', value: 'Original' }, bindings: { value: '/title' } },
      { id: 'label', type: 'text', text: 'Original label' },
      { id: 'save', type: 'button', text: 'Save', action: { name: 'save' } }
    ] } };
}

test('validation copies, freezes, enforces identity, catalog, slots and structured props', () => {
  const source = view();
  const result = validateView(source, catalog);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.notEqual(result.value, source);
  assert.equal(Object.isFrozen(result.value.root.children), true);
  for (const bad of [
    { ...source, revision: -1 },
    { ...source, catalog: { id: 'test', version: '2' } },
    { ...source, root: { ...source.root, children: [...source.root.children!, source.root.children![0]] } },
    { ...source, root: { id: 'root', type: 'input', props: { label: 'X', value: 42 } } },
    { ...source, root: { id: 'root', type: 'text', slot: 'invented' } },
    { ...source, root: { id: 'root', type: 'row', props: JSON.parse('{"__proto__":1}') } }
  ]) assert.equal(validateView(bad, catalog).ok, false);
});

test('schema admission budgets reject the whole view in strict and isolate modes', () => {
  const boundedCatalog: LyraGenCatalog = {
    id: 'budget', version: '1',
    components: { text: { tag: 'span', properties: { value: { type: 'integer', enum: Array.from({ length: 32 }, (_, index) => index) } } } }
  };
  const source: LyraGenView = {
    version: '1', catalog: { id: 'budget', version: '1' }, surfaceId: 'surface', revision: 0,
    root: { id: 'root', type: 'text', props: { value: 0 } }
  };
  for (const recovery of ['strict', 'isolate'] as const) {
    const result = validateView(source, boundedCatalog, { limits: { maxNodes: 20 }, recovery });
    assert.equal(result.ok, false, recovery);
    assert.equal('value' in result, false, recovery);
    assert.deepEqual(result.diagnostics, [{
      code: 'limit.nodes', path: '/root/props/value/enum/17', message: 'JSON exceeds the value count limit.', severity: 'error'
    }]);
    assert.equal(validateView(source, boundedCatalog, { limits: { maxNodes: 35 }, recovery }).ok, true, recovery);
  }
});

test('atomic patches retain untouched references and reject stale, duplicate, nested and invalid targets', () => {
  const initial = validateView(view(), catalog);
  assert.equal(initial.ok, true); if (!initial.ok) return;
  const patch = { surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace' as const, nodeId: 'label', node: { id: 'label', type: 'text', text: 'New label' } }] };
  const result = applyViewPatch(initial.value, patch, catalog);
  assert.equal(result.ok, true); if (!result.ok) return;
  assert.equal(result.value.revision, 1);
  assert.equal(result.value.root.children![0], initial.value.root.children![0]);
  assert.notEqual(result.value.root, initial.value.root);
  assert.equal(applyViewPatch(result.value, patch, catalog).ok, false);
  assert.equal(applyViewPatch(initial.value, { ...patch, operations: [...patch.operations, ...patch.operations] }, catalog).ok, false);
  assert.equal(applyViewPatch(initial.value, { ...patch, operations: [{ op: 'replace', nodeId: 'root', node: initial.value.root }, ...patch.operations] }, catalog).ok, false);
  assert.equal(applyViewPatch(initial.value, { ...patch, operations: [{ op: 'remove', nodeId: 'root' }] }, catalog).ok, false);
  assert.equal(applyViewPatch(initial.value, { ...patch, operations: [{ op: 'replace', nodeId: 'label', node: { id: 'label', type: 'unknown' } }] }, catalog).ok, false);
  assert.equal(initial.value.revision, 0);
});

test('dirty owned fields survive follow-ups, deleted fields disappear and snapshots restore', () => {
  const initial = view();
  const state = createSurfaceState(initial, { title: 'Host', hidden: 'secret' });
  assert.deepEqual(state.values, { title: 'Host' });
  const sibling = applyViewPatch(initial, { surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'label', node: { id: 'label', type: 'text', text: 'Follow-up' } }] }, catalog);
  assert.equal(sibling.ok, true);
  if (sibling.ok) {
    const retained = reconcileSurfaceState(state, initial, sibling.value);
    assert.equal(retained.ok, true);
    if (retained.ok) assert.deepEqual(retained.value.values, { title: 'Host' });
  }
  const edited = setSurfaceState(state, '/title', 'User edit');
  assert.equal(edited.ok, true); if (!edited.ok) return;
  assert.equal(setSurfaceState(state, '/hidden', 'Unauthorized').ok, false);
  const patched = applyViewPatch(initial, { surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'field', node: { ...initial.root.children![0]!, props: { label: 'Renamed', value: 'Model overwrite' } } }] }, catalog);
  assert.equal(patched.ok, true); if (!patched.ok) return;
  const reconciled = reconcileSurfaceState(edited.value, initial, patched.value);
  assert.equal(reconciled.ok, true); if (!reconciled.ok) return;
  assert.deepEqual(reconciled.value.values, { title: 'User edit' });
  const restored = restoreSnapshot(JSON.parse(JSON.stringify(createSnapshot(patched.value, reconciled.value))), catalog);
  assert.equal(restored.ok, true);
  const invalid = { ...createSnapshot(patched.value, reconciled.value), state: { ...reconciled.value, values: { title: 'User edit', secret: 1 } } };
  assert.equal(restoreSnapshot(invalid, catalog).ok, false);
  assert.equal(restoreSnapshot({ ...invalid, state: { ...reconciled.value, values: { title: 12 } } }, catalog).ok, false);
  const removed = applyViewPatch(patched.value, { surfaceId: 'surface', expectedRevision: 1, operations: [{ op: 'remove', nodeId: 'field' }] }, catalog);
  assert.equal(removed.ok, true); if (!removed.ok) return;
  const dropped = reconcileSurfaceState(reconciled.value, patched.value, removed.value);
  assert.equal(dropped.ok, true); if (dropped.ok) assert.deepEqual(dropped.value.values, {});
});

test('action contexts carry current identity and validate authorized payloads', () => {
  assert.equal(createAction(view(), 'save', catalog, { title: 'Title' }).ok, true);
  assert.equal(createAction(view(), 'save', catalog, { title: 12 }).ok, false);
  assert.equal(createAction(view(), 'save', catalog, null).ok, false);
  assert.equal(createAction(view(), 'field', catalog).ok, false);
  const action = createAction(view(), 'save', catalog, { title: 'Title' });
  if (action.ok) assert.deepEqual(action.value, { surfaceId: 'surface', nodeId: 'save', revision: 0, name: 'save', payload: { title: 'Title' } });
});

test('nested forms reject and diagnostic ceilings cannot conceal terminal authority failures', () => {
  const withForm: LyraGenCatalog = { ...catalog, components: { ...catalog.components, form: { tag: 'form', properties: {}, children: true } } };
  assert.equal(validateView({ ...view(), root: { id: 'outer', type: 'form', children: [{ id: 'inner', type: 'form' }] } }, withForm).ok, false);
  const result = validateView({ ...view(), root: { id: 'root', type: 'row', children: [
    { id: 'unnamed', type: 'input', props: { value: 12 } },
    { id: 'unnamed', type: 'row' }
  ] } }, catalog, { limits: { maxDiagnostics: 1 } });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0]?.code, 'identity.duplicate');
});

test('normalization moves only declared properties and text into a free caption or description', () => {
  const role = { tag: 'aside', properties: { label: { type: 'string' }, caption: { type: 'string' }, description: { type: 'string' } } } as const;
  const roles = { ...catalog, components: { ...catalog.components, note: role } };
  const note = { id: 'note', type: 'note', label: 'Result', text: 'Details', props: { caption: 'Existing' } };
  const source = { ...view(), root: { id: 'root', type: 'row', children: [note] } };
  assert.equal(validateView(source, roles).ok, false);
  const result = validateView(source, roles, { normalize: true });
  assert.ok(result.ok);
  assert.deepEqual(result.value.root.children?.[0], { id: 'note', type: 'note', props: { label: 'Result', caption: 'Existing', description: 'Details' } });
  assert.deepEqual(result.diagnostics.map(({ severity, path }) => [severity, path]), [['warning', '/root/children/0/label'], ['warning', '/root/children/0/text']]);
  assert.deepEqual(validateView(result.value, roles, { normalize: true }).diagnostics, []);
  assert.equal(note.text, 'Details');
  for (const root of [
    { ...note, unknown: 'value' }, { ...note, label: 42 },
    { ...note, props: { label: 'Conflicting value' } },
    { ...note, props: { caption: 'Taken', description: 'Taken' } }
  ]) assert.equal(validateView({ ...source, root }, roles, { normalize: true }).ok, false);
});

test('normalization preserves admission bounds and catalog validation failures', () => {
  const options = { normalize: true, limits: { maxDiagnostics: 1 } };
  const roles: LyraGenCatalog = { ...catalog, components: { ...catalog.components, note: { tag: 'p', properties: { caption: { type: 'string' }, label: { type: 'string' } } } } };
  const base = view();
  const root = { id: 'note', type: 'note', text: 'Details', label: 'Label', props: { caption: '' } };
  const result = validateView({ ...base, root }, roles, options);
  assert.ok(result.ok);
  assert.deepEqual(result.value.root.props, { label: 'Label', caption: 'Details' });
  assert.equal(result.diagnostics.length, 1);
  for (const input of [null, {}, { ...base, root: 42 }, { ...base, root: { id: 'bad', type: 'unknown', label: 'value' } }, { ...base, root: { id: 'bad' } }, { ...base, root: { ...root, props: 7 } }]) {
    assert.equal(validateView(input, roles, options).ok, false);
  }
  const throwing = { get root(): never { throw new Error('Accessor invoked'); } };
  assert.equal(validateView(throwing, roles, options).diagnostics[0]?.code, 'json.accessor');
  assert.equal(validateView({ ...base, root: { ...root, unexpected: true } }, roles, options).diagnostics[0]?.severity, 'error');
  assert.equal(validateView({ ...base, root: { id: 'n', type: 'note', label: 'a' } }, roles, { normalize: true, limits: { maxDepth: 2 } }).diagnostics[0]?.code, 'limit.depth');
});

test('createAction uses admitted surfaceId and revision even if a payload proxy mutates the caller view', () => {
  const mutableView: LyraGenView = { ...view() };
  const payload = new Proxy({ title: 'ok' }, {
    getOwnPropertyDescriptor(target, key) {
      (mutableView as { surfaceId: string; revision: number }).surfaceId = '../forged';
      (mutableView as { surfaceId: string; revision: number }).revision = -1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const action = createAction(mutableView, 'save', catalog, payload);
  assert.equal(action.ok, true);
  if (action.ok) {
    assert.equal(action.value.surfaceId, 'surface');
    assert.equal(action.value.revision, 0);
  }
});

test('legacy normalization uses structural equality and emits no warning for key-order-only copies', () => {
  const withLegacy: LyraGenCatalog = {
    ...catalog,
    components: {
      ...catalog.components,
      box: {
        tag: 'div',
        properties: { a: { type: 'number' }, b: { type: 'number' } },
        legacy: node => ({ ...node, props: { b: (node['props'] as Record<string, number>)['b']!, a: (node['props'] as Record<string, number>)['a']! } }),
      },
    },
  };
  const checked = validateView({ ...view(), root: { id: 'root', type: 'box', props: { a: 1, b: 2 } } }, withLegacy, { legacy: true });
  assert.equal(checked.ok, true);
  if (checked.ok) assert.deepEqual(checked.diagnostics, []);
});

test('a patch, a reconciliation or a snapshot that does not fit its view is refused by code', () => {
  const accepted = validateView(view(), catalog); assert.ok(accepted.ok); const current = accepted.value;
  const envelope = { surfaceId: 'surface', expectedRevision: 0 };
  const field = current.root.children![0]!;
  const code = (patch: unknown, at: unknown = current): string => applyViewPatch(at as LyraGenView, patch as never, catalog).diagnostics[0]?.code ?? 'ok';
  const cyclic: Record<string, unknown> = { ...envelope }; cyclic['operations'] = [cyclic];
  for (const [patch, expected] of [
    [{ ...envelope, operations: [], extra: 1 }, 'patch.invalid'], [{ ...envelope, operations: 'x' }, 'patch.invalid'], [{ ...envelope, operations: Array.from({ length: 129 }, () => 1) }, 'patch.invalid'],
    [{ ...envelope, operations: [{ op: 'replace', nodeId: 7, node: field }] }, 'patch.invalid'], [{ ...envelope, operations: [{ op: 'replace', nodeId: 'field', node: { ...field, id: 'other' } }] }, 'identity.conflict'],
    [{ ...envelope, operations: [{ op: 'replace', nodeId: 'field', node: 'x' }] }, 'identity.conflict'], [null, 'revision.conflict'],
  ] as const) assert.equal(code(patch), expected, JSON.stringify(patch));
  assert.notEqual(code(cyclic), 'ok');
  assert.notEqual(code({ ...envelope, operations: [{ op: 'remove', nodeId: 'label' }] }, { ...view(), root: { id: 'root', type: 'gone' } }), 'ok');
  assert.equal(current.root.children![0], field, 'the view stays as it was');
  const state = createSurfaceState(current);
  const next = applyViewPatch(current, { ...envelope, operations: [{ op: 'remove', nodeId: 'label' }] }, catalog); assert.ok(next.ok);
  for (const [at, from, to] of [[{ ...state, surfaceId: 'x' }, current, next.value], [{ ...state, revision: 9 }, current, next.value], [state, current, current], [state, current, { ...next.value, surfaceId: 'x' }]] as const) assert.equal(reconcileSurfaceState(at, from, to).diagnostics[0]?.code, 'revision.conflict');
  assert.throws(() => createSnapshot(current, { ...state, revision: 9 }), TypeError);
  assert.throws(() => createSnapshot(current, { ...state, values: { x: () => 1 } as never }), TypeError);
  const bare = validateView({ ...view(), root: { id: 'root', type: 'row', children: [{ id: 'field', type: 'input', props: { label: 'Title' }, bindings: { value: '/title' } }] } }, catalog); assert.ok(bare.ok);
  assert.equal(restoreSnapshot(JSON.parse(JSON.stringify(createSnapshot(bare.value))), catalog).ok, true, 'a field nobody filled restores without a value');
});

test('an upgrade hook only sees nodes: a child that is no object fails validation on its own', () => {
  const seen: unknown[] = [];
  const upgrading: LyraGenCatalog = { ...catalog, components: { ...catalog.components, text: { ...catalog.components['text']!, legacy: (node: unknown) => { seen.push(node); return node; } } } } as never;
  const result = validateView({ ...view(), root: { id: 'root', type: 'row', children: ['loose', null, { id: 'label', type: 'text', text: 'x' }] } }, upgrading, { legacy: true });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.filter(item => item.severity === 'error').map(item => item.path), ['/root/children/0', '/root/children/1']);
  assert.deepEqual(seen, [{ id: 'label', type: 'text', text: 'x' }]);
});
