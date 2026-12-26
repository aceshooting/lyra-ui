import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-dialog.js';
import '../../lr-input.js';
import '../../lr-drawer.js';
import '../../lr-select.js';
import type { LyraDialog } from '../../lr-dialog.js';
import { toRgba } from '../../../../test/color-contrast.js';
import { DialogTestShadowInput } from '../../../../test/dialog-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dialog', 'accessible-label');

it('inherits heading fonts across a component boundary without changing body fonts or explicit part styling', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="--lr-theme-font-family-body: monospace">
      <lr-dialog open label="Heading" style="--lr-duration-base: 0ms">Body</lr-dialog>
    </div>
  `);
  const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;
  await dialog.updateComplete;
  const heading = dialog.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  try {
    expect(getComputedStyle(heading).fontFamily).to.equal('monospace');
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty('--lr-theme-font-family-heading', 'serif');
    expect(getComputedStyle(heading).fontFamily).to.equal('serif');
    expect(getComputedStyle(dialog).fontFamily).to.equal('monospace');
    heading.style.fontFamily = 'cursive';
    expect(getComputedStyle(heading).fontFamily).to.equal('cursive');
    heading.style.removeProperty('font-family');
    wrapper.style.removeProperty('--lr-theme-font-family-heading');
    expect(getComputedStyle(heading).fontFamily).to.equal('monospace');
  } finally {
    await dialog.close('api');
  }
});

it('resolves safe-area insets on the fixed dialog frame', async () => {
  const el = (await fixture(html`
    <lr-dialog
      open
      label="Untitled"
      style="--lr-space-l: 4px; --lr-safe-area-top: 11px; --lr-safe-area-bottom: 12px; --lr-safe-area-inline-start: 13px; --lr-safe-area-inline-end: 14px; --lr-duration-base: 0ms"
      >Body</lr-dialog
    >
  `)) as LyraDialog;
  try {
    await el.updateComplete;
    const computed = getComputedStyle(el);
    expect(computed.paddingBlockStart).to.equal('11px');
    expect(computed.paddingBlockEnd).to.equal('12px');
    expect(computed.paddingInlineStart).to.equal('13px');
    expect(computed.paddingInlineEnd).to.equal('14px');
  } finally {
    await el.close('api');
  }
});

it('never schedules a post-update reschedule when a dialog autofocuses a control that a sibling render then disables', async () => {
  // Regression test: opening a real <lr-dialog>
  // whose content includes a disabled+required <lr-input> (e.g. a username field locked once a
  // record exists) logs a dev-mode-only Lit warning -- "Element lr-input scheduled an update ...
  // after an update completed" (https://lit.dev/msg/change-in-update).
  //
  // A static disabled+required+autofocus <lr-input> present from first render (as this test
  // originally used) never reproduces it -- there is no PRIOR render for the control to already
  // hold focus from. The real trigger, found by reproducing the shape of a genuine consumer
  // dialog (reused instance, multiple sibling lr-input fields, disabled bound reactively): the
  // dialog's own overlay activation calls focusInitial(), which can focus a
  // control's internal native <input> BEFORE that same control's own pending `disabled` write has
  // reached the DOM (Lit schedules each element's render independently). When that control's
  // render finally commits `disabled` on the still-focused native input, the platform force-blurs
  // it -- this is a browser reaction to a form-associated custom element's own disabled state
  // changing, not a user interaction, and it can fire synchronously nested inside that very
  // control's own update (after Lit resets `isUpdatePending` but before it checks it again). Fixed
  // at the root in `<lr-input>`'s onBlur(): it no longer marks `touched` for a blur that lands
  // while the control is already disabled. See input.test.ts's more direct unit test for that fix;
  // this one guards the full dialog-autofocus interaction end to end.
  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args);
  };
  let el: LyraDialog | undefined;
  try {
    // First render: not yet disabled, so the dialog's autofocus can land on it for real.
    el = (await fixture(html`
      <lr-dialog label="Edit user" open>
        <lr-input label="Username" value="ada" required autofocus></lr-input>
        <lr-input label="Password" type="password" required></lr-input>
        <lr-input label="Email" type="email"></lr-input>
      </lr-dialog>
    `)) as LyraDialog;
    await el.updateComplete;
    await Promise.resolve();
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    await nextFrame();

    const username = el.querySelector('lr-input')!;
    expect(
      el.shadowRoot?.activeElement != null || username.shadowRoot?.activeElement != null,
      'autofocus must have actually landed on the username field for this repro to be meaningful',
    ).to.be.true;

    // Second render: username becomes disabled+value changes together, exactly like a
    // ?disabled=${this.user != null} + .value=${this.username} binding on a control the dialog
    // already focused.
    username.value = 'ada';
    username.disabled = true;

    await el.updateComplete;
    await username.updateComplete;
    // Flush the queued microtasks/frames the overlay manager and AnchoredValidityController use
    // for deferred focus/anchor/registration work, so any reschedule triggered by them has had a
    // chance to fire before the assertion below.
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    await nextFrame();
    await nextFrame();
  } finally {
    console.warn = originalWarn;
    el?.close('api');
  }

  const scheduledUpdateWarnings = warnings.filter((args) =>
    args.some((arg) => typeof arg === 'string' && arg.includes('scheduled an update')),
  );
  expect(
    scheduledUpdateWarnings,
    `expected no "scheduled an update after an update completed" warning, got: ${JSON.stringify(scheduledUpdateWarnings)}`,
  ).to.have.lengthOf(0);
});

customElements.define('dialog-test-shadow-input', DialogTestShadowInput);

it('renders closed by default, deferring panel mount until first open and dropping role/aria-modal on close', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part~="panel"]') === null).to.be.true;

  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(panel.hasAttribute('role')).to.be.false;
  expect(panel.hasAttribute('aria-modal')).to.be.false;
});

it('reflects the pinned Web Awesome label property', async () => {
  const el = (await fixture(html`<lr-dialog>body</lr-dialog>`)) as LyraDialog;
  el.label = 'Account settings';
  await el.updateComplete;
  expect(el.getAttribute('label')).to.equal('Account settings');
});

it('reflects open as an attribute and sets dialog semantics once open', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  el.open = true;
  await el.updateComplete;

  expect(el.hasAttribute('open')).to.be.true;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(panel.getAttribute('role')).to.equal('dialog');
  expect(panel.getAttribute('aria-modal')).to.equal('true');
});

it('closes on backdrop click and emits lr-close with reason "backdrop"', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open light-dismiss>body</lr-dialog>`)) as LyraDialog;
  let detail: unknown;
  el.addEventListener('lr-close', (e) => (detail = (e as CustomEvent).detail));

  (el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement).click();
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ reason: 'backdrop' });
});

it('closes on Escape and emits lr-close with reason "escape"', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  let detail: unknown;
  el.addEventListener('lr-close', (e) => (detail = (e as CustomEvent).detail));

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ reason: 'escape' });
});

it('does not respond to Escape while closed', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  let fired = false;
  el.addEventListener('lr-close', () => (fired = true));

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;

  expect(fired).to.be.false;
});

