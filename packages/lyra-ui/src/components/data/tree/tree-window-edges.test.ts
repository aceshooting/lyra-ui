import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-tree.js';
import '../../lr-file-tree.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';
import type { LyraFileTree, FileTreeNode } from '../file-tree/file-tree.class.js';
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

  for (const [form, data, focused, target] of [
    ['nested', [...chain, { id: 'd', label: 'D' }], 'd', 'c'],
    ['windowed', folders(20, 49), 'f1', 'f19-40'],
  ] as const) {
    it(`leaves focus on a row of a ${form} tree chosen while it reveals another`, async () => {
      const tree = await mount([...data]);
      expect(windowed(tree)).to.equal(form === 'windowed');
      const revealed = tree.revealNode(target);
      item(tree, focused)!.focus();
      expect(await revealed).to.equal(false);
      expect((document.activeElement as LyraTreeItem).nodeId).to.equal(focused);
    });

    it(`follows the last of two reveals in a ${form} tree`, async () => {
      const tree = await mount([...data]);
      const first = tree.revealNode(target);
      const second = tree.revealNode(focused);
      expect(await Promise.all([first, second])).to.deep.equal([false, true]);
      await settled(tree);
      expect((document.activeElement as LyraTreeItem).nodeId).to.equal(focused);
    });
  }

  for (const [form, count] of [['nested', 3], ['windowed', 600]] as const) {
    it(`distinguishes a new focus choice from automatic focus repair when a ${form} tree removes the original row`, async () => {
      for (const redirect of [false, true]) {
        const data = flat(count);
        const tree = await mount(data);
        expect(windowed(tree)).to.equal(form === 'windowed');
        await focusByKeyboard(item(tree, 'n0')!);
        tree.data = data.slice(1);
        const revealed = tree.revealNode('n2');
        // Choose the same row that would otherwise receive fallback focus, before the refresh runs.
        if (redirect) item(tree, 'n1')!.click();
        expect(await revealed).to.equal(!redirect);
        expect((document.activeElement as LyraTreeItem).nodeId).to.equal(redirect ? 'n1' : 'n2');
      }
    });
  }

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
    await waitUntil(() => find.querySelectorAll(':scope > * > *').length === 600);
    tree.data = flat(3);
    await settled(tree);
    expect(windowed(tree)).to.equal(false);
    expect(find.childElementCount).to.equal(0);
  });

  it('syncs detached row expanded state on data refresh so revealNode and expandAll still open it', async () => {
    const initial = folders(20, 49, { expanded: true });
    const tree = await mount(initial);
    const port = tree.parentElement!;
    // Touch f0 while mounted, then scroll far away so f0 detaches.
    expect(item(tree, 'f0')!.expanded).to.equal(true);
    port.scrollTop = 20000;
    await twoFrames();
    await settled(tree);
    expect(item(tree, 'f0') === undefined).to.equal(true);

    // Refresh data closing f0 while detached.
    tree.data = folders(20, 49, { expanded: false });
    await settled(tree);

    // revealNode must reopen f0 and focus f0-5 instead of seeing stale element.expanded === true.
    expect(await tree.revealNode('f0-5')).to.equal(true);
    await settled(tree);
    expect(item(tree, 'f0-5')).to.not.equal(undefined);

    // Scroll away again, refresh closed, and verify expandAll reopens f0.
    port.scrollTop = 20000;
    await twoFrames();
    await settled(tree);
    tree.data = folders(20, 49, { expanded: false });
    await settled(tree);
    await tree.expandAll();
    await settled(tree);
    expect(await tree.revealNode('f0-0')).to.equal(true);
  });

  it('normalizes selection and stops cleanly on data change during windowed expandAll', async () => {
    const data = folders(20, 30).map((folder, index) => ({
      ...folder,
      children: folder.children!.map((leaf, leafIndex) => ({
        ...leaf,
        selected: (index === 0 || index === 15) && leafIndex === 0,
      })),
    }));
    const single = await mount(data, { selection: 'single' });
    await single.expandAll();
    await settled(single);
    expect(single.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f0-0']);

    const multi = await mount(data, { selection: 'multiple' });
    await multi.expandAll();
    await settled(multi);
    expect(item(multi, 'f0')!.getAttribute('aria-checked')).to.equal('mixed');

    const replaced = await mount(folders(20, 30));
    let expands = 0;
    replaced.addEventListener('lr-expand', () => {
      expands += 1;
      replaced.data = flat(2);
    });
    await replaced.expandAll();
    expect(expands).to.equal(1);
  });

  it('ignores overflow-y: hidden ancestors and binds virtual list scroller to the real scrollport', async () => {
    const port = await fixture<HTMLElement>(html`
      <div class="scrollport" style="height: 300px; overflow: auto">
        <div class="card" style="overflow: hidden; max-height: 20000px">
          <lr-tree label="Rows" max-nodes="10000" .data=${folders(20, 49, { expanded: true })}></lr-tree>
        </div>
      </div>
    `);
    const tree = port.querySelector<LyraTree>('lr-tree')!;
    await settled(tree);
    const list = tree.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { scrollElement?: Element | Window };
    expect(list.scrollElement === port).to.equal(true);
  });

  it('keeps the bound scrollport and completes a queued jump across multi-frame hide and show', async () => {
    const modes = [
      { name: 'scrollport hidden', toggle: (port: HTMLElement, _tree: LyraTree, hide: boolean) => { port.hidden = hide; } },
      { name: 'scrollport display none', toggle: (port: HTMLElement, _tree: LyraTree, hide: boolean) => { port.style.display = hide ? 'none' : ''; } },
      { name: 'tree hidden', toggle: (_port: HTMLElement, tree: LyraTree, hide: boolean) => { tree.hidden = hide; } },
      { name: 'tree display none', toggle: (_port: HTMLElement, tree: LyraTree, hide: boolean) => { tree.style.display = hide ? 'none' : ''; } },
    ] as const;

    for (const mode of modes) {
      const errors: string[] = [];
      const onError = (event: ErrorEvent): void => { errors.push(event.message); };
      window.addEventListener('error', onError);
      const tree = await mount(flat(1200));
      const port = tree.parentElement!;
      try {
        const list = tree.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
          scrollElement?: Element | Window;
          scrollToIndex(index: number, options?: { align?: 'start' | 'end' | 'auto'; behavior?: ScrollBehavior }): void;
        };
        expect(list.scrollElement === port, mode.name).to.equal(true);

        mode.toggle(port, tree, true);
        await twoFrames();
        await twoFrames();
        const keptWhileHidden = list.scrollElement === port;

        list.scrollToIndex(950, { align: 'start', behavior: 'instant' });
        await twoFrames();

        mode.toggle(port, tree, false);
        await twoFrames();
        await settled(tree);

        expect(keptWhileHidden, `${mode.name} kept scrollElement while hidden`).to.equal(true);
        expect(list.scrollElement === port, `${mode.name} kept scrollElement after show`).to.equal(true);
        await waitUntil(() => item(tree, 'n950') !== undefined, `${mode.name} mounted target row`, { timeout: 3000 });
        await settled(tree);
        const target = item(tree, 'n950')!;
        const portRect = port.getBoundingClientRect();
        const rowRect = target.getBoundingClientRect();
        expect(port.scrollTop, `${mode.name} scrollTop`).to.be.greaterThan(1000);
        expect(rowRect.top, `${mode.name} row top`).to.be.at.least(portRect.top - 2);
        expect(rowRect.bottom, `${mode.name} row bottom`).to.be.at.most(portRect.bottom + 2);
        expect(errors, `${mode.name} errors`).to.deep.equal([]);
      } finally {
        window.removeEventListener('error', onError);
        port.remove();
      }
    }
  });

  it('binds the real scrollport when a windowed tree is mounted hidden and shown later', async () => {
    const port = await fixture<HTMLElement>(html`<div hidden style="height: 300px; overflow: auto">
      <lr-tree label="Rows" max-nodes="10000" .data=${flat(1200)}></lr-tree>
    </div>`);
    const tree = port.querySelector<LyraTree>('lr-tree')!;
    await settled(tree);
    const list = tree.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { scrollElement?: Element | Window };

    port.hidden = false;
    await waitUntil(() => list.scrollElement === port, 'scrollElement binds to scrollport on show', { timeout: 3000 });
    await settled(tree);
    expect(await tree.revealNode('n950')).to.equal(true);
    expect(port.scrollTop).to.be.greaterThan(1000);
  });

  it('follows inert/hidden branches outside the window without keeping them mounted, and keeps hidden rows in selectedItems', async () => {
    const data = folders(20, 49, { expanded: true }).map((folder, idx) =>
      idx === 0 ? { ...folder, selected: true } : folder);
    const tree = await mount(data, { selection: 'multiple' });
    const port = tree.parentElement!;

    // hidden selected row must remain in selectedItems.
    const f0 = item(tree, 'f0')!;
    f0.hidden = true;
    await settled(tree);
    expect(tree.selectedItems.some((row) => row.nodeId === 'f0')).to.equal(true);
    f0.hidden = false;
    await settled(tree);

    // An inert branch that left the window still excludes its rows until the attribute is cleared.
    f0.inert = true;
    await settled(tree);
    port.scrollTop = 20000;
    await twoFrames();
    await settled(tree);
    expect(f0.parentNode === null).to.equal(true);
    port.scrollTop = 600;
    await twoFrames();
    await settled(tree);
    expect(item(tree, 'f0-20')!.assignedSlot!.hasAttribute('inert')).to.equal(true);

    f0.inert = false;
    await settled(tree);
    expect(item(tree, 'f0-20')!.assignedSlot!.hasAttribute('inert')).to.equal(false);
    port.scrollTop = 0;
    await twoFrames();
    await settled(tree);
    const childSlot = item(tree, 'f0-0')!.assignedSlot;
    expect(childSlot?.hasAttribute('inert')).to.equal(false);
  });

  for (const [attribute, value] of [['inert', ''], ['aria-hidden', 'true'], ['hidden', '']] as const) {
    it(`follows ${attribute} set on a branch only after it left the window`, async () => {
      const tree = await mount(folders(20, 49, { expanded: true }));
      const port = tree.parentElement!;
      const f0 = item(tree, 'f0')!;
      port.scrollTop = 600;
      await twoFrames();
      await settled(tree);
      expect(f0.parentNode === null).to.equal(true);
      expect(item(tree, 'f0-20')!.assignedSlot!.hasAttribute('inert')).to.equal(false);
      f0.setAttribute(attribute, value);
      await settled(tree);
      const row = item(tree, 'f0-20');
      if (attribute === 'hidden') expect(row === undefined).to.equal(true);
      else expect(row!.assignedSlot!.getAttribute(attribute)).to.equal(value);
    });
  }

  it('shows an icon of the tree that changed in place on mounted windowed rows', async () => {
    const tree = await mount(folders(20));
    const icon = Object.assign(document.createElement('i'), { slot: 'collapse-icon', textContent: 'closed' });
    tree.append(icon);
    await settled(tree);
    const drawn = (): string => item(tree, 'f1')!.shadowRoot!.querySelector('[part="toggle"]')!.textContent!.trim();
    expect(drawn()).to.equal('closed');
    icon.textContent = 'shut';
    await settled(tree);
    expect(drawn()).to.equal('shut');
  });

  it('clears stale collapsed selection in single mode when another row becomes selected via property', async () => {
    const data = folders(20, 30).map((folder, index) =>
      index === 0
        ? { ...folder, expanded: false, children: folder.children!.map((leaf, i) => (i === 0 ? { ...leaf, selected: true } : leaf)) }
        : folder);
    const tree = await mount(data, { selection: 'single' });
    item(tree, 'f1')!.selected = true;
    await settled(tree);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1']);
    item(tree, 'f0')!.expand();
    await settled(tree);
    expect(tree.selectedItems.map((row) => row.nodeId)).to.deep.equal(['f1']);
  });

  it('finishes revealNode on same-id data replacement, ends it when the row is gone, and aborts file-tree revealPath when focus moves away early', async () => {
    const data1 = folders(20, 30);
    const data2 = folders(20, 30);
    const tree = await mount(data1);
    const reveal = tree.revealNode('f19-10');
    tree.data = data2;
    expect(await reveal).to.equal(true);
    expect((document.activeElement as LyraTreeItem).nodeId).to.equal('f19-10');
    const gone = tree.revealNode('f18-10');
    tree.data = folders(5, 3);
    expect(await gone).to.equal(false);

    const files: FileTreeNode[] = Array.from({ length: 20 }, (_, i) => ({
      path: `dir-${i}`,
      kind: 'directory',
      children: Array.from({ length: 30 }, (_, j) => ({ path: `dir-${i}/file-${j}.ts`, kind: 'file' })),
    }));
    const wrap = await fixture<HTMLElement>(html`
      <div style="height: 300px; overflow: auto">
        <lr-file-tree label="Files" .nodes=${files}></lr-file-tree>
        <button id="away">Away</button>
      </div>
    `);
    const fileTree = wrap.querySelector<LyraFileTree>('lr-file-tree')!;
    const away = wrap.querySelector<HTMLButtonElement>('#away')!;
    await fileTree.updateComplete;
    const revealed = fileTree.revealPath('dir-19/file-10.ts');
    away.focus();
    expect(await revealed).to.equal(false);
    expect(document.activeElement === away).to.equal(true);
  });

  it('caches navigable rows across reads without allocating per keypress', async () => {
    const tree = await mount(flat(600));
    const win = (tree as unknown as { window?: { navigable: readonly unknown[] } }).window!;
    const first = win.navigable;
    const second = win.navigable;
    expect(first).to.equal(second);
  });
});
