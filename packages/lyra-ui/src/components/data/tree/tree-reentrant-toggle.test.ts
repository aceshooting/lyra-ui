import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tree.js';
import type { LyraTree } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

const data = [
  { id: 'a', label: 'Alpha', children: [{ id: 'a1', label: 'Alpha one' }] },
  { id: 'b', label: 'Bravo', children: [{ id: 'b1', label: 'Bravo one' }] },
  { id: 'c', label: 'Charlie', children: [{ id: 'c1', label: 'Charlie one' }] },
];

it('reports only the final state when an lr-expand listener collapses the node again', async () => {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Contents" .data=${data}></lr-tree>`);
  const [first] = [...tree.children] as LyraTreeItem[];
  const toggles: boolean[] = [];
  tree.addEventListener('lr-node-toggle', event => toggles.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded));
  first!.addEventListener('lr-expand', () => first!.collapse(), { once: true });
  first!.expand();
  await tree.updateComplete;
  expect(first!.expanded).to.equal(false);
  // The superseded expansion never announces itself as a toggle; only the collapse does.
  expect(toggles).to.deep.equal([false]);
});

it('stops an expandAll() walk that a listener supersedes with collapseAll()', async () => {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Contents" .data=${data}></lr-tree>`);
  const branches = [...tree.children] as LyraTreeItem[];
  const bulk: { expanded: boolean; nodeIds: readonly string[] }[] = [];
  tree.addEventListener('lr-bulk-toggle', event => bulk.push((event as CustomEvent).detail));
  let collapsing: Promise<void> | undefined;
  branches[0]!.addEventListener('lr-expand', () => { collapsing = tree.collapseAll(); }, { once: true });
  await tree.expandAll();
  await collapsing;
  await tree.updateComplete;
  expect(branches.map(branch => branch.expanded)).to.deep.equal([false, false, false]);
  // The interrupted expansion reports nothing; the collapse owns the outcome.
  expect(bulk.some(detail => detail.expanded)).to.equal(false);
});
