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

  for (const id of ['n0', 'n599']) {
    it(`reports the final state of ${id} when a listener reverses a bulk change`, async () => {
      const run = async (withoutWindowing: boolean): Promise<unknown[]> => {
        const data = flat(600).map((node) => ({ ...node, children: [{ id: `${node.id}-c`, label: 'Child' }] }));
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
      const windowed = await run(false);
      expect(windowed.slice(0, 3)).to.deep.equal([['toggle', false], ['lr-after-collapse'], ['bulk', true, false, 599]]);
      expect(windowed.at(-1)).to.deep.equal(['bulk', false, false, 599]);
      const order = (log: unknown[]): string[] => log.map((entry) => JSON.stringify(entry)).sort();
      expect(order(windowed)).to.deep.equal(order(await run(true)));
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