it('close() is a no-op when already closed (no duplicate event, no error)', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  let count = 0;
  el.addEventListener('lr-close', () => count++);

  el.close('api');
  el.close('api');
  await el.updateComplete;

  expect(count).to.equal(0);
});

it('close() sets open false, emits with the given reason, and is idempotent once closed', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  let count = 0;
  let detail: unknown;
  el.addEventListener('lr-close', (e) => {
    count++;
    detail = (e as CustomEvent).detail;
  });

  el.close('save');
  el.close('save');
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(count).to.equal(1);
  expect(detail).to.deep.equal({ reason: 'save' });
});

it('moves focus into the panel to the first focusable element when opened', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close><button>first</button><button>second</button></lr-dialog>`,
  )) as LyraDialog;
  const first = el.querySelector('button') as HTMLButtonElement;
  let initialFocusEvents = 0;
  el.addEventListener('lr-initial-focus', () => initialFocusEvents++);

  el.open = true;
  await el.updateComplete;

  // The focusable elements are light-DOM slot content, so the focused node
  // reads directly off `document.activeElement` -- unlike lr-widget's own
  // shadow-DOM buttons, there's no shadow-root indirection here.
  expect((document.activeElement) === (first)).to.equal(true);
  expect(initialFocusEvents).to.equal(1);
});

it('focuses the panel itself as a fallback when there is nothing focusable', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" without-close><p>no controls</p></lr-dialog>`)) as LyraDialog;
  el.open = true;
  await el.updateComplete;

  // Compares a part name/tag, not the live DOM nodes directly -- a direct `.to.equal()` between
  // two DOM nodes serializes both sides via structuredClone if the assertion ever fails, which
  // throws on a DOM node and silently drops the failure message, hanging the whole test session
  // until the per-file watchdog kills it (see AGENTS.md's testing-conventions digest).
  const active = el.shadowRoot!.activeElement;
  expect(active?.tagName).to.equal('DIV');
  expect(active?.getAttribute('part')?.split(/\s+/)).to.include('panel');
});

it('returns focus to the element that was focused before the dialog opened', async () => {
  const trigger = document.createElement('button');
  trigger.textContent = 'open';
  document.body.appendChild(trigger);
  trigger.focus();

  const el = (await fixture(html`<lr-dialog label="Untitled" without-close><button>inside</button></lr-dialog>`)) as LyraDialog;
  const inside = el.querySelector('button') as HTMLButtonElement;
  el.open = true;
  await el.updateComplete;
  expect((document.activeElement) === (inside)).to.equal(true);

  el.close('api');
  await el.updateComplete;
  expect((document.activeElement) === (trigger)).to.equal(true);

  trigger.remove();
});

it('locks document scroll while open and releases it on close', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  el.open = true;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  await el.close('api');
  expect(pageOverflow()).to.equal('');
});

it('keeps the scroll lock engaged until the close exit animation finishes', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  const afterHide = oneEvent(el, 'lr-after-hide');
  el.close('api');
  await el.updateComplete;
  expect(
    pageOverflow(),
    'the scroll lock must not release while the panel is still visibly animating out',
  ).to.equal('hidden');

  await afterHide;
  expect(pageOverflow()).to.equal('');
});

it('releases the scroll lock on disconnect while open', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  el.remove();

  expect(pageOverflow()).to.equal('');
});

it('does not acquire scroll lock or Escape ownership when opened while detached', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  const parent = el.parentElement!;
  el.remove();
  el.open = true;
  await el.updateComplete;

  expect(pageOverflow()).to.equal('');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await el.updateComplete;
  expect(el.open, 'a detached dialog must not own global Escape').to.be.true;

  parent.append(el);
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');
  const afterHide = oneEvent(el, 'lr-after-hide');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await afterHide;
  expect(el.open).to.be.false;
  expect(pageOverflow()).to.equal('');
});

it('restores the scroll lock and keydown trap when reparented while still open', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  const otherContainer = document.createElement('div');
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
  expect(el.open).to.be.true;
  expect(pageOverflow()).to.equal('hidden');

  const afterHide = oneEvent(el, 'lr-after-hide');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await afterHide;

  expect(el.open).to.be.false;
  expect(pageOverflow()).to.equal('');

  otherContainer.remove();
});

it('re-activates an open dialog when reconnecting without an existing overlay handle', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  (el as unknown as { overlay?: unknown }).overlay = undefined;

  const otherContainer = document.createElement('div');
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el);
  await el.updateComplete;

  expect(pageOverflow()).to.equal('hidden');
  el.close('api');
  await el.updateComplete;
  otherContainer.remove();
});

it('traps Tab focus inside the panel, wrapping last->first and first->last', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close open
      ><button>first</button
      ><div slot="footer"><button>last</button></div></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  const first = el.querySelector('button') as HTMLButtonElement;
  const last = el.querySelector('[slot="footer"] button') as HTMLButtonElement;

  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  await nextFrame();
  expect(panel.scrollWidth, 'decorative glass must not add horizontal scrolling').to.equal(panel.clientWidth);
  expect(panel.scrollHeight, 'decorative glass must not add vertical scrolling').to.equal(panel.clientHeight);

  last.focus();
  const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tabForward);
  expect(tabForward.defaultPrevented).to.be.true;
  expect((document.activeElement) === (first)).to.equal(true);

  const tabBackward = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabBackward);
  expect(tabBackward.defaultPrevented).to.be.true;
  expect((document.activeElement) === (last)).to.equal(true);
});

it('makes an overflowing body a keyboard stop when it holds no interactive content', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close open
      ><p style="block-size: 300vh">long prose with no controls</p></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(body.scrollHeight, 'fixture must actually overflow its body').to.be.greaterThan(body.clientHeight);

  // Reaching the scroller is what makes the prose readable and scrollable without a mouse.
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'body');

  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tab);
  expect(tab.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('body');
});

it('still prefers a control inside an overflowing body over the body scroller itself', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close open
      ><button id="inner">act</button>
      <p style="block-size: 300vh">long prose</p></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(body.scrollHeight, 'fixture must actually overflow its body').to.be.greaterThan(body.clientHeight);

  expect(document.activeElement?.id).to.equal('inner');
});

