import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import '../../lr-file-tree.js';
import type { FileTreeNode, LyraFileTree } from '../file-tree/file-tree.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { TREE_WINDOW_THRESHOLD } from './tree-window.js';

const flat = (count: number): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Row ${index}` }));
const folders = (count: number, size = 49, extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, folder) => ({
    id: `f${folder}`, label: `Folder ${folder}`, ...extra,
    children: Array.from({ length: size }, (_unused, leaf) => ({ id: `f${folder}-${leaf}`, label: `Leaf ${folder}.${leaf}` })),
  }));

async function mount(data: LyraTreeNodeData[], template = (rows: LyraTreeNodeData[]) =>
  html`<lr-tree label="Rows" max-nodes="10000" .data=${rows}></lr-tree>`): Promise<{ tree: LyraTree; port: HTMLElement }> {
  const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">${template(data)}</div>`);
  const tree = port.querySelector<LyraTree>('lr-tree')!;
  await settled(tree);
  return { tree, port };
}
async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete; await twoFrames(); await tree.updateComplete;
}
const items = (tree: LyraTree): LyraTreeItem[] => [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];
const item = (tree: LyraTree, id: string): LyraTreeItem | undefined => items(tree).find((row) => row.nodeId === id);
const windowed = (tree: LyraTree): boolean => tree.shadowRoot!.querySelector('lr-virtual-list') !== null;
const focusedId = (): string | undefined => (document.activeElement as LyraTreeItem | null)?.nodeId;
async function press(tree: LyraTree, ...keys: string[]): Promise<void> {
  for (const key of keys) { await sendKeys({ press: key }); await tree.updateComplete; }
}
async function scrollTo(tree: LyraTree, port: HTMLElement, top: number): Promise<void> {
  port.scrollTop = top; await twoFrames(); await settled(tree);
}

