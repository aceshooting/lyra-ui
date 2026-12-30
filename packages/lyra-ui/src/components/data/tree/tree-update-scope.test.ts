import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { TreeDataExpansion } from './tree-data-expansion.js';
import { configureTreeItemOwner, treeItemOwnerContext } from './tree-owner-controller.js';

class ShadowLabel extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<span>shadow</span>'; }
}
customElements.define('tree-scope-shadow', ShadowLabel);

/** Counts the updates of one item until the returned function reads and resets the count. */
function updatesOf(item: LyraTreeItem): () => number {
  let updates = 0;
  const seam = item as unknown as { updated(changed: unknown): void };
  const original = seam.updated;
  seam.updated = function (changed) { updates++; original.call(this, changed); };
  return () => { const seen = updates; updates = 0; return seen; };
}

async function settled(tree: LyraTree): Promise<void> {
  await twoFrames();
  await tree.updateComplete;
}

const position = (item: Element): string =>
  ['level', 'posinset', 'setsize'].map((name) => item.getAttribute(`aria-${name}`)).join('/');
const tabStops = (tree: LyraTree): (string | null)[] =>
  [...tree.querySelectorAll('lr-tree-item')].filter((item) => item.getAttribute('tabindex') === '0').map((item) => item.id);

async function outline(attributes: { selection?: string; pointer?: boolean; late?: string } = {}): Promise<{ tree: LyraTree; get: (id: string) => LyraTreeItem }> {
  // Every element stands in the markup before the items connect, so nothing counts as a change yet.
  const first = attributes.late ? `<${attributes.late}></${attributes.late}>` : 'one';
  const container = await fixture<HTMLElement>(html`<div></div>`);
  container.innerHTML = `<lr-tree label="Outline" data-lr-motion="reduce"
    selection="${attributes.selection ?? 'single'}" ${attributes.pointer ? 'pointer-reorderable' : ''}>
    <lr-tree-item id="a">Alpha <b>${first}</b> <tree-scope-shadow></tree-scope-shadow>
      <lr-tree-item id="a1">First <b>${first}</b> <tree-scope-shadow></tree-scope-shadow></lr-tree-item>
      <lr-tree-item id="a2">Second</lr-tree-item>
    </lr-tree-item>
    <lr-tree-item id="b">Bravo<lr-tree-item id="b1">Third</lr-tree-item></lr-tree-item>
  </lr-tree>`;
  const tree = container.querySelector<LyraTree>('lr-tree')!;
  await settled(tree);
  return { tree, get: (id) => tree.querySelector<LyraTreeItem>(`#${id}`)! };
}

describe('the name of an item follows its own label', () => {
  let late = 0;
  const cases: [string, (item: LyraTreeItem) => void, string][] = [
    ['nested text', (item) => { (item.querySelector('b')!.firstChild as Text).data = 'two'; }, 'two shadow'],
    ['a nested name', (item) => item.querySelector('b')!.setAttribute('aria-label', 'named'), 'named shadow'],
    ['visibility', (item) => { item.querySelector('b')!.hidden = true; }, 'shadow'],
    ['a slot', (item) => { item.querySelector('b')!.slot = 'elsewhere'; }, 'shadow'],
    ['text in a shadow root', (item) => { item.querySelector('tree-scope-shadow')!.shadowRoot!.querySelector('span')!.textContent = 'deep'; }, 'one deep'],
    ['late content', (item) => { item.querySelector('b')!.after(' ', Object.assign(document.createElement('i'), { textContent: 'late' })); }, 'one late shadow'],
  ];
  // The first change after mounting and every later one are watched differently, and so is a closed folder.
  for (const primed of [false, true]) {
    for (const id of ['a', 'a1']) {
      for (const [what, change, name] of cases) {
        it(`${what} of ${id}, ${primed ? 'after an earlier change' : 'as the first change'}`, async () => {
          const { tree, get } = await outline();
          const item = get(id);
          if (primed) {
            item.querySelector('b')!.className = 'earlier';
            await settled(tree);
          }
          get('a').expanded = true;
          await settled(tree);
          const updates = updatesOf(item);
          change(item);
          await waitUntil(() => updates() > 0, 'the item takes the change over');
          expect(item.nodeLabel).to.equal(`${id === 'a' ? 'Alpha' : 'First'} ${name}`);
        });
      }

      it(`a late definition inside ${id}, ${primed ? 'after an earlier change' : 'as the first change'}`, async () => {
        const name = `tree-scope-late-${late++}`;
        const { tree, get } = await outline({ late: name });
        const item = get(id);
        if (primed) {
          item.querySelector('b')!.className = 'earlier';
          await settled(tree);
        }
        get('a').expanded = true;
        await settled(tree);
        const updates = updatesOf(item);
        customElements.define(name, class extends ShadowLabel {});
        await waitUntil(() => updates() > 0, 'the item takes the definition over');
        expect(item.nodeLabel).to.equal(`${id === 'a' ? 'Alpha' : 'First'} shadow shadow`);
      });
    }
  }
});

