import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from './multi-split.class.js';

describe('lr-multi-split panel ownership', () => {
  it('takes back a collapse-state attribute an author writes onto an owned panel', async () => {
    const el = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:400px;block-size:200px">
      <div id="one">One</div>
      <div id="two">Two</div>
    </lr-multi-split>`);
    await el.updateComplete;
    const panel = el.querySelector<HTMLElement>('#one')!;
    const owned = panel.getAttribute('data-collapse-state');

    panel.setAttribute('data-collapse-state', 'author-value');

    await waitUntil(() => panel.getAttribute('data-collapse-state') === owned, 'the component restores the state it owns');
    expect(panel.getAttribute('data-collapse-state')).to.equal(owned);
  });
});

describe('lr-multi-split disabled', () => {
  it('leaves divider keys and drags inert while disabled, and resizes again once enabled', async () => {
    const el = await fixture<LyraMultiSplit>(html`<lr-multi-split disabled style="inline-size:400px;block-size:200px">
      <div>One</div><div>Two</div>
    </lr-multi-split>`);
    await el.updateComplete;
    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    const before = [...el.sizes];
    const events: string[] = [];
    for (const type of ['lr-resize-request', 'lr-resize', 'lr-resize-change']) el.addEventListener(type, () => events.push(type));
    const key = (name: string): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true });
      divider.dispatchEvent(event);
      return event;
    };
    for (const name of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
      expect(key(name).defaultPrevented, `${name} was claimed by a disabled divider`).to.equal(false);
    }
    const box = divider.getBoundingClientRect();
    const init = { bubbles: true, composed: true, pointerId: 9, isPrimary: true, button: 0, clientY: box.top + 10 };
    divider.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: box.left }));
    divider.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: box.left + 80 }));
    divider.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: box.left + 80 }));
    await el.updateComplete;
    expect(divider.getAttribute('aria-disabled')).to.equal('true');
    expect(el.sizes).to.deep.equal(before);
    expect(events).to.deep.equal([]);

    el.disabled = false;
    await el.updateComplete;
    expect(key('ArrowRight').defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect(el.sizes[0]).to.be.greaterThan(before[0]!);
  });
});
