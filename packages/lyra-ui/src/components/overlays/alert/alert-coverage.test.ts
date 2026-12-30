import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-alert.js';
import type { LyraAlert } from '../../lr-alert.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import {
  TOAST_REGION_ENQUEUE,
  TOAST_REGION_SET_ACTIVE,
  type ToastRegionController,
  type ToastRegionEntry,
} from '../../../internal/toast-region-protocol.js';

const motionless = '--lr-transition-fast:0ms;--lr-transition-medium:0ms;--lr-duration-fast:0ms;';

/** A region that implements only the enqueue/active half of the toast-region protocol. */
class AlertCoverageRegion extends HTMLElement {
  [TOAST_REGION_ENQUEUE](entry: ToastRegionEntry): void {
    if (entry.parentElement !== this) this.append(entry);
    entry[TOAST_REGION_SET_ACTIVE](this as unknown as ToastRegionController, true);
  }
}
customElements.define('alert-coverage-region', AlertCoverageRegion);

afterEach(() => {
  document.querySelectorAll('lr-alert').forEach((alert) => alert.remove());
});

// Keep first in the file: it needs lr-toast to be unregistered so toast() defers its own enqueue.
it('removes and settles a toast whose vetoed show is owned by a region without a reject hook', async () => {
  expect(customElements.get('lr-toast')).to.equal(undefined);
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><alert-coverage-region></alert-coverage-region><lr-alert style=${motionless}>Notice</lr-alert></div>
  `);
  const region = wrapper.querySelector('alert-coverage-region') as AlertCoverageRegion;
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  await el.updateComplete;
  el.addEventListener('lr-show', (event) => event.preventDefault());

  const completion = el.toast();
  region[TOAST_REGION_ENQUEUE](el);
  await completion;

  expect(el.open).to.equal(false);
  expect(el.isConnected).to.equal(false);
  expect(region.childElementCount).to.equal(0);
});

it('settles a toast whose show listener vetoes it and detaches the alert', async () => {
  await import('../../lr-toast.js');
  const el = await fixture<LyraAlert>(html`<lr-alert style=${motionless}>Detached by listener</lr-alert>`);
  el.addEventListener('lr-show', (event) => {
    event.preventDefault();
    el.remove();
  });

  await el.toast();

  expect(el.open).to.equal(false);
  expect(el.isConnected).to.equal(false);
});

it('returns focus to the previously focused control when a focused alert is queued behind a full region', async () => {
  await import('../../lr-toast.js');
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside">Outside</button>
      <lr-alert open closable style=${motionless}>Focused</lr-alert>
      <lr-toast></lr-toast>
    </div>
  `);
  const region = wrapper.querySelector('lr-toast') as HTMLElement & {
    [TOAST_REGION_ENQUEUE](entry: HTMLElement): void;
  };
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  await el.updateComplete;
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
  await focusByKeyboard(wrapper.querySelector<HTMLElement>('#outside')!);
  // Script focus straight from the outside control, so it is the alert's remembered return target.
  close.focus();
  expect(el.shadowRoot!.activeElement === close).to.equal(true);

  for (let index = 0; index < 3; index += 1) {
    const filler = document.createElement('lr-alert') as LyraAlert;
    filler.textContent = `Filler ${index}`;
    region[TOAST_REGION_ENQUEUE](filler);
  }
  region[TOAST_REGION_ENQUEUE](el);

  await waitUntil(() => document.activeElement?.id === 'outside', 'focus returns to the control focused before the alert');
  expect(el.hasAttribute('data-toast-queued')).to.equal(true);
});

it('restores focus inside a toast alert that is re-parented out of its region', async () => {
  await import('../../lr-toast.js');
  const destination = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = await fixture<LyraAlert>(html`<lr-alert closable style=${motionless}>Moved</lr-alert>`);
  const completion = el.toast();
  await waitUntil(() => el.open && el.parentElement?.localName === 'lr-toast', 'toast shown in its region');
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
  await focusByKeyboard(close);
  expect(el.shadowRoot!.activeElement === close).to.equal(true);

  destination.append(el);
  await completion;

  await waitUntil(() => el.shadowRoot!.activeElement === close, 'focus is restored to the moved alert');
  expect(el.parentElement === destination).to.equal(true);
});

it('settles a toast lifecycle when the alert is moved into a document with no browsing context', async () => {
  await import('../../lr-toast.js');
  const el = await fixture<LyraAlert>(html`<lr-alert style=${motionless}>Elsewhere</lr-alert>`);
  const completion = el.toast();
  await waitUntil(() => el.open && el.parentElement?.localName === 'lr-toast', 'toast shown in its region');

  const detached = document.implementation.createHTMLDocument('detached');
  detached.body.append(el);
  await completion;

  expect(el.ownerDocument === detached).to.equal(true);
  el.remove();
});