describe('a folder that takes text from its children', () => {
  let late = 0;
  for (const owner of ['the folder', 'its label']) {
    for (const target of ['a shadow root', 'a late definition']) {
      it(`updates with ${target} that aria-labelledby of ${owner} names`, async () => {
        const name = target === 'a shadow root' ? 'tree-scope-shadow' : `tree-scope-named-${late++}`;
        const reference = 'aria-labelledby="named"';
        const container = await fixture<HTMLElement>(html`<div></div>`);
        container.innerHTML = `<lr-tree label="Outline"><lr-tree-item ${owner === 'the folder' ? reference : ''}>
          <b ${owner === 'its label' ? reference : ''}>Folder</b><lr-tree-item>Child <${name} id="named"></${name}></lr-tree-item>
        </lr-tree-item></lr-tree>`;
        await settled(container.querySelector<LyraTree>('lr-tree')!);
        const updates = updatesOf(container.querySelector<LyraTreeItem>('lr-tree-item')!);
        if (target === 'a shadow root') container.querySelector('#named')!.shadowRoot!.querySelector('span')!.textContent = 'changed';
        else customElements.define(name, class extends ShadowLabel {});
        await waitUntil(() => updates() > 0, 'the folder takes the change over');
      });
    }
  }

  it('starts and stops with the attribute', async () => {
    const { tree, get } = await outline();
    const text = get('a1').querySelector('tree-scope-shadow')!.shadowRoot!.querySelector('span')!;
    get('a1').querySelector('tree-scope-shadow')!.id = 'named-later';
    await settled(tree);
    const updates = updatesOf(get('a'));
    for (const target of [get('a'), get('a').querySelector('b')!]) {
      target.setAttribute('aria-labelledby', 'named-later');
      await settled(tree);
      updates();
      text.textContent = `named by ${target.localName}`;
      await waitUntil(() => updates() > 0, 'the folder follows the named text');
      target.removeAttribute('aria-labelledby');
      await settled(tree);
      updates();
      text.textContent = 'removed';
      await settled(tree);
      expect(updates()).to.equal(0);
    }
  });
});

it('open and closed folders show the icon of the tree as it is now', async () => {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" data-lr-motion="reduce">
    <i slot="expand-icon">open</i><i slot="collapse-icon">closed</i>
    <lr-tree-item id="outer" label="Outer"><lr-tree-item id="inner" label="Inner"><lr-tree-item label="Leaf"></lr-tree-item></lr-tree-item></lr-tree-item>
  </lr-tree>`);
  await settled(tree);
  const icon = (id = 'inner'): string => tree.querySelector(`#${id}`)!.shadowRoot!.querySelector('[part="toggle"]')!.textContent!.trim();
  expect(icon()).to.equal('closed');
  tree.querySelector('[slot="collapse-icon"]')!.textContent = 'shut';
  await settled(tree);
  expect(icon('outer')).to.equal('shut');
  tree.querySelector<LyraTreeItem>('#outer')!.expanded = true;
  await settled(tree);
  expect(icon()).to.equal('shut');
});

