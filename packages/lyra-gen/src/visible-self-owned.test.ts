import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, initialCatalog } from './catalog.js';
import { validateView } from './runtime.js';
import type { LyraGenNode, LyraGenView } from './types.js';

const catalog = dashboardCatalog(initialCatalog);
const view = (children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'self', revision: 0, root: { id: 'root', type: 'stack', children } });
const checkbox = (id: string, pointer: string): LyraGenNode => ({ id, type: 'checkbox', text: id, bindings: { checked: pointer } } as never);
const when = { source: 'state', pointer: '/show', op: 'truthy' } as const;

test('a visible condition reading state owned inside its own node warns and names the control', () => {
  const result = validateView(view([{ id: 'group', type: 'stack', visible: when, children: [checkbox('toggle', '/show')] }]), catalog);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (!result.ok) return;
  assert.deepEqual(result.diagnostics.map(d => [d.code, d.path, d.severity]), [['visible.self-owned', '/root/children/0/visible', 'warning']]);
  assert.match(result.diagnostics[0]!.message, /toggle/u);
  const own = validateView(view([{ ...checkbox('self', '/show'), visible: when }]), catalog);
  assert.equal(own.ok && own.diagnostics[0]?.code, 'visible.self-owned');
  // Re-validating the accepted view must preserve warnings rather than hitting knownValid with diagnostics: [].
  const second = validateView(result.value, catalog);
  assert.equal(second.ok, true);
  assert.deepEqual(second.diagnostics.map(d => [d.code, d.path, d.severity]), [['visible.self-owned', '/root/children/0/visible', 'warning']]);
});

test('a condition on a sibling, or on state owned outside the node, does not warn', () => {
  const sibling = validateView(view([checkbox('toggle', '/show'), { id: 'group', type: 'stack', visible: when, children: [{ id: 'note', type: 'text', text: 'hi' }] }]), catalog);
  assert.deepEqual(sibling.ok && sibling.diagnostics, []);
  const other = validateView(view([checkbox('toggle', '/show'), { id: 'group', type: 'stack', visible: when, children: [checkbox('inner', '/other')] }]), catalog);
  assert.deepEqual(other.ok && other.diagnostics, []);
});