it('adds an overflowing prose body to sequential Tab order after a narrow resize', async () => {
  const prose = Array.from({ length: 25 }, () => 'Long dialog prose wraps across multiple lines at a narrow width.').join(' ');
  const el = (await fixture(html`
    <lr-dialog
      label="Untitled"
      open
      style="--lr-dialog-width: 70rem"
      ><span>${prose}</span><button slot="footer">Done</button></lr-dialog
    >
  `)) as LyraDialog;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const footer = el.querySelector<HTMLButtonElement>('[slot="footer"]')!;
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
  expect(body.scrollHeight, 'the wide prose body should fit without scrolling').to.be.at.most(body.clientHeight);

  close.focus();
  el.style.setProperty('--lr-dialog-width', '20rem');
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(body.scrollHeight, 'the narrow prose body should actually overflow').to.be.greaterThan(body.clientHeight);
  expect(body.tabIndex, 'an overflowing scroll region must be a native sequential Tab stop').to.equal(0);

  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement === body, 'Tab from close should reach the newly overflowing prose body').to.be.true;
  await expect(el).to.be.accessible();
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement === footer, 'the next native Tab stop should remain the footer action').to.be.true;
  await sendKeys({ press: 'Shift+Tab' });
  expect(el.shadowRoot!.activeElement === body, 'reverse Tab should return from the footer to the overflowing body').to.be.true;

  el.querySelector('span')!.textContent = 'Short prose';
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(body.scrollHeight, 'the short body should no longer overflow').to.be.at.most(body.clientHeight);
  expect(body.tabIndex, 'a short body must return to programmatic-only focusability').to.equal(-1);
  close.focus();
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement === footer, 'a short body should not remain an unnecessary Tab stop').to.be.true;

  const destination = document.createElement('div');
  document.body.append(destination);
  try {
    destination.append(el);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    el.style.setProperty('--lr-dialog-width', '70rem');
    el.querySelector('span')!.textContent = prose;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(body.tabIndex, 'the wide body should still fit after reconnect').to.equal(-1);
    el.style.setProperty('--lr-dialog-width', '20rem');
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(body.tabIndex, 'the reconnected observer should include a body that overflows after resize').to.equal(0);
    el.querySelector('span')!.textContent = 'Short prose';
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(body.tabIndex, 'the reconnected observer should remove the stop after content shrinks').to.equal(-1);
  } finally {
    await el.close('api');
    destination.remove();
  }
});

it('prevents Tab from doing anything when there is nothing focusable', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" without-close open><p>no controls</p></lr-dialog>`)) as LyraDialog;
  await el.updateComplete;

  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tab);

  expect(tab.defaultPrevented).to.be.true;
});

it('does not intercept a forward Tab press that is not leaving the last focusable element', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close open><button>a</button><button>b</button></lr-dialog>`,
  )) as LyraDialog;
  await el.updateComplete;
  const a = el.querySelector<HTMLButtonElement>('button');
  if (!a) throw new Error('expected the dialog to render its first slotted button');
  a.focus();

  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tab);

  expect(tab.defaultPrevented).to.be.false;
});

it('traps Tab/Shift+Tab at a slotted element whose focusable target lives in its own shadow root', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close open
      ><dialog-test-shadow-input></dialog-test-shadow-input
      ><div slot="footer"><button>last</button></div></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  const shadowHost = el.querySelector('dialog-test-shadow-input') as DialogTestShadowInput;
  const input = shadowHost.shadowRoot!.querySelector('input') as HTMLInputElement;
  const last = el.querySelector('[slot="footer"] button') as HTMLButtonElement;

  expect((shadowHost.shadowRoot!.activeElement) === (input), 'the shadow input should be the first focusable element, focused automatically on open').to.equal(true);

  // Shift+Tab from the first focusable must wrap to the last.
  const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
  document.dispatchEvent(shiftTab);
  expect(shiftTab.defaultPrevented).to.be.true;
  expect((document.activeElement) === (last)).to.equal(true);

  // Tab from the last focusable must wrap back to the shadow input.
  const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tabForward);
  expect(tabForward.defaultPrevented).to.be.true;
  expect((shadowHost.shadowRoot!.activeElement) === (input)).to.equal(true);
});

it('renders the mapped label prop visibly and uses it for aria-labelledby', async () => {
  const el = (await fixture(html`<lr-dialog open label="Delete item?">body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const labelledby = panel.getAttribute('aria-labelledby');
  expect(labelledby).to.exist;
  const labelEl = el.shadowRoot!.getElementById(labelledby!);
  expect(labelEl!.textContent).to.equal('Delete item?');
  expect(labelEl!.getAttribute('part')?.split(/\s+/)).to.include.members(['heading', 'title']);
  expect(getComputedStyle(labelEl!).display).to.not.equal('none');
});

it('gives mapped property and rich-slot titles the configured heading level with a none opt-out', async () => {
  const propertyTitle = (await fixture(
    html`<lr-dialog open label="Delete item?">body</lr-dialog>`,
  )) as LyraDialog;
  const propertyHeading = propertyTitle.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  expect(propertyHeading.getAttribute('role')).to.equal('heading');
  expect(propertyHeading.getAttribute('aria-level')).to.equal('3');
  propertyTitle.open = false;
  await propertyTitle.updateComplete;

  const richTitle = (await fixture(html`
    <lr-dialog heading-level="2" open>
      <span slot="label">Project <strong>settings</strong></span>
      <button slot="footer">Done</button>
    </lr-dialog>
  `)) as LyraDialog;
  const richHeading = richTitle.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  expect(richHeading.getAttribute('role')).to.equal('heading');
  expect(richHeading.getAttribute('aria-level')).to.equal('2');
  await expect(richTitle).to.be.accessible();
  richTitle.open = false;
  await richTitle.updateComplete;

  const unheaded = (await fixture(
    html`<lr-dialog open label="Visual title" heading-level="none">body</lr-dialog>`,
  )) as LyraDialog;
  const unheadedWrapper = unheaded.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  expect(unheadedWrapper.hasAttribute('role')).to.equal(false);
  expect(unheadedWrapper.hasAttribute('aria-level')).to.equal(false);
});

it('prefers a slotted heading over the label prop, using aria-label (not aria-labelledby) for it', async () => {
  const el = (await fixture(
    html`<lr-dialog open label="ignored" heading-level="5"><h2>Real heading</h2></lr-dialog>`,
  )) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

  // aria-label (a plain string), not aria-labelledby -- the heading is
  // light-DOM content and [part~="panel"] is in the shadow tree, so an
  // ID-reference attribute can't resolve across that boundary.
  expect(panel.getAttribute('aria-label')).to.equal('Real heading');
  expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[part~="heading"]')).to.have.lengthOf(0);
  expect(el.querySelector('h2')!.tagName).to.equal('H2');
  // The label prop's own sr-only element must not be rendered once a heading wins.
  expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
});

