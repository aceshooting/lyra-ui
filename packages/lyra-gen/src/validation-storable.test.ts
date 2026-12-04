import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LYRA_GEN_ISOLATED_TYPE } from './isolation.js';
import { validateView } from './runtime.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = {
  id: 'store', version: '1', components: {
    row: { tag: 'div', properties: {}, children: true },
    text: { tag: 'span', properties: {}, text: true },
    stat: { tag: 'b', properties: { label: { type: 'string', maxLength: 16 }, caption: { type: 'string' } }, required: ['label'] },
    kpi: { tag: 'div', properties: { count: { type: 'number' } }, required: ['count'], expand: node => ({ id: node.id, type: 'row', children: [{ id: `${node.id}--0`, type: 'text', text: 'v' }] }) },
  },
};
const view = (...children: unknown[]): LyraGenView => ({ version: '1', catalog: { id: 'store', version: '1' }, surfaceId: 's', revision: 3, root: { id: 'root', type: 'row', children } } as unknown as LyraGenView);
const json = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
// A misplaced member to normalize, a defective stat inside a nested row, a block to expand and a valid sibling.
const generated = view(
  { id: 'title', type: 'stat', label: 'Revenue' },
  { id: 'group', type: 'row', children: [{ id: 'broken', type: 'stat', props: { label: 'A label far longer than sixteen' } }, { id: 'kept', type: 'text', text: 'ok' }] },
  { id: 'k', type: 'kpi', props: { count: 1 } },
);

test('keepDefective returns a storable view that replays to the same accepted view and isolation', () => {
  const first = validateView(generated, catalog, { normalize: true, recovery: 'isolate', keepDefective: true });
  assert.ok(first.ok && first.storable && first.isolated, JSON.stringify(first.diagnostics));
  if (!first.ok || !first.storable) return;
  // Normalized, unexpanded and with the defective subtree still in place, as plain frozen JSON.
  const stored = first.storable;
  assert.equal(Object.isFrozen(stored) && Object.isFrozen(stored.root), true);
  assert.deepEqual(stored.root.children![0], { id: 'title', type: 'stat', props: { label: 'Revenue' } });
  assert.deepEqual(stored.root.children![1]!.children![0], { id: 'broken', type: 'stat', props: { label: 'A label far longer than sixteen' } });
  assert.equal(stored.root.children![2]!.type, 'kpi');
  assert.deepEqual(first.isolated.map(entry => [entry.nodeId, entry.path]), [['broken', '/root/children/1/children/0']]);
  assert.equal(first.value.root.children![1]!.children![0]!.type, LYRA_GEN_ISOLATED_TYPE);
  // Storage or transport round trip, then replay without normalization.
  const replay = validateView(json(stored), catalog, { recovery: 'isolate', keepDefective: true });
  assert.ok(replay.ok);
  if (!replay.ok) return;
  assert.deepEqual(json(replay.value), json(first.value));
  assert.deepEqual(json(replay.isolated), json(first.isolated));
  assert.deepEqual(json(replay.storable), json(stored));
  assert.equal(replay.diagnostics.some(diagnostic => diagnostic.code === 'node.normalized'), false);
  // The stored form still isolates under strict hosts' expectations: strict replay rejects it.
  assert.equal(validateView(json(stored), catalog).ok, false);
});

test('keepDefective works without normalize, is absent by default and on failure', () => {
  const clean = view({ id: 'a', type: 'text', text: 'x' });
  const plain = validateView(clean, catalog, { keepDefective: true });
  assert.ok(plain.ok && plain.storable);
  if (plain.ok) assert.deepEqual(json(plain.storable), json(clean));
  assert.equal('storable' in validateView(clean, catalog), false);
  assert.equal('storable' in validateView(clean, catalog, { normalize: true }), false);
  const rejected = validateView(view({ id: 'a', type: 'stat', props: { label: 'x'.repeat(20) } }), catalog, { keepDefective: true });
  assert.equal(rejected.ok, false);
  assert.equal('storable' in rejected, false);
  const node: LyraGenNode = { id: 'a', type: 'nope' };
  assert.equal(validateView(view(node), catalog, { recovery: 'isolate', keepDefective: true }).ok, true);
});