describe('large data trees', () => {
  it('mounts only the rows near the viewport above the threshold', async () => {
    const small = await mount(flat(TREE_WINDOW_THRESHOLD));
    expect(windowed(small.tree)).to.equal(false);
    expect(items(small.tree)).to.have.length(TREE_WINDOW_THRESHOLD);

    const { tree, port } = await mount(folders(100, 49, { expanded: true }));
    expect(windowed(tree)).to.equal(true);
    expect(items(tree).length).to.be.within(5, 60);
    const height = port.scrollHeight;
    expect(height).to.be.greaterThan(5000 * 20);
    await scrollTo(tree, port, height / 2);
    expect(items(tree).length).to.be.within(5, 60);
    const rects = items(tree).map((row) => row.getBoundingClientRect()).filter((rect) => rect.height > 0);
    const view = port.getBoundingClientRect();
    expect(rects.some((rect) => rect.top <= view.top + 1) && rects.some((rect) => rect.bottom >= view.bottom - 1)).to.equal(true);
  });

  it('leaves and enters the windowed form without losing disclosure or selection', async () => {
    const { tree } = await mount(folders(20));
    item(tree, 'f1')!.expand();
    await settled(tree);
    item(tree, 'f1-3')!.select();
    tree.withoutWindowing = true;
    await settled(tree);
    expect(windowed(tree)).to.equal(false);
    expect([...tree.children]).to.have.length(20);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1-3']);
    tree.withoutWindowing = false;
    await settled(tree);
    expect(windowed(tree)).to.equal(true);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1-3']);
  });

  it('keeps a partial branch selection in multiple mode when the tree leaves the windowed form', async () => {
    const { tree } = await mount(folders(20), (rows) =>
      html`<lr-tree label="Rows" selection="multiple" max-nodes="10000" .data=${rows}></lr-tree>`);
    item(tree, 'f1')!.expand();
    await settled(tree);
    item(tree, 'f1-3')!.select();
    await settled(tree);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1-3']);
    const reported: number[] = [];
    tree.addEventListener('lr-selection-change', (event) => reported.push(event.detail.selection.length));
    tree.data = tree.data.slice(0, 2);
    await settled(tree);
    expect(windowed(tree)).to.equal(false);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1-3']);
    expect(item(tree, 'f1')!.indeterminate).to.equal(true);
    expect(reported).to.deep.equal([]);
  });

  it('reports the end of a motion that the switch to the windowed form cuts short', async () => {
    const small: LyraTreeNodeData[] = folders(3, 3);
    const { tree } = await mount(small, (rows) => html`<lr-tree label="Rows" style="--show-duration: 5s; --hide-duration: 5s" .data=${rows}></lr-tree>`);
    item(tree, 'f1')!.expand();
    await settled(tree);
    const after: string[] = [];
    for (const type of ['lr-after-expand', 'lr-after-collapse'] as const) tree.addEventListener(type, (event) => after.push(`${type} ${event.detail.item.nodeId}`));
    item(tree, 'f0')!.expand();
    item(tree, 'f1')!.collapse();
    await twoFrames();
    tree.data = [...small, ...flat(TREE_WINDOW_THRESHOLD)];
    await settled(tree);
    expect(windowed(tree)).to.equal(true);
    await waitUntil(() => after.includes('lr-after-expand f0') && after.includes('lr-after-collapse f1'), 'both motions are reported');
    await twoFrames();
    expect(after.filter((entry) => entry.endsWith('f0'))).to.have.length(1);
  });

  it('exposes every row as a flat treeitem with its logical position', async () => {
    const { tree } = await mount(folders(20, 49, { expanded: true }));
    const leaf = item(tree, 'f0-2')!;
    expect(['aria-level', 'aria-posinset', 'aria-setsize'].map((name) => leaf.getAttribute(name))).to.deep.equal(['2', '3', '49']);
    expect(item(tree, 'f0')!.getAttribute('aria-setsize')).to.equal('20');
    expect(item(tree, 'f0')!.getAttribute('aria-expanded')).to.equal('true');
    expect(items(tree).filter((row) => row.tabIndex === 0).map((row) => row.nodeId)).to.deep.equal(['f0']);
    await expect(tree).to.be.accessible();
  });

  it('navigates with the keyboard, also to rows outside the window and in both directions', async () => {
    const { tree } = await mount(folders(20));
    await focusByKeyboard(item(tree, 'f0')!);
    await press(tree, 'ArrowRight', 'ArrowRight');
    expect(focusedId()).to.equal('f0-0');
    await press(tree, 'ArrowDown', 'ArrowDown', 'ArrowUp');
    expect(focusedId()).to.equal('f0-1');
    await press(tree, 'End');
    expect(focusedId()).to.equal('f19');
    await press(tree, 'ArrowUp');
    expect(focusedId()).to.equal('f18');
    await press(tree, 'Home');
    expect(focusedId()).to.equal('f0');
    await press(tree, 'ArrowDown', 'ArrowLeft');
    expect(focusedId()).to.equal('f0');
    await press(tree, 'ArrowLeft');
    expect(item(tree, 'f0')!.expanded).to.equal(false);
    tree.dir = 'rtl';
    await press(tree, 'ArrowLeft', 'ArrowLeft');
    expect(focusedId()).to.equal('f0-0');
    await press(tree, 'ArrowRight');
    expect(focusedId()).to.equal('f0');
  });

  it('keeps focus on a row the window leaves, and stays reachable by Tab when it is unmounted', async () => {
    const { tree, port } = await mount(flat(2000));
    await focusByKeyboard(item(tree, 'n1')!);
    await scrollTo(tree, port, 20000);
    expect(focusedId()).to.equal('n1');
    await press(tree, 'ArrowDown');
    expect(focusedId()).to.equal('n2');
    (document.activeElement as HTMLElement).blur();
    await scrollTo(tree, port, 20000);
    expect(item(tree, 'n2') === undefined).to.equal(true);
    const base = tree.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!;
    expect(base.tabIndex).to.equal(0);
    await focusByKeyboard(base);
    await waitUntil(() => focusedId() === 'n2');
    expect(base.hasAttribute('tabindex')).to.equal(false);
  });

  it('cascades multiple selection to unmounted rows and reports all of them', async () => {
    const { tree } = await mount([{ id: 'all', label: 'All', expanded: true, children: folders(20, 49, { expanded: true }) }]);
    tree.selection = 'multiple';
    await settled(tree);
    const reports: string[][] = [];
    tree.addEventListener('lr-selection-change', (event) => reports.push(event.detail.selection.map((row) => row.nodeId)));
    item(tree, 'all')!.select();
    expect(reports[0]).to.have.length(1001);
    item(tree, 'f0-1')!.select();
    expect(reports[1]).to.have.length(998);
    await settled(tree);
    expect(item(tree, 'f0')!.getAttribute('aria-checked')).to.equal('mixed');
    expect(item(tree, 'all')!.getAttribute('aria-checked')).to.equal('mixed');
    await tree.revealNode('f19-48');
    expect(item(tree, 'f19-48')!.getAttribute('aria-checked')).to.equal('true');
    expect(tree.selectedItems.at(-1) === item(tree, 'f19-48')).to.equal(true);
  });

  it('keeps one selected row in single mode, also below a closed branch', async () => {
    const { tree } = await mount(folders(20));
    item(tree, 'f0')!.expand();
    await settled(tree);
    item(tree, 'f0-0')!.select();
    item(tree, 'f0')!.collapse();
    await settled(tree);
    item(tree, 'f1')!.select();
    await settled(tree); // WebKit scrolls to the newly focused row a frame later.
    item(tree, 'f0')!.expand();
    await settled(tree);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1']);
    item(tree, 'f0')!.collapse();
    await settled(tree);
    item(tree, 'f2')!.selected = true;
    item(tree, 'f1')!.selected = false;
    await settled(tree);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f2']);
  });

  it('gives a branch opened after its selection selected children', async () => {
    const { tree } = await mount(folders(20));
    tree.selection = 'multiple';
    await settled(tree);
    item(tree, 'f0')!.select();
    item(tree, 'f0')!.expand();
    await settled(tree);
    expect(tree.selectedItems).to.have.length(50);
    item(tree, 'f0-0')!.select();
    await settled(tree);
    expect(item(tree, 'f0')!.getAttribute('aria-checked')).to.equal('mixed');
    expect(tree.selectedItems).to.have.length(48);
  });

  it('mounts every row when the virtual list cannot be loaded', async () => {
    const tree = document.createElement('lr-tree');
    const { sourceRuntime } = tree as unknown as { sourceRuntime: { ensure(): Promise<boolean> } };
    // The module is already loaded on this page, so the gate has to report a failed load itself.
    Object.defineProperty(sourceRuntime, 'loaded', { get: () => false });
    Object.defineProperty(sourceRuntime, 'runtime', { get: () => undefined });
    sourceRuntime.ensure = () => Promise.resolve(false);
    tree.label = 'Rows';
    tree.data = flat(600);
    document.body.append(tree);
    try {
      await waitUntil(() => items(tree).length === 600);
      expect(windowed(tree)).to.equal(false);
    } finally { tree.remove(); }
  });

  it('sends the events and bulk reports a tree with every row mounted sends', async () => {
    const run = async (all: boolean): Promise<string[]> => {
      const { tree } = await mount(folders(20), (rows) =>
        html`<lr-tree label="Rows" data-lr-motion="reduce" ?without-windowing=${all} .data=${rows}></lr-tree>`);
      expect(windowed(tree)).to.equal(!all);
      const log: string[] = [];
      for (const type of ['lr-expand', 'lr-after-expand', 'lr-collapse', 'lr-after-collapse'] as const)
        tree.addEventListener(type, (event) => log.push(`${type} ${event.detail.item.nodeId}`));
      tree.addEventListener('lr-node-toggle', (event) => log.push(`toggle ${event.detail.nodeId} ${event.detail.expanded}`));
      tree.addEventListener('lr-bulk-toggle', (event) => log.push(`bulk ${event.detail.expanded} ${[...event.detail.nodeIds].sort().join()}`));
      await tree.expandAll();
      await aTimeout(50);
      await tree.collapseAll();
      await aTimeout(50);
      return log.sort();
    };
    const nested = await run(true);
    expect(nested).to.have.length(20 * 6 + 2);
    expect(await run(false)).to.deep.equal(nested);
  });

  it('finishes a lazy load whose row has left the window', async () => {
    const data = [{ id: 'lazy', label: 'Lazy', lazy: true }, ...flat(1000)];
    const { tree, port } = await mount(data);
    const loads: string[] = [];
    tree.addEventListener('lr-lazy-load', (event) => loads.push(event.detail.item.nodeId));
    item(tree, 'lazy')!.expand();
    await scrollTo(tree, port, 15000);
    tree.data = [{ ...data[0]!, children: [{ id: 'child', label: 'Child' }] }, ...data.slice(1)];
    await settled(tree);
    await scrollTo(tree, port, 0);
    expect(loads).to.deep.equal(['lazy']);
    expect(item(tree, 'lazy')!.expanded).to.equal(true);
    expect(item(tree, 'child')!.getAttribute('aria-level')).to.equal('2');
  });

  it('keeps items and their application state across scrolling and data refreshes', async () => {
    const { tree, port } = await mount(folders(20, 49, { expanded: true }));
    const branch = item(tree, 'f0')!;
    branch.classList.add('mine');
    await scrollTo(tree, port, 10000);
    expect(branch.isConnected).to.equal(false);
    tree.data = folders(20, 49, { expanded: true, description: 'New' });
    await settled(tree);
    await scrollTo(tree, port, 0);
    expect(item(tree, 'f0') === branch).to.equal(true);
    expect(branch.className).to.equal('mine');
    expect(branch.shadowRoot!.querySelector('[part="description"]')!.textContent).to.equal('New');

    branch.inert = true;
    await settled(tree);
    // The next enabled row is outside the window, so the tree itself is the tab stop.
    expect(items(tree).filter((row) => row.tabIndex === 0)).to.have.length(0);
    expect(tree.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!.tabIndex).to.equal(0);
    expect(item(tree, 'f0-0')!.assignedSlot!.inert).to.equal(true);
    branch.inert = false;
    branch.hidden = true;
    await settled(tree);
    expect(item(tree, 'f0-0') === undefined).to.equal(true);
    branch.hidden = false;
    await settled(tree);
    expect(item(tree, 'f0-0') === undefined).to.equal(false);
  });

  it('confirms a keyboard reorder and keeps focus on the moved row', async () => {
    const data = flat(800);
    const { tree } = await mount(data, (rows) => html`<lr-tree label="Rows" reorderable .data=${rows}></lr-tree>`);
    tree.addEventListener('lr-reorder', (event) => {
      expect(event.detail).to.deep.equal({ nodeId: 'n1', parentNodeId: null, fromIndex: 1, toIndex: 2 });
      tree.data = [data[0]!, data[2]!, data[1]!, ...data.slice(3)];
    });
    await focusByKeyboard(item(tree, 'n1')!);
    await sendKeys({ down: 'Control' }); await sendKeys({ press: 'ArrowDown' }); await sendKeys({ up: 'Control' });
    await settled(tree);
    expect(focusedId()).to.equal('n1');
    expect(item(tree, 'n1')!.getAttribute('aria-posinset')).to.equal('3');
    expect(item(tree, 'n1')!.getBoundingClientRect().top).to.be.greaterThan(item(tree, 'n2')!.getBoundingClientRect().top);
    const live = tree.shadowRoot!.querySelector('lr-live-region')!;
    await waitUntil(() => (live.shadowRoot?.textContent ?? '').includes('Row 1') || document.body.textContent!.includes('Row 1 moved'));
  });

  it('requests a pointer move between siblings and never into the dragged branch', async () => {
    const { tree } = await mount(folders(20), (rows) =>
      html`<lr-tree label="Rows" pointer-reorderable allow-cross-parent-reorder .data=${rows}></lr-tree>`);
    item(tree, 'f0')!.expand();
    await settled(tree);
    const requests: unknown[] = [];
    tree.addEventListener('lr-pointer-reorder', (event) => requests.push(event.detail));
    const drag = async (from: string, to: string): Promise<void> => {
      const point = (id: string, part: number): [number, number] => {
        const rect = item(tree, id)!.shadowRoot!.querySelector('[part="label"]')!.getBoundingClientRect();
        return [Math.round(rect.left + 5), Math.round(rect.top + rect.height * part)];
      };
      await sendMouse({ type: 'move', position: point(from, 0.5) });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: point(to, 0.9) });
      await sendMouse({ type: 'move', position: point(to, 0.8) });
      await sendMouse({ type: 'up' });
      await nextFrame();
    };
    try {
      await drag('f0', 'f0-1');
      expect(requests).to.deep.equal([]);
      await drag('f0-0', 'f0-2');
      expect(requests).to.deep.equal([{ nodeId: 'f0-0', fromParentNodeId: 'f0', fromIndex: 0, toParentNodeId: 'f0', toIndex: 2, targetNodeId: 'f0-2', position: 'after' }]);
    } finally { await resetMouse(); }
  });

  it('reveals a node by id in both forms and refuses unreachable ones', async () => {
    for (const all of [false, true]) {
      const data = [...folders(20), { id: 'off', label: 'Off', disabled: true, children: [{ id: 'under', label: 'Under' }] }];
      const { tree } = await mount(data, (rows) => html`<lr-tree label="Rows" max-nodes="2000" ?without-windowing=${all} .data=${rows}></lr-tree>`);
      expect(await tree.revealNode('f15-40')).to.equal(true);
      expect((document.activeElement!.shadowRoot?.activeElement as LyraTreeItem | null ?? document.activeElement as LyraTreeItem).nodeId).to.equal('f15-40');
      expect(await tree.revealNode('under')).to.equal(false);
      expect(await tree.revealNode('missing')).to.equal(false);
      tree.remove();
    }
  });

  it('follows the element that scrolls: the tree itself, or the page past a box that only grows', async () => {
    const { tree } = await mount(flat(1000), (rows) =>
      html`<lr-tree label="Rows" style="height: 200px; overflow: auto" .data=${rows}></lr-tree>`);
    tree.scrollTop = 10000;
    await twoFrames(); await settled(tree);
    const box = tree.getBoundingClientRect();
    const seen = (): boolean => items(tree).some((row) => {
      const rect = row.getBoundingClientRect();
      return rect.height > 0 && rect.top < box.bottom && rect.bottom > box.top;
    });
    expect(seen()).to.equal(true);

    const growing = await fixture<HTMLElement>(html`<div style="overflow: auto"><lr-tree label="Page" .data=${flat(1000)}></lr-tree></div>`);
    const page = growing.querySelector<LyraTree>('lr-tree')!;
    await settled(page);
    try {
      window.scrollTo(0, 12000);
      await twoFrames(); await settled(page);
      expect(items(page).length).to.be.lessThan(120);
      expect(items(page).some((row) => { const rect = row.getBoundingClientRect(); return rect.height > 0 && rect.top < innerHeight && rect.bottom > 0; })).to.equal(true);
    } finally { window.scrollTo(0, 0); }
  });

  it('keeps unmounted rows available to find-in-page', async function () {
    if (!('onbeforematch' in document.body)) this.skip();
    const { tree } = await mount(flat(1000));
    const find = tree.shadowRoot!.querySelector('.find-text')!;
    const entries = (): HTMLElement[] => [...find.querySelectorAll<HTMLElement>(':scope > * > *')];
    await waitUntil(() => entries().length === 1000);
    expect(entries().map((entry) => entry.textContent)).to.deep.equal(flat(1000).map((node) => node.label));
    const match = entries()[900]!;
    const group = match.parentElement!;
    expect(match.getAttribute('hidden')).to.equal('until-found');
    expect(entries()[0]!.getAttribute('hidden')).to.equal('');
    match.dispatchEvent(new Event('beforematch', { bubbles: true }));
    // What the browser does next: it shows the match with everything around it, then scrolls there.
    match.removeAttribute('hidden');
    group.removeAttribute('hidden');
    expect(match.getBoundingClientRect().top - find.getBoundingClientRect().top).to.be.greaterThan(900 * 15);
    await waitUntil(() => item(tree, 'n900') !== undefined);
    expect([match.getAttribute('hidden'), group.getAttribute('hidden')]).to.deep.equal(['', 'until-found']);
    tree.data = [...flat(700).slice(1), ...flat(1)];
    await waitUntil(() => entries().length === 700);
    expect(entries().map((entry) => entry.textContent)).to.deep.equal(tree.data.map((node) => node.label));
    expect(find.childElementCount).to.equal(14);
  });

  it('keeps the text for find-in-page in hidden groups, whose rows cost no layout', async function () {
    if (!('onbeforematch' in document.body)) this.skip();
    const { tree } = await mount(flat(5000));
    const groups = tree.shadowRoot!.querySelector('.find-text')!.children;
    await waitUntil(() => groups.length > 0);
    expect(groups.length).to.equal(100);
    expect([...groups].every((group) => group.getAttribute('hidden') === 'until-found' && group.childElementCount === 50)).to.equal(true);
  });

  it('does not walk or render rows again for a scroll inside the window', async () => {
    const { tree, port } = await mount(flat(5000));
    let renders = 0;
    const seam = Object.getPrototypeOf(tree) as { render(): unknown };
    const original = seam.render;
    seam.render = function () { renders++; return original.call(this); };
    try { for (let step = 1; step <= 10; step++) await scrollTo(tree, port, step * 400); }
    finally { seam.render = original; }
    expect(renders).to.equal(0);
  });
});