describe('updates stay with the items they concern', () => {
  it('does not normalize selection again when folders only show or hide their slots', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files" data-lr-motion="reduce">
      ${Array.from({ length: 20 }, (_, index) => html`<lr-tree-item expanded id=${`folder-${index}`}>Folder ${index}
        <lr-tree-item ?selected=${index === 0}>File ${index}</lr-tree-item>
      </lr-tree-item>`)}
    </lr-tree>`);
    await settled(tree);
    const folders = [...tree.children] as LyraTreeItem[];
    const selected = folders[0]!.firstElementChild!;
    const seam = tree as unknown as { normalizeSelection(): void };
    const original = seam.normalizeSelection;
    let passes = 0;
    seam.normalizeSelection = () => { passes++; original.call(tree); };
    try {
      for (let round = 0; round < 5; round++) {
        folders.forEach((folder, index) => { folder.expanded = (round + index) % 2 === 0; });
        await tree.updateComplete;
        expect(folders.filter(folder => folder.lastElementChild!.getClientRects().length > 0).length).to.equal(10);
        expect(tree.selectedItems.length).to.equal(1);
        expect(tree.selectedItems[0] === selected).to.equal(true);
      }
      expect(passes).to.equal(0);
    } finally {
      seam.normalizeSelection = original;
    }
  });

  it('still normalizes shadow children of a data branch inside an authored folder', async () => {
    const branch = { id: 'branch', label: 'Branch', children: [{ id: 'child', label: 'Child' }] };
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files" selection="single" data-lr-motion="reduce">
      <lr-tree-item selected>First</lr-tree-item>
      <lr-tree-item>Folder<lr-tree-item expanded .item=${branch}></lr-tree-item></lr-tree-item>
    </lr-tree>`);
    await settled(tree);
    const folder = tree.lastElementChild as LyraTreeItem;
    const children = (folder.firstElementChild as LyraTreeItem).getChildrenItems();
    expect(children.length).to.equal(1);
    const child = children[0]!;
    child.selected = true;
    await child.updateComplete;
    expect(child.selected).to.equal(true);
    folder.expanded = true;
    await settled(tree);
    expect(tree.selectedItems.map(item => item.nodeLabel)).to.deep.equal(['First']);
    expect(child.selected).to.equal(false);
  });

  it('repairs focus and position when a direct close coincides with a sibling insertion', async () => {
    const { tree, get } = await outline();
    get('a').expanded = true;
    await settled(tree);
    await focusByKeyboard(get('a2'));
    get('a').expanded = false;
    get('a').prepend(document.createElement('lr-tree-item'));
    await settled(tree);
    expect(document.activeElement === get('a')).to.equal(true);
    expect(tabStops(tree)).to.deep.equal(['a']);
    expect(position(get('a2'))).to.equal('2/3/3');
  });

  it('opening and closing a folder updates the folder alone', async () => {
    const { tree, get } = await outline();
    const counts = Object.fromEntries(['a', 'a1', 'a2', 'b', 'b1'].map((id) => [id, updatesOf(get(id))]));
    for (const expanded of [true, false, true]) {
      get('a').expanded = expanded;
      await settled(tree);
      const updated = Object.entries(counts).filter(([, count]) => count() > 0).map(([id]) => id);
      expect(updated, `expanded=${expanded}`).to.deep.equal(['a']);
    }
  });

  it('a render of a child does not update its folder', async () => {
    const { tree, get } = await outline();
    get('a').expanded = true;
    get('a').querySelector('b')!.className = 'earlier';
    await settled(tree);
    const folder = updatesOf(get('a'));
    const child = updatesOf(get('a1'));
    get('a1').lazy = true;
    await settled(tree);
    expect(child()).to.be.greaterThan(0);
    expect(folder()).to.equal(0);
  });

  for (const [name, item, expanded, updates] of [
    ['leaf', { id: 'row', label: 'Row' }, false, false],
    ['closed branch', { id: 'row', label: 'Row', children: [{ id: 'x', label: 'X' }] }, false, false],
    ['open branch', { id: 'row', label: 'Row', children: [{ id: 'x', label: 'X' }] }, true, true],
    ['lazy row', { id: 'row', label: 'Row', lazy: true }, false, true],
  ] as [string, LyraTreeNodeData, boolean, boolean][]) {
    it(`a ${name} of the data model ${updates ? 'updates' : 'does not update'} when only its exposure changes`, async () => {
      const row = await fixture<LyraTreeItem>(html`<lr-tree-item .item=${item} .expanded=${expanded}></lr-tree-item>`);
      const count = updatesOf(row);
      configureTreeItemOwner(row, { ...treeItemOwnerContext(row), expansionVisible: true });
      await row.updateComplete;
      expect(treeItemOwnerContext(row).expansionVisible).to.equal(true);
      expect(count() > 0).to.equal(updates);
    });
  }
});

