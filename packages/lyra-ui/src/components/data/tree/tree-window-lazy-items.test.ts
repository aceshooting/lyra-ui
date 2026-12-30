import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';

/** The documented ceiling of mounted rows. */
const LIMIT = 301;
const branches = (count: number, leaves: number, extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `b${index}`, label: `Branch ${index}`, ...extra,
    children: Array.from({ length: leaves }, (_unused, leaf) => ({ id: `b${index}-${leaf}`, label: `Leaf ${leaf}` })),
  }));
/** Three levels, 603 nodes, so that branches close and open below other branches. */
const nested = (expanded: boolean): LyraTreeNodeData[] => Array.from({ length: 3 }, (_, top) => ({
  id: `t${top}`, label: `Top ${top}`, expanded, children: branches(40, 4, { expanded }).map((node) => ({
    ...node, id: `t${top}-${node.id}`, children: node.children!.map((leaf) => ({ ...leaf, id: `t${top}-${leaf.id}` })),
  })),
}));

async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete; await twoFrames(); await tree.updateComplete;
}
async function mount(data: LyraTreeNodeData[], setup: Partial<LyraTree> = {}): Promise<LyraTree> {
  const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">
    <lr-tree label="Rows" max-nodes="10000" data-lr-motion="reduce"></lr-tree></div>`);
  const tree = port.querySelector<LyraTree>('lr-tree')!;
  Object.assign(tree, setup, { data });
  await settled(tree);
  return tree;
}
const row = (tree: LyraTree, id: string): LyraTreeItem | undefined =>
  [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].find((item) => item.nodeId === id);
const items = (tree: LyraTree): LyraTreeItem[] => [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];

/** The number of items that receive a data node while `run` works. */
async function created(run: () => Promise<void>): Promise<number> {
  const prototype = customElements.get('lr-tree-item')!.prototype as object;
  const original = Object.getOwnPropertyDescriptor(prototype, 'item')!;
  const seen = new Set<object>();
  Object.defineProperty(prototype, 'item', {
    ...original,
    set(this: object, value: unknown) { seen.add(this); original.set!.call(this, value); },
  });
  try { await run(); } finally { Object.defineProperty(prototype, 'item', original); }
  return seen.size;
}

const relabel = (data: readonly LyraTreeNodeData[], expanded?: boolean): LyraTreeNodeData[] => data.map((node) => ({
  ...node, label: `Fresh ${node.label}`, ...(expanded !== undefined && node.children ? { expanded } : {}),
  ...(node.children ? { children: relabel(node.children, expanded) } : {}),
}));
const without = (data: readonly LyraTreeNodeData[], id: string): LyraTreeNodeData[] => data.filter((node) => node.id !== id)
  .map((node) => (node.children ? { ...node, children: without(node.children, id) } : node));

describe('items of the unmounted rows of a windowed tree', () => {
  it('opens and closes 10,000 nodes with the items near the viewport only', async function () {
    this.timeout(30000);
    const tree = await mount(branches(1000, 9));
    const toggled = { true: 0, false: 0 };
    const types: Record<string, number> = {};
    tree.addEventListener('lr-node-toggle', (event) => { toggled[`${event.detail.expanded}`] += 1; });
    for (const type of ['lr-expand', 'lr-after-expand', 'lr-collapse', 'lr-after-collapse'] as const)
      tree.addEventListener(type, () => { types[type] = (types[type] ?? 0) + 1; });
    const summaries: number[] = [];
    tree.addEventListener('lr-bulk-toggle', (event) => summaries.push(event.detail.nodeIds.length));
    const expandedItems = await created(async () => { await tree.expandAll(); await settled(tree); });
    const collapsedItems = await created(async () => { await tree.collapseAll(); await settled(tree); });
    expect(toggled).to.deep.equal({ true: 1000, false: 1000 });
    expect(types).to.deep.equal({ 'lr-expand': 1000, 'lr-after-expand': 1000, 'lr-collapse': 1000, 'lr-after-collapse': 1000 });
    expect(summaries).to.deep.equal([1000, 1000]);
    expect([expandedItems, collapsedItems].every((count) => count <= LIMIT), `${expandedItems}, ${collapsedItems}`).to.equal(true);
  });

  it('creates the item of an event on the first read, and shows the same one after scrolling', async () => {
    const tree = await mount(branches(600, 1), { selection: 'multiple' });
    const details = new Map<string, { readonly item: LyraTreeItem }>();
    const order: string[] = [];
    tree.addEventListener('lr-node-toggle', (event) => order.push(event.detail.nodeId));
    let kept: Array<{ readonly item: LyraTreeItem }> = [];
    tree.addEventListener('lr-expand', (event) => kept.push(event.detail));
    await tree.expandAll();
    await settled(tree);
    order.forEach((id, index) => details.set(id, kept[index]!));
    const detail = details.get('b599')!;
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.keys(detail)).to.deep.equal(['item']);
    let item!: LyraTreeItem;
    expect(await created(async () => { item = detail.item; })).to.equal(1);
    expect([item.nodeId, item.expanded, item.selected, item.isConnected]).to.deep.equal(['b599', true, false, false]);
    expect(detail.item === item).to.equal(true);
    item.classList.add('mine');
    item.select();
    await settled(tree);
    expect(row(tree, 'b599') === item).to.equal(true);
    expect([item.expanded, item.selected, item.classList.contains('mine')]).to.deep.equal([true, true, true]);
    expect(tree.selectedItems.map((selected) => selected.nodeId)).to.deep.equal(['b599', 'b599-0']);

    // Read only after the row was scrolled in, and after it closed again.
    kept = [];
    const middle = details.get('b300')!;
    tree.parentElement!.scrollTop = tree.parentElement!.scrollHeight / 2;
    await twoFrames(); await settled(tree);
    const shown = items(tree).find((candidate) => candidate.expanded && !candidate.selected)!;
    expect(details.get(shown.nodeId)!.item === shown).to.equal(true);
    await tree.collapseAll();
    await settled(tree);
    expect([middle.item.nodeId, middle.item.expanded]).to.deep.equal(['b300', false]);
    tree.parentElement!.scrollTop = 0;
    await twoFrames(); await settled(tree);
    expect(details.get('b0')!.item === row(tree, 'b0')).to.equal(true);
  });

  it('keeps the selection of rows whose item does not exist yet', async () => {
    const data = branches(600, 1).map((node, index) => ({ ...node, selected: index > 560 }));
    const tree = await mount(data, { selection: 'multiple' });
    await tree.expandAll();
    await settled(tree);
    const ids = tree.selectedItems.map((item) => item.nodeId);
    expect(ids).to.include('b599');
    await tree.collapseAll();
    await settled(tree);
    tree.parentElement!.scrollTop = tree.parentElement!.scrollHeight;
    await twoFrames(); await settled(tree);
    expect(row(tree, 'b599')!.selected).to.equal(true);
    expect(row(tree, 'b599')!.expanded).to.equal(false);
  });

  it('hands out the item in use when the tree left the windowed form before the first read', async () => {
    const tree = await mount(branches(300, 1));
    const details: Array<{ readonly item: LyraTreeItem }> = [];
    tree.addEventListener('lr-expand', (event) => details.push(event.detail));
    await tree.expandAll();
    await settled(tree);
    tree.data = tree.data.slice(200);
    await settled(tree);
    const last = details.at(-1)!;
    expect(last.item === row(tree, 'b299')).to.equal(true);
    expect(last.item === last.item).to.equal(true);
  });

  for (const back of ['in a small tree', 'in a windowed tree']) {
    it(`keeps an old event on its own row when the id leaves the data and comes back ${back}`, async () => {
      const tree = await mount(branches(300, 1));
      const details = new Map<string, { readonly item: LyraTreeItem }>();
      const kept: Array<{ readonly item: LyraTreeItem }> = [];
      const order: string[] = [];
      tree.addEventListener('lr-expand', (event) => kept.push(event.detail));
      tree.addEventListener('lr-node-toggle', (event) => order.push(event.detail.nodeId));
      await tree.expandAll();
      await settled(tree);
      order.forEach((id, index) => details.set(id, kept[index]!));
      tree.data = back === 'in a small tree' ? [] : branches(299, 1);
      await settled(tree);
      const next = { id: 'b299', label: 'Another branch', expanded: true, children: [{ id: 'other', label: 'Other' }] };
      tree.data = back === 'in a small tree' ? [next] : [next, ...branches(299, 1)];
      await settled(tree);
      const old = details.get('b299')!.item;
      expect(old === details.get('b299')!.item).to.equal(true);
      expect(old === row(tree, 'b299')).to.equal(false);
      expect([old.nodeId, old.item!.label, old.isConnected]).to.deep.equal(['b299', 'Branch 299', false]);
      const log: string[] = [];
      tree.addEventListener('lr-node-toggle', (event) => log.push(event.detail.nodeId));
      old.collapse();
      old.expanded = false;
      await settled(tree);
      expect(row(tree, 'b299')!.expanded).to.equal(true);
      expect(log).to.deep.equal([]);
    });
  }

  for (const [label, at, small] of [
    ['at lr-after-expand in a small tree', 'lr-after-expand', true],
    ['at lr-after-expand in a windowed tree', 'lr-after-expand', false],
    ['at lr-expand in a small tree', 'lr-expand', true],
    ['at lr-expand in a windowed tree', 'lr-expand', false],
    ['before the next event', 'lr-node-toggle', false],
  ] as const) {
    for (const order of at === 'lr-after-expand' ? ['the first event first', 'the last event first'] as const : ['the first event first'] as const) {
      it(`keeps the events of one opening on the old row when a listener replaces the branch ${label} (${order})`, async () => {
        const leaves = Array.from({ length: 550 }, (_, index) => ({ id: `n${index}`, label: `Row ${index}` }));
        const tree = await mount([...leaves, { id: 'b', label: 'Original', children: [{ id: 'leaf', label: 'Leaf' }] }]);
        const next = { id: 'b', label: 'Replacement', expanded: true, children: [{ id: 'other', label: 'Other' }] };
        const details: Array<{ readonly item: LyraTreeItem }> = [];
        const log: string[] = [];
        const replace = (): void => {
          tree.data = [];
          tree.data = small ? [next] : [next, ...leaves];
        };
        tree.addEventListener('lr-expand', (event) => {
          details.push(event.detail);
          if (at === 'lr-expand') replace();
        }, { once: true });
        tree.addEventListener('lr-node-toggle', () => { if (at === 'lr-node-toggle') replace(); }, { once: true });
        tree.addEventListener('lr-after-expand', (event) => {
          details.push(event.detail);
          if (at === 'lr-after-expand') replace();
        }, { once: true });
        await tree.expandAll();
        await settled(tree);
        expect(details.length).to.equal(at === 'lr-after-expand' ? 2 : 1);
        if (order === 'the last event first') details.reverse();
        const [first, second] = details.map((detail) => detail.item);
        if (at === 'lr-after-expand') expect(first === second).to.equal(true);
        expect([first!.item!.label, first!.isConnected]).to.deep.equal(['Original', false]);
        tree.addEventListener('lr-node-toggle', (event) => log.push(event.detail.nodeId));
        first!.collapse();
        await settled(tree);
        expect([row(tree, 'b')!.expanded, row(tree, 'b')!.item!.label, log.length]).to.deep.equal([true, 'Replacement', 0]);
      });
    }
  }

  for (const [size, count] of [['small', 5], ['windowed', 550]] as const) {
    for (const expanded of [false, true]) {
      it(`keeps ${expanded ? 'an opening' : 'a closing'} written to an item after its data was refreshed in a ${size} tree`, async () => {
        const leaves = Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Row ${index}` }));
        const branch = { id: 'b', label: 'Branch', children: [{ id: 'leaf', label: 'Leaf' }] };
        const tree = await mount([...leaves, branch]);
        if (expanded) await tree.expandAll();
        let item: LyraTreeItem | undefined;
        tree.addEventListener(expanded ? 'lr-collapse' : 'lr-expand', (event) => {
          item = event.detail.item;
          tree.data = [...leaves, { ...branch, label: 'Fresh' }];
          item.expanded = expanded;
        }, { once: true });
        await tree[expanded ? 'collapseAll' : 'expandAll']();
        await settled(tree);
        tree.parentElement!.scrollTop = tree.parentElement!.scrollHeight;
        await twoFrames(); await settled(tree);
        expect(row(tree, 'b') === item).to.equal(true);
        expect([item!.item!.label, item!.expanded]).to.deep.equal(['Fresh', expanded]);
      });
    }
  }

  it('reports a branch whose label is refreshed while it opens', async () => {
    const leaves = Array.from({ length: 550 }, (_, index) => ({ id: `n${index}`, label: `Row ${index}` }));
    const branch = { id: 'b', label: 'Branch', children: [{ id: 'leaf', label: 'Leaf' }] };
    const tree = await mount([...leaves, branch]);
    tree.addEventListener('lr-expand', () => { tree.data = [...leaves, { ...branch, label: 'Fresh' }]; }, { once: true });
    const log: string[] = [];
    tree.addEventListener('lr-node-toggle', (event) => log.push(`${event.detail.nodeId} ${event.detail.expanded}`));
    tree.addEventListener('lr-after-expand', (event) => log.push(`after ${event.detail.item.nodeId} ${event.detail.item.expanded}`));
    tree.addEventListener('lr-bulk-toggle', (event) => log.push(`bulk ${event.detail.nodeIds.join()}`));
    await tree.expandAll();
    await settled(tree);
    expect(log).to.deep.equal(['b true', 'after b true', 'bulk b']);
    tree.parentElement!.scrollTop = tree.parentElement!.scrollHeight;
    await twoFrames(); await settled(tree);
    expect([row(tree, 'b')!.expanded, row(tree, 'b')!.item!.label]).to.deep.equal([true, 'Fresh']);
  });

  type Listener = (tree: LyraTree, id: string, type: string, item: () => LyraTreeItem) => void;
  const once = (id: string, type: string, act: Listener): Listener => {
    let done = false;
    return (tree, nodeId, name, item) => {
      if (done || nodeId !== id || name !== type) return;
      done = true;
      act(tree, nodeId, name, item);
    };
  };
  const listeners: Record<string, () => Listener> = {
    'nothing': () => () => undefined,
    'the state of the item': () => () => undefined,
    'a reversal through the item': () => (_tree, id, type, item) => {
      if (id !== 't2-b30') return;
      if (type === 'lr-expand') item().collapse();
    },
    'a repeated toggle through the item': () => once('t2-b30', 'lr-expand', (_tree, _id, _type, item) => { item().collapse(); item().expand(); }),
    'a direct write to the item': () => once('t2-b30', 'lr-expand', (_tree, _id, _type, item) => { item().expanded = false; }),
    'two direct writes to the item': () => once('t2-b30', 'lr-expand', (_tree, _id, _type, item) => { item().expanded = false; item().expanded = true; }),
    'a direct write while closing': () => once('t2-b30', 'lr-collapse', (_tree, _id, _type, item) => { item().expanded = true; }),
    'a reversal while closing': () => once('t2-b30', 'lr-collapse', (_tree, _id, _type, item) => item().expand()),
    'a reversal after the toggle': () => once('t2-b30', 'lr-node-toggle', (_tree, _id, _type, item) => { item().expanded ? item().collapse() : item().expand(); }),
    'collapseAll() while opening': () => once('t2-b30', 'lr-expand', (tree) => { void tree.collapseAll(); }),
    'expandAll() while closing': () => once('t2-b30', 'lr-collapse', (tree) => { void tree.expandAll(); }),
    'collapseAll() while closing': () => once('t2-b30', 'lr-collapse', (tree) => { void tree.collapseAll(); }),
    'expandAll() while opening': () => once('t0', 'lr-node-toggle', (tree) => { void tree.expandAll(); }),
    'new data while closing': () => once('t2-b30', 'lr-collapse', (tree) => { tree.data = tree.data.slice(0, 2).concat(tree.data[2]!); }),
    ...Object.fromEntries((['lr-expand', 'lr-node-toggle', 'lr-collapse', 'lr-after-expand', 'lr-after-collapse'] as const).flatMap((type) => Object.entries({
      'refreshed labels': (data: readonly LyraTreeNodeData[]) => relabel(data),
      'refreshed labels and an opposite state': (data: readonly LyraTreeNodeData[]) => relabel(data, type.endsWith('expand') ? false : true),
      'a removed branch': (data: readonly LyraTreeNodeData[]) => without(data, 't2-b30'),
      'a branch with other children': (data: readonly LyraTreeNodeData[]) => data.map((top) => ({ ...top, children: top.children!.map((node) =>
        node.id === 't2-b30' ? { ...node, children: [{ id: 'other', label: 'Other' }] } : node) })),
      'data below the threshold': (data: readonly LyraTreeNodeData[]) => data.slice(1),
      'no data': () => [],
    }).flatMap(([label, change]) => [
      [`${label} at ${type}`, () => once('t2-b30', type, (tree) => { tree.data = change(tree.data); })],
      [`${label} at ${type}, read afterwards`, () => once('t2-b30', type, (tree, _id, _type, item) => { tree.data = change(tree.data); item().classList.add('mine'); })],
      [`${label} at ${type}, written afterwards`, () => once('t2-b30', type, (tree, _id, _type, item) => { tree.data = change(tree.data); item().expanded = !item().expanded; })],
    ] as Array<[string, () => Listener]>))),
  };
  /** The events of both bulk calls. With `eager`, every row has its item before the calls. */
  async function run(name: string, eager: boolean, expanded: boolean): Promise<string[]> {
    const tree = await mount(nested(expanded));
    const seam = (tree as unknown as {
      window: { allRows: Iterable<{ nodeId: string; expanded: boolean }>; elementFor(target: unknown): LyraTreeItem; get(id: string): unknown };
    }).window;
    if (eager) for (const target of seam.allRows) seam.elementFor(target);
    const log: string[] = [];
    const listener = listeners[name]!();
    const reads = name === 'the state of the item';
    // One event names the row it reports only through its item, so the rows are followed in order.
    for (const type of ['lr-expand', 'lr-collapse', 'lr-node-toggle', 'lr-after-expand', 'lr-after-collapse'] as const) {
      tree.addEventListener(type, (event: CustomEvent<{ nodeId?: string; expanded?: boolean; item?: LyraTreeItem }>) => {
        const { detail } = event;
        const find = (): LyraTreeItem => detail.item ?? seam.elementFor(seam.get(detail.nodeId!));
        // In the quiet cases nothing may read the item, or the test would create what it looks for.
        const quiet = name === 'nothing';
        const id = detail.nodeId ?? (quiet ? '' : detail.item!.nodeId);
        const state = reads ? ` ${find().expanded} ${find().parentElement?.localName ?? 'unmounted'}` : '';
        log.push(`${type} ${id} ${detail.expanded ?? ''}${state}`);
        listener(tree, id, type, find);
      });
    }
    tree.addEventListener('lr-bulk-toggle', (event) => log.push(`bulk ${event.detail.expanded} ${event.detail.nodeIds.join()}`));
    const state = (): string => [...seam.allRows].filter((target) => target.expanded).map((target) => target.nodeId).join();
    for (const act of expanded ? ['collapseAll', 'expandAll'] as const : ['expandAll', 'collapseAll'] as const) {
      await tree[act]();
      await settled(tree);
      log.push(`open ${state()}`, `items ${items(tree).map((item) => `${item.nodeId} ${item.expanded}`).join()}`);
    }
    return log;
  }
  for (const name of Object.keys(listeners)) {
    for (const expanded of [false, true]) {
      it(`reports the same with and without existing items (${name}, first ${expanded ? 'open' : 'closed'})`, async function () {
        this.timeout(10000);
        const eager = await run(name, true, expanded);
        expect(eager.length).to.be.greaterThan(4);
        expect(await run(name, false, expanded)).to.deep.equal(eager);
      });
    }
  }

  it('finishes a pending lazy load when lazy is cleared on an unmounted windowed item', async () => {
    const data: LyraTreeNodeData[] = [
      { id: 'lazy-0', label: 'Lazy 0', lazy: true },
      ...Array.from({ length: 600 }, (_, index) => ({ id: `row-${index + 1}`, label: `Row ${index + 1}` })),
    ];
    const tree = await mount(data);
    let lazyEl: LyraTreeItem | undefined;
    const loadingStates: boolean[] = [];
    tree.addEventListener('lr-lazy-load', (event) => {
      lazyEl = (event as CustomEvent<{ item: LyraTreeItem }>).detail.item;
    });
    tree.addEventListener('lr-lazy-change', (event) => {
      loadingStates.push((event as CustomEvent<{ loading: boolean }>).detail.loading);
    });
    const first = items(tree).find((item) => item.nodeId === 'lazy-0')!;
    first.expand();
    await settled(tree);
    expect(lazyEl !== undefined).to.equal(true);
    expect(lazyEl!.loading).to.equal(true);

    // Scroll far down so lazyEl is unmounted from the virtual window before clearing lazy.
    const scroller = tree.parentElement!;
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event('scroll'));
    await waitUntil(() => lazyEl!.parentNode === null, 'lazy item unmounted from virtual window');
    lazyEl!.lazy = false;
    expect(lazyEl!.loading).to.equal(false);
    expect(loadingStates.at(-1)).to.equal(false);
  });
});
