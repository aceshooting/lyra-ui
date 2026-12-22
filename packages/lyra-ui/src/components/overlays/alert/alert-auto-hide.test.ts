import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraAlert } from '../../lr-alert.js';
import '../../lr-alert.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { motionless } from '../../../../test/alert-fixtures.js';

afterEach(() => {
  document.querySelectorAll('lr-alert').forEach((alert) => alert.remove());
});

it('auto-hides after duration and restarts the full timer after interaction', async () => {
  const el = (await fixture(html`
    <lr-alert duration="400" style=${motionless}>Timed message</lr-alert>
  `)) as LyraAlert;
  await el.show();
  // wait-reason: real auto-hide duration semantics
  await aTimeout(250);
  el.dispatchEvent(new Event('pointerenter'));
  // wait-reason: real auto-hide duration semantics (pause window)
  await aTimeout(300);
  expect(el.open, 'interaction pauses the timer').to.be.true;

  el.dispatchEvent(new Event('pointerleave'));
  // wait-reason: real auto-hide duration semantics (restart window)
  await aTimeout(250);
  expect(el.open, 'leaving restarts the entire duration rather than only the remainder').to.be.true;
  await waitUntil(() => !el.open, 'duration should eventually hide the alert', { timeout: 1000 });
});

it('restores persistent duration when the attribute is removed from an open alert', async () => {
  const el = await fixture<LyraAlert>(html`
    <lr-alert open duration="200" countdown="ltr" style=${motionless}>Saved</lr-alert>
  `);
  let hides = 0;
  el.addEventListener('lr-hide', () => hides++);
  el.removeAttribute('duration');
  await el.updateComplete;
  expect(el.duration).to.equal(Infinity);
  // wait-reason: verify the original timeout was canceled as well as the immediate dismissal
  await aTimeout(300);
  expect(el.open).to.equal(true);
  expect(hides).to.equal(0);
  expect(el.shadowRoot!.querySelector('.countdown')!.getAnimations().length).to.equal(0);

  const hidden = oneEvent(el, 'lr-after-hide');
  el.setAttribute('duration', '0');
  await hidden;
  expect(el.open).to.equal(false);
  expect(hides).to.equal(1);
});

it('normalizes hostile duration values before timer math', async () => {
  const el = (await fixture(html`
    <lr-alert duration="Infinity" style=${motionless}>Persistent</lr-alert>
  `)) as LyraAlert;
  await el.show();
  // wait-reason: asserting an infinite duration never hides
  await aTimeout(30);
  expect(el.open).to.be.true;

  el.duration = Number.NaN;
  await el.updateComplete;
  await waitUntil(() => !el.open, 'NaN normalizes to an immediate safe timeout', { timeout: 200 });
});

it('renders the optional countdown in the requested physical direction', async () => {
  const el = (await fixture(html`
    <lr-alert countdown="ltr" duration="1000" style=${motionless}>Timed</lr-alert>
  `)) as LyraAlert;
  await el.show();
  const countdown = el.shadowRoot!.querySelector<HTMLElement>('.countdown')!;
  expect(countdown.getAttribute('aria-hidden')).to.equal('true');
  expect(countdown.style.transformOrigin.startsWith('left center')).to.be.true;

  el.countdown = 'rtl';
  await el.updateComplete;
  expect(countdown.style.transformOrigin.startsWith('right center')).to.be.true;
  await el.hide();
});

it('keeps countdown direction explicit inside an RTL page', async () => {
  const wrapper = await fixture(html`
    <div dir="rtl">
      <lr-alert countdown="ltr" duration="1000" style=${motionless}>Timed</lr-alert>
    </div>
  `);
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  await el.show();
  expect(
    (el as unknown as { readonly effectiveDirection: 'ltr' | 'rtl' }).effectiveDirection,
  ).to.equal('rtl');
  expect(
    el.shadowRoot!.querySelector<HTMLElement>('.countdown')!.style.transformOrigin.startsWith('left center'),
  ).to.be.true;
  await el.hide();
});

it('reduces show/hide and countdown motion when the user requests it', async () => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) =>
    ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList) as typeof window.matchMedia;
  try {
    const el = (await fixture(html`
      <lr-alert countdown="rtl" duration="1000">Reduced motion</lr-alert>
    `)) as LyraAlert;
    await el.show();
    expect(el.shadowRoot!.querySelector<HTMLElement>('.countdown')!.getAnimations().length).to.equal(0);
    await el.hide();
  } finally {
    window.matchMedia = original;
  }
});

it('disconnecting an open timed alert clears stale work and reconnect restarts its timer', async () => {
  const el = (await fixture(html`
    <lr-alert duration="70" style=${motionless}>Reconnect me</lr-alert>
  `)) as LyraAlert;
  await el.show();
  el.remove();
  // wait-reason: real timer semantics: disconnected alert must not hide
  await aTimeout(100);
  expect(el.open).to.be.true;

  document.body.append(el);
  await el.updateComplete;
  await waitUntil(() => !el.open, 'the timer resumes from a fresh duration after reconnect', {
    timeout: 250,
  });
});

