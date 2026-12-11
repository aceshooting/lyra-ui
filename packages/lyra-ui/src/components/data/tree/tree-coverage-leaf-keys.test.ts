import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-tree.js';
import type { LyraTree } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraTreeNodeData } from './tree-types.js';

const data: readonly LyraTreeNodeData[] = [
  {
    id: 'docs',
    label: 'Documents',
    children: [
      { id: 'docs/report', label: 'Report' },
      { id: 'docs/draft', label: 'Draft', disabled: true },
    ],
  },
  { id: 'notes', label: 'Notes' },
];

function allItems(root: ParentNode): LyraTreeItem[] {
  const found: LyraTreeItem[] = [];
  for (const candidate of root.querySelectorAll<LyraTreeItem>('lr-tree-item')) {
    found.push(candidate);
    if (candidate.shadowRoot) found.push(...allItems(candidate.shadowRoot));
  }
  return found;
}
const item = (tree: LyraTree, id: string): LyraTreeItem =>
  [...allItems(tree), ...(tree.shadowRoot ? allItems(tree.shadowRoot) : [])].find((candidate) => candidate.nodeId === id)!;
const focusedId = (): string | undefined => {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return (active as LyraTreeItem | null)?.nodeId;
};

describe('<lr-tree> leaf keyboard handling', () => {
  it('keeps ArrowRight on a leaf in place while it expands a branch', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files" .data=${data}></lr-tree>`);
    let toggles = 0;
    tree.addEventListener('lr-node-toggle', () => { toggles += 1; });
    await focusByKeyboard(item(tree, 'notes'));
    await sendKeys({ press: 'ArrowRight' });
    await tree.updateComplete;
    expect(focusedId()).to.equal('notes');
    expect(toggles).to.equal(0);
    await sendKeys({ press: 'ArrowUp' });
    await sendKeys({ press: 'ArrowRight' });
    await tree.updateComplete;
    expect(item(tree, 'docs').expanded).to.equal(true);
    expect(toggles).to.equal(1);
  });
});
