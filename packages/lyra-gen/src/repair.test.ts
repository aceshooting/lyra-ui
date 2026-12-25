import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRepairRequest, LyraGenRepairSession } from './repair.js';
import { validateView, type LyraGenPatch } from './runtime.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';
const catalog: LyraGenCatalog = { id: 'test', version: '1', components: { text: { tag: 'span', text: true, properties: {} } } };
const view: LyraGenView = { version: '1', catalog: { id: 'test', version: '1' }, surfaceId: 'surface', revision: 0, root: { id: 'text', type: 'text', text: 'Old' } };
test('repair budgets and revision preconditions prevent stale or expanded-scope writes', () => {
  const request = createRepairRequest(view, ['text'], [{ code: 'a11y.name', path: '/root', message: 'Name required.', severity: 'error' }]);
  assert.equal(request.ok, true); if (!request.ok) return;
  const patch = { surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace' as const, nodeId: 'text', node: { id: 'text', type: 'text', text: 'Fixed' } }] };
  const repair = new LyraGenRepairSession(request.value, { maxAttempts: 2, maxTokens: 10 });
  assert.equal(repair.apply({ ...view, revision: 1 }, patch, catalog, 1).ok, false);
  assert.equal(repair.apply(view, patch, catalog, 1).ok, true);
  assert.equal(repair.apply(view, patch, catalog, 1).ok, false);
  assert.equal(new LyraGenRepairSession(request.value, { maxTokens: 1 }).apply(view, patch, catalog, 2).ok, false);
  assert.equal(createRepairRequest(view, ['text'], [{ code: 'identity.duplicate', path: '/root', message: 'Duplicate.', severity: 'error' }]).ok, false);
});
test('the elapsed-time budget follows the monotonic clock, whatever happens to the wall clock', () => {
  const request = createRepairRequest(view, ['text'], [{ code: 'a11y.name', path: '/root', message: 'Name required.', severity: 'error' }]);
  assert.equal(request.ok, true); if (!request.ok) return;
  const patch = { surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace' as const, nodeId: 'text', node: { id: 'text', type: 'text', text: 'Fixed' } }] };
  const wall = Date.now;
  let time = 1000;
  try {
    Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => time });
    for (const { elapsed, jump, ok } of [{ elapsed: 50, jump: 3_600_000, ok: true }, { elapsed: 101, jump: -3_600_000, ok: false }]) {
      const repair = new LyraGenRepairSession(request.value, { maxElapsedMs: 100 });
      time += elapsed;
      Date.now = () => wall() + jump;
      const result = repair.apply(view, patch, catalog, 1);
      Date.now = wall;
      assert.equal(result.ok, ok);
      if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'repair.limit');
    }
  } finally { Date.now = wall; delete (performance as { now?: unknown }).now; }
});
test('content-only rejected boundaries can be repaired, authority failures cannot', () => {
  const boundedCatalog: LyraGenCatalog = { id: 'test', version: '1', components: { text: { tag: 'span', properties: { label: { type: 'string' } } } } };
  const invalid = { ...view, root: { id: 'text', type: 'text', props: { label: 42 } } };
  const request = createRepairRequest(invalid, ['text'], [{ code: 'schema.type', path: '/root/props/label', message: 'Expected string.', severity: 'error' }]);
  assert.equal(request.ok, true); if (!request.ok) return;
  const patch = { surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace' as const, nodeId: 'text', node: { id: 'text', type: 'text', props: { label: 'Fixed' } } }] };
  assert.equal(new LyraGenRepairSession(request.value).apply(invalid, patch, boundedCatalog, 1).ok, true);
  for (const code of ['identity.duplicate', 'view.catalog', 'action.unknown', 'binding.unknown', 'state.unauthorized']) {
    assert.equal(createRepairRequest(view, ['text'], [{ code, path: '/root', message: 'Forbidden.', severity: 'error' }]).ok, false);
  }
});

test('repair sessions reject malformed requests in constructor and overlapping ancestor/descendant replacements on rejected views', () => {
  assert.throws(() => new LyraGenRepairSession({
    surfaceId: 'surface', expectedRevision: 0,
    nodes: [null as unknown as LyraGenView['root']],
    diagnostics: [{ code: 'a11y.name', path: '/root', message: 'x', severity: 'error' }],
  }), TypeError);
  assert.throws(() => new LyraGenRepairSession({
    surfaceId: '', expectedRevision: 0,
    nodes: [{ id: 'text', type: 'text' }],
    diagnostics: [{ code: 'a11y.name', path: '/root', message: 'x', severity: 'error' }],
  }), TypeError);
  assert.throws(() => new LyraGenRepairSession({
    surfaceId: 'surface', expectedRevision: -1,
    nodes: [{ id: 'text', type: 'text' }],
    diagnostics: [{ code: 'a11y.name', path: '/root', message: 'x', severity: 'error' }],
  }), TypeError);

  const treeCatalog: LyraGenCatalog = {
    id: 'test', version: '1',
    components: {
      box: { tag: 'div', properties: { title: { type: 'string' } }, children: true },
      text: { tag: 'span', properties: { label: { type: 'string' } } },
    },
  };
  const rejected: LyraGenView = {
    version: '1', catalog: { id: 'test', version: '1' }, surfaceId: 'surface', revision: 0,
    root: {
      id: 'root', type: 'box',
      children: [{ id: 'parent', type: 'box', props: { title: 1 as unknown as string }, children: [{ id: 'child', type: 'text', props: { label: 2 as unknown as string } }] }],
    },
  };
  const request = createRepairRequest(rejected, ['parent', 'child'], [
    { code: 'schema.type', path: '/root/children/0/props/title', message: 'Expected string.', severity: 'error' },
    { code: 'schema.type', path: '/root/children/0/children/0/props/label', message: 'Expected string.', severity: 'error' },
  ]);
  assert.equal(request.ok, true);
  if (!request.ok) return;
  const overlapping: LyraGenPatch = {
    surfaceId: 'surface', expectedRevision: 0,
    operations: [
      { op: 'replace', nodeId: 'parent', node: { id: 'parent', type: 'box', props: { title: 'Ok' }, children: [{ id: 'child', type: 'text', props: { label: 'Ok' } }] } },
      { op: 'replace', nodeId: 'child', node: { id: 'child', type: 'text', props: { label: 'Other' } } },
    ],
  };
  const session = new LyraGenRepairSession(request.value);
  const res = session.apply(rejected, overlapping, treeCatalog, 1);
  assert.equal(res.ok, false);
  assert.equal(res.diagnostics[0]?.code, 'identity.conflict');

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const hostileRes = new LyraGenRepairSession(request.value).apply(revoked.proxy as unknown as LyraGenView, overlapping, treeCatalog, 1);
  assert.equal(hostileRes.ok, false);
});

test('a request names existing, distinct, bounded nodes', () => {
  const problem = { code: 'a11y.name', path: '/root', message: 'Name required.', severity: 'error' as const };
  const code = (at: LyraGenView, ids: string[], diagnostics: unknown[] = [problem]): string => createRepairRequest(at, ids, diagnostics as never).diagnostics[0]?.code ?? 'ok';
  for (const ids of [[], ['text', 'text'], ['gone'], Array.from({ length: 33 }, (_, index) => `n${index}`)]) assert.equal(code(view, ids), 'repair.scope', JSON.stringify(ids).slice(0, 40));
  assert.equal(code(view, ['text'], [{ ...problem, code: 'schema.type', path: 7 }]), 'repair.forbidden', 'a value problem needs the property it is in');
  for (const diagnostics of [[], [null], ['a11y.name'], [{ ...problem, code: 7 }]]) assert.equal(code(view, ['text'], diagnostics), 'repair.forbidden');
  assert.match(code({ ...view, root: { ...view.root, text: 'x'.repeat(100_000) } }, ['text']), /^limit\./u);
});

test('a session refuses malformed requests, boundaries and answers by code', () => {
  for (const request of [null, [], 'x', () => 1]) assert.throws(() => new LyraGenRepairSession(request as never), TypeError);
  const strict: LyraGenCatalog = { id: 'test', version: '1', components: { text: { tag: 'span', properties: { label: { type: 'string' } } } } };
  const invalid = { ...view, root: { id: 'text', type: 'text', props: { label: 42 } } };
  const request = createRepairRequest(invalid, ['text'], [{ code: 'schema.type', path: '/root/props/label', message: 'Expected string.', severity: 'error' }]);
  assert.ok(request.ok);
  const node = { id: 'text', type: 'text', props: { label: 'Fixed' } };
  const envelope = { surfaceId: 'surface', expectedRevision: 0 };
  const good = { ...envelope, operations: [{ op: 'replace', nodeId: 'text', node }] };
  const code = (current: unknown, patch: unknown): string => new LyraGenRepairSession(request.value).apply(current as LyraGenView, patch as LyraGenPatch, strict, 1).diagnostics[0]?.code ?? 'ok';
  const accepted = validateView({ ...invalid, root: node }, strict); assert.ok(accepted.ok);
  for (const [current, patch, expected] of [
    [invalid, good, 'ok'], [accepted.value, good, 'ok'], [[], good, 'revision.conflict'], [null, good, 'revision.conflict'],
    [invalid, { ...good, extra: 1 }, 'patch.invalid'], [invalid, { ...envelope, operations: [] }, 'patch.invalid'],
    [invalid, { ...envelope, operations: [{ ...good.operations[0], extra: 1 }] }, 'patch.invalid'],
    [invalid, { ...envelope, operations: [{ op: 'replace', nodeId: 'text', node: { ...node, id: 'other' } }] }, 'identity.conflict'],
    [invalid, { ...envelope, operations: [good.operations[0], good.operations[0]] }, 'identity.conflict'],
    [invalid, { ...envelope, surfaceId: 'other', operations: good.operations }, 'revision.conflict'],
    [invalid, { ...envelope, operations: [{ op: 'remove', nodeId: 'text' }] }, 'repair.scope'],
    [{ ...invalid, catalog: { id: 'test', version: '9' } }, good, 'repair.forbidden'],
  ] as const) assert.equal(code(current, patch), expected, JSON.stringify([current, patch]));
  assert.notEqual(code(invalid, { ...good, operations: [() => 1] }), 'ok');
});
