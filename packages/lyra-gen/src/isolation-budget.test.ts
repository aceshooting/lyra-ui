import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, initialCatalog } from './catalog.js';
import { validateView } from './runtime.js';
import type { LyraGenNode, LyraGenView } from './types.js';

const catalog = dashboardCatalog(initialCatalog);
const view = (children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'budget', revision: 0, root: { id: 'root', type: 'stack', children } });
const ok = (id: string): LyraGenNode => ({ id, type: 'text', text: id });
const bad = (id: string): LyraGenNode => ({ id, type: 'no-such-role' });
const section = (id: string, ...children: LyraGenNode[]): LyraGenNode => ({ id, type: 'stack', children });

test('isolation is unbounded unless maxIsolated or requireIntactSection is set', () => {
  const result = validateView(view([bad('a'), bad('b'), bad('c'), bad('d')]), catalog, { recovery: 'isolate' });
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.isolated?.length, 4);
});

test('maxIsolated rejects with an error diagnostic once more components are isolated than allowed', () => {
  const input = view([ok('keep'), bad('a'), bad('b'), bad('c')]);
  assert.equal(validateView(input, catalog, { recovery: 'isolate', maxIsolated: 3 }).ok, true);
  const result = validateView(input, catalog, { recovery: 'isolate', maxIsolated: 2 });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(d => d.code).filter(code => code === 'isolation.limit'), ['isolation.limit']);
  assert.equal(result.diagnostics.filter(d => d.code === 'catalog.component').length, 3);
  assert.equal(result.diagnostics.every(d => d.severity === 'error'), true);
  assert.equal(validateView(input, catalog, { maxIsolated: 0 }).ok, false);
});

test('requireIntactSection rejects when every top-level section holds an isolated component', () => {
  const partial = view([section('s1', ok('a'), bad('b')), section('s2', ok('c'))]);
  assert.equal(validateView(partial, catalog, { recovery: 'isolate', requireIntactSection: true }).ok, true);
  const all = view([section('s1', ok('a'), bad('b')), section('s2', bad('c')), bad('s3')]);
  assert.equal(validateView(all, catalog, { recovery: 'isolate' }).ok, true);
  const result = validateView(all, catalog, { recovery: 'isolate', requireIntactSection: true });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some(d => d.code === 'isolation.no-intact-section' && d.path === '' && d.severity === 'error'), true);
  assert.equal(validateView(view([]), catalog, { recovery: 'isolate', requireIntactSection: true }).ok, true);
});

test('components isolated by an earlier validation count against the budgets again', () => {
  const first = validateView(view([section('s1', bad('a')), section('s2', bad('b'))]), catalog, { recovery: 'isolate' });
  assert.ok(first.ok);
  const again = (options: Parameters<typeof validateView>[2]): string[] => validateView(first.value, catalog, { recovery: 'isolate', ...options }).diagnostics.filter(d => d.severity === 'error').map(d => d.code);
  assert.deepEqual([again({}), again({ maxIsolated: 2 }), again({ maxIsolated: 1 }), again({ requireIntactSection: true })], [[], [], ['isolation.limit'], ['isolation.no-intact-section']]);
});

test('a refusal over the budget stays within maxDiagnostics and still says why', () => {
  const result = validateView(view([bad('a'), bad('b'), bad('c')]), catalog, { recovery: 'isolate', maxIsolated: 1, limits: { maxDiagnostics: 3 } });
  assert.deepEqual([result.ok, result.diagnostics.map(d => d.code)], [false, ['catalog.component', 'catalog.component', 'isolation.limit']]);
});

test('props of null are admitted as no props', () => {
  const result = validateView(view([{ ...ok('a'), props: null } as unknown as LyraGenNode]), catalog);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.value.root.children, [ok('a')]);
});

test('a malformed root or child is refused with recovery too', () => {
  for (const root of [null, 7, { id: 'root', type: 'stack', children: [null] }]) {
    assert.equal(validateView({ ...view([]), root } as unknown as LyraGenView, catalog, { recovery: 'isolate', maxIsolated: 1 }).ok, false, JSON.stringify(root));
  }
});
