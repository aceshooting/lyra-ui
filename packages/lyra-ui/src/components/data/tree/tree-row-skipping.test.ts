import { expect, fixture, html, nextFrame, oneEvent } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';
import type { LyraTreeItem } from './tree-item.class.js';

const range = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
const base = (tree: LyraTree): HTMLElement => tree.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

/** 130 authored rows under 10 folders. */
const authored = (label: (index: number) => unknown = (index) => `File ${index}`): TemplateResult => html`${range(10, (folder) =>
  html`<lr-tree-item expanded>Folder ${folder}${range(12, (index) => html`<lr-tree-item>${label(index)}</lr-tree-item>`)}</lr-tree-item>`)}`;
const rows = (extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData[] => range(130, (index) => ({ id: `${index}`, label: `File ${index}`, ...extra }));

async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete;
  await nextFrame();
  await nextFrame();
}

describe('rows outside the view of a large tree', () => {
  const cases: Record<string, () => TemplateResult> = {
    'authored rows': () => html`<lr-tree label="Files">${authored()}</lr-tree>`,
    'data rows': () => html`<lr-tree label="Files" .data=${rows()}></lr-tree>`,
    'the smallest size': () => html`<lr-tree label="Files" size="2xs">${authored()}</lr-tree>`,
    'the largest size': () => html`<lr-tree label="Files" size="xl">${authored()}</lr-tree>`,
    'a row height': () => html`<lr-tree label="Files" style="--lr-tree-row-height: 70px">${authored()}</lr-tree>`,
    'a control size': () => html`<lr-tree label="Files" style="--lr-tree-toggle-size: 60px">${authored()}</lr-tree>`,
    'a control size on the part': () => html`<style>.big::part(toggle) { block-size: 60px }</style>
      <lr-tree label="Files">${range(130, (index) => html`<lr-tree-item class="big">File ${index}</lr-tree-item>`)}</lr-tree>`,
    'a control size on the part and a hidden first row': () => html`<style>.big::part(toggle) { block-size: 60px }</style>
      <lr-tree label="Files">${range(130, (index) => html`<lr-tree-item class="big" ?hidden=${index === 0}>File ${index}</lr-tree-item>`)}</lr-tree>`,
    'large text': () => html`<lr-tree label="Files" style="font-size: 48px">${authored()}</lr-tree>`,
    'checkboxes and handles': () => html`<lr-tree label="Files" selection="multiple" pointer-reorderable>${authored()}</lr-tree>`,
    badges: () => html`<lr-tree label="Files" .data=${rows({ badges: [{ text: '3' }] })}></lr-tree>`,
    'wrapped descriptions': () => html`<lr-tree label="Files" style="inline-size: 200px" .data=${rows({ description: 'A description that needs several lines in a narrow tree' })}></lr-tree>`,
    'elements in the label': () => html`<lr-tree label="Files">${authored((index) => html`<span style="display: block; block-size: 90px">${index}</span>`)}</lr-tree>`,
  };
  for (const [name, template] of Object.entries(cases)) {
    it(`take the height they have when drawn, with ${name}`, async () => {
      const tree = (await fixture<HTMLElement>(html`<div style="block-size: 200px; overflow: auto">${template()}</div>`)).querySelector<LyraTree>('lr-tree')!;
      await settled(tree);
      expect(base(tree).hasAttribute('data-large')).to.equal(true);
      const skipping = tree.getBoundingClientRect().height;
      base(tree).removeAttribute('data-large');
      expect(skipping).to.be.closeTo(tree.getBoundingClientRect().height, 1);
    });
  }

  it('follow a later size of the control', async () => {
    const holder = await fixture<HTMLElement>(html`<div style="block-size: 200px; overflow: auto"><style></style>
      <lr-tree label="Files">${range(130, (index) => html`<lr-tree-item class="big">File ${index}</lr-tree-item>`)}</lr-tree></div>`);
    const tree = holder.querySelector<LyraTree>('lr-tree')!;
    for (const rule of ['.big::part(toggle) { block-size: 60px }', '.big::part(toggle) { block-size: 90px }', '', 'lr-tree { --lr-tree-toggle-size: 70px }']) {
      holder.querySelector('style')!.textContent = rule;
      await settled(tree);
      await settled(tree);
      const skipping = tree.getBoundingClientRect().height;
      base(tree).removeAttribute('data-large');
      const drawn = tree.getBoundingClientRect().height;
      base(tree).setAttribute('data-large', '');
      expect(skipping, rule || 'no rule').to.be.closeTo(drawn, 1);
    }
  });

  it('take the height they have when drawn in a tree that is shown later', async () => {
    const holder = await fixture<HTMLElement>(html`<div style="display: none"><style>.big::part(toggle) { block-size: 60px }</style>
      <lr-tree label="Files">${range(130, (index) => html`<lr-tree-item class="big">File ${index}</lr-tree-item>`)}</lr-tree></div>`);
    const tree = holder.querySelector<LyraTree>('lr-tree')!;
    await settled(tree);
    holder.style.cssText = 'block-size: 200px; overflow: auto';
    await settled(tree);
    await settled(tree);
    const skipping = tree.getBoundingClientRect().height;
    base(tree).removeAttribute('data-large');
    expect(skipping).to.be.closeTo(tree.getBoundingClientRect().height, 1);
  });

  it('come into view with End when a description draws them at once', async () => {
    const tree = (await fixture<HTMLElement>(html`<div style="block-size: 200px; overflow: auto">
      <lr-tree label="Files" .data=${rows({ description: 'Text' })}></lr-tree>
    </div>`)).querySelector<LyraTree>('lr-tree')!;
    await settled(tree);
    const items = [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];
    items[0]!.focus();
    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
    await settled(tree);
    const view = tree.parentElement!.getBoundingClientRect();
    const last = items.at(-1)!.getBoundingClientRect();
    expect(document.activeElement === items.at(-1)).to.equal(true);
    expect(last.top >= view.top - 1 && last.bottom <= view.bottom + 1, `${last.top}-${last.bottom} in ${view.top}-${view.bottom}`).to.equal(true);
  });

  it('have their icon before they come into view, as paper needs it', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files" .data=${rows({ icon: html`<b class="own"></b>` })}></lr-tree>`);
    await settled(tree);
    const items = [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];
    expect(items.filter((item) => item.shadowRoot!.querySelector('.own')).length).to.equal(130);
  });

  for (const [name, pause, other] of [['at once', false, false], ['later', true, false], ['to another tree', false, true]] as const) {
    it(`take the height of a label that changed while the item was detached and came back ${name}`, async () => {
      const holder = await fixture<HTMLElement>(html`<div style="block-size: 200px; overflow: auto">
        <lr-tree label="Files">${authored()}</lr-tree><lr-tree label="Other">${authored()}</lr-tree>
      </div>`);
      const trees = [...holder.querySelectorAll<LyraTree>('lr-tree')];
      for (const tree of trees) await settled(tree);
      const item = [...trees[0]!.querySelectorAll<LyraTreeItem>('lr-tree-item')].at(-1)!;
      const parent = other ? trees[1]!.lastElementChild! : item.parentElement!;
      item.remove();
      item.innerHTML = '<span style="display: inline-block; block-size: 90px">Tall</span>';
      if (pause) await nextFrame();
      parent.append(item);
      for (const tree of trees) await settled(tree);
      expect(item.getBoundingClientRect().height).to.be.at.least(90);
      expect(item.nodeLabel).to.equal('Tall');
    });
  }
});

