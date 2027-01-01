import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

const data: LyraTreeNodeData[] = [
  { id: 'a', label: 'Alpha', expanded: true, children: [{ id: 'a1', label: 'Alpha one' }] },
  { id: 'b', label: 'Bravo' },
];
const roots = (tree: LyraTree): LyraTreeItem[] => [...tree.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
const tabStops = (tree: LyraTree): string[] => roots(tree)
  .flatMap(item => [item, ...item.childItems()]).filter(item => item.getAttribute('tabindex') === '0').map(item => item.nodeId);

async function treeFocusedOnChild(): Promise<LyraTree> {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" data-lr-motion="reduce" .data=${data}></lr-tree>`);
  await tree.updateComplete;
  await focusByKeyboard(roots(tree)[0]!.childItems()[0]!);
  await tree.updateComplete;
  expect(tabStops(tree)).to.deep.equal(['a1']);
  return tree;
}

describe('lr-tree roving recovery', () => {
  it('keeps focus and keyboard navigation on an authored row moved to the start', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline">
      <lr-tree-item label="A"></lr-tree-item><lr-tree-item label="B"></lr-tree-item><lr-tree-item label="C"></lr-tree-item>
    </lr-tree>`);
    await tree.updateComplete;
    const [first, , moved] = roots(tree);
    await focusByKeyboard(first!);
    await sendKeys({ press: 'End' });
    expect(document.activeElement === moved).to.equal(true);
    tree.prepend(moved!);
    await waitUntil(() => moved!.getAttribute('aria-posinset') === '1');
    await tree.updateComplete;
    await twoFrames();
    expect(tabStops(tree)).to.deep.equal([moved!.nodeId]);
    expect(document.activeElement === moved).to.equal(true);
    await sendKeys({ press: 'ArrowDown' });
    expect(document.activeElement === first).to.equal(true);
  });

  it('keeps focus on a nested row when the branch moves, without undoing a later focus change', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-tree label="Outline">
        <lr-tree-item label="A"></lr-tree-item>
        <lr-tree-item label="B" expanded><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>
      </lr-tree>
      <button>Outside</button>
    </div>`);
    const tree = wrapper.querySelector<LyraTree>('lr-tree')!;
    const outside = wrapper.querySelector('button')!;
    await tree.updateComplete;
    const branch = roots(tree)[1]!;
    const child = branch.childItems()[0]!;
    await focusByKeyboard(child);
    tree.prepend(branch);
    await waitUntil(() => branch.getAttribute('aria-posinset') === '1');
    await tree.updateComplete;
    await twoFrames();
    expect(document.activeElement === child).to.equal(true);
    await focusByKeyboard(outside);
    tree.append(branch);
    await waitUntil(() => branch.getAttribute('aria-posinset') === '2');
    await tree.updateComplete;
    await twoFrames();
    expect(document.activeElement === outside).to.equal(true);
    expect(tabStops(tree)).to.deep.equal([child.nodeId]);
  });

  it('respects an explicit blur just before moving the focused row', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline">
      <lr-tree-item label="A"></lr-tree-item><lr-tree-item label="B"></lr-tree-item>
    </lr-tree>`);
    await tree.updateComplete;
    const moved = roots(tree)[1]!;
    await focusByKeyboard(moved);
    moved.blur();
    tree.prepend(moved);
    await waitUntil(() => moved.getAttribute('aria-posinset') === '1');
    await tree.updateComplete;
    await twoFrames();
    expect(document.activeElement === moved).to.equal(false);
    expect(tabStops(tree)).to.deep.equal([moved.nodeId]);
  });

  it('moves the tab stop to a branch closed by a direct expanded write', async () => {
    const tree = await treeFocusedOnChild();
    roots(tree)[0]!.expanded = false;
    await tree.updateComplete;
    await waitUntil(() => tabStops(tree).join() === 'a', 'the closed branch did not take the tab stop');
  });

  it('counts only its own rows when an item sits inside other content', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline"><lr-tree-item label="First"></lr-tree-item>
      <div><lr-tree-item label="Nested"></lr-tree-item></div><lr-tree-item label="Last"></lr-tree-item></lr-tree>`);
    await tree.updateComplete;
    for (const item of tree.querySelectorAll('lr-tree-item')) item.toggleAttribute('disabled', true);
    await waitUntil(() => roots(tree).every(item => item.getAttribute('aria-disabled') === 'true'));
    await tree.updateComplete;
    expect(roots(tree).map(item => [item.getAttribute('aria-posinset'), item.getAttribute('aria-setsize')]))
      .to.deep.equal([['1', '2'], ['2', '2']]);
  });

  it('collapses everything onto the first row that can still take focus', async () => {
    const tree = await treeFocusedOnChild();
    roots(tree)[0]!.toggleAttribute('inert', true);
    await tree.collapseAll();
    await tree.updateComplete;
    expect(roots(tree)[0]!.expanded).to.equal(false);
    expect(tabStops(tree)).to.deep.equal(['b']);
    roots(tree)[1]!.toggleAttribute('inert', true);
    await tree.collapseAll();
    await tree.updateComplete;
    expect(tabStops(tree)).to.deep.equal([]);
    roots(tree)[1]!.toggleAttribute('inert', false);
    await waitUntil(() => tabStops(tree).join() === 'b', 'the available row did not become the tab stop');
    await tree.collapseAll();
    expect(tabStops(tree)).to.deep.equal(['b']);
  });

  it('closes data branches before any row has mounted', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const tree = document.createElement('lr-tree');
    tree.label = 'Outline';
    tree.data = [{ id: 'off', label: 'Off', disabled: true }, ...data];
    wrapper.append(tree);
    await tree.collapseAll();
    await tree.updateComplete;
    expect(roots(tree).map(item => [item.nodeId, item.expanded])).to.deep.equal([['off', false], ['a', false], ['b', false]]);
    expect(tabStops(tree)).to.deep.equal(['a']);
  });

  it('redraws icons whose template values changed beyond or behind what it compares', async () => {
    const strings = Object.assign(Array.from({ length: 71 }, () => ''), { raw: Array.from({ length: 71 }, () => '') });
    const long = (last: string): unknown => html(strings as unknown as TemplateStringsArray, ...Array.from({ length: 69 }, () => ''), last);
    const accessorValue = (text: string): unknown => {
      const template = html`<b>${text}</b>`;
      const values: unknown[] = [];
      Object.defineProperty(values, 0, { enumerable: true, get: () => text });
      return { ...template, values };
    };
    const accessorValues = (text: string): unknown => Object.defineProperty({ ...html`<b>${text}</b>` }, 'values', { get: () => [text] });
    const withIcons = (text: string): LyraTreeNodeData[] => [long, accessorValue, accessorValues]
      .map((icon, index) => ({ id: `${index}`, label: `Row ${index}`, icon: icon(text) as LyraTreeNodeData['icon'] }));
    const tree = await fixture<LyraTree>(html`<lr-tree label="Icons" .data=${withIcons('one')}></lr-tree>`);
    await tree.updateComplete;
    const before = roots(tree);
    const iconText = (text: string): boolean[] => roots(tree).map(item => item.shadowRoot!.textContent!.includes(text));
    expect(iconText('one')).to.deep.equal([true, true, true]);
    tree.data = withIcons('two');
    await tree.updateComplete;
    expect(iconText('two')).to.deep.equal([true, true, true]);
    expect(roots(tree).every((item, index) => item === before[index])).to.equal(true);
  });
});