describe('an authored lazy request', () => {
  const lazy: LyraTreeNodeData = { id: 'lazy', label: 'Lazy', lazy: true, expanded: true };

  it('starts when the row becomes exposed', async () => {
    const expansion = new TreeDataExpansion(() => true);
    expansion.replace([lazy]);
    const row = await fixture<LyraTreeItem>(html`<lr-tree-item></lr-tree-item>`);
    configureTreeItemOwner(row, { ...treeItemOwnerContext(row), dataExpansion: expansion, expansionVisible: false });
    row.item = lazy;
    await row.updateComplete;
    expect(row.loading).to.equal(false);
    configureTreeItemOwner(row, { ...treeItemOwnerContext(row), expansionVisible: true });
    await row.updateComplete;
    expect(row.loading).to.equal(true);
  });

  it('starts when the folders above it open', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" data-lr-motion="reduce" .data=${[
      { id: 'root', label: 'Root', children: [{ id: 'inner', label: 'Inner', expanded: true, children: [lazy] }] },
    ]}></lr-tree>`);
    const requested: string[] = [];
    tree.addEventListener('lr-lazy-load', (event) => requested.push((event as CustomEvent<{ item: LyraTreeItem }>).detail.item.nodeId));
    await settled(tree);
    expect(requested).to.deep.equal([]);
    const root = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    for (const expanded of [true, false, true]) {
      root.expanded = expanded;
      await settled(tree);
      if (expanded) expect(root.childItems()[0]!.childItems()[0]!.loading).to.equal(true);
    }
    expect(requested[0]).to.equal('lazy');
  });
});

describe('items of a folder that opens and closes', () => {
  afterEach(async () => { await resetMouse(); });

  it('keep level, position and set size through adding, moving and removing', async () => {
    const { tree, get } = await outline();
    const added = Object.assign(document.createElement('lr-tree-item'), { id: 'a3', label: 'New' }) as LyraTreeItem;
    // Changed while closed, seen after opening.
    get('a').append(added);
    await settled(tree);
    get('a').expanded = true;
    await settled(tree);
    expect(['a', 'a1', 'a2', 'a3', 'b'].map((id) => position(get(id)))).to.deep.equal(['1/1/2', '2/1/3', '2/2/3', '2/3/3', '1/2/2']);
    get('a').insertBefore(added, get('a1'));
    await settled(tree);
    expect(['a3', 'a1', 'a2'].map((id) => position(get(id)))).to.deep.equal(['2/1/3', '2/2/3', '2/3/3']);
    get('b1').append(get('a1'));
    added.remove();
    get('b').expanded = get('b1').expanded = true;
    await settled(tree);
    expect(['a2', 'b1', 'a1'].map((id) => position(get(id)))).to.deep.equal(['2/1/1', '2/1/1', '3/1/1']);
  });

  it('cascade selection into a closed folder and back out of it', async () => {
    const { tree, get } = await outline({ selection: 'multiple' });
    const checked = (): (string | null)[] => ['a', 'a1', 'a2'].map((id) => get(id).getAttribute('aria-checked'));
    get('a').select();
    await settled(tree);
    get('a').expanded = true;
    await settled(tree);
    expect(checked()).to.deep.equal(['true', 'true', 'true']);
    get('a1').select();
    get('a').expanded = false;
    await settled(tree);
    expect(checked()).to.deep.equal(['mixed', 'false', 'true']);
  });

  it('leave the tab stop to the folder that closes over the focus, and take it again', async () => {
    const { tree, get } = await outline();
    get('a').expanded = true;
    await settled(tree);
    await focusByKeyboard(get('a1'));
    await sendKeys({ press: 'ArrowLeft' });
    await sendKeys({ press: 'ArrowLeft' });
    await settled(tree);
    expect(get('a').expanded).to.equal(false);
    expect(document.activeElement!.id).to.equal('a');
    expect(tabStops(tree)).to.deep.equal(['a']);
    await sendKeys({ press: 'ArrowRight' });
    await settled(tree);
    await sendKeys({ press: 'ArrowRight' });
    await settled(tree);
    expect(document.activeElement!.id).to.equal('a1');
    expect(tabStops(tree)).to.deep.equal(['a1']);
  });

  it('can be dragged after the folder was closed and opened again', async () => {
    const { tree, get } = await outline({ pointer: true });
    for (const expanded of [true, false, true]) {
      get('a').expanded = expanded;
      await settled(tree);
    }
    const row = (id: string): HTMLElement => get(id).shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const request = oneEvent(tree, 'lr-pointer-reorder');
    await hoverUntilMatched(row('a1'), 'the pointer reaches the first child');
    await sendMouse({ type: 'down' });
    const box = row('a2').getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height * 0.75)] });
    await settlePointer();
    await sendMouse({ type: 'up' });
    const { nodeId, toIndex, toParentNodeId } = (await request).detail;
    expect([nodeId, toIndex, toParentNodeId]).to.deep.equal([get('a1').nodeId, 1, get('a').nodeId]);
  });

  it('belong to the tree they were moved to', async () => {
    const from = await outline({ selection: 'multiple' });
    const to = await outline();
    const moved = from.get('a');
    const child = from.get('a1');
    to.get('b').id = 'target';
    moved.id = 'moved';
    to.get('target').append(moved);
    await settled(from.tree);
    await settled(to.tree);
    to.get('target').expanded = true;
    moved.expanded = true;
    await settled(to.tree);
    expect([moved, child].map(position)).to.deep.equal(['2/2/2', '3/1/2']);
    expect(position(from.get('b'))).to.equal('1/1/1');
    child.select();
    await settled(to.tree);
    expect([child.getAttribute('aria-selected'), child.getAttribute('aria-checked')]).to.deep.equal(['true', null]);
    expect(to.tree.selectedItems.length).to.equal(1);
    expect(from.tree.selectedItems.length).to.equal(0);
    moved.expanded = false;
    await settled(to.tree);
    expect(tabStops(to.tree).length).to.equal(1);
    expect(tabStops(from.tree)).to.deep.equal(['b']);
  });
});
