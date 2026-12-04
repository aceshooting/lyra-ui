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
