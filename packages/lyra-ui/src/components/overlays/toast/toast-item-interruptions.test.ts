import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-toast-item.js';
import '../../lr-toast.js';
import type { LyraToastItem } from '../../lr-toast-item.js';
import type { LyraToast } from '../../lr-toast.js';

const visible = (el: Element): boolean => el.hasAttribute('data-visible');
const closeName = (el: LyraToastItem): string | null | undefined =>
  el.shadowRoot!.querySelector('[part="close-button"]')?.getAttribute('aria-label');

async function shown(template = html`<lr-toast-item duration="0">Saved</lr-toast-item>`): Promise<LyraToastItem> {
  const el = await fixture<LyraToastItem>(template);
  await waitUntil(() => visible(el), 'the item is shown');
  return el;
}

describe('lr-toast-item interrupted lifecycles', () => {
  it('shows an item added again after it was removed before its first render settled', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-toast-item') as LyraToastItem;
    el.duration = 0;
    wrapper.append(el);
    el.remove();
    await aTimeout(20);
    wrapper.append(el);
    await waitUntil(() => visible(el), 'the item is shown');
  });

  it('never announces a show for an item removed before its first render settles', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-toast-item') as LyraToastItem;
    el.duration = 0;
    let shows = 0;
    el.addEventListener('lr-show', () => { shows++; });
    wrapper.append(el);
    el.remove();
    await aTimeout(20);
    expect([shows, visible(el)]).to.deep.equal([0, false]);
  });

  it('rejects hide() when the item cannot be removed and lets a later hide try again', async () => {
    const el = await shown();
    let attempts = 0;
    Object.defineProperty(el, 'remove', { configurable: true, value: () => { attempts++; throw new Error('host refused'); } });
    let message = '';
    await el.hide().catch((error: Error) => { message = error.message; });
    expect([message, attempts]).to.deep.equal(['host refused', 1]);
    delete (el as { remove?: unknown }).remove;
    el.remove();
    expect(el.isConnected).to.equal(false);
  });

  it('ignores slotchange events that no slot dispatched and follows forwarded slots', async () => {
    const el = await shown(html`<lr-toast-item duration="0"><span>Saved</span></lr-toast-item>`);
    await el.updateComplete;
    const before = closeName(el);
    expect(before).to.contain('Saved');
    el.querySelector('span')!.dispatchEvent(new Event('slotchange', { bubbles: true }));
    await el.updateComplete;
    expect(closeName(el)).to.equal(before);
    const action = document.createElement('span');
    action.slot = 'icon';
    action.textContent = 'Undo';
    el.querySelector('span')!.append(action);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="close-button"]') !== null);
    expect(closeName(el), 'named-slot text is not part of the message').to.not.contain('Undo');
  });

  it('removes an item left in a region that never takes it over, without a window', async () => {
    const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
    const inert = document.implementation.createHTMLDocument('inert');
    const plainRegion = inert.createElement(region.localName);
    inert.body.append(plainRegion);
    const el = document.createElement('lr-toast-item') as LyraToastItem;
    el.duration = 0;
    plainRegion.append(el);
    expect(el.hasAttribute('data-toast-queued')).to.equal(true);
    await aTimeout(0);
    expect(el.parentElement === null).to.equal(true);
  });

  it('never shows an item removed while an extended update is still pending', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-toast-item') as LyraToastItem;
    const extension = el as unknown as { getUpdateComplete(): Promise<boolean> };
    const settle = extension.getUpdateComplete.bind(el);
    let hold: Promise<void> | undefined;
    let release!: () => void;
    extension.getUpdateComplete = async () => { const done = await settle(); await hold; return done; };
    let shows = 0;
    el.duration = 0;
    el.addEventListener('lr-show', () => { shows++; });
    // Registered first, so the update is held by the time the item's own frame arrives.
    requestAnimationFrame(() => { hold = new Promise((resolve) => { release = resolve; }); });
    wrapper.append(el);
    await nextFrame();
    await nextFrame();
    el.remove();
    release();
    await nextFrame();
    expect([shows, visible(el)]).to.deep.equal([0, false]);
  });

  it('settles a second hide() after the item has already gone', async () => {
    const el = await shown();
    await el.hide();
    let requests = 0;
    el.addEventListener('lr-hide', () => { requests++; });
    await el.hide();
    expect([el.isConnected, requests]).to.deep.equal([false, 0]);
  });
});
