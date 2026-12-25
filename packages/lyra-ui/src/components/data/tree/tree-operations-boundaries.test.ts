import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tree.js';
import '../../lr-tree-item.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraTreeNodeData } from './tree-types.js';
import {
  evaluatePointerTreeReorder, findTreeDataItem, isActiveTreeNodeReachable, isEnabledReachableTreeId, subtreeContainsTreeId,
  type PendingPointerTreeReorder,
} from './tree-operations.js';

type Siblings = { parent: LyraTreeItem | null; siblings: LyraTreeItem[]; index: number };

async function authored() {
  const mount = await fixture<HTMLDivElement>(html`<div><lr-tree label="Topics">
    <lr-tree-item id="parent" label="Parent"><lr-tree-item id="child" label="Child"></lr-tree-item></lr-tree-item>
    <lr-tree-item id="sibling" label="Sibling"></lr-tree-item></lr-tree></div>`);
  const tree = mount.querySelector('lr-tree')!;
  await tree.updateComplete;
  const item = (id: string) => mount.querySelector<LyraTreeItem>(`#${id}`)!;
  return { tree, item };
}

describe('tree operations', () => {
  it('finds an ID only below the given item', async () => {
    const { item } = await authored();
    const parent = item('parent');
    expect(subtreeContainsTreeId(parent, item('child').nodeId, 100)).to.equal(true);
    expect(subtreeContainsTreeId(parent, item('sibling').nodeId, 100)).to.equal(false);
    expect(subtreeContainsTreeId(parent, null, 100)).to.equal(false);
    expect(subtreeContainsTreeId(parent, item('child').nodeId, 0)).to.equal(false);
  });

  it('visits a record that is listed twice or contains itself once', () => {
    const loop: { id: string; label: string; children: LyraTreeNodeData[] } = { id: 'loop', label: 'Loop', children: [] };
    loop.children.push(loop);
    const data = [loop, loop, { id: 'last', label: 'Last' }] as LyraTreeNodeData[];
    expect(findTreeDataItem(data, 'last')?.label).to.equal('Last');
    expect(findTreeDataItem(data, 'absent')).to.equal(undefined);
    const expandAll = { read: () => 'open' } as unknown as Parameters<typeof isEnabledReachableTreeId>[2];
    expect(isEnabledReachableTreeId(data, 'last', expandAll)).to.equal(true);
  });

  it('treats an active row inside a collapsed or disabled branch as unreachable', async () => {
    const { tree, item } = await authored();
    const reachable = () => isActiveTreeNodeReachable(tree, item('child'), item('child').nodeId, () => true);
    expect(reachable()).to.equal(false);
    item('parent').expanded = true;
    await item('parent').updateComplete;
    expect(reachable()).to.equal(true);
    item('parent').disabled = true;
    await item('parent').updateComplete;
    expect(reachable()).to.equal(false);
  });

  it('rejects a pointer move whose anchor is not next to the moved row', async () => {
    const { item } = await authored();
    const [parent, sibling] = [item('parent'), item('sibling')];
    const [a, b] = [parent.nodeId, sibling.nodeId];
    const request = {
      sourceOrder: [a, b], targetOrder: [a, b],
      detail: { nodeId: a, targetNodeId: b, fromParentNodeId: null, toParentNodeId: null, toIndex: 1, position: 'after' },
    } as unknown as PendingPointerTreeReorder;
    const evaluate = (siblings: LyraTreeItem[], position: 'before' | 'after') => evaluatePointerTreeReorder(
      { ...request, detail: { ...request.detail, position } }, [parent, sibling],
      (node): Siblings => ({ parent: null, siblings, index: siblings.indexOf(node) }), () => [b, a]);
    expect(evaluate([sibling, parent], 'after')).to.deep.equal({ label: 'Parent', index: 2, total: 2 });
    expect(evaluate([sibling, parent], 'before')).to.equal('reject');
  });
});
