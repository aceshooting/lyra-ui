import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-details.js';
import type { LyraDetails } from './details.class.js';

const defaultSlot = (el: LyraDetails): HTMLSlotElement | null =>
  el.shadowRoot!.querySelector<HTMLSlotElement>('[part="content"] slot:not([name])');

describe('lr-details lazy body', () => {
  it('keeps slotting the body while closed when lazy is never set', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Report"><p id="body">Body</p></lr-details>`);
    expect(el.lazy).to.equal(false);
    expect(el.hasAttribute('lazy')).to.equal(false);
    expect(defaultSlot(el) === null).to.equal(false);
    expect(el.querySelector('#body')!.assignedSlot === defaultSlot(el)).to.equal(true);
  });

  it('leaves the body unassigned and unrendered until the first open, then keeps it', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details lazy summary="Report"><p id="body">Body</p></lr-details>`);
    const body = el.querySelector<HTMLElement>('#body')!;
    expect(defaultSlot(el) === null, 'no default slot before the first open').to.equal(true);
    expect(body.assignedSlot === null).to.equal(true);
    expect(body.getClientRects().length, 'the body has no layout box').to.equal(0);

    const shown = oneEvent(el, 'lr-after-show');
    el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!.click();
    await shown;
    expect(body.assignedSlot === defaultSlot(el)).to.equal(true);
    expect(body.getClientRects().length).to.be.greaterThan(0);
    await expect(el).to.be.accessible();

    const hidden = oneEvent(el, 'lr-after-hide');
    await el.hide();
    await hidden;
    expect(body.assignedSlot === defaultSlot(el), 'the body stays assigned after closing').to.equal(true);
  });

  it('renders the body at once when it starts open', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details lazy open summary="Report"><p id="body">Body</p></lr-details>`);
    expect(el.querySelector('#body')!.assignedSlot === defaultSlot(el)).to.equal(true);
  });

  it('does not render the body when lr-show is vetoed', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details lazy summary="Report"><p id="body">Body</p></lr-details>`);
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(defaultSlot(el) === null).to.equal(true);
  });

  it('defers each nested lazy body independently', async () => {
    const outer = await fixture<LyraDetails>(html`<lr-details lazy summary="Outer"
      ><lr-details lazy summary="Inner" id="inner"><p id="inner-body">Inner body</p></lr-details></lr-details
    >`);
    const inner = outer.querySelector<LyraDetails>('#inner')!;
    await inner.updateComplete;
    await outer.show();
    await outer.updateComplete;
    expect(inner.assignedSlot === defaultSlot(outer)).to.equal(true);
    expect(defaultSlot(inner) === null, 'opening the outer panel leaves the inner body deferred').to.equal(true);
    await inner.show();
    await inner.updateComplete;
    expect(outer.querySelector('#inner-body')!.assignedSlot === defaultSlot(inner)).to.equal(true);
  });

  it('renders the body when lazy is turned off while closed', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details lazy summary="Report"><p id="body">Body</p></lr-details>`);
    el.lazy = false;
    await el.updateComplete;
    expect(el.querySelector('#body')!.assignedSlot === defaultSlot(el)).to.equal(true);
    expect(el.open).to.equal(false);
  });

  it('is accessible while closed and deferred', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details lazy summary="Report"><p>Body</p></lr-details>`);
    await expect(el).to.be.accessible();
  });
});
