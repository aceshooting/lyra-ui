import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { TREE_ATTACHED_ITEM } from '../../../internal/tree-attached-item.js';
import '../../lr-tree.js';
import '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';
import type { LyraTreeItem } from './tree-item.class.js';
import { TreeDataExpansion } from './tree-data-expansion.js';
import { TREE_ITEM_SYNC_EXPANDED } from './tree-owner-controller.js';
import { TreeWindow, TreeWindowRow } from './tree-window.js';

const flat = (count: number, extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `n${index}`,
    label: `Row ${index}`,
    ...extra,
  }));

const folders = (count: number, size = 30, extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] =>
  Array.from({ length: count }, (_, folder) => ({
    id: `f${folder}`,
    label: `Folder ${folder}`,
    ...extra,
    children: Array.from({ length: size }, (_unused, leaf) => ({
      id: `f${folder}-${leaf}`,
      label: `Leaf ${folder}.${leaf}`,
    })),
  }));

async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete;
  await twoFrames();
  await tree.updateComplete;
}

async function mountWindowed(data: LyraTreeNodeData[], setup: Partial<LyraTree> = {}): Promise<LyraTree> {
  const port = await fixture<HTMLElement>(html`
    <div style="height: 300px; overflow: auto">
      <lr-tree label="Windowed rows" max-nodes="10000" .data=${data}></lr-tree>
    </div>
  `);
  const tree = port.querySelector<LyraTree>('lr-tree')!;
  Object.assign(tree, setup);
  await settled(tree);
  return tree;
}

const itemOf = (tree: LyraTree, id: string): LyraTreeItem | undefined =>
  [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].find((row) => row.nodeId === id);

