import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-tree.js';
import '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

function deepActive(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

function node(parent: LyraTree | LyraTreeItem, id: string): LyraTreeItem {
  const items = 'childItems' in parent
    ? parent.childItems()
    : [...parent.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
  const item = items.find((candidate) => candidate.nodeId === id);
  if (!item) throw new Error(`Missing tree item ${id}`);
  return item;
}

/** Every rendered item of a data tree, in document order. */
function renderedItems(tree: LyraTree): LyraTreeItem[] {
  const result: LyraTreeItem[] = [];
  const stack = [...tree.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')].reverse();
  while (stack.length > 0) {
    const item = stack.pop()!;
    result.push(item);
    stack.push(...item.childItems().reverse());
  }
  return result;
}

function part(item: LyraTreeItem, name: string): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
}

function systemColor(keyword: string): string {
  const probe = document.createElement('span');
  probe.style.color = keyword;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

describe('lr-tree hostile icon data', () => {
  const revoked = (): object => {
    const handle = Proxy.revocable({}, {});
    handle.revoke();
    return handle.proxy;
  };
  const accessorMarker = (): object =>
    Object.defineProperty({}, '_$litType$', { enumerable: true, get: () => { throw new Error('hostile icon'); } });
  const malformedTemplate = (): object => ({ _$litType$: 1, strings: ['x'], values: 5 });

  it('refreshes data whose icons are revoked proxies, accessors or malformed templates', () => {
    const tree = document.createElement('lr-tree') as LyraTree;
    for (const icon of [revoked, accessorMarker, malformedTemplate]) {
      tree.data = [{ id: 'a', label: 'Alpha', icon: icon() }];
      expect(() => { tree.data = [{ id: 'a', label: 'Alpha', icon: icon() }]; }, icon.name).not.to.throw();
      expect(tree.data[0]?.id, icon.name).to.equal('a');
    }
  });

  it('drops an icon that cannot be read safely and renders the row', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files"
      .data=${[{ id: 'a', label: 'Alpha', icon: revoked() }, { id: 'b', label: 'Bravo', icon: accessorMarker() }]}></lr-tree>`);
    await tree.updateComplete;
    expect(tree.dataTruncated).to.equal(true);
    expect(tree.data.map((row) => row.icon === undefined)).to.deep.equal([true, true]);
    expect(renderedItems(tree).map((item) => item.nodeLabel)).to.deep.equal(['Alpha', 'Bravo']);
  });
});

describe('lr-tree reentrant data assignments', () => {
  it('keeps data assigned while an earlier assignment was still being read', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files" .data=${[{ id: 'first', label: 'First' }]}></lr-tree>`);
    const reading = (act: () => void): LyraTreeNodeData[] => {
      let fired = false;
      return [new Proxy({ id: 'outer', label: 'Outer' }, {
        getOwnPropertyDescriptor(target, key) {
          if (!fired) { fired = true; act(); }
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      })];
    };
    tree.data = reading(() => { tree.data = [{ id: 'inner', label: 'Inner' }]; });
    await tree.updateComplete;
    expect(tree.data.map((row) => row.id)).to.deep.equal(['inner']);
    expect(renderedItems(tree).map((item) => item.nodeLabel)).to.deep.equal(['Inner']);
    const outer = reading(() => { tree.data = tree.data; });
    tree.data = outer;
    expect(tree.data.map((row) => row.id), 'a rebind of the current rows also wins').to.deep.equal(['inner']);
    tree.data = outer;
    expect(tree.data.map((row) => row.id), 'the superseded array can be assigned again').to.deep.equal(['outer']);
  });
});

describe('lr-tree focus ownership across sibling trees', () => {
  const rows = (): LyraTreeNodeData[] => [{ id: 'root', label: 'Root' }, { id: 'next', label: 'Next' }];

  async function siblings(): Promise<[LyraTree, LyraTree]> {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-tree label="First" .data=${rows()}></lr-tree>
      <lr-tree label="Second" .data=${rows()}></lr-tree>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll('lr-tree')] as LyraTree[];
    await first!.updateComplete;
    await second!.updateComplete;
    return [first!, second!];
  }

  it('keeps focus in the other tree when a refresh or collapseAll() runs on this one', async () => {
    const [first, second] = await siblings();
    const target = node(second, 'root');
    await focusByKeyboard(target);
    first.data = rows();
    await first.updateComplete;
    expect(deepActive() === target, 'after a data refresh').to.equal(true);
    await first.collapseAll();
    expect(deepActive() === target, 'after collapseAll()').to.equal(true);
  });

  it('keeps focus in the other tree when this tree repairs an excluded roving target', async () => {
    const [first, second] = await siblings();
    const own = node(first, 'root');
    const target = node(second, 'root');
    await focusByKeyboard(own);
    await focusByKeyboard(target);
    own.inert = true;
    await first.updateComplete;
    expect(deepActive() === target).to.equal(true);
    expect(node(first, 'next').tabIndex).to.equal(0);
  });
});

describe('lr-tree navigability exclusions', () => {
  it('steps past a hidden item', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Topics">
      <lr-tree-item label="One"></lr-tree-item>
      <lr-tree-item label="Two" hidden></lr-tree-item>
      <lr-tree-item label="Three"></lr-tree-item>
    </lr-tree>`);
    await tree.updateComplete;
    const [one] = [...tree.querySelectorAll('lr-tree-item')] as LyraTreeItem[];
    await focusByKeyboard(one!);
    await sendKeys({ press: 'ArrowDown' });
    await tree.updateComplete;
    expect(deepActive()?.getAttribute('label')).to.equal('Three');
  });

  it('moves the tab stop off an item that becomes aria-hidden, and back when it is shown again', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Topics">
      <lr-tree-item label="One"></lr-tree-item>
      <lr-tree-item label="Two"></lr-tree-item>
    </lr-tree>`);
    await tree.updateComplete;
    const [one, two] = [...tree.querySelectorAll('lr-tree-item')] as LyraTreeItem[];
    expect(one!.tabIndex).to.equal(0);
    one!.setAttribute('aria-hidden', 'true');
    await tree.updateComplete;
    expect([one!.tabIndex, two!.tabIndex]).to.deep.equal([-1, 0]);
    two!.setAttribute('aria-hidden', 'true');
    one!.setAttribute('aria-hidden', 'false');
    await tree.updateComplete;
    expect([one!.tabIndex, two!.tabIndex]).to.deep.equal([0, -1]);
  });

  it('never makes a row inside an aria-hidden data branch the tab stop, across its shadow boundary', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Topics" .data=${[
      { id: 'p', label: 'Parent', expanded: true, children: [{ id: 'c', label: 'Child' }] },
      { id: 'q', label: 'Sibling' },
    ]}></lr-tree>`);
    await tree.updateComplete;
    const parent = node(tree, 'p');
    const child = node(parent, 'c');
    const sibling = node(tree, 'q');
    parent.setAttribute('aria-hidden', 'true');
    await tree.updateComplete;
    await focusByKeyboard(child);
    await tree.updateComplete;
    expect([parent.tabIndex, child.tabIndex, sibling.tabIndex]).to.deep.equal([-1, -1, 0]);
  });

  it('keeps its tab stop when an aria-hidden row is selected or toggled', async () => {
    const data = [
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Bravo', children: [{ id: 'c', label: 'Charlie' }] },
    ];
    const tree = await fixture<LyraTree>(html`<lr-tree label="Topics" selection="multiple" .data=${data}></lr-tree>`);
    await tree.updateComplete;
    const [alpha, bravo] = [node(tree, 'a'), node(tree, 'b')];
    bravo.setAttribute('aria-hidden', 'true');
    await tree.updateComplete;
    for (const act of [() => bravo.select(), () => { bravo.focus(); bravo.expand(); }, () => bravo.collapse()]) {
      act();
      await tree.updateComplete;
      expect([alpha.tabIndex, bravo.tabIndex], String(act)).to.deep.equal([0, -1]);
    }
  });

  it('re-resolves the tab stop for exclusions made while the tree was detached', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Topics" .data=${[
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Bravo' },
    ]}></lr-tree>`);
    await tree.updateComplete;
    const host = tree.parentNode!;
    const alpha = node(tree, 'a');
    expect(alpha.tabIndex).to.equal(0);
    tree.remove();
    alpha.inert = true;
    host.append(tree);
    await tree.updateComplete;
    expect([alpha.tabIndex, node(tree, 'b').tabIndex]).to.deep.equal([-1, 0]);
    await tree.collapseAll();
    expect([alpha.tabIndex, node(tree, 'b').tabIndex]).to.deep.equal([-1, 0]);
  });
});