describe('lr-alert transition, role and teardown state', () => {
  it('keeps a vetoed hide from settling a later show() before the running show completes', async () => {
    const el = await fixture<LyraAlert>(html`<lr-alert>Notice</lr-alert>`);
    let shown = false;
    el.addEventListener('lr-after-show', () => { shown = true; });
    const showing = el.show();
    el.addEventListener('lr-hide', (event) => event.preventDefault(), { once: true });
    void el.hide();
    expect(await el.show().then(() => shown), 'show() waits for lr-after-show').to.equal(true);
    await showing;
    expect(el.open).to.equal(true);
  });

  it('restores the default role on both the property and the attribute when role is cleared', async () => {
    const el = await fixture<LyraAlert>(html`<lr-alert>Notice</lr-alert>`);
    el.role = null;
    await el.updateComplete;
    expect([el.role, el.getAttribute('role')]).to.deep.equal(['alert', 'alert']);
  });

  for (const decoration of ['1s linear infinite', '1s linear paused', '30s linear']) it(`settles show() while the message animates (${decoration})`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>
        .looping::part(message) { animation: lr-alert-test-loop ${decoration}; }
        @keyframes lr-alert-test-loop { to { opacity: 0.9; } }
      </style>
      <lr-alert class="looping">Notice</lr-alert>
    </div>`);
    const el = wrapper.querySelector<LyraAlert>('lr-alert')!;
    let shown = false;
    void el.show().then(() => { shown = true; });
    await waitUntil(() => shown, 'show() never settled');
    expect(el.shadowRoot!.querySelector('[part="message"]')!.getAnimations().length).to.equal(1);
  });

  it('keeps the countdown visible in forced colors', async () => {
    const el = await fixture<LyraAlert>(html`<lr-alert open countdown="rtl" duration="60000">Notice</lr-alert>`);
    const countdown = el.shadowRoot!.querySelector<HTMLElement>('.countdown')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      expect(getComputedStyle(countdown).backgroundColor).to.not.equal(getComputedStyle(base).backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });

  it('forgets former focus targets after a lasting removal', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button>Before</button><lr-alert open closable>Notice</lr-alert></div>`);
    const el = wrapper.querySelector<LyraAlert>('lr-alert')!;
    await focusByKeyboard(wrapper.querySelector('button')!);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!);
    el.remove();
    await aTimeout(0);
    const state = el as unknown as { pendingFocusRepair?: unknown; focusReturnTarget?: unknown };
    expect([state.pendingFocusRepair === undefined, state.focusReturnTarget === undefined]).to.deep.equal([true, true]);
  });
});

for (const [name, follow, shown] of [
  ['removal', el => el.remove(), false],
  ['hide()', el => void el.hide(), false],
  ['open = false', el => { el.open = false; }, false],
  ['a move in the same task', el => { el.remove(); document.body.append(el); }, true],
] as [string, (el: LyraAlert) => void, boolean][]) {
  it(`settles a show() before the first render that is followed by ${name}`, async () => {
    const el = document.createElement('lr-alert') as LyraAlert;
    el.style.cssText = motionless;
    let shows = 0;
    el.addEventListener('lr-show', () => { shows += 1; });
    document.body.append(el);
    const settled = el.show();
    follow(el);
    await settled;
    await el.updateComplete;
    expect([shows, el.open]).to.deep.equal([shown ? 1 : 0, shown]);
  });
}

it('settles a show() of an alert that is no longer in the page', async () => {
  const el = await fixture<LyraAlert>(html`<lr-alert style=${motionless}>Notice</lr-alert>`);
  el.remove();
  await aTimeout(0);
  await el.show();
  expect(el.open).to.equal(true);
});

it('ignores pointer slide-hold while closing, guards unrendered countdown on pointerleave, and clears focus repair in viewless focusout', async () => {
  // 1. Pressing pointer while alert is closing does not pause the closing transform transition (L739).
  const closing = await fixture<LyraAlert>(html`<lr-alert data-lr-theme-scope open style="--lr-transition-fast: 200ms ease">Notice</lr-alert>`);
  const base = closing.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const hiding = closing.hide();
  await closing.updateComplete;
  const findTransform = () => base.getAnimations().find(
    (anim) => (anim as CSSTransition).transitionProperty === 'transform' && anim.playState === 'running',
  );
  let transformAnim: Animation | undefined;
  try {
    await waitUntil(() => Boolean(transformAnim = findTransform()), 'closing transform transition started', { timeout: 500 });
    const rect = base.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    await sendMouse({ type: 'down', button: 'left' });
    expect(transformAnim!.playState).to.equal('running');
    await sendMouse({ type: 'up', button: 'left' });
  } finally {
    await resetMouse();
    await hiding;
  }

  // 2. Enabling countdown right before pointerleave before .countdown renders does not throw (L779).
  const countdownAlert = await fixture<LyraAlert>(html`<lr-alert open duration="2000">Notice</lr-alert>`);
  countdownAlert.dispatchEvent(new PointerEvent('pointerenter'));
  countdownAlert.countdown = 'ltr';
  countdownAlert.dispatchEvent(new PointerEvent('pointerleave'));
  await countdownAlert.updateComplete;
  const indicator = countdownAlert.shadowRoot!.querySelector<HTMLElement>('.countdown');
  expect(indicator !== null).to.equal(true);
  expect(indicator!.getAnimations().length).to.be.greaterThan(0);

  // 3. focusout in a viewless document runs global queueMicrotask fallback to clear pendingFocusRepair (L825-826).
  const repairWrap = await fixture<HTMLDivElement>(html`<div>
    <button id="after-btn" type="button">After</button>
    <lr-alert open closable style=${motionless}>Notice</lr-alert>
  </div>`);
  const repairAlert = repairWrap.querySelector<LyraAlert>('lr-alert')!;
  const closeBtn = repairAlert.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
  await focusByKeyboard(closeBtn);
  const inertDoc = document.implementation.createHTMLDocument('detached');
  inertDoc.body.append(inertDoc.adoptNode(repairAlert));
  repairAlert.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
  await Promise.resolve();
  expect((repairAlert as unknown as { pendingFocusRepair?: unknown }).pendingFocusRepair === undefined).to.equal(true);
});