describe('LyraTree and TreeWindow coverage edges', () => {
  it('handles offscreen excluded item mount, synthetic windowed events, attached-item misses, and sibling-tree focus isolation', async () => {
    const data = folders(20, 30).map((folder, index) =>
      index === 19 ? { ...folder, selected: true } : folder);
    const tree = await mountWindowed(data, { selection: 'multiple' });
    const port = tree.parentElement!;

    // 1. Obtain unmounted selected row element from selectedItems, mark it inert before it mounts,
    //    then scroll it into view -> exercises TreeWindow.mount exclusionOf() + LyraTree.onWindowExclusion.
    const farItem = tree.selectedItems.find((row) => row.nodeId === 'f19')!;
    expect(farItem.parentNode === null).to.equal(true);
    farItem.inert = true;
    port.scrollTop = 20_000;
    await settled(tree);
    await waitUntil(() => farItem.parentNode === tree);
    expect(farItem.inert).to.equal(true);
    farItem.inert = false;
    port.scrollTop = 0;
    await settled(tree);

    // 2. Synthetic lr-node-select on a windowed tree exercises eventNode() for disclosed, undisclosed, missing, and empty detail.
    const selections: string[][] = [];
    tree.addEventListener('lr-selection-change', (event) => {
      selections.push(event.detail.selection.map((row) => row.nodeId));
    });
    const treeRole = tree.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!;
    treeRole.dispatchEvent(new CustomEvent('lr-node-select', { detail: { nodeId: 'f0' } }));
    treeRole.dispatchEvent(new CustomEvent('lr-node-select', { detail: { nodeId: 'f0-0' } }));
    treeRole.dispatchEvent(new CustomEvent('lr-node-select', { detail: { nodeId: 'missing' } }));
    treeRole.dispatchEvent(new CustomEvent('lr-node-select', { detail: {} }));
    await settled(tree);
    expect(selections.some((ids) => ids.includes('f0'))).to.equal(true);
    expect(selections.some((ids) => ids.includes('f0-0'))).to.equal(false);

    // 3. [TREE_ATTACHED_ITEM] returns undefined for missing or collapsed rows in windowed mode.
    expect(tree[TREE_ATTACHED_ITEM]('missing') === undefined).to.equal(true);
    expect(tree[TREE_ATTACHED_ITEM]('f0-0') === undefined).to.equal(true);

    // 4. Focus a sibling tree's item while calling collapseAll on this windowed tree -> deepFocusedNode() returns null.
    const sibling = await fixture<LyraTree>(html`
      <lr-tree label="Sibling" .data=${[{ id: 'f0', label: 'Other F0' }]}></lr-tree>
    `);
    await sibling.updateComplete;
    const siblingItem = sibling.querySelector<LyraTreeItem>('lr-tree-item')!;
    await focusByKeyboard(siblingItem);
    await tree.collapseAll();
    expect(document.activeElement === siblingItem).to.equal(true);
  });

  it('emits owed window row events when entering windowed mode mid-motion and handles passive branch close over active descendant', async () => {
    // 1. Nested tree with an expanding nested child transitions immediately to > 500 nodes ->
    //    interruptMotions schedules emitWindowRow for the detached nested branch.
    const small: LyraTreeNodeData[] = [{
      id: 'root',
      label: 'Root',
      expanded: true,
      children: [{
        id: 'branch',
        label: 'Branch',
        expanded: false,
        children: [{ id: 'leaf', label: 'Leaf' }],
      }],
    }];
    const tree = await fixture<LyraTree>(html`
      <div style="height: 300px; overflow: auto">
        <lr-tree label="Motion switch" max-nodes="10000" data-lr-motion="normal" .data=${small}></lr-tree>
      </div>
    `);
    const el = tree.querySelector<LyraTree>('lr-tree')!;
    await el.updateComplete;
    const rootItem = el.querySelector<LyraTreeItem>('lr-tree-item')!;
    const branchItem = rootItem.childItems()[0]!;
    const afterExpands: string[] = [];
    el.addEventListener('lr-after-expand', (event) => afterExpands.push(event.detail.item.nodeId));
    branchItem.expand();
    // Immediately switch to windowed mode while branchItem's expansion motion is pending.
    el.data = [
      {
        id: 'root',
        label: 'Root Updated',
        expanded: true,
        children: [{
          id: 'branch',
          label: 'Branch',
          expanded: true,
          children: [{ id: 'leaf', label: 'Leaf' }],
        }],
      },
      ...flat(550),
    ];
    await settled(el);
    expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(afterExpands).to.include('branch');

    // 1b. Mirror for collapsing nested branch entering windowed mode mid-motion (tree-bulk-operations.ts L72).
    const collapseSmall: LyraTreeNodeData[] = [{
      id: 'root',
      label: 'Root',
      expanded: true,
      children: [{
        id: 'branch',
        label: 'Branch',
        expanded: true,
        children: [{ id: 'leaf', label: 'Leaf' }],
      }],
    }];
    const collapseTree = await fixture<LyraTree>(html`
      <div style="height: 300px; overflow: auto">
        <lr-tree label="Collapse switch" max-nodes="10000" data-lr-motion="normal" .data=${collapseSmall}></lr-tree>
      </div>
    `);
    const collapseEl = collapseTree.querySelector<LyraTree>('lr-tree')!;
    await collapseEl.updateComplete;
    const collapseBranch = collapseEl.querySelector<LyraTreeItem>('lr-tree-item')!.childItems()[0]!;
    const afterCollapses: string[] = [];
    collapseEl.addEventListener('lr-after-collapse', (event) => afterCollapses.push(event.detail.item.nodeId));
    collapseBranch.collapse();
    collapseEl.data = [
      {
        id: 'root',
        label: 'Root Updated',
        expanded: true,
        children: [{
          id: 'branch',
          label: 'Branch',
          expanded: false,
          children: [{ id: 'leaf', label: 'Leaf' }],
        }],
      },
      ...flat(550),
    ];
    await settled(collapseEl);
    expect(collapseEl.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(afterCollapses).to.include('branch');

    // 2. Passive close of a windowed branch while activeId points to its descendant hits requestContextSync(closedBy) (L970-972).
    const passiveData = folders(200, 2, { expanded: true });
    const passive = await mountWindowed(passiveData);
    const branch = itemOf(passive, 'f1')!;
    const child = itemOf(passive, 'f1-0')!;
    const branchSeam = branch as unknown as { performUpdate(): void };
    const origBranchPerform = branchSeam.performUpdate.bind(branch);
    let focusChildOnClose = true;
    branchSeam.performUpdate = () => {
      if (focusChildOnClose) {
        focusChildOnClose = false;
        child.focus();
        branch[TREE_ITEM_SYNC_EXPANDED](true);
      }
      origBranchPerform();
    };
    passive.data = passiveData.map((folder, index) =>
      index === 1 ? { ...folder, expanded: false } : folder);
    await settled(passive);
    expect(branch.expanded).to.equal(false);
    expect(branch.tabIndex).to.equal(0);
  });

  it('exercises declarative duplicate-id pointer rejection, multi-root targeted attribute batch, windowed reorder drop, and sync abort', async () => {
    // 1. Declarative duplicate IDs reject pointer reorder via unique-id validator, and mutating
    //    attributes on multiple roots exercises dirtyConfigureRoots.size > 1.
    const decl = await fixture<LyraTree>(html`
      <lr-tree label="Declarative" pointer-reorderable selection="multiple">
        <lr-tree-item .item=${{ id: 'dup', label: 'First' }}></lr-tree-item>
        <lr-tree-item .item=${{ id: 'dup', label: 'Second' }}></lr-tree-item>
        <lr-tree-item .item=${{ id: 'other', label: 'Third' }}></lr-tree-item>
      </lr-tree>
    `);
    await decl.updateComplete;
    const roots = [...decl.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
    // Mutate attributes on 2 distinct roots in the same turn, then detach one inside willUpdate before
    // updated() runs so dirtyConfigureRoots.size > 1 builds positions and skips the missing root (L936-937).
    const detachedRoot = document.createElement('lr-tree-item') as LyraTreeItem;
    detachedRoot.textContent = 'Transient';
    decl.append(detachedRoot);
    await decl.updateComplete;
    const declSeam = decl as unknown as { willUpdate(changed: Map<PropertyKey, unknown>): void };
    const origDeclWillUpdate = declSeam.willUpdate.bind(decl);
    let detachInUpdate = false;
    declSeam.willUpdate = (changed) => {
      origDeclWillUpdate(changed);
      if (detachInUpdate) {
        detachInUpdate = false;
        detachedRoot.remove();
      }
    };
    roots[0]!.setAttribute('selected', '');
    detachedRoot.setAttribute('disabled', '');
    detachInUpdate = true;
    await decl.updateComplete;
    declSeam.willUpdate = origDeclWillUpdate;
    expect(roots[0]!.selected).to.equal(true);

    // Attempt pointer drag between duplicate-id items -> pointer reorder rejects duplicate ids (L531).
    let pointerMoves = 0;
    decl.addEventListener('lr-pointer-reorder', () => { pointerMoves += 1; });
    const row0 = roots[0]!.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const row1 = roots[1]!.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const r0 = row0.getBoundingClientRect();
    const r1 = row1.getBoundingClientRect();
    row0.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      composed: true,
      button: 0,
      isPrimary: true,
      pointerId: 5,
      clientX: r0.left + 8,
      clientY: r0.top + 8,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      pointerId: 5,
      clientX: r1.left + 8,
      clientY: r1.bottom - 2,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true,
      pointerId: 5,
      clientX: r1.left + 8,
      clientY: r1.bottom - 2,
    }));
    await decl.updateComplete;
    expect(pointerMoves).to.equal(0);

    // 2. Windowed keyboard reorder where data immediately removes the pending row -> siblingsOf returns undefined.
    const win = await mountWindowed(flat(600), { reorderable: true });
    await focusByKeyboard(itemOf(win, 'n0')!);
    win.addEventListener('lr-reorder', () => {
      win.data = flat(600).slice(1);
    }, { once: true });
    await sendKeys({ down: 'Control' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ up: 'Control' });
    await settled(win);
    expect(itemOf(win, 'n0') === undefined).to.equal(true);

    // 3. Abort runTreeSync right after the second cascadeUpdateComplete (L1012) by disconnecting
    //    when the child item finishes its selection-normalization update.
    const aborting = await fixture<LyraTree>(html`
      <lr-tree label="Abort" selection="multiple" .data=${[
        { id: 'a', label: 'A', expanded: true, children: [{ id: 'a1', label: 'A1' }] },
      ]}></lr-tree>
    `);
    await aborting.updateComplete;
    const parentA = aborting.querySelector<LyraTreeItem>('lr-tree-item')!;
    const childA1 = parentA.childItems()[0]!;
    const childSeam = childA1 as unknown as { performUpdate(): void };
    let disconnectOnSelection = false;
    const origChildPerform = childSeam.performUpdate.bind(childA1);
    childSeam.performUpdate = () => {
      origChildPerform();
      if (disconnectOnSelection && childA1.selected) {
        disconnectOnSelection = false;
        aborting.remove();
      }
    };
    disconnectOnSelection = true;
    aborting.data = [
      { id: 'a', label: 'A2', expanded: true, selected: true, children: [{ id: 'a1', label: 'A1' }] },
    ];
    await waitUntil(() => !aborting.isConnected);
    expect(aborting.isConnected).to.equal(false);
  });

  it('covers TreeWindow all-disabled rows, inherited aria-hidden, mutation relevance, scroller changes, and carried selection transitions', async () => {
    // 1. All-disabled windowed tree hits get(null), navigableIndexOf(null), getNavigable(null), mountFirstRows active=null.
    const disabledTree = await mountWindowed(flat(550, { disabled: true }));
    disabledTree.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    disabledTree.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await settled(disabledTree);
    const winSeam = (disabledTree as unknown as { window: TreeWindow }).window;
    expect(winSeam.get(null)).to.equal(undefined);
    expect(winSeam.navigableIndexOf(null)).to.equal(-1);
    expect(winSeam.navigableIndexOf('n0')).to.equal(-1);
    expect(winSeam.getNavigable(null)).to.equal(undefined);
    expect(winSeam.scrollElement !== undefined).to.equal(true);

    // 2. Nested-to-windowed transition carrying changed item selection (old.item !== item && item.selected !== undefined)
    //    and changed top-level item reference.
    const trans = await mountWindowed([
      { id: 'a', label: 'A', selected: true },
      { id: 'b', label: 'B', selected: false },
    ], { selection: 'multiple' });
    expect(trans.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
    trans.data = [
      { id: 'a', label: 'A renamed', selected: false },
      { id: 'b', label: 'B', selected: true },
      ...flat(550),
    ];
    await settled(trans);
    expect(trans.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(trans.selectedItems.map((row) => row.nodeId)).to.deep.equal(['b']);

    // 3. Expanded windowed branch with aria-hidden="true" sets inherited aria-hidden on child slot,
    //    childRows returns child elements, and non-host/non-row/disabled mutations exercise relevant().
    const branched = await mountWindowed(folders(20, 30, { expanded: true }));
    const f0 = itemOf(branched, 'f0')!;
    expect(f0.childItems().length).to.equal(30);
    f0.setAttribute('aria-hidden', 'true');
    await settled(branched);
    const childSlot = itemOf(branched, 'f0-0')?.assignedSlot;
    expect(childSlot?.getAttribute('aria-hidden')).to.equal('true');
    f0.removeAttribute('aria-hidden');
    await settled(branched);

    // Descendant childList mutation (target !== host), disabled attr mutation, and non-row attribute mutation.
    const marker = document.createElement('span');
    f0.append(marker);
    marker.setAttribute('hidden', '');
    f0.setAttribute('disabled', '');
    await settled(branched);
    f0.removeAttribute('disabled');
    marker.remove();

    // 4. Scroller observation unregisters a container whose overflow changes, and scrollElement returns
    //    undefined when scrolled by the window.
    const scrollerPort = branched.parentElement!;
    scrollerPort.style.overflow = 'visible';
    scrollerPort.style.height = 'auto';
    const bWin = (branched as unknown as { window: TreeWindow }).window;
    await bWin.settle();
    await settled(branched);
    expect(bWin.scrollElement === undefined).to.equal(true);

    // 5. Mid-settle disconnect hits settle() disconnect guard.
    const settlePromise = bWin.settle();
    branched.remove();
    await settlePromise;
    await bWin.settle();
  });

  it('covers TreeWindowRow.nodeLabel, TreeFindText stale match, and TreeWindow focus/nextFrame edge paths', async () => {
    // 1. TreeWindowRow.nodeLabel prefers accessibleLabel over label when unmounted.
    const expansion = new TreeDataExpansion(() => true);
    const customData: LyraTreeNodeData[] = [
      { id: 'r1', label: 'Visible', accessibleLabel: 'Spoken', children: [{ id: 'r1-c', label: 'Child' }] },
      { id: 'r2', label: 'Plain', disabled: true },
    ];
    expansion.replace(customData);

    const host = await fixture<HTMLElement>(html`<div></div>`);
    const created: LyraTreeItem[] = [];
    const tw = new TreeWindow(host, {
      expansion,
      declaredChildCount: () => undefined,
      context: () => ({
        activeNodeId: () => 'r1',
        selection: 'single',
        dataExpansion: expansion,
        expandIcon: null,
        collapseIcon: null,
        pointerReorderable: false,
      }),
      activeId: () => 'r1',
      created: (element) => created.push(element),
    });
    tw.sync(customData, 2);
    const r1 = tw.get('r1')!;
    const r2 = tw.get('r2')!;
    expect(r1.nodeLabel).to.equal('Spoken');
    expect(r2.nodeLabel).to.equal('Plain');
    expect(tw.rows).to.have.lengthOf(2);

    // childRows for an element not owned by this TreeWindow returns [].
    const stray = document.createElement('div');
    const childRows = (tw as unknown as { childRows(el: HTMLElement): LyraTreeItem[] }).childRows;
    expect(childRows(stray)).to.have.lengthOf(0);

    // focus() on disabled/stale row resolves false immediately.
    expect(await tw.focus(r2)).to.equal(false);
    const staleRow = new TreeWindowRow(expansion, { id: 'gone', label: 'Gone' });
    expect(await tw.focus(staleRow)).to.equal(false);

    // Concurrent focus() superseded before bringIntoWindow finishes hits jump !== this.jump.
    const savedRaf = window.requestAnimationFrame;
    const savedHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    try {
      // Document hidden branch of nextFrame() (L519): wait one timer tick so setTimeout resolves.
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      const hiddenFocus = tw.focus(r1);
      await new Promise((resolve) => setTimeout(resolve, 15));
      const secondFocus = tw.focus(r1);
      tw.clear(false);
      expect(await hiddenFocus).to.equal(false);
      expect(await secondFocus).to.equal(false);

      // Exhaust FOCUS_ATTEMPTS (60) cleanly when list never mounts the row.
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
        queueMicrotask(() => cb(0));
        return 1;
      }) as typeof window.requestAnimationFrame;
      tw.sync(customData, 2);
      const r1Again = tw.get('r1')!;
      expect(await tw.focus(r1Again)).to.equal(false);

      // Row becomes non-navigable during bringIntoWindow loop (row.index < 0 || !row.navigable).
      const r1Focus = tw.focus(r1Again);
      r1Again.navigable = false;
      tw.invalidate();
      r1Again.item = { ...r1Again.item, disabled: true };
      expect(await r1Focus).to.equal(false);
    } finally {
      window.requestAnimationFrame = savedRaf;
      if (savedHidden) Object.defineProperty(document, 'hidden', savedHidden);
      else delete (document as { hidden?: boolean }).hidden;
    }

    // Windowless document exercises nextFrame() !view branch and listRef defaultView/scrollElement fallbacks (L544).
    const doc = document.implementation.createHTMLDocument('windowless');
    const winlessHost = doc.createElement('div');
    doc.body.append(winlessHost);
    const winlessTw = new TreeWindow(winlessHost, {
      expansion,
      declaredChildCount: () => undefined,
      context: () => ({
        activeNodeId: () => 'r1',
        selection: 'single',
        dataExpansion: expansion,
        expandIcon: null,
        collapseIcon: null,
        pointerReorderable: false,
      }),
      activeId: () => 'r1',
      created: () => {},
    });
    winlessTw.sync([{ id: 'w1', label: 'W1' }], 1);
    const mockList = doc.createElement('div') as unknown as HTMLElement & { scrollElement?: Element | Window };
    const listRefFn = (winlessTw as unknown as { listRef(el?: Element): void }).listRef;
    listRefFn(mockList);
    expect(mockList.scrollElement === undefined).to.equal(true);
    mockList.scrollElement = winlessHost;
    listRefFn(mockList);
    expect(mockList.scrollElement === winlessHost).to.equal(true);
    listRefFn(undefined);
    expect(await winlessTw.focus(winlessTw.get('w1')!)).to.equal(false);

    // Find-text callback on a row that is missing/collapsed returns undefined cleanly.
    const findHost = await mountWindowed(flat(550));
    const findContainer = findHost.shadowRoot!.querySelector('.find-text')!;
    if ('onbeforematch' in document.body) {
      await waitUntil(() => findContainer.childElementCount > 0);
      const firstCopy = findContainer.firstElementChild!.firstElementChild!;
      findHost.data = flat(550).slice(1);
      await settled(findHost);
      firstCopy.dispatchEvent(new Event('beforematch', { bubbles: true }));
    } else {
      const findText = (tw as unknown as { findText: { scrollTo?(id: string): unknown } }).findText;
      expect(findText !== undefined).to.equal(true);
    }

    // Focus succeeds when origin blurred to document.body while target was brought into window,
    // and returns false if row becomes hidden right after bringIntoWindow resolves (L479).
    const bodyFocusTree = await mountWindowed(flat(1200));
    const away = await fixture<HTMLButtonElement>(html`<button type="button">Blur me</button>`);
    away.focus();
    const revealBody = bodyFocusTree.revealNode('n900');
    await Promise.resolve();
    away.blur();
    expect(await revealBody).to.equal(true);

    const bfWin = (bodyFocusTree as unknown as { window: TreeWindow }).window;
    const mountedRow = bfWin.get('n900')!;

    // Focus returns false if another element steals focus while bringIntoWindow settles (L481).
    mountedRow.element!.requestUpdate();
    const stolenFocus = bfWin.focus(mountedRow);
    away.focus();
    expect(await stolenFocus).to.equal(false);

    // Focus returns false if row leaves the window right after bringIntoWindow resolves (L479).
    await bodyFocusTree.revealNode('n900');
    mountedRow.element!.requestUpdate();
    const origIsMounted = bfWin.isMounted.bind(bfWin);
    let mountedChecks = 0;
    bfWin.isMounted = (candidate) => {
      mountedChecks += 1;
      return mountedChecks === 4 ? false : origIsMounted(candidate);
    };
    const lateUnmountFocus = bfWin.focus(mountedRow);
    try {
      expect(await lateUnmountFocus).to.equal(false);
    } finally {
      bfWin.isMounted = origIsMounted;
    }

    // Also cover active === null branch in focus() continuity check (L481).
    mountedRow.element!.requestUpdate();
    const nullActiveFocus = bfWin.focus(mountedRow);
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => null });
    try {
      expect(await nullActiveFocus).to.equal(true);
    } finally {
      Reflect.deleteProperty(document, 'activeElement');
    }
  });
});