it('re-detects a heading added after the initial render via slotchange', async () => {
  const el = (await fixture(html`<lr-dialog open label="fallback">body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  let panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part~="title"]')!.id);

  const heading = document.createElement('h3');
  heading.textContent = 'Added later';
  el.insertBefore(heading, el.firstChild);
  el.shadowRoot!.querySelector('slot:not([name])')!.dispatchEvent(new Event('slotchange'));
  await el.updateComplete;

  panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(panel.getAttribute('aria-label')).to.equal('Added later');
  expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
});

it('keeps the dialog name synchronized when an already-slotted heading text node changes', async () => {
  const el = (await fixture(
    html`<lr-dialog open><h2>Original heading</h2><p>Body</p></lr-dialog>`,
  )) as LyraDialog;
  const heading = el.querySelector('h2') as HTMLHeadingElement;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(panel.getAttribute('aria-label')).to.equal('Original heading');

  heading.firstChild!.textContent = 'Updated heading';
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;

  expect(panel.getAttribute('aria-label')).to.equal('Updated heading');
});

for (const adoptionPath of ['explicit-adopt', 'direct-append'] as const) {
  it(`${adoptionPath}: recreates its heading observer in the adopted owner realm`, async () => {
    const el = (await fixture(html`<lr-dialog open><h2>Owner heading</h2></lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    if (adoptionPath === 'explicit-adopt') el.remove();
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument;
    const frameWindow = iframe.contentWindow;
    if (!frameDocument || !frameWindow) {
      iframe.remove();
      throw new Error('The iframe realm was unavailable.');
    }
    const originalMutationObserver = frameWindow.MutationObserver;
    let observations = 0;
    let disconnects = 0;
    let ownerCallback: MutationCallback | undefined;
    let ownerObserver: MutationObserver | undefined;
    class OwnerMutationObserver implements MutationObserver {
      private observesHeading = false;
      constructor(callback: MutationCallback) {
        ownerCallback = callback;
        ownerObserver = this;
      }
      observe(target: Node, options?: MutationObserverInit): void {
        if (target === el && options?.childList) {
          this.observesHeading = true;
          observations += 1;
        }
      }
      takeRecords(): MutationRecord[] { return []; }
      disconnect(): void { if (this.observesHeading) disconnects += 1; }
    }
    frameWindow.MutationObserver = OwnerMutationObserver;

    try {
      if (adoptionPath === 'explicit-adopt') {
        frameDocument.body.append(frameDocument.adoptNode(el));
      } else {
        frameDocument.body.append(el);
      }
      expect(observations, 'the destination window observes dialog headings').to.equal(1);
      document.adoptNode(el);
      expect(disconnects, 'adoption disconnects the old owner observer').to.equal(1);
      expect(() => ownerCallback?.([], ownerObserver!)).to.not.throw();
    } finally {
      frameWindow.MutationObserver = originalMutationObserver;
      el.open = false;
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      iframe.remove();
    }
  });
}

it('renders a visible header with the heading text and uses it for aria-labelledby when no heading is slotted', async () => {
  const el = (await fixture(html`<lr-dialog open heading="Title">body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const headingEl = el.shadowRoot!.querySelector('[part~="heading"]') as HTMLElement;

  expect((headingEl) != null).to.equal(true);
  expect(headingEl.textContent).to.equal('Title');
  const labelledby = panel.getAttribute('aria-labelledby');
  expect(labelledby).to.exist;
  expect((el.shadowRoot!.getElementById(labelledby!)) === (headingEl)).to.equal(true);
  expect(panel.hasAttribute('aria-label')).to.be.false;
  // Only one element should ever claim aria-labelledby -- the sr-only label
  // element must not also render once `heading` wins.
  expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
});

it('a slotted heading still wins over `heading` when both are present', async () => {
  const el = (await fixture(
    html`<lr-dialog open heading="ignored"><h2>Real heading</h2></lr-dialog>`,
  )) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

  expect(panel.getAttribute('aria-label')).to.equal('Real heading');
  expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part~="heading"]')) == null).to.be.true;
});

it('a consumer-slotted heading keeps working completely unchanged when `heading` is left unset', async () => {
  const el = (await fixture(html`<lr-dialog open without-close><h2>Real heading</h2></lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

  expect(panel.getAttribute('aria-label')).to.equal('Real heading');
  expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="header"]')) == null).to.be.true;
});

it('renders the mapped visible label and close affordance by default', async () => {
  const el = (await fixture(html`<lr-dialog open label="Untitled">body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="header"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part~="heading"]')?.textContent).to.equal('Untitled');
  expect(el.shadowRoot!.querySelector('[part~="close-button"]')).to.exist;
});

it('inherits a 20px host font at the close control and its 1em glyph', async () => {
  const el = (await fixture(html`
    <lr-dialog open label="Untitled" style="font-size: 20px; --lr-duration-base: 0ms">Body</lr-dialog>
  `)) as LyraDialog;
  try {
    await el.updateComplete;
    const close = el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLButtonElement;
    const glyph = close.querySelector('svg') as SVGElement;

    expect(getComputedStyle(close).fontSize).to.equal('20px');
    expect(getComputedStyle(glyph).width).to.equal('20px');
    expect(getComputedStyle(glyph).height).to.equal('20px');
  } finally {
    await el.close('api');
  }
});

it('renders a per-instance .strings override in the close button accessible name', async () => {
  const el = (await fixture(html`
    <lr-dialog open .strings=${{ close: 'Fermer' }}>Body</lr-dialog>
  `)) as LyraDialog;
  const buttons = el.shadowRoot!.querySelectorAll<HTMLElement>(
    '[part~="close-button"]',
  );

  expect(buttons.length).to.equal(1);
  expect(buttons[0]!.getAttribute('aria-label')).to.equal('Fermer');
});

it('renders a close button by default, which closes the dialog via the same close() path as Escape/backdrop', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  let detail: unknown;
  el.addEventListener('lr-close', (e) => (detail = (e as CustomEvent).detail));

  const closeButton = el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLButtonElement;
  expect((closeButton) != null).to.equal(true);
  closeButton.click();
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ reason: 'close-button' });
});

it('renders a header row containing just the close button when no visible title is set', async () => {
  const el = (await fixture(
    html`<lr-dialog open aria-label="Untitled">body</lr-dialog>`,
  )) as LyraDialog;
  await el.updateComplete;
  const header = el.shadowRoot!.querySelector('[part="header"]');
  expect((header) != null).to.equal(true);
  expect((header!.querySelector('[part~="heading"]')) == null).to.be.true;
  expect(header!.querySelector('[part~="close-button"]')).to.exist;
});

it('defaults --lr-dialog-max-width\'s effect to 32rem, overridable via the CSS custom property on the host', async () => {
  // `open` so the panel is actually part of the render tree: WebKit doesn't
  // recompute custom-property-dependent values inside a `display: none`
  // subtree after the property changes, even after forcing layout.
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  // getComputedStyle resolves rem to px, so compare against the root font
  // size rather than a literal "32rem" string.
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  expect(getComputedStyle(panel).maxInlineSize).to.equal(`min(${32 * remPx}px, 100%)`);

  el.style.setProperty('--lr-dialog-max-width', '60rem');
  await el.updateComplete;
  expect(getComputedStyle(panel).maxInlineSize).to.equal(`min(${60 * remPx}px, 100%)`);
});

it('renders the panel max-inline-size byte-identically to before the size property existed when size is left unset (regression)', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(el.size, 'size defaults to the pre-existing m tier without markup authoring it').to.equal('m');
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  expect(getComputedStyle(panel).maxInlineSize).to.equal(`min(${32 * remPx}px, 100%)`);
});

it('hides the footer wrapper when nothing is slotted into it, shows it once slotted', async () => {
  const el = (await fixture(html`<lr-dialog open label="Untitled">body</lr-dialog>`)) as LyraDialog;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(footer.hasAttribute('hidden')).to.be.true;

  const button = document.createElement('button');
  button.slot = 'footer';
  el.appendChild(button);
  el.shadowRoot!.querySelector('slot[name="footer"]')!.dispatchEvent(new Event('slotchange'));
  await el.updateComplete;

  expect(footer.hasAttribute('hidden')).to.be.false;
});

it('renders the footer wrapper visible on first paint when footer content is present before upgrade', async () => {
  const el = (await fixture(
    html`<lr-dialog open label="Untitled"><button slot="footer">OK</button>body</lr-dialog>`,
  )) as LyraDialog;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(footer.hasAttribute('hidden')).to.be.false;
});

it('is accessible while closed', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  await expect(el).to.be.accessible();
});

it('is accessible while open with a label prop and footer actions', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Delete item?" open
      >Are you sure?
      <div slot="footer"><button>Cancel</button><button>Delete</button></div></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible while open with a slotted heading', async () => {
  const el = (await fixture(
    html`<lr-dialog open><h2>Delete item?</h2><p>Are you sure?</p></lr-dialog>`,
  )) as LyraDialog;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible while open with a heading, the close button, and footer actions', async () => {
  // Populated-state axe check: the header row and the icon-only close button only exist in
  // this state, so an axe pass on the default render proves nothing about them. Assert the
  // populated chrome actually rendered before running axe, so the test can't silently pass
  // against a fixture that never reached the intended state.
  const el = (await fixture(
    html`<lr-dialog heading="Delete item?" open
      >Are you sure?
      <div slot="footer"><button>Cancel</button><button>Delete</button></div></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="header"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part~="close-button"]')).to.exist;
  await expect(el).to.be.accessible();
});

it('lets a consumer set an assertive width via --lr-dialog-width, not just a cap', async () => {
  const el = (await fixture(html`<lr-dialog open>short</lr-dialog>`)) as LyraDialog;
  // 600px: comfortably under the test runner's fixed 800px-wide iframe (minus the
  // host's own inline padding) so this exercises the assertive-width path itself,
  // not the separate 100%-viewport safety clamp asserted by the test below.
  el.style.setProperty('--lr-dialog-width', '600px');
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(getComputedStyle(panel).inlineSize).to.equal('600px');
});

it("leaves today's shrink-to-fit-content behavior unchanged when --lr-dialog-width is unset", async () => {
  const el = (await fixture(html`<lr-dialog open>short</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(getComputedStyle(panel).inlineSize).to.not.equal('600px');
});

it('contains RTL unbroken body and footer content in a 320px overlay allocation', async () => {
  const longContent = 'محتوىواجهةحوارمحليطويلجداًبدونأيفرصةللفصلالتلقائي';
  const paragraphs = Array.from({ length: 20 }, () => html`<p>${longContent}</p>`);
  const el = (await fixture(html`
    <lr-dialog
      open
      dir="rtl"
      heading="إعداداتالمشروعالدوليةطويلةجداً"
      style="inline-size: 320px; block-size: 20rem; inset-inline-end: auto; inset-block-end: auto;"
    >
      ${paragraphs}
      <div slot="footer">
        <button type="button">${longContent}</button>
        <button type="button">${longContent}</button>
      </div>
    </lr-dialog>
  `)) as LyraDialog;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;

  expect(getComputedStyle(panel).direction).to.equal('rtl');
  expect(panel.clientWidth, 'the panel must fit its 320px host allocation').to.be.at.most(320);
  expect(panel.scrollWidth, 'the panel must not overflow its 320px allocation').to.be.at.most(panel.clientWidth);
  expect(body.scrollWidth, 'unbroken body text must wrap inside the dialog body').to.be.at.most(body.clientWidth);
  expect(footer.scrollWidth, 'long footer actions must remain inside the dialog footer').to.be.at.most(footer.clientWidth);
  expect(body.scrollHeight, 'long body content must remain independently scrollable').to.be.greaterThan(body.clientHeight);
  body.scrollTop = 1;
  expect(body.scrollTop, 'the body scrolling surface must accept a keyboard/mouse scroll position').to.be.greaterThan(0);
});

it('keeps a long header-actions projection and the close target inside a 319px panel', async () => {
  const el = (await fixture(html`
    <lr-dialog open heading="Settings" style="inline-size:319px;block-size:16rem;inset-inline-end:auto;inset-block-end:auto">
      <button slot="header-actions">${'LocalizedAction'.repeat(120)}</button>
      Body
    </lr-dialog>
  `)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector('[part="header-actions"]') as HTMLElement;
  const close = el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement;
  const panelRect = panel.getBoundingClientRect();
  for (const target of [actions, close]) {
    const rect = target.getBoundingClientRect();
    expect(rect.left).to.be.at.least(panelRect.left - 1);
    expect(rect.right).to.be.at.most(panelRect.right + 1);
  }
});

// --- dark-mode panel separation -----------------------------------------------------
//
// A modal panel cannot share the page surface token in dark mode: both resolve to the same
// near-black, so an open dialog reads as a scrim with text floating on it and no panel at all.
// The panel therefore paints --lr-color-surface-overlay, which dark mode moves off the page
// surface. Both colours are read back at runtime from the component's own scope -- a hardcoded
// literal here would assert the generated palette instead of this component's token wiring.

let darkThemeSheetPromise: Promise<CSSStyleSheet> | undefined;

function loadThemeSheet(): Promise<CSSStyleSheet> {
  darkThemeSheetPromise ??= fetch(new URL('../../../theme.css', import.meta.url))
    .then((response) => response.text())
    .then((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      return sheet;
    });
  return darkThemeSheetPromise;
}

async function withThemeCss<T>(run: () => Promise<T>): Promise<T> {
  const sheet = await loadThemeSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    return await run();
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
  }
}

// Resolve token syntax through CSS, then compare RGBA bytes independently of color serialization.
function toComputedColor(rawTokenValue: string): [number, number, number, number] {
  expect(rawTokenValue, 'color token resolved').to.not.equal('');
  expect(CSS.supports('background-color', rawTokenValue), 'color token is valid').to.equal(true);
  const probe = document.createElement('div');
  probe.style.backgroundColor = rawTokenValue;
  document.body.append(probe);
  try {
    return toRgba(getComputedStyle(probe).backgroundColor);
  } finally {
    probe.remove();
  }
}

it('paints its panel a surface distinct from the page surface in dark mode', async () => {
  await withThemeCss(async () => {
    const wrapper = (await fixture(
      html`<div class="lr-dark" data-lr-surface="solid"><lr-dialog label="Untitled" open>body</lr-dialog></div>`,
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-dialog') as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    const pageSurface = toComputedColor(getComputedStyle(el).getPropertyValue('--lr-color-surface').trim());
    const overlaySurface = toComputedColor(
      getComputedStyle(el).getPropertyValue('--lr-color-surface-overlay').trim(),
    );
    const panelBackground = toRgba(getComputedStyle(panel).backgroundColor);

    expect(pageSurface[3], 'page surface is opaque').to.equal(255);
    expect(overlaySurface[3], 'overlay surface is opaque').to.equal(255);
    expect(panelBackground[3], 'Solid panel is opaque').to.equal(255);
    expect(overlaySurface, 'dark mode moves the overlay surface off the page surface').to.not.deep.equal(pageSurface);

    expect(panelBackground).to.deep.equal(overlaySurface);
    expect(panelBackground).to.not.deep.equal(pageSurface);
    el.close('api');
  });
});

// Same normalization trick as toComputedColor, for the elevation scale: a shadow token expands to
// a length triple plus an rgb(), while computed boxShadow reorders it and resolves the colour.
function toComputedShadow(rawTokenValue: string): string {
  const probe = document.createElement('div');
  probe.style.boxShadow = rawTokenValue;
  document.body.append(probe);
  try {
    return getComputedStyle(probe).boxShadow;
  } finally {
    probe.remove();
  }
}

it('elevates its panel at the modal tier, not the default anchored-overlay one', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const scope = getComputedStyle(el);

  const modalTier = toComputedShadow(scope.getPropertyValue('--lr-shadow-xl').trim());
  const defaultTier = toComputedShadow(scope.getPropertyValue('--lr-shadow').trim());

  expect(modalTier, 'the xl step resolved').to.not.equal('none');
  expect(modalTier, 'the modal tier is a distinct step from the default').to.not.equal(defaultTier);
  expect(getComputedStyle(panel).boxShadow).to.equal(modalTier);
  el.close('api');
});

it('coalesces same-target show requests made during lr-show preflight', async () => {
  const el = (await fixture(html`<lr-dialog label="Title"></lr-dialog>`)) as LyraDialog;
  let shows = 0;
  el.addEventListener('lr-show', () => {
    shows++;
    void el.show();
    el.open = true;
  });
  await el.show();
  expect(shows).to.equal(1);
  expect(el.open).to.equal(true);
  await el.hide();
});

it('lets an opposite close request supersede an in-flight show preflight', async () => {
  const el = (await fixture(html`<lr-dialog label="Title"></lr-dialog>`)) as LyraDialog;
  let afterShows = 0;
  el.addEventListener('lr-after-show', () => afterShows++);
  el.addEventListener('lr-show', () => {
    void el.hide();
    el.open = false;
  }, { once: true });
  await el.show();
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(afterShows).to.equal(0);
});

it('coalesces close calls and lets an opposite show request supersede lr-close-request preflight', async () => {
  const el = (await fixture(html`<lr-dialog open label="Title"></lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  let requests = 0;
  let hides = 0;
  el.addEventListener('lr-close-request', () => {
    requests++;
    void el.close('nested');
    void el.show();
  }, { once: true });
  el.addEventListener('lr-hide', () => {
    hides++;
  });
  await el.close('outer');
  expect(requests).to.equal(1);
  expect(hides).to.equal(0);
  expect(el.open).to.equal(true);
  await el.hide();
});

it('keeps the z-index fallback usable when browser top-layer methods reject', async () => {
  const el = (await fixture(html`<lr-dialog label="Fallback"></lr-dialog>`)) as LyraDialog;
  const topLayer = el as unknown as {
    showPopover(): void;
    hidePopover(): void;
    matches(selector: string): boolean;
  };

  topLayer.showPopover = () => {
    throw new DOMException('Top layer unavailable', 'NotSupportedError');
  };
  await el.show();
  expect(() => {
    (el as unknown as { enterTopLayer(): void }).enterTopLayer();
  }).to.not.throw();
  expect(el.hasAttribute('popover'), 'a rejected promotion leaves no hidden popover attribute').to.equal(false);
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  expect(panel.getBoundingClientRect().width > 0, 'the open fallback remains rendered').to.equal(true);

  topLayer.matches = () => true;
  topLayer.hidePopover = () => {
    throw new DOMException('Already hidden', 'InvalidStateError');
  };
  expect(() => {
    (el as unknown as { leaveTopLayer(): void }).leaveTopLayer();
  }).to.not.throw();

  topLayer.matches = () => {
    throw new DOMException('Selector unsupported', 'SyntaxError');
  };
  expect(() => {
    (el as unknown as { enterTopLayer(): void }).enterTopLayer();
  }).to.not.throw();
});

it('leaves the panel content-sized when --lr-dialog-height is unset, so the fill chain is a no-op by default', async () => {
  const el = (await fixture(html`
    <lr-dialog open label="Untitled" style="--lr-duration-base: 0ms">Short body</lr-dialog>
  `)) as LyraDialog;
  try {
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(
      body.getBoundingClientRect().height,
      'still the intrinsic content height, not stretched to fill the flex column'
    ).to.be.lessThan(100);
  } finally {
    await el.close('api');
  }
});

it('gives the body a definite, fillable block size via --lr-dialog-height while header and footer keep their natural size', async () => {
  const el = (await fixture(html`
    <lr-dialog
      open
      label="Untitled"
      style="--lr-dialog-height: 300px; --lr-duration-base: 0ms"
    >
      <p>Line</p>
      <div slot="footer"><button type="button">Close</button></div>
    </lr-dialog>
  `)) as LyraDialog;
  try {
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    const panelHeight = parseFloat(getComputedStyle(panel).blockSize);
    expect(panelHeight, 'panel resolves --lr-dialog-height').to.be.closeTo(300, 1);

    const sum =
      header.getBoundingClientRect().height +
      body.getBoundingClientRect().height +
      footer.getBoundingClientRect().height;
    expect(
      sum,
      'header + body + footer stay within the panel instead of overflowing it'
    ).to.be.closeTo(panelHeight, 2);
    expect(
      body.getBoundingClientRect().height,
      'body is smaller than the full panel once header/footer take their own share'
    ).to.be.lessThan(panelHeight);
  } finally {
    await el.close('api');
  }
});

it('still caps --lr-dialog-height at the viewport via max-block-size: 100%', async () => {
  const el = (await fixture(html`
    <lr-dialog
      open
      label="Untitled"
      style="--lr-dialog-height: 999999px; --lr-duration-base: 0ms"
      >Body</lr-dialog
    >
  `)) as LyraDialog;
  try {
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(panel.getBoundingClientRect().height).to.be.at.most(
      window.innerHeight + 1
    );
  } finally {
    await el.close('api');
  }
});

it('draws the header and footer dividing rules in the subtle border tier while --lr-overlay-border is unset', async () => {
  const el = (await fixture(html`
    <lr-dialog data-lr-theme-scope
      open
      label="Untitled"
      style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9); --lr-duration-base: 0ms"
      >Body<button slot="footer">Done</button></lr-dialog
    >
  `)) as LyraDialog;
  try {
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]');
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]');
    expect(header === null || footer === null, 'header or footer part missing').to.be.false;
    expect(getComputedStyle(header!).borderBlockEndColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(footer!).borderBlockStartColor).to.equal('rgb(1, 2, 3)');
    // A set family edge still reaches both rules, so they keep matching a retinted panel edge.
    el.style.setProperty('--lr-overlay-border', 'rgb(4, 5, 6)');
    expect(getComputedStyle(header!).borderBlockEndColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(footer!).borderBlockStartColor).to.equal('rgb(4, 5, 6)');
  } finally {
    await el.close('api');
  }
});

it('separates a reasoned close proposal from the accepted close notification', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog open label="Close contract"></lr-dialog>`);
  const observed: Array<{ name: string; reason: string; open: boolean; cancelable: boolean }> = [];
  const veto = (event: Event): void => event.preventDefault();
  el.addEventListener('lr-close-request', (event: CustomEvent<{ reason: string }>) => {
    observed.push({ name: event.type, reason: event.detail.reason, open: el.open, cancelable: event.cancelable });
  });
  el.addEventListener('lr-close', (event) => {
    observed.push({ name: event.type, reason: event.detail.reason, open: el.open, cancelable: event.cancelable });
    event.preventDefault();
  });
  el.addEventListener('lr-close-request', veto);
  await el.close('api');
  expect(el.open).to.equal(true);
  expect(observed).to.deep.equal([{ name: 'lr-close-request', reason: 'api', open: true, cancelable: true }]);
  el.removeEventListener('lr-close-request', veto);
  await el.close('api');
  expect(el.open).to.equal(false);
  expect(observed.slice(1)).to.deep.equal([
    { name: 'lr-close-request', reason: 'api', open: true, cancelable: true },
    { name: 'lr-close', reason: 'api', open: false, cancelable: false },
  ]);
});

it('does not settle an interrupted close after its accepted notification reopens the dialog', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog open label="Reopen contract"></lr-dialog>`);
  let hidden = 0;
  el.addEventListener('lr-after-hide', () => hidden++);
  el.addEventListener('lr-close', () => { void el.show(); }, { once: true });
  await el.close('api');
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(hidden).to.equal(0);
});

// With no surface chosen anywhere (no theme stylesheet, no data-lr-surface, no setLyraStyle), a
// component import paints the built-in profile's Glass. Its backdrop blur lives on the panel's
// glass layer pseudo-element, not on the panel itself, so the panel's own backdrop-filter reads
// `none` even while the page behind is blurred. Translucency must never appear without that blur.
it('pairs a translucent default panel with a backdrop blur, and paints Solid opaque without one', async function () {
  if (!CSS.supports('backdrop-filter', 'blur(1px)') && !CSS.supports('-webkit-backdrop-filter', 'blur(1px)')) this.skip();
  const el = await fixture<LyraDialog>(html`<lr-dialog label="Notice"><p>Body text</p></lr-dialog>`);
  await el.show();
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  const layer = panel.querySelector('.glass-scroll-layer') ?? panel;
  const blurOf = (): string => {
    const before = getComputedStyle(layer, '::before');
    return before.content === 'none' ? 'none' : (before.backdropFilter || before.getPropertyValue('-webkit-backdrop-filter'));
  };
  expect(document.documentElement.hasAttribute('data-lr-surface'), 'no surface chosen').to.equal(false);
  const alpha = toRgba(getComputedStyle(panel).backgroundColor)[3];
  expect(alpha, 'default Glass is translucent').to.be.below(255);
  expect(blurOf(), 'translucent panel blurs its backdrop').to.match(/blur\(1\dpx\)/);

  el.setAttribute('data-lr-surface', 'solid');
  expect(toRgba(getComputedStyle(panel).backgroundColor)[3], 'Solid panel is opaque').to.equal(255);
  expect(blurOf(), 'Solid panel has no backdrop blur').to.equal('none');
  el.close('api');
});

it('styles the header title through the heading typography tokens', async () => {
  const el = await fixture<LyraDialog>(html`
    <lr-dialog open label="Title" style="--lr-duration-base: 0ms">Body</lr-dialog>
  `);
  try {
    await el.updateComplete;
    const heading = el.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
    const resting = getComputedStyle(heading);
    const defaults = [resting.fontWeight, resting.fontSize, resting.fontFamily];
    expect(defaults[1], 'unset size inherits the host size').to.equal(getComputedStyle(el).fontSize);
    el.style.setProperty('--lr-dialog-heading-font-weight', '300');
    el.style.setProperty('--lr-dialog-heading-font-size', '29px');
    el.style.setProperty('--lr-dialog-heading-font-family', 'serif');
    const themed = getComputedStyle(heading);
    expect([themed.fontWeight, themed.fontSize, themed.fontFamily]).to.deep.equal(['300', '29px', 'serif']);
    for (const name of ['weight', 'size', 'family']) el.style.removeProperty(`--lr-dialog-heading-font-${name}`);
    const restored = getComputedStyle(heading);
    expect([restored.fontWeight, restored.fontSize, restored.fontFamily]).to.deep.equal(defaults);
  } finally {
    await el.close('api');
  }
});

it('fill-body lets a slotted child fill the body left by --lr-dialog-height; the default body stays a block', async () => {
  const el = await fixture<LyraDialog>(html`
    <lr-dialog open label="Chart" style="--lr-dialog-height: 400px; --lr-duration-base: 0ms">
      <div class="fill"></div>
      <div slot="footer"><button type="button">Close</button></div>
    </lr-dialog>
  `);
  try {
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const child = el.querySelector<HTMLElement>('.fill')!;
    expect(getComputedStyle(body).display, 'unset regression').to.equal('block');
    expect(child.getBoundingClientRect().height).to.equal(0);
    expect(el.hasAttribute('fill-body')).to.equal(false);

    el.fillBody = true;
    await el.updateComplete;
    expect(el.getAttribute('fill-body')).to.equal('');
    const bodyStyle = getComputedStyle(body);
    expect([bodyStyle.display, bodyStyle.flexDirection]).to.deep.equal(['flex', 'column']);
    const contentHeight = body.clientHeight - parseFloat(bodyStyle.paddingTop) - parseFloat(bodyStyle.paddingBottom);
    expect(contentHeight).to.be.greaterThan(200);
    expect(child.getBoundingClientRect().height).to.be.closeTo(contentHeight, 1);
  } finally {
    await el.close('api');
  }
});

it('fill-body restores body growth inside a drawer panel', async () => {
  const el = await fixture<LyraDialog>(html`
    <lr-drawer open fill-body label="Preview" style="--lr-duration-base: 0ms">
      <div class="fill"></div>
    </lr-drawer>
  `);
  try {
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    const child = el.querySelector<HTMLElement>('.fill')!;
    expect(child.getBoundingClientRect().height).to.be.greaterThan(panel.getBoundingClientRect().height / 2);
  } finally {
    await el.close('api');
  }
});

it('shares the dialog transition completion with lifecycle listeners', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog label="Details"></lr-dialog>`);
  for (const action of ['show', 'hide'] as const) {
    let nested: Promise<void> | undefined;
    el.addEventListener(`lr-${action}`, () => { nested = el[action](); }, { once: true });
    const outer = el[action]();
    expect(nested === outer).to.equal(true);
    expect(el[action]() === outer).to.equal(true);
    await outer;
    expect(el.open).to.equal(action === 'show');
  }
  let shown = false;
  el.addEventListener('lr-after-show', () => { shown = true; }, { once: true });
  const opening = el.show();
  el.addEventListener('lr-close-request', event => event.preventDefault(), { once: true });
  const refused = el.hide();
  expect(el.show() === opening, 'a veto preserves the accepted transition').to.equal(true);
  await Promise.all([opening, refused]);
  expect(shown).to.equal(true);
  await el.hide();
  let vetoed: Promise<void> | undefined;
  el.addEventListener('lr-show', event => { vetoed = el.show(); event.preventDefault(); }, { once: true });
  const result = el.show();
  expect(result === vetoed).to.equal(true);
  await result;
  expect(el.open).to.equal(false);
});

it('shares the drawer transition completion with lifecycle listeners', async () => {
  const el = await fixture<LyraDialog>(html`<lr-drawer label="Details"></lr-drawer>`);
  for (const action of ['show', 'hide'] as const) {
    let nested: Promise<void> | undefined;
    el.addEventListener(`lr-${action}`, () => { nested = el[action](); }, { once: true });
    const outer = el[action]();
    expect(nested === outer).to.equal(true);
    expect(el[action]() === outer).to.equal(true);
    await outer;
    expect(el.open).to.equal(action === 'show');
  }
  let vetoed: Promise<void> | undefined;
  el.addEventListener('lr-show', event => { vetoed = el.show(); event.preventDefault(); }, { once: true });
  const result = el.show();
  expect(result === vetoed).to.equal(true);
  await result;
  expect(el.open).to.equal(false);
});

it('honors removal of the autofocus mark while a shadow field finishes rendering', async () => {
  const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Review">
    <button>Continue</button><dialog-pending-section autofocus
      style="display:inline-block;min-inline-size:2rem;min-block-size:1rem"></dialog-pending-section></lr-dialog>`);
  const field = dialog.querySelector('dialog-pending-section')!;
  const shadow = field.attachShadow({ mode: 'open' });
  void dialog.show();
  await dialog.updateComplete;
  expect(document.activeElement === dialog.querySelector('button')).to.equal(true);
  field.removeAttribute('autofocus');
  shadow.append(document.createElement('input'));
  await nextFrame();
  expect(shadow.activeElement === null).to.equal(true);
  expect(document.activeElement === dialog.querySelector('button')).to.equal(true);
  await dialog.close('api');
});