it('pauses the auto-hide timer while focus is inside and resumes when it leaves', async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-alert duration="500" closable style=${motionless}><button id="inside">Inside</button></lr-alert>
      <button id="outside">Outside</button>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  await el.show();

  await focusByKeyboard(el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement);
  // wait-reason: real timer semantics: pause while focused
  await aTimeout(700);
  expect(el.open, 'focus inside pauses the timer').to.be.true;

  // Shift+Tab stays inside the alert, where focusByKeyboard() would pass through a button outside it.
  await sendKeys({ press: 'Shift+Tab' });
  expect(document.activeElement?.id, 'Shift+Tab reached the slotted button').to.equal('inside');
  // wait-reason: real timer semantics: pause while focus moves within
  await aTimeout(700);
  expect(el.open, 'focus moving within the alert keeps the timer paused').to.be.true;

  await focusByKeyboard(wrapper.querySelector('#outside') as HTMLElement);
  await waitUntil(() => !el.open, 'leaving the alert should restart and finish the timer', { timeout: 3000 });
});

it('checks document visibility at timeout even before the visibility event arrives', async () => {
  const alert = await fixture<LyraAlert>(html`
    <lr-alert duration="160" style=${motionless}>Saved</lr-alert>
  `);
  const previous = Object.getOwnPropertyDescriptor(document, 'hidden');
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  try {
    await alert.show();
    hidden = true;
    // wait-reason: let the existing timer reach its deadline before delivering visibilitychange
    await aTimeout(250);
    expect(alert.open).to.equal(true);

    const closed = oneEvent(alert, 'lr-close');
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect((await closed).detail.reason).to.equal('timeout');
    expect(alert.open).to.equal(false);
  } finally {
    if (previous) Object.defineProperty(document, 'hidden', previous);
    else Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  }
});

it('ignores a queued expiry when the alert is hidden and reopened in the same turn', async () => {
  const alert = await fixture<LyraAlert>(html`
    <lr-alert duration="160" style=${motionless}>Saved</lr-alert>
  `);
  const previous = Object.getOwnPropertyDescriptor(document, 'hidden');
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  try {
    await alert.show();
    hidden = true;
    // wait-reason: let the deadline pass while the document remains hidden
    await aTimeout(250);
    expect(alert.open).to.equal(true);

    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    void alert.hide();
    alert.duration = Infinity;
    await alert.show();
    expect(alert.open).to.equal(true);
  } finally {
    if (previous) Object.defineProperty(document, 'hidden', previous);
    else Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  }
});

it('keeps a hidden-start alert paused until hover and focus both leave', async () => {
  const original = Object.getOwnPropertyDescriptor(document, 'hidden');
  let hidden = true;
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-alert duration="160" style=${motionless}>
        Saved <button type="button" id="inside">Details</button>
      </lr-alert>
      <button type="button" id="outside">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector<LyraAlert>('lr-alert')!;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  try {
    await el.show();
    // wait-reason: an alert first shown in a hidden document receives its full duration on return
    await aTimeout(250);
    expect(el.open).to.equal(true);
    el.dispatchEvent(new PointerEvent('pointerenter'));
    await focusByKeyboard(wrapper.querySelector<HTMLElement>('#inside')!);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    // wait-reason: becoming visible does not dismiss the alert during interaction
    await aTimeout(250);
    expect(el.open).to.equal(true);
    el.dispatchEvent(new PointerEvent('pointerleave'));
    // wait-reason: leaving hover retains the separate focus pause
    await aTimeout(250);
    expect(el.open).to.equal(true);
    await focusByKeyboard(wrapper.querySelector<HTMLElement>('#outside')!);
    await waitUntil(() => !el.open, 'the timer starts after focus leaves', { timeout: 750 });
  } finally {
    if (original) Object.defineProperty(document, 'hidden', original);
    else Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  }
});

it('hides the countdown bar under an application reduced-motion preference', async () => {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div data-lr-motion="reduce" style="--_lr-motion-animation: none"><lr-alert open countdown="ltr" duration="60000">Reduced motion</lr-alert></div>`,
  );
  const el = wrapper.querySelector('lr-alert') as LyraAlert;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector<HTMLElement>('.countdown')!;
  expect(getComputedStyle(bar).display).to.equal('none');
  expect(bar.getAnimations().length).to.equal(0);

  wrapper.removeAttribute('data-lr-motion');
  wrapper.style.removeProperty('--_lr-motion-animation');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    expect(getComputedStyle(bar).display).to.equal('block');
  }
});