describe('lr-tree roving target after a data refresh', () => {
  it('leaves a row that moved under a collapsed branch and keeps exactly one tab stop', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" .data=${[
      { id: 'a', label: 'Alpha', expanded: true, children: [{ id: 'b', label: 'Bravo' }] },
      { id: 'c', label: 'Charlie', children: [{ id: 'd', label: 'Delta' }] },
    ]}></lr-tree>`);
    await tree.updateComplete;
    await focusByKeyboard(node(node(tree, 'a'), 'b'));
    tree.data = [
      { id: 'a', label: 'Alpha', expanded: true, children: [{ id: 'x', label: 'X-ray' }] },
      { id: 'c', label: 'Charlie', children: [{ id: 'b', label: 'Bravo' }, { id: 'd', label: 'Delta' }] },
    ];
    await tree.updateComplete;
    const stops = renderedItems(tree).filter((item) => item.tabIndex === 0).map((item) => item.nodeId);
    expect(stops).to.deep.equal(['a']);
    expect((deepActive() as LyraTreeItem | null)?.nodeId).to.equal('a');
  });

  for (const [name, exclude] of [
    ['inert', (item: LyraTreeItem) => { item.inert = true; }],
    ['hidden', (item: LyraTreeItem) => { item.hidden = true; }],
    ['aria-hidden', (item: LyraTreeItem) => { item.setAttribute('aria-hidden', 'true'); }],
  ] as const) {
    it(`passes over an ${name} first row when the focused row leaves the data`, async () => {
      const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" .data=${[
        { id: 'a', label: 'Alpha' }, { id: 'b', label: 'Bravo' }, { id: 'c', label: 'Charlie' },
      ]}></lr-tree>`);
      await tree.updateComplete;
      exclude(node(tree, 'a'));
      await tree.updateComplete;
      await focusByKeyboard(node(tree, 'b'));
      tree.data = [{ id: 'a', label: 'Alpha' }, { id: 'c', label: 'Charlie' }];
      await tree.updateComplete;
      expect(renderedItems(tree).filter((item) => item.tabIndex === 0).map((item) => item.nodeId)).to.deep.equal(['c']);
      expect((deepActive() as LyraTreeItem | null)?.nodeId).to.equal('c');
    });
  }
});

