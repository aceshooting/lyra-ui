import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, initialCatalog } from './catalog.js';
import { validateView } from './runtime.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';

const catalog = dashboardCatalog(initialCatalog);
const view = (source: LyraGenCatalog, children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: source.id, version: source.version }, surfaceId: 'a11y', revision: 0, root: { id: 'root', type: 'stack', children } });
const text: LyraGenNode = { id: 'note', type: 'text', text: 'Decorative flourish' };
const button: LyraGenNode = { id: 'go', type: 'button', props: { accessibleLabel: 'Go' }, text: 'Go' };

test('a11y.hidden is removed with a warning from a container that holds a focusable control', () => {
  const result = validateView(view(catalog, [{ id: 'group', type: 'stack', a11y: { hidden: true, description: 'Actions' }, children: [text, button] }]), catalog);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.diagnostics.map(d => [d.code, d.path, d.severity]), [['a11y.hidden-focus', '/root/children/0/a11y/hidden', 'warning']]);
  assert.deepEqual(result.value.root.children![0]!.a11y, { description: 'Actions' });
});

test('a11y.hidden is removed from roles whose own element renders focusable controls', () => {
  for (const node of [
    { id: 'p', type: 'panel', props: { label: 'Revenue' }, a11y: { hidden: true }, children: [text] },
    { id: 't', type: 'table', props: { caption: 'Rows', columns: [{ key: 'c0', label: 'A' }], rows: [] }, a11y: { hidden: true } },
  ] as LyraGenNode[]) {
    const result = validateView(view(catalog, [node]), catalog);
    assert.equal(result.ok, true, node.type);
    if (!result.ok) continue;
    assert.equal(result.diagnostics[0]?.code, 'a11y.hidden-focus', node.type);
    assert.equal(Object.hasOwn(result.value.root.children![0]!, 'a11y'), false, node.type);
  }
});

test('decorative content without focusable descendants stays hidden and the view object is kept', () => {
  const source = view(catalog, [{ id: 'group', type: 'stack', a11y: { hidden: true }, children: [text] }]);
  const result = validateView(source, catalog);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.value.root.children![0]!.a11y?.hidden, true);
});