describe('the label of an authored item', () => {
  it('does not watch descendant visibility for leaves with only text', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files"></lr-tree>`);
    const folders = range(20, (folder) => {
      const item = document.createElement('lr-tree-item');
      item.expanded = true;
      item.append(`Folder ${folder}`, ...range(24, (index) => {
        const leaf = document.createElement('lr-tree-item');
        leaf.textContent = `File ${folder}-${index}`;
        return leaf;
      }));
      return item;
    });
    const leaves = new Set<Node>(folders.flatMap(folder => [...folder.children]));
    const watching = new Set<Node>();
    const observe = MutationObserver.prototype.observe;
    MutationObserver.prototype.observe = function (this: MutationObserver, target: Node, options?: MutationObserverInit): void {
      if (leaves.has(target) && options?.subtree && options.characterData && options.attributeFilter?.includes('style')) {
        watching.add(target);
      }
      observe.call(this, target, options);
    };
    try {
      tree.append(...folders);
      await settled(tree);
    } finally {
      MutationObserver.prototype.observe = observe;
    }
    expect(tree.querySelectorAll('[role="treeitem"]').length).to.equal(500);
    expect(watching.size).to.equal(0);
  });

  it('follows a plain label that gains and loses rich content', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files">
      <lr-tree-item label="Fallback">Plain</lr-tree-item>
    </lr-tree>`);
    const item = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    await settled(tree);
    const span = document.createElement('span');
    span.textContent = 'Rich';
    item.replaceChildren(span);
    await settled(tree);
    expect(item.nodeLabel).to.equal('Rich');
    let updates = 0;
    item.addController({ hostUpdated: () => { updates++; } });
    span.hidden = true;
    await settled(tree);
    expect(updates).to.be.greaterThan(0);
    expect(item.nodeLabel).to.equal('Fallback');
    const text = document.createTextNode(' ');
    item.replaceChildren(text);
    await settled(tree);
    expect(item.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Fallback');
    text.data = 'Again';
    await settled(tree);
    expect(item.nodeLabel).to.equal('Again');
    expect(item.shadowRoot!.querySelectorAll('[part="label"] slot').length).to.equal(1);
  });

  /** Mounts one item and counts its updates; `rendered` runs right after the first one, before the slot reports. */
  async function mounted(content: string, rendered?: (item: LyraTreeItem) => void): Promise<{ item: LyraTreeItem; updates: () => number }> {
    const tree = await fixture<LyraTree>(html`<lr-tree label="Files"></lr-tree>`);
    const item = document.createElement('lr-tree-item') as LyraTreeItem;
    item.innerHTML = content;
    let count = 0;
    item.addController({ hostUpdated: () => { if (++count === 1) rendered?.(item); } });
    tree.append(item);
    await item.updateComplete;
    await settled(tree);
    return { item, updates: () => count };
  }
  const label = (item: LyraTreeItem): string => item.shadowRoot!.querySelector<HTMLSlotElement>('[part="label"] slot')!
    .assignedNodes({ flatten: true }).map((node) => node.textContent).join('');

  it('causes no update when the slot reports what the item shows already', async () => {
    const { item, updates } = await mounted('Alpha<!-- note -->');
    const before = updates();
    item.shadowRoot!.querySelector('[part="label"] slot')!.dispatchEvent(new Event('slotchange', { bubbles: true }));
    await settled(item.closest<LyraTree>('lr-tree')!);
    expect(updates()).to.equal(before);
  });

  for (const [name, change] of Object.entries<(item: LyraTreeItem) => void>({
    'its text changes': (item) => { (item.firstChild as Text).data = 'Beta'; },
    'its nodes are replaced': (item) => { item.replaceChildren('Beta'); },
  })) {
    it(`follows when ${name} between the first update and the slot event, and later`, async () => {
      const { item, updates } = await mounted('Alpha', change);
      expect([item.nodeLabel, label(item)]).to.deep.equal(['Beta', 'Beta']);
      const before = updates();
      (item.firstChild as Text).data = 'Gamma';
      await settled(item.closest<LyraTree>('lr-tree')!);
      expect(updates()).to.be.greaterThan(before);
      expect(item.nodeLabel).to.equal('Gamma');
    });
  }

  it('follows content that arrives late', async () => {
    const { item, updates } = await mounted('');
    const before = updates();
    item.append('Late');
    await oneEvent(item.shadowRoot!, 'slotchange');
    await item.updateComplete;
    expect([item.nodeLabel, label(item)]).to.deep.equal(['Late', 'Late']);
    expect(updates()).to.be.greaterThan(before);
  });

  it('is complete when the item is upgraded after its children, and follows a later definition inside it', async () => {
    const template = document.createElement('template');
    template.innerHTML = '<lr-tree label="Files"><lr-tree-item expanded>Parent <x-late-tree-label></x-late-tree-label><lr-tree-item>Child</lr-tree-item></lr-tree-item></lr-tree>';
    const holder = await fixture<HTMLElement>(html`<div></div>`);
    holder.append(template.content);
    const tree = holder.querySelector<LyraTree>('lr-tree')!;
    await settled(tree);
    const items = [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];
    expect(items.map((item) => item.nodeLabel)).to.deep.equal(['Parent', 'Child']);
    customElements.define('x-late-tree-label', class extends HTMLElement {
      constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<span>name</span>'; }
    });
    let count = 0;
    items[0]!.addController({ hostUpdated: () => { count += 1; } });
    await settled(tree);
    expect(items[0]!.nodeLabel).to.equal('Parent name');
    expect(count).to.be.greaterThan(0);
  });
});