describe('lr-tree data refresh that leaves no reachable row', () => {
  it('has no tab stop until the excluded row is reachable again', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" .data=${[
      { id: 'a', label: 'Alpha' }, { id: 'b', label: 'Bravo' },
    ]}></lr-tree>`);
    await tree.updateComplete;
    const alpha = node(tree, 'a');
    alpha.setAttribute('aria-hidden', 'true');
    await tree.updateComplete;
    expect([alpha.tabIndex, node(tree, 'b').tabIndex]).to.deep.equal([-1, 0]);
    tree.data = [{ id: 'a', label: 'Alpha' }];
    await tree.updateComplete;
    expect(alpha.tabIndex, 'after the refresh').to.equal(-1);
    // The row computes its own tab index again whenever it renders.
    alpha.select();
    await tree.updateComplete;
    expect(alpha.tabIndex, 'after the row is selected').to.equal(-1);
    tree.selection = 'multiple';
    await tree.updateComplete;
    expect(alpha.tabIndex, 'after the selection mode changes').to.equal(-1);
    alpha.removeAttribute('aria-hidden');
    await tree.updateComplete;
    expect(alpha.tabIndex).to.equal(0);
  });
});

describe('lr-tree nested tree keyboard ownership', () => {
  it('ignores keys an inner tree leaves unhandled', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outer">
      <lr-tree-item label="First">First <lr-tree label="Inner"><lr-tree-item label="Off" disabled></lr-tree-item></lr-tree></lr-tree-item>
      <lr-tree-item label="Second"></lr-tree-item>
    </lr-tree>`);
    await tree.updateComplete;
    const inner = tree.querySelector('lr-tree lr-tree') as LyraTree;
    await inner.updateComplete;
    const off = inner.querySelector('lr-tree-item') as LyraTreeItem;
    await focusByKeyboard(off);
    off.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    await tree.updateComplete;
    expect(deepActive() === off).to.equal(true);
    const [first, second] = [...tree.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
    expect([first!.tabIndex, second!.tabIndex]).to.deep.equal([0, -1]);
  });
});

