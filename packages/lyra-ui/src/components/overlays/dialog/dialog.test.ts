import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-dialog.js';
import '../../lr-input.js';
import '../../lr-drawer.js';
import '../../lr-select.js';
import type { LyraDialog } from '../../lr-dialog.js';
import { setAnimation } from '../../../utilities/animation-registry.js';
import { toRgba } from '../../../../test/color-contrast.js';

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

// A stand-in for a slotted component (e.g. lr-combobox) whose real
// focusable target lives inside its own shadow root rather than the host
// tag's light-DOM subtree. Mirrors lr-widget's identical test fixture,
// under a distinct tag name so both test files can register their own copy
// in the same browser context.
class DialogTestShadowInput extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const input = document.createElement('input');
    input.type = 'text';
    root.appendChild(input);
  }
}
customElements.define('dialog-test-shadow-input', DialogTestShadowInput);

it('renders closed by default, with no role/aria-modal on the panel', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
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
    html`<lr-dialog label="Untitled" without-close-button><button>first</button><button>second</button></lr-dialog>`,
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
  const el = (await fixture(html`<lr-dialog label="Untitled" without-close-button><p>no controls</p></lr-dialog>`)) as LyraDialog;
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

  const el = (await fixture(html`<lr-dialog label="Untitled" without-close-button><button>inside</button></lr-dialog>`)) as LyraDialog;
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
  expect(document.documentElement.style.overflow).to.equal('hidden');

  await el.close('api');
  expect(document.documentElement.style.overflow).to.equal('');
});

it('keeps the scroll lock engaged until the close exit animation finishes', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal('hidden');

  const afterHide = oneEvent(el, 'lr-after-hide');
  el.close('api');
  await el.updateComplete;
  expect(
    document.documentElement.style.overflow,
    'the scroll lock must not release while the panel is still visibly animating out',
  ).to.equal('hidden');

  await afterHide;
  expect(document.documentElement.style.overflow).to.equal('');
});

it('releases the scroll lock on disconnect while open', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal('hidden');

  el.remove();

  expect(document.documentElement.style.overflow).to.equal('');
});

it('does not acquire scroll lock or Escape ownership when opened while detached', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
  const parent = el.parentElement!;
  el.remove();
  el.open = true;
  await el.updateComplete;

  expect(document.documentElement.style.overflow).to.equal('');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await el.updateComplete;
  expect(el.open, 'a detached dialog must not own global Escape').to.be.true;

  parent.append(el);
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal('hidden');
  const afterHide = oneEvent(el, 'lr-after-hide');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await afterHide;
  expect(el.open).to.be.false;
  expect(document.documentElement.style.overflow).to.equal('');
});

it('restores the scroll lock and keydown trap when reparented while still open', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal('hidden');

  const otherContainer = document.createElement('div');
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
  expect(el.open).to.be.true;
  expect(document.documentElement.style.overflow).to.equal('hidden');

  const afterHide = oneEvent(el, 'lr-after-hide');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await afterHide;

  expect(el.open).to.be.false;
  expect(document.documentElement.style.overflow).to.equal('');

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

  expect(document.documentElement.style.overflow).to.equal('hidden');
  el.close('api');
  await el.updateComplete;
  otherContainer.remove();
});

it('traps Tab focus inside the panel, wrapping last->first and first->last', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close-button open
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
    html`<lr-dialog label="Untitled" without-close-button open
      ><p style="block-size: 300vh">long prose with no controls</p></lr-dialog
    >`,
  )) as LyraDialog;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(body.scrollHeight, 'fixture must actually overflow its body').to.be.greaterThan(body.clientHeight);

  // Reaching the scroller is what makes the prose readable and scrollable without a mouse.
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('body');

  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tab);
  expect(tab.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('body');
});

it('still prefers a control inside an overflowing body over the body scroller itself', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close-button open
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
  const el = (await fixture(html`<lr-dialog label="Untitled" without-close-button open><p>no controls</p></lr-dialog>`)) as LyraDialog;
  await el.updateComplete;

  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tab);

  expect(tab.defaultPrevented).to.be.true;
});

