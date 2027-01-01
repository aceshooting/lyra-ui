import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-toast.js';
import type { LyraToast } from '../../lr-toast.js';
import type { LyraToastItem } from '../../lr-toast-item.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function deepActive(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

describe('lr-toast-item focus return', () => {
  it('pauses timeout across real focus moves within the toast and resumes after blur', async () => {
    const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
    const item = await region.create({
      message: 'Saved',
      duration: 2000,
      action: { label: 'Undo', onClick: () => {} },
    });
    try {
      await waitUntil(() => item.hasAttribute('data-visible'), 'toast visible');
      const action = item.querySelector<HTMLButtonElement>('button')!;
      const close = item.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
      await focusByKeyboard(action);
      await sendKeys({ press: 'Tab' });
      expect(deepActive() === close).to.equal(true);
      item.duration = 200;
      await item.updateComplete;
      // wait-reason: exceed the full timeout while keyboard focus is inside the toast
      await aTimeout(250);
      expect(item.isConnected).to.equal(true);

      const closed = oneEvent(item, 'lr-close');
      const hidden = oneEvent(item, 'lr-after-hide');
      close.blur();
      expect((await closed).detail.reason).to.equal('timeout');
      await hidden;
      expect(item.isConnected).to.equal(false);
    } finally {
      if (item.isConnected) await item.hide();
    }
  });

  it('keeps an expired countdown paused while Tab moves between the toast controls', async () => {
    const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
    const item = await region.create({
      message: 'Saved',
      duration: 20000,
      action: { label: 'Undo', onClick: () => {} },
    });
    let closes = 0;
    item.addEventListener('lr-close', () => {
      closes += 1;
    });
    try {
      await waitUntil(() => item.hasAttribute('data-visible'), 'toast visible');
      const action = item.querySelector<HTMLButtonElement>('button')!;
      const close = item.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
      await focusByKeyboard(action);
      // Shorter than the time already counted, so any resume would dismiss at once.
      item.duration = 1;
      await item.updateComplete;
      await sendKeys({ press: 'Tab' });
      expect(deepActive() === close).to.equal(true);
      await item.updateComplete;
      expect(closes, 'moving focus inside the toast never resumes its countdown').to.equal(0);
      expect(item.hasAttribute('data-hiding')).to.equal(false);
    } finally {
      if (item.isConnected) await item.hide();
    }
  });

  it('skips an inert neighbouring toast when repairing focus after a dismissal', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-toast-item id="first" duration="0">First</lr-toast-item>
        <lr-toast-item id="inert" duration="0">Inert</lr-toast-item>
        <lr-toast-item id="last" duration="0">Last</lr-toast-item>
      </div>
    `);
    const [first, inert, last] = [...wrapper.querySelectorAll<LyraToastItem>('lr-toast-item')];
    await waitUntil(() => [first, inert, last].every((item) => item!.hasAttribute('data-visible')), 'toasts visible');
    inert!.inert = true;
    const firstClose = first!.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    const lastClose = last!.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    await focusByKeyboard(firstClose);

    const hidden = oneEvent(first!, 'lr-after-hide');
    await sendKeys({ press: 'Enter' });
    await hidden;

    expect(first!.isConnected).to.equal(false);
    expect(deepActive() === lastClose, 'focus lands on the next toast that can take it').to.equal(true);
  });

  it('returns to the original control after dismissing consecutive toasts by keyboard', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><button>Origin</button><lr-toast></lr-toast></div>
    `);
    const region = wrapper.querySelector<LyraToast>('lr-toast')!;
    const origin = wrapper.querySelector('button')!;
    const first = await region.create('Saved', { duration: 0 });
    const second = await region.create('Sent', { duration: 0 });
    await waitUntil(() => [first, second].every((item) => item.hasAttribute('data-visible')), 'toasts visible');

    await focusByKeyboard(origin);
    await sendKeys({ press: 'Tab' });
    for (const item of [first, second]) {
      expect(deepActive() === item.shadowRoot!.querySelector('[part="close-button"]')).to.equal(true);
      const hidden = oneEvent(item, 'lr-after-hide');
      await sendKeys({ press: 'Enter' });
      await hidden;
    }
    expect(document.activeElement === origin, 'focus returns after the last dismissal').to.equal(true);
  });

  it('returns focus to the control focus arrived from when the only toast is dismissed', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="origin">Origin</button>
        <lr-toast></lr-toast>
      </div>
    `);
    const region = wrapper.querySelector<LyraToast>('lr-toast')!;
    const origin = wrapper.querySelector<HTMLButtonElement>('#origin')!;
    const item = await region.create({ message: 'Saved', duration: 0 });
    await waitUntil(() => item.hasAttribute('data-visible'), 'toast visible');
    const close = item.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;

    await focusByKeyboard(origin);
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => deepActive() === close, 'Tab reaches the toast close button');

    const hidden = oneEvent(item, 'lr-after-hide');
    await sendKeys({ press: 'Enter' });
    await hidden;

    expect(item.isConnected).to.equal(false);
    expect(document.activeElement === origin).to.equal(true);
  });
});

for (const [action, completions] of [['removes', 0], ['moves', 1]] as const) {
  it(`reports lr-after-hide only on a connected toast when returned focus ${action} the region`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button>Open</button><lr-toast></lr-toast></div>`);
    const opener = wrapper.querySelector('button')!;
    const region = wrapper.querySelector<LyraToast>('lr-toast')!;
    const item = await region.create('Saved', { duration: 0 });
    await waitUntil(() => item.hasAttribute('data-visible'), 'toast visible');
    opener.focus();
    item.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!.focus();
    const connected: boolean[] = [];
    item.addEventListener('lr-after-hide', () => connected.push(item.isConnected));
    opener.addEventListener('focus', () => {
      if (action === 'removes') region.remove();
      else wrapper.prepend(region);
    }, { once: true });
    await item.hide();
    expect(connected).to.deep.equal(Array.from({ length: completions }, () => true));
    expect(item.isConnected).to.equal(false);
  });
}
