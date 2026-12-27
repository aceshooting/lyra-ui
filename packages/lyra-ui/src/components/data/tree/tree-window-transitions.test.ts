import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraHierarchyRow } from '../../../data-sources.js';
import { __resetHierarchySourceRuntimeForTesting } from '../../../internal/lazy-hierarchy-source.js';
import '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';

const flat = (count: number): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Row ${index}` }));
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
const row = (tree: LyraTree, id: string): LyraTreeItem =>
  [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].find((item) => item.nodeId === id)!;

describe('windowed tree transitions', () => {
  for (const [name, leave] of [
    ['below a closed parent', (tree: LyraTree) => { row(tree, 'parent').collapse(); }],
    ['with hidden set', (tree: LyraTree) => { row(tree, 'lazy').hidden = true; }],
    ['in view', () => {}],
  ] as const) {
    it(`cancels a pending lazy branch ${name} with collapseAll()`, async () => {
      const data = (children?: LyraTreeNodeData[]): LyraTreeNodeData[] => [
        { id: 'parent', label: 'Parent', children: [{ id: 'lazy', label: 'Lazy', lazy: true, ...(children ? { children } : {}) }] },
        ...flat(510),
      ];
      const tree = await mount(data());
      row(tree, 'parent').expand();
      await settled(tree);
      const lazy = row(tree, 'lazy');
      const loading: boolean[] = [];
      tree.addEventListener('lr-lazy-change', (event) => loading.push(event.detail.loading));
      lazy.expand();
      leave(tree);
      await settled(tree);
      expect(lazy.loading).to.equal(true);
      await tree.collapseAll();
      expect(lazy.loading).to.equal(false);
      expect(loading).to.deep.equal([true, false]);
      tree.data = data([{ id: 'late', label: 'Late' }]);
      await settled(tree);
      lazy.hidden = false;
      row(tree, 'parent').expand();
      await settled(tree);
      expect(row(tree, 'lazy') === lazy).to.equal(true);
      expect(lazy.expanded).to.equal(false);
    });
  }

  for (const depth of [1, 2]) {
    const data = (count: number, children?: LyraTreeNodeData[]): LyraTreeNodeData[] => {
      const lazy: LyraTreeNodeData = { id: 'lazy', label: 'Lazy', lazy: true, ...(children ? { children } : {}) };
      const folder = { id: 'folder', label: 'Folder', expanded: true, children: [lazy] };
      return [depth === 1 ? folder : { id: 'top', label: 'Top', expanded: true, children: [folder] }, ...flat(count)];
    };
    for (const together of [false, true]) {
      it(`keeps the request of a lazy row at depth ${depth} when the tree grows into the windowed form (${together ? 'with children' : 'before children'})`, async () => {
        const tree = await mount(data(5));
        const requests: LyraTreeItem[] = [];
        tree.addEventListener('lr-lazy-load', (event) => requests.push(event.detail.item));
        let folder = row(tree, depth === 1 ? 'folder' : 'top');
        if (depth === 2) folder = folder.childItems()[0]!;
        const lazy = folder.childItems()[0]!;
        lazy.expand();
        await settled(tree);
        expect(lazy.loading, 'before the switch').to.equal(true);
        const child = [{ id: 'late', label: 'Late' }];
        if (!together) {
          tree.data = data(600);
          await settled(tree);
          expect([lazy.loading, row(tree, 'lazy') === lazy]).to.deep.equal([true, true]);
          expect(lazy.getAttribute('aria-busy')).to.equal('true');
        }
        const log: string[] = [];
        tree.addEventListener('lr-lazy-change', (event) => log.push(`loading ${event.detail.loading}`));
        tree.addEventListener('lr-expand', (event) => log.push(`expand ${event.detail.item.nodeId}`));
        tree.data = data(600, child);
        await settled(tree);
        expect(tree.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
        expect([lazy.loading, lazy.expanded, row(tree, 'late').getAttribute('aria-level')]).to.deep.equal([false, true, String(depth + 2)]);
        expect(log).to.deep.equal(['loading false', 'expand lazy']);
        expect(requests).to.have.length(1);
      });
    }
  }

  for (const together of [false, true]) {
    it(`asks again for a pending lazy row when the tree leaves the windowed form (${together ? 'with children' : 'before children'}), and opens it`, async () => {
      const data = (count: number, children?: LyraTreeNodeData[]): LyraTreeNodeData[] => [
        { id: 'folder', label: 'Folder', expanded: true, children: [{ id: 'lazy', label: 'Lazy', lazy: true, ...(children ? { children } : {}) }] },
        ...flat(count),
      ];
      const tree = await mount(data(600));
      let requests = 0;
      tree.addEventListener('lr-lazy-load', () => { requests += 1; });
      row(tree, 'lazy').expand();
      await settled(tree);
      if (!together) {
        tree.data = data(5);
        await settled(tree);
        expect(row(tree, 'folder').childItems()[0]!.loading).to.equal(true);
      }
      tree.data = data(5, [{ id: 'late', label: 'Late' }]);
      await settled(tree);
      expect(tree.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
      const lazy = row(tree, 'folder').childItems()[0]!;
      expect([lazy.loading, lazy.expanded, lazy.childItems().length]).to.deep.equal([false, true, 1]);
      expect(requests).to.equal(together ? 1 : 2);
    });
  }

  const order = (log: unknown[]): string[] => log.map((entry) => JSON.stringify(entry)).sort();
  const expectedBulkReversalOrder = (count: number): string[] =>
    order([
      ['toggle', false],
      ['lr-after-collapse'],
      ['bulk', true, false, count - 1],
      ['toggle', true],
      ['lr-after-expand'],
      ['bulk', true, true, 1],
      ['toggle', true],
      ['lr-after-expand'],
      ['bulk', false, false, count - 1],
    ]);
  const runBulkReversal = async (id: string, count: number, withoutWindowing: boolean): Promise<unknown[]> => {
    const data = flat(count).map((node) => ({ ...node, children: [{ id: `${node.id}-c`, label: 'Child' }] }));
    const tree = await mount(data, { withoutWindowing });
    const log: unknown[] = [];
    tree.addEventListener('lr-node-toggle', (event) => { if (event.detail.nodeId === id) log.push(['toggle', event.detail.expanded]); });
    for (const type of ['lr-after-expand', 'lr-after-collapse'] as const)
      tree.addEventListener(type, (event) => { if (event.detail.item.nodeId === id) log.push([type]); });
    tree.addEventListener('lr-bulk-toggle', (event) => log.push(['bulk', event.detail.expanded, event.detail.nodeIds.includes(id), event.detail.nodeIds.length]));
    let item!: LyraTreeItem;
    const collapse = (event: CustomEvent<{ readonly item: LyraTreeItem }>): void => {
      if (event.detail.item.nodeId === id) (item = event.detail.item).collapse();
    };
    tree.addEventListener('lr-expand', collapse);
    await tree.expandAll();
    await settled(tree);
    expect(item.expanded).to.equal(false);
    tree.removeEventListener('lr-expand', collapse);
    await tree.expandAll();
    await settled(tree);
    expect(item.expanded).to.equal(true);
    tree.addEventListener('lr-collapse', (event) => { if (event.detail.item.nodeId === id) event.detail.item.expand(); });
    await tree.collapseAll();
    await settled(tree);
    expect(item.expanded).to.equal(true);
    return log;
  };

  for (const id of ['n0', 'n599']) {
    it(`reports the final state of ${id} when a listener reverses a bulk change (windowed)`, async () => {
      const windowed = await runBulkReversal(id, 600, false);
      expect(windowed.slice(0, 3)).to.deep.equal([['toggle', false], ['lr-after-collapse'], ['bulk', true, false, 599]]);
      expect(windowed.at(-1)).to.deep.equal(['bulk', false, false, 599]);
      expect(order(windowed)).to.deep.equal(expectedBulkReversalOrder(600));
    });
  }

  for (const id of ['n0', 'n19']) {
    it(`reports the final state of ${id} when a listener reverses a bulk change (without windowing)`, async () => {
      // Non-windowed mode has no 500-node threshold; 20 parent rows verify the same bulk-reversal event contract.
      const unwindowed = await runBulkReversal(id, 20, true);
      expect(order(unwindowed)).to.deep.equal(expectedBulkReversalOrder(20));
    });
  }

  for (const to of ['treeSource', 'data'] as const) {
    it(`shows rows after a change to ${to} during the first load of the row window`, async () => {
      let projections = 0;
      const source = {
        revision: 1,
        async project() {
          projections += 1;
          const at = (index: number): LyraHierarchyRow<LyraTreeNodeData> => ({
            key: `s${index}`, value: { id: `s${index}`, label: `Source ${index}` }, parentKey: null,
            level: 1, position: index + 1, setSize: 501, childCount: 0, expanded: false, selected: false,
          });
          return {
            state: 'one', total: 501,
            rows: { count: 501, keyAt: (index: number) => `s${index}`, itemAt: at, indexOfKey: (key: string) => Number(key.slice(1)) },
          };
        },
      } as unknown as NonNullable<LyraTree['treeSource']>;
      __resetHierarchySourceRuntimeForTesting();
      const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto"></div>`);
      const tree = document.createElement('lr-tree');
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      (tree as unknown as { sourceRuntime: { registerElements: () => Promise<unknown> } }).sourceRuntime.registerElements =
        () => held.then(() => import('../../lr-virtual-list.js'));
      tree.label = 'Rows';
      if (to === 'data') tree.treeSource = source;
      tree.data = flat(501);
      port.append(tree);
      await twoFrames();
      if (to === 'treeSource') {
        expect(tree.querySelectorAll('lr-tree-item')).to.have.length(40);
        tree.treeSource = source;
      } else tree.treeSource = undefined;
      await twoFrames();
      release();
      const rows = (): number => to === 'data'
        ? tree.querySelectorAll('lr-tree-item').length
        : tree.shadowRoot!.querySelectorAll('[part~="source-row"]').length;
      await waitUntil(() => tree.shadowRoot!.querySelector('lr-virtual-list') !== null && rows() > 0 && rows() < 40);
      expect(projections > 0).to.equal(to === 'treeSource');
    });
  }
});
