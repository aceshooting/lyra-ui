import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData, TreeSelection } from './tree.class.js';

/** The documented ceiling of mounted rows. */
const LIMIT = 301;
const branch = (count: number, extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] => [{
  id: 'root', label: 'Root', expanded: true,
  children: Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Row ${index}`, ...extra })),
}];
const lazyRoots = (count: number): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Row ${index}`, lazy: true }));

async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete; await twoFrames(); await tree.updateComplete;
}
async function mount(data: LyraTreeNodeData[], setup: Partial<LyraTree> = {}): Promise<LyraTree> {
  const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">
    <lr-tree label="Rows" max-nodes="4000" data-lr-motion="reduce"></lr-tree></div>`);
  const tree = port.querySelector<LyraTree>('lr-tree')!;
  Object.assign(tree, setup, { data });
  await settled(tree);
  return tree;
}
const mountedRows = (tree: LyraTree): number => tree.querySelectorAll('lr-tree-item').length;
const row = (tree: LyraTree, id: string): LyraTreeItem | undefined =>
  [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].find((item) => item.nodeId === id);

function record(tree: LyraTree): string[] {
  const log: string[] = [];
  tree.addEventListener('lr-node-select', (event) => log.push(`select ${event.detail.nodeId}`));
  tree.addEventListener('lr-selection-change', (event) => log.push(`selection ${event.detail.selection.length}`));
  for (const type of ['lr-expand', 'lr-after-expand', 'lr-collapse', 'lr-after-collapse'] as const)
    tree.addEventListener(type, (event) => log.push(`${type} ${event.detail.item.nodeId}`));
  tree.addEventListener('lr-node-toggle', (event) => log.push(`toggle ${event.detail.nodeId} ${event.detail.expanded}`));
  tree.addEventListener('lr-lazy-change', (event) => log.push(`loading ${event.detail.item.nodeId} ${event.detail.loading}`));
  return log;
}

describe('actions on a tree row that is not mounted', () => {
  const runSelectSequence = async (
    selection: TreeSelection,
    count: number,
    all: boolean,
  ): Promise<string[]> => {
    const tree = await mount(branch(count), { selection, withoutWindowing: all });
    const root = row(tree, 'root')!;
    const child = root.childItems().at(-1)!;
    expect(child.isConnected).to.equal(all);
    const log = record(tree);
    for (const act of [() => child.click(), () => child.select(), () => child.click()]) {
      act();
      log.push(`selected ${tree.selectedItems.length} ${child.selected} ${root.selected} ${root.indeterminate}`);
    }
    await settled(tree);
    expect(deepActiveElementIn(document) === child).to.equal(true);
    return log;
  };
  const expectedSelectLog = (selection: TreeSelection, id: string): string[] => {
    if (selection === 'multiple' || selection === 'leaf-multiple') {
      return [
        'selection 1',
        `select ${id}`,
        'selected 1 true false true',
        'selection 0',
        `select ${id}`,
        'selected 0 false false false',
        'selection 1',
        `select ${id}`,
        'selected 1 true false true',
      ];
    }
    return [
      'selection 1',
      `select ${id}`,
      'selected 1 true false false',
      `select ${id}`,
      'selected 1 true false false',
      `select ${id}`,
      'selected 1 true false false',
    ];
  };

  for (const selection of ['multiple', 'single', 'leaf', 'leaf-multiple'] as TreeSelection[]) {
    it(`selects an unmounted row like a mounted row (${selection}, windowed)`, async () => {
      const log = await runSelectSequence(selection, 600, false);
      expect(log.filter((entry) => entry === 'select n599')).to.have.length(3);
      expect(log).to.deep.equal(expectedSelectLog(selection, 'n599'));
    });

    it(`selects a mounted row with the same events (${selection}, without windowing)`, async () => {
      // Non-windowed mode has no 500-node threshold; 20 children verify the same selection event sequence.
      const log = await runSelectSequence(selection, 20, true);
      expect(log.filter((entry) => entry === 'select n19')).to.have.length(3);
      expect(log).to.deep.equal(expectedSelectLog(selection, 'n19'));
    });
  }

  it('changes a selected root with 600 children through the last selected item', async () => {
    const tree = await mount(branch(600), { selection: 'multiple' });
    row(tree, 'root')!.select();
    await settled(tree);
    expect(tree.selectedItems).to.have.length(601);
    const child = tree.selectedItems.at(-1)!;
    expect(child.isConnected).to.equal(false);
    const log = record(tree);
    child.click();
    expect(tree.selectedItems).to.have.length(599);
    child.select();
    expect(tree.selectedItems).to.have.length(601);
    expect(log).to.deep.equal(['selection 599', 'select n599', 'selection 601', 'select n599']);
    await settled(tree);
    expect(mountedRows(tree)).to.be.at.most(LIMIT);
  });

  it('ignores disabled and removed rows, and rows below a closed branch', async () => {
    const data = branch(600);
    const children = data[0]!.children!.map((node, index) => (index === 598 ? { ...node, disabled: true } : node));
    const tree = await mount([{ ...data[0]!, children }], { selection: 'multiple' });
    const items = row(tree, 'root')!.childItems();
    const [removed, disabled] = [items[599]!, items[598]!];
    const closed = items[597]!;
    const log = record(tree);
    disabled.click();
    disabled.select();
    tree.data = [{ ...data[0]!, children: children.slice(0, 599) }];
    await settled(tree);
    removed.click();
    removed.select();
    row(tree, 'root')!.collapse();
    await settled(tree);
    log.length = 0;
    closed.click();
    closed.select();
    expect(log).to.deep.equal([]);
    expect(tree.selectedItems).to.have.length(0);
  });

  it('leaves focus where a listener put it', async () => {
    const tree = await mount(branch(600));
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    tree.addEventListener('lr-node-select', () => outside.focus());
    row(tree, 'root')!.childItems().at(-1)!.select();
    await settled(tree);
    expect(document.activeElement === outside).to.equal(true);
  });

  const runExpandCollapse = async (count: number, all: boolean): Promise<string[]> => {
    const data = branch(count);
    const lastIndex = count - 1;
    const lastId = `n${lastIndex}`;
    const last = { ...data[0]!.children![lastIndex]!, children: [{ id: 'leaf', label: 'Leaf' }] };
    const tree = await mount([{ ...data[0]!, children: [...data[0]!.children!.slice(0, lastIndex), last] }], { withoutWindowing: all });
    const item = row(tree, 'root')!.childItems().at(-1)!;
    const log = record(tree);
    item.expand();
    await waitUntil(() => log.includes(`lr-after-expand ${lastId}`));
    await settled(tree);
    expect(item.childItems().map((child) => child.nodeId)).to.deep.equal(['leaf']);
    item.collapse();
    await waitUntil(() => log.includes(`lr-after-collapse ${lastId}`));
    return log;
  };
  const expectedExpandCollapseLog = (id: string): string[] => [
    `lr-expand ${id}`,
    `toggle ${id} true`,
    `lr-after-expand ${id}`,
    `lr-collapse ${id}`,
    `toggle ${id} false`,
    `lr-after-collapse ${id}`,
  ];

  it('expands and collapses an unmounted row with the events of a mounted row (windowed)', async () => {
    expect(await runExpandCollapse(600, false)).to.deep.equal(expectedExpandCollapseLog('n599'));
  });

  it('expands and collapses a mounted row with the same events (without windowing)', async () => {
    expect(await runExpandCollapse(20, true)).to.deep.equal(expectedExpandCollapseLog('n19'));
  });
});

describe('pending lazy rows of a windowed tree', () => {
  async function pending(count: number): Promise<{ tree: LyraTree; items: Map<string, LyraTreeItem>; peak: () => number }> {
    const tree = await mount(lazyRoots(count));
    const items = new Map<string, LyraTreeItem>();
    let requests = 0;
    let peak = 0;
    tree.addEventListener('lr-lazy-load', (event) => {
      requests += 1;
      items.set(event.detail.item.nodeId, event.detail.item);
      peak = Math.max(peak, mountedRows(tree));
    });
    const observer = new MutationObserver(() => { peak = Math.max(peak, mountedRows(tree)); });
    observer.observe(tree, { childList: true });
    await tree.expandAll();
    await settled(tree);
    expect([requests, items.size]).to.deep.equal([count, count]);
    expect([...items.values()].every((item) => item.loading)).to.equal(true);
    return { tree, items, peak: () => peak };
  }
  async function scroll(tree: LyraTree, top: number): Promise<void> {
    tree.parentElement!.scrollTop = top; await twoFrames(); await settled(tree);
  }

  for (const count of [501, 760]) {
    it(`mounts at most ${LIMIT} of ${count} loading rows, and opens every one that gets children`, async () => {
      const { tree, items, peak } = await pending(count);
      await scroll(tree, 8000);
      await scroll(tree, 0);
      expect(peak()).to.be.at.most(LIMIT);
      expect([...items.values()].every((item) => item.loading)).to.equal(true);
      expect(row(tree, 'n0')!.getAttribute('aria-busy')).to.equal('true');

      // A repeated bulk expansion asks for nothing twice.
      let repeated = 0;
      tree.addEventListener('lr-lazy-load', () => { repeated += 1; });
      await tree.expandAll();
      expect(repeated).to.equal(0);

      const log = record(tree);
      tree.data = tree.data.map((node) => ({ ...node, children: [{ id: `${node.id}-c`, label: 'Child' }] }));
      await settled(tree);
      expect(log.filter((entry) => entry.startsWith('lr-after-expand'))).to.have.length(count);
      expect(log.filter((entry) => entry.endsWith(' false'))).to.have.length(count);
      expect([...items.values()].every((item) => item.expanded && !item.loading)).to.equal(true);
      expect(peak()).to.be.at.most(LIMIT);
      await scroll(tree, tree.parentElement!.scrollHeight);
      expect(row(tree, `n${count - 1}-c`)!.getAttribute('aria-level')).to.equal('2');
      expect(peak()).to.be.at.most(LIMIT);
    });
  }

  it('cancels every request with collapseAll(), and one with collapse()', async () => {
    const { tree, items, peak } = await pending(501);
    const log = record(tree);
    const last = items.get('n500')!;
    expect(last.isConnected).to.equal(false);
    last.collapse();
    expect(log).to.deep.equal(['loading n500 false']);
    await tree.collapseAll();
    await settled(tree);
    expect(log).to.have.length(501);
    expect([...items.values()].some((item) => item.loading)).to.equal(false);
    tree.data = tree.data.map((node) => ({ ...node, children: [{ id: `${node.id}-c`, label: 'Child' }] }));
    await settled(tree);
    expect([...items.values()].some((item) => item.expanded)).to.equal(false);
    expect(peak()).to.be.at.most(LIMIT);
  });

  it('drops the request of a removed row and of a removed tree, and keeps the others', async () => {
    const { tree, items, peak } = await pending(760);
    tree.data = tree.data.filter((node) => node.id !== 'n0' && node.id !== 'n759');
    await settled(tree);
    expect([items.get('n0')!.loading, items.get('n759')!.loading]).to.deep.equal([false, false]);
    expect([items.get('n1')!.loading, items.get('n758')!.loading]).to.deep.equal([true, true]);
    expect(peak()).to.be.at.most(LIMIT);
    const parent = tree.parentElement!;
    tree.remove();
    expect([...items.values()].some((item) => item.loading)).to.equal(false);
    parent.append(tree);
    await settled(tree);
    const requested: string[] = [];
    tree.addEventListener('lr-lazy-load', (event) => requested.push(event.detail.item.nodeId));
    items.get('n758')!.expand();
    expect(requested).to.deep.equal(['n758']);
  });

  it('ends the request of an unmounted row whose lazy flag is cleared', async () => {
    const { tree, items } = await pending(501);
    const log = record(tree);
    const last = items.get('n500')!;
    await last.updateComplete;
    last.lazy = false;
    expect(log).to.deep.equal(['loading n500 false']);
    expect([last.loading, last.expanded, last.hasChildren]).to.deep.equal([false, false, false]);
  });

  it('does not keep inert rows mounted past the window limit', async () => {
    const tree = await mount(branch(600));
    const items = row(tree, 'root')!.childItems();
    // Less than the height of the mounted rows, so that every row gets its turn.
    for (let top = 0; top < 14_000; top += 500) {
      for (const item of tree.querySelectorAll<LyraTreeItem>('lr-tree-item')) if (item.nodeId !== 'root') item.inert = true;
      await scroll(tree, top);
      expect(mountedRows(tree)).to.be.at.most(LIMIT);
    }
    const inert = items.filter((item) => item.inert);
    expect(inert.length).to.be.greaterThan(LIMIT);
  });

  it('unmounts a hidden row and restores the same item when shown again', async () => {
    const tree = await mount(branch(600));
    const items = row(tree, 'root')!.childItems();
    const first = items[0]!;
    first.hidden = true;
    await settled(tree);
    expect(row(tree, 'n0') === undefined).to.equal(true);
    first.hidden = false;
    await settled(tree);
    expect(row(tree, 'n0') === first).to.equal(true);
  });
});