it('suppresses the browser focus outline when initial fallback focus lands on the dialog panel', async () => {
  const el = await fixture<LyraDialog>(html`
    <lr-dialog open label="Notice" style="--lr-duration-base: 0ms">
      <p>Static dialog copy with no focusable body controls.</p>
      <button slot="footer" type="button">Got it</button>
    </lr-dialog>
  `);
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  await waitUntil(() => el.shadowRoot!.activeElement === panel);
  expect(getComputedStyle(panel).outlineStyle).to.equal('none');
  await el.hide();
});

it('clips the outer panel, exposes dialog chrome tokens, normalizes heading-level/size, and respects --lr-overlay-stack-base', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="--lr-overlay-stack-base: 5000">
      <lr-dialog
        open
        label="Details"
        heading-level="2"
        size="l"
        style="--lr-duration-base: 0ms; --lr-dialog-color: rgb(11, 22, 33); --lr-dialog-header-bg: rgb(44, 55, 66); --lr-dialog-header-wrap: wrap"
      >
        <p>Body</p>
      </lr-dialog>
    </div>
  `);
  const el = wrapper.querySelector<LyraDialog>('lr-dialog')!;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

  expect(getComputedStyle(panel).overflow).to.equal('hidden');
  expect(getComputedStyle(body).minBlockSize).to.equal('0px');
  expect(getComputedStyle(panel).color).to.equal('rgb(11, 22, 33)');
  expect(getComputedStyle(header).backgroundColor).to.equal('rgb(44, 55, 66)');
  expect(getComputedStyle(header).flexWrap).to.equal('wrap');
  expect(Number(el.style.getPropertyValue('--lr-overlay-stack-index'))).to.be.at.least(5000);

  el.removeAttribute('heading-level');
  el.removeAttribute('size');
  await el.updateComplete;
  expect([el.headingLevel, el.size]).to.deep.equal(['3', 'm']);
  el.setAttribute('heading-level', '9');
  el.setAttribute('size', 'invalid');
  await el.updateComplete;
  expect([el.headingLevel, el.size]).to.deep.equal(['3', 'm']);
  await el.hide();
});

it('paints an explicit forced-colors panel border and foreground on lr-dialog and lr-drawer', async function () {
  try {
    await setForcedColors('active');
    await nextFrame();
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const dialog = await fixture<LyraDialog>(html`<lr-dialog open label="Notice" style="--lr-duration-base: 0ms"><p>Body</p></lr-dialog>`);
    const dialogPanel = dialog.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    expect(getComputedStyle(dialogPanel).borderTopStyle).to.equal('solid');
    expect(parseFloat(getComputedStyle(dialogPanel).borderTopWidth)).to.be.greaterThan(0);
    await dialog.hide();

    const drawer = await fixture<HTMLElement & { hide(): Promise<void> }>(html`<lr-drawer open label="Filters" style="--lr-duration-base: 0ms"><p>Body</p></lr-drawer>`);
    const drawerPanel = drawer.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    expect(getComputedStyle(drawerPanel).borderTopStyle).to.equal('solid');
    expect(parseFloat(getComputedStyle(drawerPanel).borderTopWidth)).to.be.greaterThan(0);
    await drawer.hide();
  } finally {
    await setForcedColors('none');
  }
});

it('closes without data-closing under reduced motion, releasing scroll lock and preserving event order', async () => {
  const root = document.documentElement;
  const previousMotion = root.getAttribute('data-lr-motion');
  root.setAttribute('data-lr-motion', 'reduce');
  try {
    const el = await fixture<LyraDialog>(html`
      <lr-dialog label="Instant close"><p>Body</p></lr-dialog>
    `);
    const events: string[] = [];
    for (const name of ['lr-hide', 'lr-close-request', 'lr-close', 'lr-after-hide']) {
      el.addEventListener(name, () => events.push(name));
    }

    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(pageOverflow()).to.equal('hidden');

    await el.hide();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('data-closing')).to.equal(false);
    expect(root.style.overflow).to.equal('');
    expect(events).to.deep.equal(['lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']);
  } finally {
    if (previousMotion === null) root.removeAttribute('data-lr-motion');
    else root.setAttribute('data-lr-motion', previousMotion);
  }
});

it('sends no lr-close when an lr-hide listener reopens the dialog', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog open label="Edit" style="--lr-duration-base: 0ms">Body</lr-dialog>`);
  let closes = 0;
  el.addEventListener('lr-close', () => { closes += 1; });
  el.addEventListener('lr-hide', () => { el.open = true; }, { once: true });
  el.open = false;
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(closes).to.equal(0);
  await el.hide();
  expect(closes).to.equal(1);
});
