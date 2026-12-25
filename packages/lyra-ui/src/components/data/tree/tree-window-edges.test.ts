import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../../../data-sources.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';

const flat = (count: number): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Row ${index}` }));
const folders = (count: number, size = 49, extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, folder) => ({
    id: `f${folder}`, label: `Folder ${folder}`, ...extra,
    children: Array.from({ length: size }, (_unused, leaf) => ({ id: `f${folder}-${leaf}`, label: `Leaf ${folder}.${leaf}` })),
  }));
const chain: LyraTreeNodeData[] = [{ id: 'a', label: 'A', children: [{ id: 'b', label: 'B', children: [{ id: 'c', label: 'C' }] }] }];

function rowsSource(): LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery> {
  return { revision: 1, async project(request) {
    const focus = request.action.type === 'reveal' ? { focusIndex: Number(String(request.action.key).slice(1)) } : {};
    return { state: 'initial', total: 3, ...focus, rows: { count: 3,
      keyAt: (index: number) => `s${index}`,
      indexOfKey: (value: string | number) => Number(String(value).slice(1)),
      itemAt: (index: number) => { const key = `s${index}`; return { key, value: { id: key, label: key }, parentKey: null,
        level: 1, position: index + 1, setSize: 3, childCount: 0, expanded: false, selected: false }; },
    } };
  } };
}

async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete; await twoFrames(); await tree.updateComplete;
}
async function mount(data: LyraTreeNodeData[], setup: Partial<LyraTree> = {}): Promise<LyraTree> {
  const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">
    <lr-tree label="Rows" max-nodes="10000" .data=${data}></lr-tree><button>Outside</button></div>`);
  const tree = port.querySelector<LyraTree>('lr-tree')!;
  Object.assign(tree, setup);
  await settled(tree);
  return tree;
}
const item = (tree: LyraTree, id: string): LyraTreeItem | undefined =>
  [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].find((row) => row.nodeId === id);
const windowed = (tree: LyraTree): boolean => tree.shadowRoot!.querySelector('lr-virtual-list') !== null;
const sourceRows = (tree: LyraTree): number => tree.shadowRoot!.querySelectorAll('[part~="source-row"]').length;

describe('tree changes during an operation', () => {
  it('gives up revealing a node when the tree changes under the request', async () => {
    const changes: Array<(tree: LyraTree) => void> = [
      (tree) => tree.remove(),
      (tree) => { tree.data = flat(2); },
      (tree) => { tree.treeSource = rowsSource(); },
    ];
    for (const change of changes) {
      const tree = await mount(chain);
      const revealed = tree.revealNode('c');
      change(tree);
      expect(await revealed).to.equal(false);
    }
    const authored = await fixture<LyraTree>(html`<lr-tree label="Authored"><lr-tree-item>One</lr-tree-item></lr-tree>`);
    expect(await authored.revealNode('One')).to.equal(false);
  });

  it('reveals a node of a source by its key', async () => {
    const tree = await mount([], { treeSource: rowsSource() });
    await waitUntil(() => sourceRows(tree) === 3);
    expect(await tree.revealNode('s2')).to.equal(true);
  });

  it('replaces a windowed tree by the rows of a source', async () => {
    const tree = await mount(flat(600));
    expect(windowed(tree)).to.equal(true);
    tree.treeSource = rowsSource();
    await waitUntil(() => sourceRows(tree) === 3);
    expect(tree.querySelectorAll('lr-tree-item')).to.have.length(0);
  });

  it('stops a bulk toggle when a listener gives the tree a source', async () => {
    for (const [type, extra] of [['lr-expand', {}], ['lr-collapse', { expanded: true }]] as const) {
      const tree = await mount(folders(20, 49, extra));
      let toggles = 0;
      tree.addEventListener(type, () => { toggles += 1; tree.treeSource = rowsSource(); });
      let reports = 0;
      tree.addEventListener('lr-bulk-toggle', () => { reports += 1; });
      await (type === 'lr-expand' ? tree.expandAll() : tree.collapseAll());
      expect(toggles, type).to.equal(1);
      expect(reports, type).to.equal(0);
    }
  });

  it('leaves focus where the user moved it while a row was brought into the window', async () => {
    const tree = await mount(flat(2000));
    const outside = tree.nextElementSibling as HTMLButtonElement;
    await focusByKeyboard(item(tree, 'n0')!);
    const revealed = tree.revealNode('n1500');
    await Promise.resolve();
    outside.focus();
    expect(await revealed).to.equal(false);
    expect(document.activeElement === outside).to.equal(true);
  });

  it('collapses to the root when the active row was nested, and keeps focus in the tree', async () => {
    const tree = await mount(folders(20, 49, { expanded: true }));
    await focusByKeyboard(item(tree, 'f0-1')!);
    await tree.collapseAll();
    await settled(tree);
    expect((document.activeElement as LyraTreeItem).nodeId).to.equal('f0');
    expect(item(tree, 'f0-1') === undefined).to.equal(true);
  });
});

describe('rows of a windowed tree', () => {
  it('never selects a disabled row below a closed branch', async () => {
    const data = folders(20).map((folder) => ({ ...folder,
      children: folder.children!.map((leaf) => leaf.id === 'f0-1' ? { ...leaf, disabled: true } : leaf) }));
    const tree = await mount(data, { selection: 'multiple' });
    item(tree, 'f0')!.select();
    item(tree, 'f0')!.expand();
    await settled(tree);
    const ids = tree.selectedItems.map((row) => row.nodeId);
    expect(ids).to.include('f0-0');
    expect(ids).to.not.include('f0-1');
  });

  it('moves a child row among its siblings only', async () => {
    const tree = await mount(folders(20, 49, { expanded: true }), { reorderable: true });
    const moves: unknown[] = [];
    tree.addEventListener('lr-reorder', (event) => moves.push(event.detail));
    await focusByKeyboard(item(tree, 'f0-0')!);
    await sendKeys({ down: 'Control' });
    await sendKeys({ press: 'ArrowUp' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ up: 'Control' });
    expect(moves).to.deep.equal([{ nodeId: 'f0-0', parentNodeId: 'f0', fromIndex: 0, toIndex: 1 }]);
  });

  it('takes the selection of refreshed data for rows outside the window', async () => {
    const data = flat(1000);
    const tree = await mount(data, { selection: 'multiple' });
    tree.data = data.map((node, index) => index === 900 ? { ...node, selected: true } : node);
    await settled(tree);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['n900']);
  });

  it('drops a top-level row that the larger data nests elsewhere', async () => {
    const tree = await mount(flat(3));
    tree.data = [{ id: 'p', label: 'P', children: flat(1) }, ...flat(700).slice(1)];
    await settled(tree);
    expect(windowed(tree)).to.equal(true);
    expect(item(tree, 'n0') === undefined).to.equal(true);
    item(tree, 'p')!.expand();
    await settled(tree);
    expect(item(tree, 'n0')!.getAttribute('aria-level')).to.equal('2');
  });

  it('removes the find-in-page copies together with the window', async function () {
    if (!('onbeforematch' in document.body)) this.skip();
    const tree = await mount(flat(600));
    const find = tree.shadowRoot!.querySelector('.find-text')!;
    await waitUntil(() => find.childElementCount === 600);
    tree.data = flat(3);
    await settled(tree);
    expect(windowed(tree)).to.equal(false);
    expect(find.childElementCount).to.equal(0);
  });
});