describe('lr-tree host description', () => {
  type Described = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };

  function descriptions(owner: Described): Element[] {
    const root = owner.getRootNode() as ShadowRoot;
    const fromElements = Reflect.has(owner, 'ariaDescribedByElements') ? [...(owner.ariaDescribedByElements ?? [])] : [];
    const fromIds = (owner.getAttribute('aria-describedby')?.match(/\S+/g) ?? [])
      .map((id) => root.getElementById(id) ?? document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    return [...fromElements, ...fromIds];
  }

  it('describes the inner tree role with the host description and the node-limit notice', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <p id="tree-hardening-hint">Pick a folder</p>
      <lr-tree label="Folders" aria-describedby="tree-hardening-hint" max-nodes="1"
        .data=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Bravo' }]}></lr-tree>
    </div>`);
    const tree = wrapper.querySelector('lr-tree') as LyraTree;
    await tree.updateComplete;
    const owner = tree.shadowRoot!.querySelector<Described>('[role="tree"]')!;
    const limit = tree.shadowRoot!.querySelector('[part="limit"]');
    const hint = wrapper.querySelector('#tree-hardening-hint');
    expect(limit !== null, 'the limit notice renders').to.equal(true);
    await waitUntil(() => descriptions(owner).includes(hint!), 'the host description reaches the tree role');
    expect(descriptions(owner).includes(limit!), 'the limit notice describes the tree role').to.equal(true);
    tree.removeAttribute('aria-describedby');
    await waitUntil(() => !descriptions(owner).includes(hint!), 'removing the host description clears it');
  });
});

describe('lr-tree-item lifecycle hardening', () => {
  it('ends an in-flight collapse when expanded is written directly', async () => {
    const el = await fixture<LyraTreeItem>(html`<lr-tree-item label="Folder" expanded style="--hide-duration: 200ms; --show-duration: 200ms">
      <lr-tree-item label="Child"></lr-tree-item>
    </lr-tree-item>`);
    const afterCollapse: Event[] = [];
    el.addEventListener('lr-after-collapse', (event) => afterCollapse.push(event));
    el.collapse();
    el.expanded = true;
    await el.updateComplete;
    // wait-reason: must outlast the 200ms collapse, asserting it does NOT complete
    await aTimeout(300);
    await el.updateComplete;
    expect(part(el, 'children').hasAttribute('data-collapsing')).to.equal(false);
    expect(afterCollapse.length).to.equal(0);
  });

  it('expands a declarative lazy item whose children are already present', async () => {
    const el = await fixture<LyraTreeItem>(html`<lr-tree-item lazy label="Folder">
      <lr-tree-item label="Child"></lr-tree-item>
    </lr-tree-item>`);
    el.expand();
    await el.updateComplete;
    expect([el.loading, el.expanded]).to.deep.equal([false, true]);
  });

  it('ignores secondary-button presses on the disclosure toggle', async () => {
    const el = await fixture<LyraTreeItem>(html`<lr-tree-item label="Folder"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>`);
    const toggle = part(el, 'toggle');
    (document.activeElement as HTMLElement | null)?.blur();
    toggle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true, button: 2, bubbles: true, composed: true }));
    toggle.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, composed: true, cancelable: true }));
    expect(toggle.hasAttribute('data-pressed')).to.equal(false);
    expect(deepActive() === el).to.equal(false);
    toggle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, isPrimary: true, button: 2, bubbles: true, composed: true }));
  });

  it('paints no pressed state on a disabled item toggle', async () => {
    const el = await fixture<LyraTreeItem>(html`<lr-tree-item label="Folder" disabled><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>`);
    const toggle = part(el, 'toggle');
    toggle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, isPrimary: true, button: 0, bubbles: true, composed: true }));
    expect(toggle.hasAttribute('data-pressed')).to.equal(false);
    toggle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, isPrimary: true, button: 0, bubbles: true, composed: true }));
  });
});

describe('lr-tree collapseAll() on disabled branches', () => {
  const branch = (index: number): LyraTreeNodeData => ({
    id: `b${index}`, label: `Branch ${index}`, disabled: index === 0, children: [{ id: `b${index}-0`, label: 'Leaf' }],
  });
  for (const [name, count] of [['nested', 3], ['windowed', 400]] as const) {
    it(`closes a disabled branch that the application had opened in a ${name} tree`, async () => {
      const port = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
        <lr-tree label="Files" max-nodes="10000" .data=${Array.from({ length: count }, (_, index) => branch(index))}></lr-tree></div>`);
      const tree = port.querySelector<LyraTree>('lr-tree')!;
      await tree.updateComplete;
      await waitUntil(() => tree.querySelector('lr-tree-item') !== null);
      expect(tree.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(name === 'windowed');
      const first = node(tree, 'b0');
      await first.updateComplete;
      first.expanded = true;
      await first.updateComplete;
      expect(first.expanded).to.equal(true);
      await tree.collapseAll();
      expect(first.expanded).to.equal(false);
    });
  }
});

