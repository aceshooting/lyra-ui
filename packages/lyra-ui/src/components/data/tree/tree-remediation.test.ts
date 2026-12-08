import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { accessibleName } from '../../../../test/accessible-name.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

/** Axe includes nested treeitems in their parent's visible text. An unnamed parent has no
 * visible label to match; the child's label belongs to its own treeitem within the group. */
async function expectUnnamedBranchAccessible(tree: LyraTree, row: LyraTreeItem): Promise<void> {
  // The lifecycle event has a duration fallback; wait for the browser's final animation frame too.
  const container = row.shadowRoot!.querySelector('[part="children"]')!;
  await Promise.all(container.getAnimations().map((animation) => animation.finished));
  await expect(tree).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  expect(row.getAttribute('role')).to.equal('treeitem');
  expect(row.getAttribute('aria-expanded')).to.equal('true');
  expect(row.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('');
  expect(accessibleName(row)).to.equal(row.nodeId);
  const group = row.shadowRoot!.querySelector('[part="group"]')!;
  expect(group.getAttribute('role')).to.equal('group');
  const children = row.childItems();
  expect(children.length).to.be.greaterThan(0);
  for (const child of children) {
    expect(group.contains(child)).to.equal(true);
    expect(child.getAttribute('role')).to.equal('treeitem');
    expect(child.getBoundingClientRect().height).to.be.greaterThan(0);
  }
  const axe = (window as Window & { axe?: typeof import('axe-core') }).axe;
  if (!axe) throw new Error('The accessibility scan must load axe before reviewing the unnamed branch.');
  const results = await axe.run(tree, { runOnly: ['label-content-name-mismatch'], elementRef: true });
  const failures = results.violations.flatMap((result) => result.nodes
    .filter((node) => node.element !== row)
    .map((node) => `${result.id}: ${JSON.stringify(node.target)}`));
  expect(failures, 'Unreviewed label-in-name violations').to.deep.equal([]);
}

function inspectedArray(
  values: LyraTreeNodeData[],
  inspect: (index: number) => void,
): LyraTreeNodeData[] {
  return new Proxy(values, {
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) inspect(Number(key));
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
}

describe('tree object projection limits and names', () => {
  it('shows the localized item cap only when the retained-node budget is reached', async function () {
    this.timeout(30000); // Budget for a heavily loaded multi-browser host; the asserted bounds are unchanged.
    const el = await fixture<LyraTree>(html`<lr-tree label="Many"></lr-tree>`);
    el.data = Array.from({ length: 1_001 }, (_, index) => ({ id: String(index), label: String(index) }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal(
      'Only the first 1,000 items are shown.',
    );
    el.strings = { treeLimit: 'Showing {count} items only.' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal(
      'Showing 1,000 items only.',
    );
    el.data = [{ id: 'one', label: 'One' }, { id: 'one', label: 'Duplicate' }];
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('shares one inspected-position budget across roots and child collections in depth-first order', () => {
    const inspected: string[] = [];
    const first = new Array<LyraTreeNodeData>(6_000);
    first[0] = { id: 'first', label: 'First' };
    const second = new Array<LyraTreeNodeData>(6_000);
    second[3_997] = { id: 'last-admitted', label: 'Last admitted' };
    second[3_998] = { id: 'beyond-budget', label: 'Beyond budget' };
    const input = inspectedArray([
      { id: 'parent-a', label: 'A', children: inspectedArray(first, (i) => inspected.push(`a/${i}`)) },
      { id: 'parent-b', label: 'B', children: inspectedArray(second, (i) => inspected.push(`b/${i}`)) },
      { id: 'later-root', label: 'Later root' },
    ], (i) => inspected.push(`root/${i}`));
    const el = document.createElement('lr-tree') as LyraTree;

    el.data = input;

    expect(inspected.length).to.equal(10_000);
    expect(inspected.slice(0, 3)).to.deep.equal(['root/0', 'a/0', 'a/1']);
    expect(inspected.at(-1)).to.equal('b/3997');
    expect(el.data.map((node) => node.id)).to.deep.equal(['parent-a', 'parent-b']);
    expect(el.data[0]!.children!.map((node) => node.id)).to.deep.equal(['first']);
    expect(el.data[1]!.children!.map((node) => node.id)).to.deep.equal(['last-admitted']);
    expect(el.dataTruncated).to.equal(true);
  });

  it('admits valid roots beyond the first 1,000 inspected positions', () => {
    const input = new Array<LyraTreeNodeData>(1_202);
    input[1_200] = { id: 'valid', label: 'Valid' };
    input[1_201] = { id: 'sibling', label: 'Sibling' };
    const el = document.createElement('lr-tree') as LyraTree;
    el.data = input;
    expect(el.data.map((node) => node.id)).to.deep.equal(['valid', 'sibling']);
    expect(el.dataTruncated).to.equal(true);
  });

  it('stops inspecting lazily when the retained-node cap is reached', () => {
    let inspected = 0;
    const children = inspectedArray(Array.from({ length: 12_000 }, (_, index) => ({
      id: `child-${index}`, label: `Child ${index}`,
    })), () => inspected++);
    const el = document.createElement('lr-tree') as LyraTree;
    el.data = inspectedArray([{ id: 'root', label: 'Root', children }], () => inspected++);
    expect(inspected).to.equal(1_000);
    expect(el.data[0]!.children!.length).to.equal(999);
    expect(el.dataTruncated).to.equal(true);
  });

  for (const label of ['', '   ', '\n\t']) {
    it(`names an otherwise unnamed data row by ID with visible label ${JSON.stringify(label)}`, async () => {
      const el = await fixture<LyraTree>(html`<lr-tree label="Documents"></lr-tree>`);
      el.data = [{ id: 'document-42', label, children: [{ id: 'child', label: 'Child' }] }];
      await el.updateComplete;
      const row = el.querySelector<LyraTreeItem>('lr-tree-item')!;
      expect(row.getAttribute('aria-label')).to.equal('document-42');
      expect(row.nodeLabel).to.equal('document-42');
      expect(row.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal(label);
      expect(el.data[0]!.label).to.equal(label);
      expect(el.data[0]!.accessibleLabel).to.equal(undefined);
      row.select();
      await el.updateComplete;
      expect(el.selectedItems.map((item) => item.nodeId)).to.deep.equal(['document-42']);
      await expect(el).to.be.accessible();
      const afterExpand = oneEvent(row, 'lr-after-expand');
      row.expand();
      await afterExpand;
      await el.updateComplete;
      expect(row.childItems().map((item) => item.nodeId)).to.deep.equal(['child']);
      await expectUnnamedBranchAccessible(el, row);
      expect(accessibleName(row.childItems()[0]!)).to.equal('Child');
    });
  }

  it('still rejects a mismatched child label when reviewing an unnamed expanded parent', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Documents"></lr-tree>`);
    el.data = [{ id: 'document-42', label: '', children: [{ id: 'child', label: 'Child', accessibleLabel: 'Different' }] }];
    await el.updateComplete;
    const row = el.querySelector<LyraTreeItem>('lr-tree-item')!;
    const afterExpand = oneEvent(row, 'lr-after-expand');
    row.expand();
    await afterExpand;
    await el.updateComplete;
    let message = '';
    try {
      await expectUnnamedBranchAccessible(el, row);
    } catch (error) { message = String(error); }
    expect(message).to.contain('Unreviewed label-in-name violations');
  });

  it('preserves usable data names and name-from-content, including description and badge-only rows', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Documents"></lr-tree>`);
    el.data = [
      { id: 'spoken', label: '', accessibleLabel: 'Spoken name' },
      { id: 'visible', label: 'Visible name', accessibleLabel: '   ' },
      { id: 'description', label: '', description: 'Description name' },
      { id: 'badge', label: '', badges: [{ text: 'Badge name' }] },
      { id: 'badge-label', label: '', badges: [{ text: '', label: 'Badge spoken name' }] },
    ];
    await el.updateComplete;
    const rows = Array.from(el.querySelectorAll<LyraTreeItem>('lr-tree-item'));
    expect(rows.map((row) => row.getAttribute('aria-label'))).to.deep.equal(['Spoken name', '   ', null, null, null]);
    await expect(el).to.be.accessible();
  });

  it('refreshes only component-owned fallback names and preserves explicit host naming', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Documents"></lr-tree>`);
    el.data = [{ id: 'stable', label: '' }];
    await el.updateComplete;
    const row = el.querySelector<LyraTreeItem>('lr-tree-item')!;
    expect(row.getAttribute('aria-label')).to.equal('stable');
    el.data = [{ id: 'stable', label: 'Visible name' }];
    await el.updateComplete;
    expect(row.getAttribute('aria-label')).to.equal(null);
    row.setAttribute('aria-label', '');
    el.data = [{ id: 'stable', label: '' }];
    await el.updateComplete;
    expect(row.getAttribute('aria-label')).to.equal('');
    row.setAttribute('aria-label', 'Author name');
    el.data = [{ id: 'stable', label: '', accessibleLabel: 'Data name' }];
    await el.updateComplete;
    expect(row.getAttribute('aria-label')).to.equal('Author name');
    row.removeAttribute('aria-label');
    el.data = [{ id: 'stable', label: '', description: 'Description' }];
    await el.updateComplete;
    expect(row.getAttribute('aria-label')).to.equal(null);
  });

  it('does not supply ID names to rich declarative items', async () => {
    const row = await fixture<LyraTreeItem>(html`<lr-tree-item><strong>Rich name</strong></lr-tree-item>`);
    expect(row.getAttribute('aria-label')).to.equal(null);
    expect(row.nodeLabel).to.equal('Rich name');
  });
});

it('tree item reads the motion duration properties with the shared time grammar', async () => {
  const el = (await fixture(html`<lr-tree-item label="Parent" style="--show-duration: .2S; --hide-duration: 1e2ms 1s"></lr-tree-item>`)) as LyraTreeItem;
  const style = getComputedStyle(el);
  const read = (expanded: boolean) =>
    (el as unknown as { motionDuration(expanded: boolean, style: CSSStyleDeclaration): number }).motionDuration(expanded, style);
  expect(read(true)).to.equal(200);
  expect(read(false)).to.equal(100);
});

it('projects rows without reading the length property of a supplied array', async () => {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Files"></lr-tree>`);
  let reads = 0;
  tree.data = new Proxy([{ id: 'root', label: 'Root' }], {
    get(target, key, receiver) {
      if (key === 'length') reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  await tree.updateComplete;
  expect(tree.data.map(row => row.id)).to.deep.equal(['root']);
  expect(reads).to.equal(0);
});

it('leaves composing navigation and Alt-modified reorder chords alone', async () => {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Files" reorderable>
    <lr-tree-item label="First"></lr-tree-item><lr-tree-item label="Next"></lr-tree-item>
  </lr-tree>`);
  const item = tree.querySelector('lr-tree-item')!;
  for (const init of [{ isComposing: true }, { ctrlKey: true, altKey: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, ...init });
    item.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  }
});

describe('tree roving recovery, naming and layout guards', () => {
  const internals = (tree: LyraTree) => tree as unknown as { activeId: string | null };
  const nested: LyraTreeNodeData[] = [
    { id: 'one', label: 'One', expanded: true, children: [{ id: 'one-child', label: 'Child' }] },
    { id: 'two', label: 'Two' },
  ];

  it('keeps one tab stop when collapseAll() recovers a dangling roving target', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Flat">
      <lr-tree-item label="Alpha"></lr-tree-item><lr-tree-item label="Beta"></lr-tree-item></lr-tree>`);
    await el.updateComplete;
    internals(el).activeId = 'does-not-exist';
    await el.collapseAll();
    const stops = [...el.querySelectorAll<LyraTreeItem>('lr-tree-item')].filter((item) => item.tabIndex === 0);
    expect(stops.map((item) => item.nodeLabel)).to.deep.equal(['Alpha']);
  });

  it('resolves collapseAll() after focus returns to the collapsed ancestor', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Nested" data-lr-motion="reduce" .data=${nested}></lr-tree>`);
    await el.updateComplete;
    const root = el.querySelector('lr-tree-item') as LyraTreeItem;
    const child = root.childItems()[0]!;
    await focusByKeyboard(child);
    expect(internals(el).activeId).to.equal('one-child');
    await el.collapseAll();
    expect((deepActiveElementIn(document) as LyraTreeItem | null)?.nodeId).to.equal('one');
  });

  it('steps into the first child from the first row when the roving target is not visible', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Nested" .data=${nested}></lr-tree>`);
    await el.updateComplete;
    internals(el).activeId = 'missing';
    const root = el.querySelector('lr-tree-item') as LyraTreeItem;
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(internals(el).activeId).to.equal('one-child');
  });

  it('uses the localized name for a whitespace-only host aria-label', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree aria-label="   " .data=${nested}></lr-tree>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="tree"]')!.getAttribute('aria-label')).to.equal('Tree');
  });

  it('shrinks inside a flex parent, wraps its limit note and keeps the drop line in forced colors', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: flex; inline-size: 160px">
      <lr-tree label="Narrow" max-nodes="1" pointer-reorderable .data=${[
        { id: 'a', label: 'A deliberately long label that would otherwise widen the flex item' },
        { id: 'b', label: 'B' },
      ]}></lr-tree></div>`);
    const el = wrapper.querySelector('lr-tree') as LyraTree;
    await el.updateComplete;
    expect(el.getBoundingClientRect().width).to.be.at.most(160);
    const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
    expect(getComputedStyle(limit).overflowWrap).to.equal('break-word');
    const line = el.shadowRoot!.querySelector<HTMLElement>('[part="drop-indicator"]')!;
    await setForcedColors('active');
    try {
      const probe = document.createElement('span');
      probe.style.color = 'Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).color;
      probe.remove();
      expect(getComputedStyle(line).backgroundColor).to.equal(highlight);
    } finally {
      await setForcedColors('none');
    }
  });
});