it('does not intercept a forward Tab press that is not leaving the last focusable element', async () => {
  const el = (await fixture(
    html`<lr-dialog label="Untitled" without-close-button open><button>a</button><button>b</button></lr-dialog>`,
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
    html`<lr-dialog label="Untitled" without-close-button open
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
  const el = (await fixture(html`<lr-dialog label="Delete item?">body</lr-dialog>`)) as LyraDialog;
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
    html`<lr-dialog label="Delete item?">body</lr-dialog>`,
  )) as LyraDialog;
  const propertyHeading = propertyTitle.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  expect(propertyHeading.getAttribute('role')).to.equal('heading');
  expect(propertyHeading.getAttribute('aria-level')).to.equal('3');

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

  const unheaded = (await fixture(
    html`<lr-dialog label="Visual title" heading-level="none">body</lr-dialog>`,
  )) as LyraDialog;
  const unheadedWrapper = unheaded.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  expect(unheadedWrapper.hasAttribute('role')).to.equal(false);
  expect(unheadedWrapper.hasAttribute('aria-level')).to.equal(false);
});

it('prefers a slotted heading over the label prop, using aria-label (not aria-labelledby) for it', async () => {
  const el = (await fixture(
    html`<lr-dialog label="ignored" heading-level="5"><h2>Real heading</h2></lr-dialog>`,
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
  const el = (await fixture(html`<lr-dialog label="fallback">body</lr-dialog>`)) as LyraDialog;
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
    const el = (await fixture(html`<lr-dialog><h2>Owner heading</h2></lr-dialog>`)) as LyraDialog;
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
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      iframe.remove();
    }
  });
}

it('renders a visible header with the heading text and uses it for aria-labelledby when no heading is slotted', async () => {
  const el = (await fixture(html`<lr-dialog heading="Title">body</lr-dialog>`)) as LyraDialog;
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
    html`<lr-dialog heading="ignored"><h2>Real heading</h2></lr-dialog>`,
  )) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

  expect(panel.getAttribute('aria-label')).to.equal('Real heading');
  expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part~="heading"]')) == null).to.be.true;
});

it('a consumer-slotted heading keeps working completely unchanged when `heading` is left unset', async () => {
  const el = (await fixture(html`<lr-dialog without-close-button><h2>Real heading</h2></lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

  expect(panel.getAttribute('aria-label')).to.equal('Real heading');
  expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="header"]')) == null).to.be.true;
});

describe('aria-label host attribute (ARIA-name forwarding)', () => {
  it('wins over the label prop -- previously silently ignored', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Delete item?" aria-label="Custom name">body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.getAttribute('aria-label')).to.equal('Custom name');
    expect(panel.hasAttribute('aria-labelledby')).to.be.false;
    // The label prop's own sr-only element must not render once aria-label wins.
    expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
  });

  it('wins over the heading prop for naming without suppressing its visible header chrome', async () => {
    const el = (await fixture(
      html`<lr-dialog heading="Title" aria-label="Custom name">body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.getAttribute('aria-label')).to.equal('Custom name');
    expect(panel.hasAttribute('aria-labelledby')).to.be.false;
    expect(el.shadowRoot!.querySelector('[part~="heading"]')?.textContent).to.equal('Title');
  });

  it('wins even over a slotted heading', async () => {
    const el = (await fixture(
      html`<lr-dialog aria-label="Custom name"><h2>Real heading</h2></lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.getAttribute('aria-label')).to.equal('Custom name');
    expect(panel.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('preserves an explicitly empty host aria-label instead of restoring another name source', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Visible title" aria-label="">body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.hasAttribute('aria-label')).to.equal(true);
    expect(panel.getAttribute('aria-label')).to.equal('');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part~="heading"]')?.textContent).to.equal('Visible title');
  });

  it("leaves today's 3-tier precedence untouched when aria-label is left unset (regression)", async () => {
    const el = (await fixture(html`<lr-dialog label="Delete item?">body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(panel.hasAttribute('aria-label')).to.be.false;
    expect(panel.getAttribute('aria-labelledby')).to.exist;
  });

  it('is accessible with only a host aria-label attribute set (no label/heading props)', async () => {
    const el = (await fixture(
      html`<lr-dialog aria-label="Delete item?" open>Are you sure?</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

it('renders the mapped visible label and close affordance by default', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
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
    <lr-dialog .strings=${{ close: 'Fermer' }}>Body</lr-dialog>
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
    html`<lr-dialog aria-label="Untitled">body</lr-dialog>`,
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

describe('panel width size ladder', () => {
  const maxInlineSizeFor = async (size?: string): Promise<string> => {
    const el = (await fixture(
      size == null
        ? html`<lr-dialog label="Untitled" open>body</lr-dialog>`
        : html`<lr-dialog label="Untitled" open size=${size}>body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    return getComputedStyle(panel).maxInlineSize;
  };

  it('defaults size to m and reflects every assignment onto the host attribute', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled"></lr-dialog>`)) as LyraDialog;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    el.size = 'xl';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('xl');
  });

  it('steps the panel max-inline-size across the shared six-step ladder, in both spellings, with the unset default on m', async () => {
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const expectFor = async (size: string | undefined, rem: number): Promise<void> => {
      expect(await maxInlineSizeFor(size), `size=${String(size)}`).to.equal(`min(${rem * remPx}px, 100%)`);
    };
    await expectFor(undefined, 32);
    await expectFor('2xs', 20);
    await expectFor('xs', 24);
    await expectFor('s', 28);
    await expectFor('small', 28);
    await expectFor('m', 32);
    await expectFor('medium', 32);
    await expectFor('l', 38);
    await expectFor('large', 38);
    await expectFor('xl', 48);
  });
});

it('hides the footer wrapper when nothing is slotted into it, shows it once slotted', async () => {
  const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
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
    html`<lr-dialog label="Untitled"><button slot="footer">OK</button>body</lr-dialog>`,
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

describe('stacked dialogs', () => {
  it('closes only the topmost dialog on Escape, leaving dialogs beneath it open', async () => {
    const bottom = (await fixture(html`<lr-dialog label="Bottom" open>bottom body</lr-dialog>`)) as LyraDialog;
    const top = (await fixture(html`<lr-dialog label="Top" open>top body</lr-dialog>`)) as LyraDialog;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await bottom.updateComplete;
    await top.updateComplete;

    expect(top.open, 'the topmost dialog should close').to.be.false;
    expect(bottom.open, 'the dialog beneath it should remain open').to.be.true;

    bottom.close('api');
    await bottom.updateComplete;
  });

  it('closes the new topmost dialog on a second Escape once the original topmost is gone', async () => {
    const bottom = (await fixture(html`<lr-dialog label="Bottom" open>bottom body</lr-dialog>`)) as LyraDialog;
    const top = (await fixture(html`<lr-dialog label="Top" open>top body</lr-dialog>`)) as LyraDialog;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await bottom.updateComplete;
    await top.updateComplete;
    expect(top.open).to.be.false;
    expect(bottom.open).to.be.true;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await bottom.updateComplete;
    expect(bottom.open, 'now-topmost dialog should close on the next Escape').to.be.false;
  });

  it('does not swallow Tab for the topmost dialog when a dialog beneath it has no focusable content', async () => {
    const bottom = (await fixture(html`<lr-dialog label="Bottom" open><p>no controls</p></lr-dialog>`)) as LyraDialog;
    const top = (await fixture(
      html`<lr-dialog label="Top" open
        ><button>first</button><button>middle</button><button>last</button></lr-dialog
      >`,
    )) as LyraDialog;
    await top.updateComplete;

    // Focus a middle button -- neither wrap branch in top's own handler
    // should fire, so the only way defaultPrevented ends up true is if the
    // non-topmost (bottom) dialog's zero-focusable early-return wrongly swallows it.
    const middle = top.querySelectorAll<HTMLButtonElement>('button')[1];
    if (!middle) throw new Error('expected the top dialog to render a middle button');
    middle.focus();

    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);

    expect(tab.defaultPrevented, 'a non-topmost dialog with no focusable content must not swallow Tab').to.be.false;

    top.close('api');
    bottom.close('api');
    await top.updateComplete;
    await bottom.updateComplete;
  });
});

describe('lightDismiss', () => {
  it('a backdrop click dismisses when set', async () => {
    const el = (await fixture(html`<lr-dialog light-dismiss open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    backdrop.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  // Opt-in, matching `wa-dialog`. The attribute used to be `no-light-dismiss`, whose default left
  // backdrop dismissal ON -- a mechanical `wa-` -> `lr-` rename therefore flipped the behaviour
  // silently, which is worse than not renaming at all.
  it('a backdrop click does nothing by default', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    expect(el.lightDismiss).to.be.false;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    backdrop.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
  });
});

describe('close() respects preventDefault()', () => {
  it('a lr-close-request listener calling preventDefault() stops the dialog from closing, for every close path', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    el.addEventListener('lr-close-request', (e) => e.preventDefault());

    // Escape.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(el.open).to.be.true;

    // Close button.
    (el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open).to.be.true;

    // Backdrop.
    (el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open).to.be.true;

    // A consumer's own close() call.
    el.close('api');
    await el.updateComplete;
    expect(el.open).to.be.true;
  });

  it('close() still closes normally when nothing calls preventDefault() (regression)', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    el.close('api');
    expect(el.open).to.be.false;
  });

  it('lr-close-request is cancelable', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-close-request');
    el.close('api');
    const event = await listener;
    expect((event as Event).cancelable).to.be.true;
  });
});

describe('external removal while open', () => {
  it('emits lr-close with reason "unmount" when removed from the DOM without calling close()', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    let detail: unknown;
    let count = 0;
    el.addEventListener('lr-close', (e) => {
      count++;
      detail = (e as CustomEvent).detail;
    });

    el.remove();
    // The emit is deferred a microtask so a synchronous reparent (disconnect
    // immediately followed by reconnect) isn't mistaken for a real removal.
    await Promise.resolve();
    await Promise.resolve();

    expect(count).to.equal(1);
    expect(detail).to.deep.equal({ reason: 'unmount' });
    expect(el.open).to.be.false;
  });

  it('does not emit lr-close on a synchronous reparent while still open', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    let count = 0;
    el.addEventListener('lr-close', () => count++);

    const otherContainer = document.createElement('div');
    document.body.appendChild(otherContainer);
    otherContainer.appendChild(el); // disconnect + reconnect synchronously, same instance

    await Promise.resolve();
    await Promise.resolve();

    expect(count, 'a reparent must not be mistaken for a real removal').to.equal(0);
    expect(el.open).to.be.true;

    el.close('api');
    await el.updateComplete;
    otherContainer.remove();
  });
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

describe('unified show/hide lifecycle', () => {
  it('emits lr-show before the dialog opens, then lr-after-show once the enter animation finishes', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const order: string[] = [];
    let openWhenShowFired: boolean | undefined;
    el.addEventListener('lr-show', () => {
      order.push('lr-show');
      openWhenShowFired = el.open;
    });
    el.addEventListener('lr-after-show', () => order.push('lr-after-show'));

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    expect(el.open, 'show() opens synchronously once lr-show is not vetoed').to.be.true;
    await afterShow;

    expect(order).to.deep.equal(['lr-show', 'lr-after-show']);
    expect(openWhenShowFired, 'lr-show announces an impending open, not a completed one').to.be.false;
    el.close('api');
  });

  it('emits lr-hide before the dialog closes, then lr-after-hide once the exit animation finishes', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const order: string[] = [];
    let openWhenHideFired: boolean | undefined;
    el.addEventListener('lr-hide', () => {
      order.push('lr-hide');
      openWhenHideFired = el.open;
    });
    el.addEventListener('lr-close', () => order.push('lr-close'));
    el.addEventListener('lr-after-hide', () => order.push('lr-after-hide'));

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;

    expect(order).to.deep.equal(['lr-hide', 'lr-close', 'lr-after-hide']);
    expect(openWhenHideFired, 'lr-hide announces an impending close').to.be.true;
  });

  it('lr-show is cancelable and a veto leaves both the property and the attribute closed', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    let cancelable: boolean | undefined;
    el.addEventListener('lr-show', (event) => {
      cancelable = (event as Event).cancelable;
      (event as Event).preventDefault();
    });

    el.show();
    await el.updateComplete;

    expect(cancelable).to.be.true;
    expect(el.open).to.be.false;
    expect(el.hasAttribute('open')).to.be.false;
    expect(document.documentElement.style.overflow).to.equal('');
  });

  it('lr-hide is cancelable and a veto keeps the dialog open for every close path', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    let closeCount = 0;
    el.addEventListener('lr-close', () => closeCount++);
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-hide', veto);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(el.open, 'Escape').to.be.true;

    (el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open, 'close button').to.be.true;

    el.hide();
    await el.updateComplete;
    expect(el.open, 'hide()').to.be.true;

    el.open = false;
    await el.updateComplete;
    expect(el.open, 'open = false').to.be.true;
    expect(el.hasAttribute('open'), 'the reflected attribute must not drift from the vetoed state').to.be.true;
    expect(closeCount, 'a vetoed lr-hide never reaches lr-close').to.equal(0);

    // Positive control: with the veto listener removed, the same request closes the dialog.
    el.removeEventListener('lr-hide', veto);
    await el.hide();
    expect(el.open, 'hide() once the veto listener is removed').to.be.false;
    expect(closeCount, 'the unvetoed hide reaches lr-close').to.equal(1);
  });

  it('assigning open drives the same lifecycle as show()/hide()', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const shown = oneEvent(el, 'lr-show');
    el.open = true;
    await shown;
    expect(el.open).to.be.true;

    const hidden = oneEvent(el, 'lr-hide');
    el.open = false;
    await hidden;
    expect(el.open).to.be.false;
  });

  it('fires no lifecycle events for markup that renders open from the start', async () => {
    let fired = 0;
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
      el.addEventListener(name, () => fired++);
    }
    await el.updateComplete;
    expect(fired).to.equal(0);
    expect(el.open).to.be.true;
    el.close('api');
  });

  it('lr-after-show and lr-after-hide are not cancelable', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const shown = oneEvent(el, 'lr-after-show');
    el.show();
    expect((await shown).cancelable).to.be.false;
    const hidden = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect((await hidden).cancelable).to.be.false;
  });

  it('show()/hide() are no-ops in the state they already represent', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    let count = 0;
    for (const name of ['lr-show', 'lr-hide']) el.addEventListener(name, () => count++);
    el.hide();
    expect(count).to.equal(0);
    el.show();
    expect(count).to.equal(1);
    el.show();
    expect(count).to.equal(1);
  });
});

describe('top layer', () => {
  it('promotes an open dialog into the browser top layer, so a consumer stacking context cannot trap it', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    expect(CSS.supports('selector(:popover-open)'), 'this browser must support the popover top layer').to.be.true;
    expect(el.matches(':popover-open')).to.be.false;

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await el.updateComplete;
    expect(el.getAttribute('popover'), 'manual, so the UA never light-dismisses it out from under us').to.equal(
      'manual',
    );
    expect(el.matches(':popover-open'), 'an open dialog is in the top layer').to.be.true;
    await afterShow;

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.close('api');
    await afterHide;
    expect(el.matches(':popover-open'), 'a closed dialog leaves the top layer').to.be.false;
  });

  it('renders above a consumer stacking context that would otherwise trap a z-index overlay', async () => {
    const frame = (await fixture(html`
      <div>
        <div id="trap" style="position: relative; z-index: 2147483647; isolation: isolate;">
          <div id="blocker" style="position: absolute; inset: 0; background: red;"></div>
        </div>
        <lr-dialog label="Untitled" light-dismiss><button>inside</button></lr-dialog>
      </div>
    `)) as HTMLElement;
    const el = frame.querySelector('lr-dialog') as LyraDialog;
    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await afterShow;

    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const box = panel.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    // elementFromPoint reports the deepest light-DOM element, which for slotted dialog content is
    // the slotted node itself -- so the assertion is "the hit landed inside the dialog", not
    // "the hit is the host". Comparing an id/containment keeps a DOM node out of chai's actual.
    expect(hit?.id, 'the trapping stacking context must not be on top').to.not.equal('blocker');
    expect(hit !== null && (hit === el || el.contains(hit)), 'the hit landed inside the dialog').to.be.true;
    el.close('api');
  });

  it('re-promotes an open dialog after a reparent', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const otherContainer = document.createElement('div');
    document.body.appendChild(otherContainer);
    otherContainer.appendChild(el);
    await el.updateComplete;

    expect(el.matches(':popover-open')).to.be.true;
    el.close('api');
    await el.updateComplete;
    otherContainer.remove();
  });
});

describe('initial focus', () => {
  it('honours [autofocus] on slotted content instead of the first focusable element', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Untitled"><button>first</button><button autofocus>second</button></lr-dialog>`,
    )) as LyraDialog;
    el.show();
    await el.updateComplete;

    expect((document.activeElement as HTMLElement | null)?.textContent).to.equal('second');
    el.close('api');
  });

  it('reaches an [autofocus] target inside a slotted element own shadow root', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Untitled"
        ><button>first</button><dialog-test-shadow-input autofocus></dialog-test-shadow-input></lr-dialog
      >`,
    )) as LyraDialog;
    el.show();
    await el.updateComplete;

    const host = el.querySelector('dialog-test-shadow-input') as HTMLElement;
    expect(host.shadowRoot!.activeElement?.tagName).to.equal('INPUT');
    el.close('api');
  });

  it('focuses an autofocus select appended in the same task as show()', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Edit"></lr-dialog>`);
    const select = document.createElement('lr-select');
    select.setAttribute('autofocus', '');
    select.setAttribute('label', 'Category');
    dialog.append(select);
    void dialog.show();
    await waitUntil(() => Boolean(select.shadowRoot?.activeElement) && document.activeElement === select);
    await dialog.close('api');
  });

  it('retries a marked custom control after its first render without stealing a later focus move', async () => {
    for (const move of [false, true]) {
      const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Edit">
        <button>Fallback</button><button>Other</button><dialog-pending-field autofocus style="display:inline-block;min-inline-size:2rem;min-block-size:1rem"></dialog-pending-field>
      </lr-dialog>`);
      const field = dialog.querySelector('dialog-pending-field')!;
      const shadow = field.attachShadow({ mode: 'open' });
      void dialog.show();
      await dialog.updateComplete;
      expect(document.activeElement === dialog.querySelector('button')).to.equal(true);
      const input = document.createElement('input');
      shadow.append(input);
      if (move) await focusByKeyboard(dialog.querySelectorAll('button')[1]!);
      await nextFrame();
      expect(shadow.activeElement === input).to.equal(!move);
      await dialog.close('api');
    }
  });

  it('falls back to the first focusable element when nothing is marked (regression)', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Untitled"><button>first</button><button>second</button></lr-dialog>`,
    )) as LyraDialog;
    el.show();
    await el.updateComplete;

    expect((document.activeElement as HTMLElement | null)?.textContent).to.equal('first');
    el.close('api');
  });
});

const animationDuration = (target: HTMLElement, id: string): number | undefined => {
  const animation = target.getAnimations().find((candidate) => candidate.id === id);
  const duration = animation?.effect?.getTiming().duration;
  return typeof duration === 'number' ? duration : undefined;
};

describe('enter/exit animation', () => {
  it('animates the panel and the backdrop from the motion tokens on open and on close', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await el.updateComplete;
    expect(panel.getAnimations().length, 'the panel runs an enter animation').to.be.greaterThan(0);
    expect(backdrop.getAnimations().length, 'the backdrop runs an enter animation').to.be.greaterThan(0);
    await afterShow;

    el.close('api');
    await el.updateComplete;
    expect(panel.getAnimations().length, 'the panel runs an exit animation').to.be.greaterThan(0);
    expect(
      getComputedStyle(el).display,
      'the host stays rendered until the exit animation completes',
    ).to.not.equal('none');
    await oneEvent(el, 'lr-after-hide');
    expect(getComputedStyle(el).display, 'the host is hidden once the exit animation completes').to.equal('none');
  });

  it('exposes per-surface duration knobs', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;

    el.style.setProperty('--lr-dialog-panel-duration', '400ms');
    el.style.setProperty('--lr-dialog-backdrop-duration', '250ms');
    const shown = el.show();
    await el.updateComplete;
    expect(animationDuration(panel, 'dialog.show')).to.equal(400);
    expect(animationDuration(backdrop, 'dialog.overlay.show')).to.equal(250);
    await shown;
    await el.close('api');
  });

  // prefers-reduced-motion cannot be emulated from inside the test runner, so the reduced-motion
  // branch is exercised by writing exactly what the reduced-motion block in tokens.styles.ts
  // writes -- the duration tokens the animation resolves through.
  it('flattens to the reduced-motion duration and still completes both lifecycles', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    el.style.setProperty('--lr-duration-base', '0.001ms');
    el.style.setProperty('--lr-duration-fast', '0.001ms');
    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await afterShow;

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.close('api');
    await afterHide;
    expect(el.open).to.be.false;
  });

  it('resolves per-dialog panel/backdrop overrides and keeps the after-event before promise settlement', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const releasePanel = setAnimation(el, 'dialog.show', {
      keyframes: [{ opacity: 0.15 }, { opacity: 0.85 }],
      options: { duration: 10_000 },
    });
    const releaseBackdrop = setAnimation(el, 'dialog.overlay.show', null);
    const releasePanelHide = setAnimation(el, 'dialog.hide', null);
    const releaseBackdropHide = setAnimation(el, 'dialog.overlay.hide', null);
    const order: string[] = [];
    el.addEventListener('lr-after-show', () => order.push('after-show'));
    el.addEventListener('lr-after-hide', () => order.push('after-hide'));
    try {
      const shown = el.show().then(() => order.push('show-promise'));
      await el.updateComplete;
      const animation = panel.getAnimations().find((candidate) => candidate.id === 'dialog.show');
      expect(animation?.id).to.equal('dialog.show');
      const effect = animation?.effect;
      if (!(effect instanceof KeyframeEffect)) {
        throw new Error('expected dialog.show to use a KeyframeEffect');
      }
      expect(String(effect.getKeyframes()[0]?.['opacity'])).to.equal('0.15');
      animation?.finish();
      await shown;

      await el.hide().then(() => order.push('hide-promise'));
      expect(order).to.deep.equal(['after-show', 'show-promise', 'after-hide', 'hide-promise']);
    } finally {
      releaseBackdropHide();
      releasePanelHide();
      releaseBackdrop();
      releasePanel();
    }
  });
});

describe('header chrome', () => {
  it('renders the label slot in the header and names the panel from it', async () => {
    const el = (await fixture(
      html`<lr-dialog open><span slot="label">Rich <em>title</em></span>body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const heading = el.shadowRoot!.querySelector('[part~="heading"]') as HTMLElement;

    expect(el.shadowRoot!.querySelectorAll('[part="header"]').length).to.equal(1);
    expect(heading.querySelector('slot[name="label"]')).to.exist;
    expect(panel.getAttribute('aria-labelledby')).to.equal(heading.id);
    el.close('api');
  });

  it('renders the header-actions slot before the close button', async () => {
    const el = (await fixture(
      html`<lr-dialog heading="Title" open
        ><button slot="header-actions">Help</button>body</lr-dialog
      >`,
    )) as LyraDialog;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const actions = el.shadowRoot!.querySelector('[part="header-actions"]') as HTMLElement;
    const closeButton = el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement;

    expect((actions) != null).to.equal(true);
    expect(
      actions.compareDocumentPosition(closeButton) & Node.DOCUMENT_POSITION_FOLLOWING,
      'header-actions come before the close button',
    ).to.be.greaterThan(0);
    expect(header.contains(actions)).to.be.true;
    el.close('api');
  });

  it('withoutHeader suppresses the header row even when heading/close button/label-slot are set', async () => {
    const el = (await fixture(
      html`<lr-dialog heading="Title" without-header open
        ><span slot="label">Rich</span>body</lr-dialog
      >`,
    )) as LyraDialog;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="header"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part~="close-button"]').length).to.equal(0);
    el.close('api');
  });

  it('uses the mapped title and close chrome when opt-outs are unset', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    expect(el.withoutHeader).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="header"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part~="close-button"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="header-actions"]').length).to.equal(0);
    el.close('api');
  });

  it('lets a consumer retheme region padding and the backdrop filter', async () => {
    const el = (await fixture(html`<lr-dialog heading="Title" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;

    el.style.setProperty('--lr-dialog-spacing', '31px');
    el.style.setProperty('--lr-dialog-backdrop-filter', 'blur(3px)');
    await el.updateComplete;
    expect(getComputedStyle(body).paddingTop).to.equal('31px');
    expect(getComputedStyle(backdrop).backdropFilter).to.equal('blur(3px)');
    el.close('api');
  });

  it('is accessible with the label and header-actions slots populated', async () => {
    const el = (await fixture(
      html`<lr-dialog open
        ><span slot="label">Delete item?</span><button slot="header-actions">Help</button>Are you
        sure?</lr-dialog
      >`,
    )) as LyraDialog;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="header-actions"]').length).to.equal(1);
    await expect(el).to.be.accessible();
    el.close('api');
  });
});

describe('mapped dialog compatibility', () => {
  it('keeps accessible-only naming separate from the visible label', async () => {
    const el = (await fixture(
      html`<lr-dialog open label="Visible title" aria-label="Announced dialog">Body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(el.shadowRoot!.querySelector('[part~="title"]')?.textContent).to.equal('Visible title');
    expect(panel.getAttribute('aria-label')).to.equal('Announced dialog');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('supports no-header and without-close-button for the default close affordance', async () => {
    const noHeader = (await fixture(
      html`<lr-dialog open label="Title" no-header>Body</lr-dialog>`,
    )) as LyraDialog;
    expect((noHeader.shadowRoot!.querySelector('[part="header"]')) === (null)).to.equal(true);

    const noClose = (await fixture(
      html`<lr-dialog open label="Title" without-close-button>Body</lr-dialog>`,
    )) as LyraDialog;
    expect(noClose.withoutCloseButton).to.equal(true);
    expect((noClose.shadowRoot!.querySelector('[part~="close-button"]')) === (null)).to.equal(true);
    expect(noClose.shadowRoot!.querySelector('[part="header"]')).to.exist;
  });

  it('uses with-footer as an SSR visibility hint without requiring assigned content', async () => {
    const el = (await fixture(html`<lr-dialog label="Title" with-footer>Body</lr-dialog>`)) as LyraDialog;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(footer.hidden).to.equal(false);
  });

  it('returns promises after the matching after-events for show, hide, and close', async () => {
    const el = (await fixture(html`<lr-dialog label="Title">Body</lr-dialog>`)) as LyraDialog;
    el.style.setProperty('--show-duration', '0.001ms');
    el.style.setProperty('--hide-duration', '0.001ms');
    const order: string[] = [];
    el.addEventListener('lr-after-show', () => order.push('after-show'));
    el.addEventListener('lr-after-hide', () => order.push('after-hide'));
    await el.show().then(() => order.push('show-promise'));
    await el.hide().then(() => order.push('hide-promise'));
    await el.show();
    await el.close('done').then(() => order.push('close-promise'));
    expect(order.slice(0, 4)).to.deep.equal(['after-show', 'show-promise', 'after-hide', 'hide-promise']);
    expect(order.at(-2)).to.equal('after-hide');
    expect(order.at(-1)).to.equal('close-promise');
  });

  it('applies the mapped width, backdrop, spacing, and duration properties', async () => {
    const el = (await fixture(html`
      <lr-dialog
        open
        label="Title"
        style="--width: 400px; --backdrop-filter: blur(1px); --spacing: 17px; --header-spacing: 11px; --body-spacing: 12px; --footer-spacing: 13px; --show-duration: 1ms; --hide-duration: 2ms"
      >
        Body
        <button slot="footer">Done</button>
      </lr-dialog>
    `)) as LyraDialog;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(panel.getBoundingClientRect().width).to.be.closeTo(400, 1);
    expect(getComputedStyle(backdrop).backdropFilter).to.equal('blur(1px)');
    expect(getComputedStyle(header).paddingTop).to.equal('11px');
    expect(getComputedStyle(body).paddingTop).to.equal('12px');
    expect(getComputedStyle(footer).paddingTop).to.equal('13px');
    await el.hide();

    // WebKit does not reliably invalidate a shadow descendant's padding shorthand when an
    // inherited custom property is removed at runtime. Verify the shared fallback on a fresh
    // instance so this remains a rendered-style assertion in every supported engine.
    const fallbackEl = (await fixture(html`
      <lr-dialog label="Fallback spacing" style="--spacing: 17px">
        Body
        <button slot="footer">Done</button>
      </lr-dialog>
    `)) as LyraDialog;
    const fallbackHeader = fallbackEl.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const fallbackBody = fallbackEl.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const fallbackFooter = fallbackEl.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(getComputedStyle(fallbackHeader).paddingTop).to.equal('17px');
    expect(getComputedStyle(fallbackBody).paddingTop).to.equal('17px');
    expect(getComputedStyle(fallbackFooter).paddingTop).to.equal('17px');

    const afterShow = oneEvent(el, 'lr-after-show');
    void el.show();
    await el.updateComplete;
    expect(animationDuration(panel, 'dialog.show')).to.equal(1);
    await afterShow;
    void el.hide();
    await el.updateComplete;
    expect(animationDuration(panel, 'dialog.hide')).to.equal(2);
  });

  it('lets lr-initial-focus veto automatic focus movement', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="dialog-focus-outside">Outside</button>
        <lr-dialog label="Title"><button id="dialog-focus-inside">Inside</button></lr-dialog>
      </div>
    `);
    const outside = wrapper.querySelector('#dialog-focus-outside') as HTMLButtonElement;
    outside.focus();
    const el = wrapper.querySelector('lr-dialog') as LyraDialog;
    let cancelable = false;
    let eventCount = 0;
    el.addEventListener('lr-initial-focus', (event) => {
      eventCount++;
      cancelable = event.cancelable;
      event.preventDefault();
    });
    void el.show();
    await el.updateComplete;
    const started = performance.now();
    while (eventCount === 0) {
      if (performance.now() - started > 2000) throw new Error('Timed out waiting for lr-initial-focus');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    expect(cancelable).to.equal(true);
    expect(eventCount).to.equal(1);
    expect((document.activeElement as HTMLElement | null)?.id).to.not.equal('dialog-focus-inside');
  });

  it('defers lr-initial-focus while CSS-hidden and emits it once when rendered', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="display: none">
        <lr-dialog label="Title" without-close-button><button id="hidden-dialog-target">Inside</button></lr-dialog>
      </div>
    `);
    const el = wrapper.querySelector('lr-dialog') as LyraDialog;
    let eventCount = 0;
    el.addEventListener('lr-initial-focus', () => eventCount++);

    void el.show();
    await el.updateComplete;
    expect(eventCount).to.equal(0);

    wrapper.style.display = '';
    const started = performance.now();
    while (eventCount === 0) {
      if (performance.now() - started > 2000) throw new Error('Timed out waiting for lr-initial-focus');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    expect(eventCount).to.equal(1);
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('hidden-dialog-target');
  });

  it('does not repeat lr-initial-focus during a synchronous reconnect', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Title" without-close-button><button id="reconnected-dialog-target">Inside</button></lr-dialog>`,
    )) as LyraDialog;
    let eventCount = 0;
    el.addEventListener('lr-initial-focus', () => eventCount++);
    void el.show();
    await el.updateComplete;
    expect(eventCount).to.equal(1);

    const destination = document.createElement('div');
    document.body.append(destination);
    destination.append(el);
    await Promise.resolve();
    expect(eventCount).to.equal(1);

    await el.hide();
    destination.remove();
  });

  it('emits cancelable request-close sources before user-driven close', async () => {
    const el = (await fixture(html`<lr-dialog open label="Title" light-dismiss>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const sources: string[] = [];
    const hideSourceParts: string[][] = [];
    const vetoOverlay = (event: Event): void => {
      const detail = (event as CustomEvent<{ source: string }>).detail;
      sources.push(detail.source);
      if (detail.source === 'overlay') event.preventDefault();
    };
    el.addEventListener('lr-request-close', vetoOverlay);
    el.addEventListener('lr-hide', (event) => {
      const source = (event as CustomEvent<{ source: Element }>).detail.source;
      hideSourceParts.push((source.getAttribute('part') ?? source.localName).split(/\s+/));
    });

    (el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open).to.equal(true);

    (el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(sources).to.deep.equal(['overlay', 'close-button']);
    expect(hideSourceParts).to.deep.equal([['close-button', 'close-button__base']]);
  });

  it('exposes modal activateExternal/deactivateExternal compatibility', async () => {
    const el = (await fixture(html`<lr-dialog open label="Title">Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    el.modal.activateExternal();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.open).to.equal(true);
    el.modal.deactivateExternal();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('keeps the mapped modal controller field writable', async () => {
    const el = (await fixture(html`<lr-dialog label="Title">Body</lr-dialog>`)) as LyraDialog;
    const replacement = { activateExternal: () => undefined, deactivateExternal: () => undefined };
    el.modal = replacement;
    expect(el.modal).to.equal(replacement);
  });

  it('publishes mapped aliases on the functional part nodes', async () => {
    const el = (await fixture(html`<lr-dialog open label="Title">Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const panelParts = el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('part')!.split(/\s+/);
    const backdropParts = el.shadowRoot!.querySelector('[part~="backdrop"]')!.getAttribute('part')!.split(/\s+/);
    const closeParts = el.shadowRoot!.querySelector('[part~="close-button"]')!.getAttribute('part')!.split(/\s+/);
    expect(el.shadowRoot!.querySelector('[part~="base"]')).to.exist;
    expect(panelParts).to.include.members(['panel', 'dialog']);
    expect(backdropParts).to.include.members(['backdrop', 'overlay']);
    expect(closeParts).to.include.members(['close-button', 'close-button__base']);
  });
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

it('coalesces close calls and lets an opposite show request supersede lr-hide preflight', async () => {
  const el = (await fixture(html`<lr-dialog open label="Title"></lr-dialog>`)) as LyraDialog;
  await el.updateComplete;
  let hides = 0;
  el.addEventListener('lr-hide', () => {
    hides++;
    void el.close('nested');
    void el.show();
  }, { once: true });
  await el.close('outer');
  expect(hides).to.equal(1);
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

describe('focus return to a host-hidden opener', () => {
  const deepActive = (): Element | null => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  };
  const describeActive = (): string => {
    const active = deepActive();
    return active ? `${active.localName}${active.id ? `#${active.id}` : ''}` : 'null';
  };

  /** A host that hides its own opener while the dialog is open and re-shows it from its own render
   *  once it learns of the close -- a frame after `reShowOn`. */
  async function openFromHiddenOpener(reShowOn: 'lr-hide' | 'lr-after-hide'): Promise<{
    dialog: LyraDialog;
    opener: HTMLButtonElement;
    cleanup(): void;
  }> {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.id = 'dialog-opener';
    opener.textContent = 'Open';
    document.body.append(opener);
    const dialog = (await fixture(html`
      <lr-dialog label="Settings" style="--show-duration: 0ms; --hide-duration: 0ms">
        <button id="dialog-inside" type="button">Inside</button>
      </lr-dialog>
    `)) as LyraDialog;
    const onShow = (): void => {
      opener.style.visibility = 'hidden';
    };
    const onClose = (): void => {
      requestAnimationFrame(() => {
        opener.style.visibility = '';
      });
    };
    dialog.addEventListener('lr-show', onShow);
    dialog.addEventListener(reShowOn, onClose);
    opener.focus();
    await dialog.show();
    const inside = dialog.querySelector<HTMLButtonElement>('#dialog-inside')!;
    expect(deepActive() === inside, `initial focus stayed on ${describeActive()}`).to.equal(true);
    expect(opener.style.visibility).to.equal('hidden');
    return {
      dialog,
      opener,
      cleanup: () => {
        dialog.removeEventListener('lr-show', onShow);
        dialog.removeEventListener(reShowOn, onClose);
        opener.remove();
      },
    };
  }

  for (const reShowOn of ['lr-hide', 'lr-after-hide'] as const) {
    it(`returns focus to an opener the host re-shows after ${reShowOn}`, async () => {
      const { dialog, opener, cleanup } = await openFromHiddenOpener(reShowOn);
      try {
        await sendKeys({ press: 'Escape' });
        await dialog.updateComplete;
        expect(dialog.open).to.equal(false);
        await waitUntil(() => deepActive() === opener, `focus stayed on ${describeActive()}`);
      } finally {
        cleanup();
      }
    });
  }

  it('never takes back focus moved elsewhere before the deferred return runs', async () => {
    const { dialog, opener, cleanup } = await openFromHiddenOpener('lr-hide');
    const elsewhere = document.createElement('input');
    elsewhere.setAttribute('aria-label', 'Elsewhere');
    document.body.append(elsewhere);
    try {
      const closed = dialog.hide();
      await dialog.updateComplete;
      elsewhere.focus();
      await closed;
      await waitUntil(() => getComputedStyle(opener).visibility === 'visible', 'the host never re-showed its opener');
      for (let frame = 0; frame < 3; frame++) await nextFrame();
      expect(deepActive() === elsewhere, `focus moved to ${describeActive()}`).to.equal(true);
    } finally {
      elsewhere.remove();
      cleanup();
    }
  });
});

describe('lr-dialog renamed members', () => {
  const mount = async (markup: string): Promise<LyraDialog> => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.innerHTML = markup;
    const el = host.firstElementChild as LyraDialog;
    await el.updateComplete;
    return el;
  };
  const closeButtons = (el: LyraDialog): number =>
    el.shadowRoot!.querySelectorAll('[part~="close-button"]').length;
  const panelName = (el: LyraDialog): string | null =>
    el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('aria-label');

  it('removes the close button with without-close-button and keeps it by default', async () => {
    const bare = await mount('<lr-dialog open label="Title">Body</lr-dialog>');
    expect(bare.withoutCloseButton).to.be.false;
    expect(closeButtons(bare)).to.equal(1);
    expect(bare.hasAttribute('without-close-button')).to.be.false;
    await bare.close('api');
    const without = await mount('<lr-dialog open label="Title" without-close-button>Body</lr-dialog>');
    expect(closeButtons(without)).to.equal(0);
    expect('closable' in without).to.equal(false);
    await expect(without).to.be.accessible();
    await without.close('api');
  });

  it('names the panel through host aria-label while ignoring accessible-label', async () => {
    const canonical = await mount('<lr-dialog open aria-label="Announced">Body</lr-dialog>');
    expect(panelName(canonical)).to.equal('Announced');
    await expect(canonical).to.be.accessible();
    canonical.close('api');
    let aliased!: LyraDialog;
    aliased = await mount('<lr-dialog open accessible-label="Announced">Body</lr-dialog>');
    await mount('<lr-dialog accessible-label="Other">Body</lr-dialog>');
    expect(panelName(aliased)).to.equal(null);
    aliased.close('api');
  });

  it('lets the host aria-label win over the retired accessible-label', async () => {
    const el = await mount('<lr-dialog open accessible-label="Alias" aria-label="Host">Body</lr-dialog>');
    expect(panelName(el)).to.equal('Host');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(panelName(el)).to.equal(null);
    el.close('api');
  });

  it('forwards the close control under close-button-control without its removed close-button__control alias', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-dialog.canonical::part(close-button-control) { background-color: rgb(1, 2, 3); }
          lr-dialog.alias::part(close-button__control) { background-color: rgb(4, 5, 6); }
        </style>
        <lr-dialog class="canonical" open label="Canonical">Body</lr-dialog>
        <lr-dialog class="alias" label="Alias">Body</lr-dialog>
      </div>
    `);
    const [canonical, alias] = Array.from(wrapper.querySelectorAll('lr-dialog')) as LyraDialog[];
    await Promise.all([canonical!.updateComplete, alias!.updateComplete]);
    const control = (el: LyraDialog): HTMLElement =>
      el.shadowRoot!.querySelector('[part~="close-button"]')!.shadowRoot!.querySelector<HTMLElement>(
        '[part~="button"]',
      )!;
    expect(getComputedStyle(control(canonical!)).backgroundColor).to.equal('rgb(1, 2, 3)');
    await canonical!.close('api');
    alias!.open = true;
    await alias!.updateComplete;
    expect(getComputedStyle(control(alias!)).backgroundColor).to.not.equal('rgb(4, 5, 6)');
    await alias!.close('api');
  });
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

describe('--backdrop-color alias and with-label', () => {
  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    it(`${tag}: --backdrop-color paints the scrim and --lr-dialog-overlay-color wins`, async () => {
      const el = (await fixture(
        tag === 'lr-dialog'
          ? html`<lr-dialog label="T" open style="--backdrop-color: rgb(1, 2, 3)">b</lr-dialog>`
          : html`<lr-drawer label="T" open style="--backdrop-color: rgb(1, 2, 3)">b</lr-drawer>`,
      )) as LyraDialog;
      await el.updateComplete;
      const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
      expect(getComputedStyle(backdrop).backgroundColor).to.equal('rgb(1, 2, 3)');
      el.style.setProperty('--lr-dialog-overlay-color', 'rgb(4, 5, 6)');
      expect(getComputedStyle(backdrop).backgroundColor).to.equal('rgb(4, 5, 6)');
    });
  }

  it('with-label is a server hint only: no label content means no empty heading in the browser', async () => {
    const el = (await fixture(html`<lr-dialog with-label open>body</lr-dialog>`)) as LyraDialog;
    expect(el.withLabel).to.be.true;
    expect(el.shadowRoot!.querySelector('[part~="heading"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part~="panel"]')!.hasAttribute('aria-labelledby')).to.equal(false);
    const slotted = (await fixture(html`<lr-dialog with-label open><span slot="label">Title</span>body</lr-dialog>`)) as LyraDialog;
    expect(slotted.shadowRoot!.querySelector('[part~="heading"]')).to.exist;
    const plain = (await fixture(html`<lr-dialog open aria-label="Named">body</lr-dialog>`)) as LyraDialog;
    expect(plain.withLabel).to.be.false;
    expect(plain.shadowRoot!.querySelector('[part~="heading"]') === null).to.equal(true);
  });
});

describe('close-button__button part alias', () => {
  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    it(`${tag}: ::part(close-button__button) styles the close control`, async () => {
      const wrapper = await fixture(
        tag === 'lr-dialog'
          ? html`<div><style>lr-dialog::part(close-button__button) { background-color: rgb(7, 8, 9); }</style><lr-dialog open label="A">Body</lr-dialog></div>`
          : html`<div><style>lr-drawer::part(close-button__button) { background-color: rgb(7, 8, 9); }</style><lr-drawer open label="A">Body</lr-drawer></div>`,
      );
      const el = wrapper.querySelector(tag) as LyraDialog;
      await el.updateComplete;
      const control = el.shadowRoot!.querySelector('[part~="close-button"]')!.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
      expect(getComputedStyle(control).backgroundColor).to.equal('rgb(7, 8, 9)');
    });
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
  el.addEventListener('lr-hide', event => event.preventDefault(), { once: true });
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