describe('lr-tree pointer reorder gesture boundaries', () => {
  const rows = (): LyraTreeNodeData[] => [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Bravo' }, { id: 'c', label: 'Charlie' }];

  afterEach(async () => { await resetMouse(); });

  it('leaves Escape to the page before the drag threshold', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Contents" .data=${rows()}></lr-tree>`);
    await tree.updateComplete;
    await hoverUntilMatched(part(node(tree, 'a'), 'row'), 'place the pointer on the first row');
    await sendMouse({ type: 'down' });
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escape);
    await sendMouse({ type: 'up' });
    expect(escape.defaultPrevented).to.equal(false);
  });

  it('never swallows a later click after a drag that ended without one', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Contents" .data=${rows()}></lr-tree>`);
    await tree.updateComplete;
    const row = part(node(tree, 'a'), 'row');
    const box = row.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const pointer = (type: string, clientY: number): PointerEvent =>
      new PointerEvent(type, { pointerId: 41, isPrimary: true, button: 0, clientX: x, clientY, bubbles: true, composed: true, cancelable: true });
    row.dispatchEvent(pointer('pointerdown', y));
    window.dispatchEvent(pointer('pointermove', y + 40));
    window.dispatchEvent(pointer('pointerup', y + 40));
    await aTimeout(20);
    const selected: Event[] = [];
    tree.addEventListener('lr-node-select', (event) => selected.push(event));
    const click = new MouseEvent('click', { detail: 1, bubbles: true, composed: true, cancelable: true });
    part(node(tree, 'b'), 'row').dispatchEvent(click);
    expect(click.defaultPrevented).to.equal(false);
    expect(selected.length).to.equal(1);
  });
});