describe('large file listings', () => {
  const listing = (folders_: number, size: number): FileTreeNode[] => Array.from({ length: folders_ }, (_, folder) => ({
    path: `d${folder}`, kind: 'directory' as const,
    children: Array.from({ length: size }, (_unused, file) => ({ path: `d${folder}/f${file}.ts` })),
  }));

  it('windows an eager listing, reveals an unmounted path and keeps file events', async () => {
    const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">
      <lr-file-tree max-nodes="10000" .nodes=${listing(20, 49)}></lr-file-tree></div>`);
    const files = port.querySelector<LyraFileTree>('lr-file-tree')!;
    const tree = files.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await settled(tree);
    expect(windowed(tree)).to.equal(true);
    await files.expandAll();
    await settled(tree);
    expect(items(tree).length).to.be.lessThan(60);
    expect(await files.revealPath('d15/f40.ts')).to.equal(true);
    expect((files.shadowRoot!.activeElement as LyraTreeItem).nodeId).to.equal('d15/f40.ts');
    const selected: string[] = [];
    files.addEventListener('lr-file-select', (event) => selected.push(event.detail.filePath));
    item(tree, 'd15/f40.ts')!.select();
    expect(selected).to.deep.equal(['d15/f40.ts']);
    files.withoutWindowing = true;
    await files.updateComplete; await settled(tree);
    expect(windowed(tree)).to.equal(false);
  });
});

describe('a tree that grows past the threshold', () => {
  it('keeps the focused nested row and the existing top-level items', async () => {
    const { tree } = await mount(folders(2, 5, { expanded: true }));
    const top = item(tree, 'f1')!;
    const nested = item(tree, 'f0')!.childItems()[2]!;
    await focusByKeyboard(nested);
    tree.data = [...folders(2, 5, { expanded: true }), ...flat(600)];
    await settled(tree);
    expect(windowed(tree)).to.equal(true);
    expect(focusedId()).to.equal('f0-2');
    expect(item(tree, 'f1') === top).to.equal(true);
    tree.data = folders(2, 5, { expanded: true });
    await settled(tree);
    expect(windowed(tree)).to.equal(false);
    expect(tree.firstElementChild!.nextElementSibling === top).to.equal(true);
    expect(tree.children).to.have.length(2);
    expect((document.activeElement!.shadowRoot?.activeElement as LyraTreeItem | null)?.nodeId).to.equal('f0-2');
  });
});
