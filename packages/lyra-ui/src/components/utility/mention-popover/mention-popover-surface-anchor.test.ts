import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraMentionPopover } from './mention-popover.class.js';
import '../../lr-mention-popover.js';

type Surface = HTMLElement & { caretRect?: () => unknown };
const items = [{ label: 'Ada', suggestionId: 'ada' }, { label: 'Grace', suggestionId: 'grace' }];
const listbox = (el: LyraMentionPopover): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

async function opened(caretRect: () => unknown): Promise<{ el: LyraMentionPopover; surface: Surface }> {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <div tabindex="0" style="margin-inline-start: 120px; inline-size: 200px; block-size: 40px">Surface</div>
    <lr-mention-popover data-lr-theme-scope style="--lr-transition-fast:0s"></lr-mention-popover>
  </div>`);
  const surface = wrapper.querySelector<Surface>('[tabindex]')!;
  const el = wrapper.querySelector('lr-mention-popover')!;
  surface.caretRect = caretRect;
  el.anchor = surface;
  el.items = items;
  el.open = true;
  await el.updateComplete;
  await waitUntil(() => getComputedStyle(listbox(el)).visibility === 'visible' && listbox(el).getBoundingClientRect().height > 0);
  return { el, surface };
}

describe('lr-mention-popover on a text surface', () => {
  for (const [name, caretRect] of [
    ['throws', () => { throw new Error('No layout'); }],
    ['returns nothing', () => null],
    ['returns a non-finite rectangle', () => ({ left: Number.NaN, top: 0, height: 10 })],
  ] as const) {
    it(`anchors to the whole surface when its caret measurement ${name}`, async () => {
      const { el, surface } = await opened(caretRect);
      await waitUntil(() => Math.abs(listbox(el).getBoundingClientRect().left - surface.getBoundingClientRect().left) <= 2,
        'the listbox never aligned with the surface');
      expect(listbox(el).getBoundingClientRect().top).to.be.at.least(surface.getBoundingClientRect().bottom - 1);
    });
  }

  it('positions against a surface caret via a virtual anchor without appending nodes to the page', async () => {
    const points = (): number => [...document.body.children].filter((node) =>
      node instanceof HTMLElement && node.localName === 'div' && node.style.pointerEvents === 'none' && node.style.left === '321px').length;
    const { el } = await opened(() => new DOMRect(321, 40, 0, 16));
    expect(points()).to.equal(0);
    await waitUntil(() => Math.abs(listbox(el).getBoundingClientRect().left - 321) <= 2, 'listbox aligned with caret x');
    el.anchor = undefined;
    await el.updateComplete;
    expect(points()).to.equal(0);
  });

  it('commits nothing for a click on the list between its options', async () => {
    const { el } = await opened(() => null);
    const selected: unknown[] = [];
    el.addEventListener('lr-mention-select', (event) => selected.push(event.detail));
    listbox(el).click();
    expect(selected.length).to.equal(0);
    expect(el.open).to.equal(true);
    listbox(el).querySelector<HTMLElement>('[part="option"]')!.click();
    expect(selected.length).to.equal(1);
  });

  it('shows no options for a collection whose length cannot be read', async () => {
    const { el } = await opened(() => null);
    el.items = new Proxy([...items], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('Unreadable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    await el.updateComplete;
    expect(listbox(el).querySelectorAll('[part="option"]').length).to.equal(0);
  });

  it('closes without an event when it is adopted while detached and open', () => {
    const el = document.createElement('lr-mention-popover');
    let closed = 0;
    el.addEventListener('lr-mention-close', () => { closed += 1; });
    el.items = items;
    el.open = true;
    document.implementation.createHTMLDocument('').adoptNode(el);
    expect(el.open).to.equal(false);
    expect(closed).to.equal(0);
  });
});