describe('lr-tree-item state paint', () => {
  afterEach(async () => { await resetMouse(); });

  it('keeps a disabled row text unchanged under the pointer', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files"
      .data=${[{ id: 'd', label: 'Disabled', description: 'Secondary', disabled: true }]}></lr-tree>`);
    await tree.updateComplete;
    const item = node(tree, 'd');
    const description = part(item, 'description');
    const resting = getComputedStyle(description).color;
    await hoverUntilMatched(part(item, 'item'), 'the disabled row never entered :hover');
    expect(getComputedStyle(description).color).to.equal(resting);
  });

  it('keeps secondary text and the focus ring visible on a focused selected row in forced colors', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files"
      .data=${[{ id: 's', label: 'Selected', description: 'Secondary', selected: true }]}></lr-tree>`);
    await tree.updateComplete;
    const item = node(tree, 's');
    expect(item.getAttribute('aria-selected')).to.equal('true');
    await focusByKeyboard(item);
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const highlightText = systemColor('HighlightText');
      await waitUntil(() => getComputedStyle(part(item, 'description')).color === highlightText,
        'the description never painted HighlightText');
      await waitUntil(() => getComputedStyle(part(item, 'row')).outlineColor === highlightText,
        'the focus ring never painted HighlightText');
      // The selected box's own outline would run through the ring.
      expect(getComputedStyle(part(item, 'item')).outlineStyle).to.equal('none');
      expect(getComputedStyle(part(item, 'row')).outlineStyle).not.to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-tree refresh cost', () => {
  it('does not re-render an unchanged nested row when a sibling changes', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Outline" .data=${[
      { id: 'p', label: 'Parent', expanded: true, children: [{ id: 'c', label: 'Child' }] },
      { id: 'q', label: 'Sibling' },
    ]}></lr-tree>`);
    await tree.updateComplete;
    const parent = node(tree, 'p');
    const child = node(parent, 'c');
    let renders = 0;
    for (const item of [parent, child]) {
      const instance = item as unknown as { render(): unknown };
      const render = Object.getPrototypeOf(item).render as () => unknown;
      instance.render = function (this: LyraTreeItem) {
        renders++;
        return render.call(this);
      };
    }
    tree.data = [
      { id: 'p', label: 'Parent', expanded: true, children: [{ id: 'c', label: 'Child' }] },
      { id: 'q', label: 'Sibling renamed' },
    ];
    await tree.updateComplete;
    expect(node(tree, 'q').nodeLabel).to.equal('Sibling renamed');
    expect(renders).to.equal(0);
  });

  it('walks nested preselected branches once when normalizing multiple selection', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const tree = document.createElement('lr-tree') as LyraTree;
    tree.label = 'Chain';
    tree.selection = 'multiple';
    const depth = 40;
    let parent: Element = tree;
    for (let index = 0; index < depth; index++) {
      const item = document.createElement('lr-tree-item') as LyraTreeItem;
      item.label = `Node ${index}`;
      item.selected = true;
      parent.append(item);
      parent = item;
    }
    host.append(tree);
    await tree.updateComplete;
    const prototype = Object.getPrototypeOf(tree.querySelector('lr-tree-item')) as { childItems(): LyraTreeItem[] };
    const childItems = prototype.childItems;
    let calls = 0;
    prototype.childItems = function (this: LyraTreeItem) {
      calls++;
      return childItems.call(this);
    };
    try {
      (tree as unknown as { normalizeSelection(): void }).normalizeSelection();
    } finally {
      prototype.childItems = childItems;
    }
    expect(calls).to.be.below(depth * 8);
    expect(tree.selectedItems.length).to.equal(depth);
  });
});
