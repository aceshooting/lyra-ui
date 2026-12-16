import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tree.js';
import type { LyraTree } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

const row = (item: Element): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
const at = (element: Element, fraction = 0.5): [number, number] => {
  const rect = element.getBoundingClientRect();
  return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height * fraction)];
};
function pointer(target: EventTarget, type: string, [clientX, clientY]: [number, number]): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, isPrimary: true, pointerId: 41, pointerType: 'mouse',
    clientX, clientY, button: 0, buttons: type === 'pointerup' ? 0 : 1,
  }));
}
const indicated = (tree: LyraTree): boolean => tree.shadowRoot!.querySelector('[part="drop-indicator"]:not([hidden])') !== null;

async function mount(content = html`
  <lr-tree-item label="Alpha"></lr-tree-item>
  <lr-tree-item label="Bravo"></lr-tree-item>
  <lr-tree-item label="Charlie"></lr-tree-item>`): Promise<{ tree: LyraTree; items: LyraTreeItem[]; outside: HTMLElement; requests: () => number }> {
  const outer = await fixture<HTMLElement>(html`<div><lr-tree pointer-reorderable label="Outline">${content}</lr-tree><div id="outside"></div></div>`);
  const tree = outer.querySelector<LyraTree>('lr-tree')!;
  await tree.updateComplete;
  const items = [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];
  for (const item of items) await item.updateComplete;
  let count = 0;
  tree.addEventListener('lr-pointer-reorder', () => { count += 1; });
  return { tree, items, outside: outer.querySelector<HTMLElement>('#outside')!, requests: () => count };
}

describe('lr-tree pointer reorder while the outline changes', () => {
  it('drops nothing after the dragged row was moved out of the tree', async () => {
    const { tree, items, outside, requests } = await mount();
    const [first, , last] = items;
    const target = at(row(last!), 0.75);
    pointer(row(first!), 'pointerdown', at(row(first!)));
    pointer(window, 'pointermove', target);
    expect(indicated(tree)).to.equal(true);
    outside.append(first!);
    const moved = at(row(last!), 0.75);
    pointer(window, 'pointermove', moved);
    expect(indicated(tree)).to.equal(false);
    pointer(window, 'pointerup', moved);
    expect(requests()).to.equal(0);
  });

  it('drops nothing after the host reordered the dragged row itself', async () => {
    const { tree, items, requests } = await mount();
    const [first, second, last] = items;
    pointer(row(first!), 'pointerdown', at(row(first!)));
    pointer(window, 'pointermove', at(row(last!), 0.75));
    expect(indicated(tree)).to.equal(true);
    second!.after(first!);
    const target = at(row(last!), 0.75);
    pointer(window, 'pointermove', target);
    expect(indicated(tree)).to.equal(false);
    pointer(window, 'pointerup', target);
    expect(requests()).to.equal(0);
  });

  it('rejects every target while the drop policy is not a function', async () => {
    const { tree, items, requests } = await mount();
    (tree as { canDrop: unknown }).canDrop = 'always';
    await tree.updateComplete;
    const target = at(row(items[2]!), 0.75);
    pointer(row(items[0]!), 'pointerdown', at(row(items[0]!)));
    pointer(window, 'pointermove', target);
    expect(indicated(tree)).to.equal(false);
    pointer(window, 'pointerup', target);
    expect(requests()).to.equal(0);
  });

  it('refuses a drop on the padding of a nested tree, which belongs to that tree', async () => {
    const { tree, items, requests } = await mount(html`
      <lr-tree-item label="Alpha"></lr-tree-item>
      <lr-tree-item><lr-tree id="inner" label="Inner" style="display: block; padding: 30px"><lr-tree-item label="Nested"></lr-tree-item></lr-tree></lr-tree-item>`);
    const inner = tree.querySelector('#inner')!.getBoundingClientRect();
    const target: [number, number] = [Math.round(inner.left + inner.width / 2), Math.round(inner.top + 12)];
    pointer(row(items[0]!), 'pointerdown', at(row(items[0]!)));
    pointer(window, 'pointermove', target);
    expect(indicated(tree)).to.equal(false);
    pointer(window, 'pointerup', target);
    expect(requests()).to.equal(0);
  });

  it('starts no drag from an item that a wrapper separates from its tree', async () => {
    const { tree, items, requests } = await mount(html`
      <div><lr-tree-item label="Wrapped"></lr-tree-item></div>
      <lr-tree-item label="Bravo"></lr-tree-item>
      <lr-tree-item label="Charlie"></lr-tree-item>`);
    const target = at(row(items[2]!), 0.75);
    pointer(row(items[0]!), 'pointerdown', at(row(items[0]!)));
    pointer(window, 'pointermove', target);
    expect(indicated(tree)).to.equal(false);
    pointer(window, 'pointerup', target);
    expect(requests()).to.equal(0);
  });
});
