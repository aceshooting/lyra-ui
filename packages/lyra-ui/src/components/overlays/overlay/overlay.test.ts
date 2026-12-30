import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import type { LyraDropdown } from './dropdown.class.js';
import type { LyraMenu } from '../../layout/menu/menu.class.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { waitForOverlayPosition, composedPopoverTriggerTag } from '../../../../test/overlay-fixtures.js';

if (!customElements.get(composedPopoverTriggerTag)) {
  customElements.define(
    composedPopoverTriggerTag,
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<button type="button">Open</button>';
      }
    },
  );
}

it('coalesces same-target tooltip lifecycle reentry', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip data-lr-theme-scope manual style="--lr-transition-fast: 0ms">
      <button slot="trigger">Help</button>
      Helpful description
    </lr-tooltip>
  `);
  let count = 0;
  let nested: Promise<void> | undefined;
  el.addEventListener('lr-show', () => {
    count += 1;
    if (count === 1) nested = el.show();
  });

  const showing = el.show();
  expect(nested).to.equal(showing);
  await showing;
  expect(count).to.equal(1);
  expect(el.open).to.equal(true);
});

it('opens a popover from its slotted trigger and wires dialog semantics', async () => {
  const el = await fixture(html`
    <lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>
  `);
  const trigger = el.querySelector('button') as HTMLButtonElement;
  trigger.click();
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect((el as HTMLElement).hasAttribute('open')).to.be.true;
  expect(trigger.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(trigger.getAttribute('aria-expanded')).to.equal('true');
  expect(popup.getAttribute('role')).to.equal('dialog');
  // A half-faded popup fails the contrast rule.
  await waitUntil(() => getComputedStyle(popup).opacity === '1', 'faded in');
  await expect(el).to.be.accessible();
});

it('uses menu semantics for dropdowns', async () => {
  const el = await fixture(html`<lr-dropdown><button slot="trigger">Actions</button><button role="menuitem">Item</button></lr-dropdown>`);
  const trigger = el.querySelector('button') as HTMLButtonElement;
  expect(trigger.getAttribute('aria-haspopup')).to.equal('menu');
  trigger.click();
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]')!;
  const menu = el.shadowRoot!.querySelector('lr-menu')!;
  await menu.updateComplete;
  expect(popup.getAttribute('role')).to.equal(null);
  expect(menu.shadowRoot!.querySelector('[role="menu"]')?.getAttribute('role')).to.equal('menu');
});

it('targets the public popover host from a native trigger aria-controls relationship', async () => {
  const el = await fixture(html`
    <lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>
  `);
  const trigger = el.querySelector('button') as HTMLButtonElement;
  const controls = trigger.getAttribute('aria-controls');

  expect(el.id).to.not.equal('');
  expect(controls).to.equal(el.id);
  expect(((el.getRootNode() as Document | ShadowRoot).getElementById(controls!)) === (el)).to.equal(true);
});

it("resolves a popover host onto lr-button's focused internal control", async () => {
  const el = await fixture(html`
    <lr-popover><lr-button slot="trigger">Open</lr-button><p>Details</p></lr-popover>
  `);
  const trigger = el.querySelector('lr-button')!;
  await trigger.updateComplete;
  const focusedControl = trigger.shadowRoot!.querySelector('[part~="base"]') as HTMLButtonElement & {
    ariaControlsElements?: Element[];
  };

  expect(trigger.hasAttribute('aria-controls')).to.equal(false);
  if (Reflect.has(focusedControl, 'ariaControlsElements')) {
    expect(focusedControl.ariaControlsElements?.length).to.equal(1);
    expect((focusedControl.ariaControlsElements?.[0]) === (el)).to.equal(true);
    expect(focusedControl.getAttribute('aria-controls')).to.equal('');
  } else {
    expect(focusedControl.getAttribute('aria-controls')).to.equal(el.id);
  }
});

it("resolves a dropdown host onto lr-icon-button's focused internal control", async () => {
  const el = await fixture(html`
    <lr-dropdown>
      <lr-icon-button slot="trigger" icon="more" aria-label="Actions"></lr-icon-button>
      <button role="menuitem">Item</button>
    </lr-dropdown>
  `);
  const trigger = el.querySelector('lr-icon-button')!;
  await trigger.updateComplete;
  const focusedControl = trigger.shadowRoot!.querySelector('button') as HTMLButtonElement & {
    ariaControlsElements?: Element[];
  };

  expect(trigger.hasAttribute('aria-controls')).to.equal(false);
  if (Reflect.has(focusedControl, 'ariaControlsElements')) {
    expect(focusedControl.ariaControlsElements?.length).to.equal(1);
    expect((focusedControl.ariaControlsElements?.[0]) === (el)).to.equal(true);
    expect(focusedControl.getAttribute('aria-controls')).to.equal('');
  } else {
    expect(focusedControl.getAttribute('aria-controls')).to.equal(el.id);
  }
});

it('owns ARIA and restores focus on the real control inside a consumer popover trigger', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover style="--show-duration:0ms;--hide-duration:0ms">
      <test-composed-popover-trigger slot="trigger"></test-composed-popover-trigger>
      <button>Inside</button>
    </lr-popover>
  `);
  const wrapper = el.querySelector(composedPopoverTriggerTag) as HTMLElement;
  const focusedControl = wrapper.shadowRoot!.querySelector('button')!;
  await el.updateComplete;

  expect(wrapper.hasAttribute('aria-haspopup')).to.equal(false);
  expect(focusedControl.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(focusedControl.getAttribute('aria-expanded')).to.equal('false');
  if (Reflect.has(focusedControl, 'ariaControlsElements')) {
    expect(focusedControl.ariaControlsElements?.length).to.equal(1);
    expect(focusedControl.ariaControlsElements?.[0] === el).to.equal(true);
  }

  await el.show();
  (el.querySelector('button') as HTMLButtonElement).focus();
  await el.hide();
  expect(wrapper.shadowRoot!.activeElement === focusedControl).to.equal(true);
});

// lr-dropdown is its own registered custom element. Its positioning shell is neutral while the
// contained menu owns role/name, so it needs an axe assertion against that exact composition.
// Every other `to.be.accessible()` call here targets <lr-popover> or <lr-tooltip> and cannot catch
// an aria-haspopup/semantic-owner regression introduced by the dropdown subclass.
it('is accessible, both closed and with its menu open', async () => {
  const el = await fixture(html`<lr-dropdown><button slot="trigger">Actions</button><button role="menuitem">Item</button></lr-dropdown>`);
  await expect(el).to.be.accessible();

  const trigger = el.querySelector('button') as HTMLButtonElement;
  trigger.click();
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  await expect(el).to.be.accessible();
});

it('does not let a closed popup/dropdown occupy a layout box in its host', async () => {
  const el = await fixture(
    html`<lr-dropdown><button slot="trigger">Actions</button><div style="width:400px;height:400px;">Item</div></lr-dropdown>`,
  );
  // Regression: [part~='popup'] must be position:fixed even while closed -- if it were
  // position:static (the default), its content-sized box would inflate the host's own
  // inline-block box, spilling an invisible-but-hit-testable area over unrelated page content.
  const hostRect = (el as HTMLElement).getBoundingClientRect();
  expect(hostRect.width).to.be.lessThan(200);
  expect(hostRect.height).to.be.lessThan(200);
});

it('shows a tooltip after focus and describes the trigger', async () => {
  const el = await fixture(html`<lr-tooltip show-delay="0">Helpful text<button slot="trigger">Help</button></lr-tooltip>`);
  const trigger = el.querySelector('button') as HTMLButtonElement & {
    ariaDescribedByElements?: Element[];
  };
  await focusByKeyboard(trigger);
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  expect(el.hasAttribute('open')).to.be.true;
  const description = el.querySelector('[data-lyra-tooltip-description]')!;
  expect(description.textContent).to.equal('Helpful text');
  if (Reflect.has(trigger, 'ariaDescribedByElements')) {
    expect(trigger.ariaDescribedByElements?.length).to.equal(1);
    expect((trigger.ariaDescribedByElements?.[0]) === (description)).to.equal(true);
    expect(trigger.getAttribute('aria-describedby')).to.equal(description.id);
  } else {
    expect(trigger.hasAttribute('aria-describedby')).to.be.true;
  }
  // Contrast holds for the settled surface, not part-way through its fade-in.
  el.shadowRoot!.querySelector('[part~="popup"]')!.getAnimations().forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it("resolves a tooltip popup onto lr-button's focused internal control", async () => {
  const el = await fixture(html`
    <lr-tooltip show-delay="0">
      Helpful text
      <lr-button slot="trigger">Help</lr-button>
    </lr-tooltip>
  `);
  const trigger = el.querySelector('lr-button')!;
  trigger.focus();
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  await trigger.updateComplete;
  const focusedControl = trigger.shadowRoot!.querySelector('[part~="base"]') as HTMLButtonElement & {
    ariaDescribedByElements?: Element[];
  };
  const description = el.querySelector('[data-lyra-tooltip-description]')!;

  if (Reflect.has(focusedControl, 'ariaDescribedByElements')) {
    expect(focusedControl.ariaDescribedByElements?.length).to.equal(1);
    expect((focusedControl.ariaDescribedByElements?.[0]) === (description)).to.equal(true);
    expect(focusedControl.getAttribute('aria-describedby')).to.equal('');
  } else {
    expect(focusedControl.hasAttribute('aria-describedby')).to.be.true;
  }
});

it("resolves a tooltip popup onto lr-icon-button's focused internal control", async () => {
  const el = await fixture(html`
    <lr-tooltip show-delay="0">
      Helpful text
      <lr-icon-button slot="trigger" icon="help" aria-label="Help"></lr-icon-button>
    </lr-tooltip>
  `);
  const trigger = el.querySelector('lr-icon-button')!;
  trigger.focus();
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  await trigger.updateComplete;
  const focusedControl = trigger.shadowRoot!.querySelector('button') as HTMLButtonElement & {
    ariaDescribedByElements?: Element[];
  };
  const description = el.querySelector('[data-lyra-tooltip-description]')!;

  if (Reflect.has(focusedControl, 'ariaDescribedByElements')) {
    expect(focusedControl.ariaDescribedByElements?.length).to.equal(1);
    expect((focusedControl.ariaDescribedByElements?.[0]) === (description)).to.equal(true);
    expect(focusedControl.getAttribute('aria-describedby')).to.equal('');
  } else {
    expect(focusedControl.hasAttribute('aria-describedby')).to.be.true;
  }
});

it('keeps the tooltip description proxy synchronized without including trigger text', async () => {
  const el = await fixture(html`
    <lr-tooltip show-delay="0">
      <span>Initial help</span>
      <button slot="trigger">Do not describe this trigger label</button>
    </lr-tooltip>
  `);
  const description = el.querySelector('[data-lyra-tooltip-description]')!;
  // A closed tooltip reads its content when the description matters: here, as it opens.
  const content = el.querySelector('span:not([data-lyra-tooltip-description])')!;
  content.textContent = 'Updated help';
  (el as unknown as { open: boolean }).open = true;
  await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  expect(description.textContent).to.equal('Updated help');
  content.textContent = 'Updated again';
  await waitUntil(() => description.textContent === 'Updated again');
});

it('promotes actionable tooltip content to a focus-persistent dialog surface', async () => {
  const outside = document.createElement('button');
  outside.textContent = 'Outside';
  document.body.appendChild(outside);
  try {
    const el = (await fixture(html`
      <lr-tooltip show-delay="0" .strings=${{ popover: 'Helpful actions' }}>
        <button slot="trigger">Help</button>
        <button>Learn more</button>
      </lr-tooltip>
    `)) as LyraTooltip;
    const trigger = el.querySelector('[slot="trigger"]') as HTMLButtonElement;
    const action = el.querySelector('button:not([slot])') as HTMLButtonElement;
    const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(popup.getAttribute('role')).to.equal('dialog');
    expect(popup.getAttribute('aria-label')).to.equal('Helpful actions');
    action.focus();
    await el.updateComplete;
    expect(el.open, 'moving focus into actionable content must keep it available').to.be.true;
    outside.focus();
    await el.updateComplete;
    expect(el.open).to.be.false;
    await expect(el).to.be.accessible();
  } finally {
    outside.remove();
  }
});

it('positions a tooltip that is open on first render against its slotted trigger', async () => {
  const el = (await fixture(html`
    <div style="margin-inline-start: 300px; margin-block-start: 100px">
      <lr-tooltip open manual>Helpful text<button slot="trigger">Help</button></lr-tooltip>
    </div>
  `)).querySelector('lr-tooltip') as LyraTooltip;
  const trigger = el.querySelector('button') as HTMLButtonElement;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  await waitForOverlayPosition(el, () => {
    const triggerRect = trigger.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    return Math.abs(popupRect.x + popupRect.width / 2 - (triggerRect.x + triggerRect.width / 2)) < 2
      && popupRect.bottom <= triggerRect.top;
  });
  const triggerRect = trigger.getBoundingClientRect();
  const popupRect = popup.getBoundingClientRect();

  expect(Math.abs(popupRect.x + popupRect.width / 2 - (triggerRect.x + triggerRect.width / 2))).to.be.lessThan(2);
  expect(popupRect.bottom).to.be.at.most(triggerRect.top);
});

it('names the dropdown menu engine "Menu" while leaving the positioning popup neutral', async () => {
  const el = await fixture(html`<lr-dropdown><button slot="trigger">Actions</button><button role="menuitem">Item</button></lr-dropdown>`);
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  const menu = el.shadowRoot!.querySelector('lr-menu')!;
  expect(popup.getAttribute('role')).to.equal(null);
  expect(popup.getAttribute('aria-label')).to.equal(null);
  expect(menu.shadowRoot!.querySelector('[role="menu"]')?.getAttribute('aria-label')).to.equal('Menu');
});

it('keeps a plain popover (popupRole=dialog) named "Popover"', async () => {
  const el = await fixture(html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`);
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect(popup.getAttribute('aria-label')).to.equal('Popover');
});

it('honors a .strings override for the popover key, provably reaching the rendered popup', async () => {
  const el = await fixture(
    html`<lr-popover .strings=${{ popover: 'Détails supplémentaires' }}
      ><button slot="trigger">Open</button>
      <p>Details</p></lr-popover
    >`,
  );
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect(popup.getAttribute('aria-label')).to.equal('Détails supplémentaires');
});

it('preserves an explicitly empty host aria-label on the semantic popup before live property and localized fallbacks', async () => {
  const el = (await fixture(html`
    <lr-popover aria-label=""><button slot="trigger">Open</button><p>Details</p></lr-popover>
  `)) as LyraPopover;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;

  expect(popup.getAttribute('role')).to.equal('dialog');
  expect(popup.getAttribute('aria-label')).to.equal('');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(popup.getAttribute('aria-label')).to.equal('Popover');

  el.accessibleLabel = 'Property name';
  await el.updateComplete;
  expect(popup.getAttribute('aria-label')).to.equal('Property name');

  el.accessibleLabel = '';
  el.strings = { popover: 'Localized fallback' };
  await el.updateComplete;
  expect(popup.getAttribute('aria-label')).to.equal('Localized fallback');
});

it('preserves an explicitly empty host aria-label on the contained menu owner', async () => {
  const el = (await fixture(html`
    <lr-dropdown aria-label=""><button slot="trigger">Actions</button><button role="menuitem">Item</button></lr-dropdown>
  `)) as LyraDropdown;
  const menu = el.shadowRoot!.querySelector('lr-menu') as LyraMenu;
  await menu.updateComplete;
  const menuRole = menu.shadowRoot!.querySelector('[role="menu"]')!;

  expect(menuRole.getAttribute('aria-label')).to.equal('');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  await menu.updateComplete;
  expect(menuRole.getAttribute('aria-label')).to.equal('Menu');
});

it('honors a .strings override for the menuLabel key, provably reaching the contained owner', async () => {
  const el = (await fixture(
    html`<lr-dropdown .strings=${{ menuLabel: 'Actions' }}
      ><button slot="trigger">Open</button>
      <button role="menuitem">Item</button></lr-dropdown
    >`,
  )) as LyraDropdown;
  const menu = el.shadowRoot!.querySelector('lr-menu') as LyraMenu;
  await menu.updateComplete;
  expect(menu.shadowRoot!.querySelector('[role="menu"]')?.getAttribute('aria-label')).to.equal('Actions');
});

it('dismisses an open tooltip on Escape while the trigger keeps focus', async () => {
  const el = (await fixture(
    html`<lr-tooltip show-delay="0">Helpful text<button slot="trigger">Help</button></lr-tooltip>`,
  )) as LyraTooltip;
  const trigger = el.querySelector('button') as HTMLButtonElement;
  await focusByKeyboard(trigger);
  await el.updateComplete;
  expect(el.open).to.be.true;

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect((document.activeElement) === (trigger), 'Escape must not move focus off the trigger').to.equal(true);
});

it('does not re-emit lr-show/lr-hide when only placement or distance changes on an already-open popover', async () => {
  const el = (await fixture(
    html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
  )) as LyraPopover;
  await el.updateComplete;
  let showCount = 0;
  let hideCount = 0;
  el.addEventListener('lr-show', () => showCount++);
  el.addEventListener('lr-hide', () => hideCount++);

  el.distance = 12;
  await el.updateComplete;
  el.placement = 'top-start';
  await el.updateComplete;

  expect(showCount, 'a placement/distance-only change must not re-emit lr-show').to.equal(0);
  expect(hideCount).to.equal(0);

  el.open = false;
  await el.updateComplete;
  expect(hideCount, 'a real close must still emit lr-hide').to.equal(1);
});

it('still emits lr-show/lr-hide on a real open/close transition', async () => {
  const el = (await fixture(
    html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
  )) as LyraPopover;
  const opened = oneEvent(el, 'lr-show');
  el.open = true;
  await opened;

  const closed = oneEvent(el, 'lr-hide');
  el.open = false;
  await closed;
});

it('restores the light-dismiss listener after a synchronous reconnect while open', async () => {
  const el = (await fixture(
    html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
  )) as LyraPopover;
  await el.updateComplete;
  expect(el.open).to.be.true;

  const otherContainer = document.createElement('div');
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // disconnect + reconnect synchronously, same instance
  await el.updateComplete;

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open, 'the document pointerdown light-dismiss listener must survive a reconnect').to.be.false;

  otherContainer.remove();
});

it('unbinds hover/focus listeners and stale aria-describedby from a trigger swapped out of the slot', async () => {
  const el = (await fixture(html`<lr-tooltip show-delay="0">Info<button slot="trigger">A</button></lr-tooltip>`)) as LyraTooltip;
  const oldTrigger = el.querySelector('button') as HTMLButtonElement;
  await focusByKeyboard(oldTrigger);
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(oldTrigger.hasAttribute('aria-describedby')).to.be.true;
  el.open = false;
  await el.updateComplete;

  const newTrigger = document.createElement('button');
  newTrigger.slot = 'trigger';
  newTrigger.textContent = 'B';
  oldTrigger.replaceWith(newTrigger);
  await el.updateComplete;

  expect(oldTrigger.hasAttribute('aria-describedby'), 'the outgoing trigger must lose its stale aria-describedby').to.be
    .false;

  oldTrigger.dispatchEvent(new MouseEvent('mouseenter'));
  await el.updateComplete;
  expect(el.open, 'a detached, no-longer-slotted trigger must not still drive this tooltip').to.be.false;

  await focusByKeyboard(newTrigger);
  await el.updateComplete;
  expect(el.open, 'the newly slotted trigger must drive the tooltip').to.be.true;
});

it('preserves author trigger ARIA while a tooltip describes it and restores it on replacement', async () => {
  const el = (await fixture(html`
    <lr-tooltip show-delay="0">Info<button slot="trigger" aria-describedby="author-help">A</button></lr-tooltip>
  `)) as LyraTooltip;
  const oldTrigger = el.querySelector('button') as HTMLButtonElement;
  oldTrigger.focus();
  await el.updateComplete;
  expect(oldTrigger.getAttribute('aria-describedby')?.split(/\s+/)).to.include('author-help');
  expect(oldTrigger.getAttribute('aria-describedby')?.split(/\s+/).length).to.equal(2);

  oldTrigger.setAttribute('aria-describedby', 'late-help');
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect(oldTrigger.getAttribute('aria-describedby')?.split(/\s+/)).to.include('late-help');
  expect(oldTrigger.getAttribute('aria-describedby')?.split(/\s+/).length).to.equal(2);

  const replacement = document.createElement('button');
  replacement.slot = 'trigger';
  replacement.textContent = 'B';
  oldTrigger.replaceWith(replacement);
  await waitUntil(() => oldTrigger.getAttribute('aria-describedby') === 'late-help');
  expect(oldTrigger.getAttribute('aria-describedby')).to.equal('late-help');
});

it('restores author popover trigger ARIA when its trigger is replaced', async () => {
  const el = (await fixture(html`
    <lr-popover>
      <button slot="trigger" aria-haspopup="listbox" aria-controls="author-list" aria-expanded="mixed">A</button>
      <p>Content</p>
    </lr-popover>
  `)) as LyraPopover;
  const oldTrigger = el.querySelector('button') as HTMLButtonElement;
  oldTrigger.setAttribute('aria-controls', 'late-list');
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect(oldTrigger.getAttribute('aria-controls')?.split(/\s+/)).to.include('late-list');
  expect(oldTrigger.getAttribute('aria-controls')?.split(/\s+/).length).to.equal(2);

  const replacement = document.createElement('button');
  replacement.slot = 'trigger';
  replacement.textContent = 'B';
  oldTrigger.replaceWith(replacement);
  await waitUntil(() => oldTrigger.getAttribute('aria-controls') === 'late-list');

  expect(oldTrigger.getAttribute('aria-haspopup')).to.equal('listbox');
  expect(oldTrigger.getAttribute('aria-controls')).to.equal('late-list');
  expect(oldTrigger.getAttribute('aria-expanded')).to.equal('mixed');
});

it('cancels a delayed tooltip open when manual mode, explicit close, or trigger ownership changes', async () => {
  const el = (await fixture(html`
    <lr-tooltip show-delay="40">Info<button slot="trigger">A</button></lr-tooltip>
  `)) as LyraTooltip;
  const trigger = el.querySelector('button') as HTMLButtonElement;

  trigger.dispatchEvent(new MouseEvent('mouseenter'));
  el.manual = true;
  await el.updateComplete;
  // wait-reason: asserting a delayed (40ms) show never fires after manual mode
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(el.open).to.be.false;

  el.manual = false;
  trigger.dispatchEvent(new MouseEvent('mouseenter'));
  el.open = false;
  // wait-reason: asserting a delayed (40ms) show never fires after explicit close
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(el.open).to.be.false;

  trigger.dispatchEvent(new MouseEvent('mouseenter'));
  const replacement = document.createElement('button');
  replacement.slot = 'trigger';
  replacement.textContent = 'B';
  trigger.replaceWith(replacement);
  // wait-reason: asserting a delayed (40ms) show never fires after the trigger is replaced
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(el.open).to.be.false;
});

it('reschedules a pending tooltip immediately when its delay changes to zero', async () => {
  const el = (await fixture(html`
    <lr-tooltip show-delay="1000">Info<button slot="trigger">Help</button></lr-tooltip>
  `)) as LyraTooltip;
  const trigger = el.querySelector('button') as HTMLButtonElement;
  trigger.dispatchEvent(new MouseEvent('mouseenter'));
  expect(el.open).to.be.false;

  el.showDelay = 0;
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it('keeps interactive tooltip content open across pointer transitions and closes on true exit', async () => {
  const outside = document.createElement('button');
  document.body.appendChild(outside);
  try {
    const el = (await fixture(html`
      <lr-tooltip show-delay="0">
        <button slot="trigger">Help</button>
        <button id="action">Action</button>
      </lr-tooltip>
    `)) as LyraTooltip;
    const trigger = el.querySelector('[slot="trigger"]') as HTMLButtonElement;
    const action = el.querySelector('#action') as HTMLButtonElement;
    const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    await el.updateComplete;

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.be.true;

    trigger.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: action }));
    popup.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.be.true;

    popup.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: trigger }));
    await el.updateComplete;
    expect(el.open).to.be.true;

    popup.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: outside }));
    await el.updateComplete;
    expect(el.open).to.be.false;

    el.manual = true;
    popup.dispatchEvent(new MouseEvent('mouseenter'));
    expect(el.open).to.be.false;
  } finally {
    outside.remove();
  }
});

it('restores slotted-trigger and virtual-anchor tooltip ownership after reconnect', async () => {
  const slotted = (await fixture(html`
    <lr-tooltip open manual>Info<button slot="trigger">Help</button></lr-tooltip>
  `)) as LyraTooltip;
  const trigger = slotted.querySelector('button') as HTMLButtonElement;
  const slottedParent = slotted.parentElement!;
  slotted.remove();
  slottedParent.appendChild(slotted);
  await slotted.updateComplete;
  expect(trigger.getAttribute('aria-describedby')).to.not.equal(null);
  expect(slotted.open).to.be.true;

  const virtual = (await fixture(html`<lr-tooltip>Virtual info</lr-tooltip>`)) as LyraTooltip;
  virtual.showAt({ x: 20, y: 20 });
  await virtual.updateComplete;
  const virtualParent = virtual.parentElement!;
  virtual.remove();
  virtualParent.appendChild(virtual);
  await virtual.updateComplete;
  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  );
  await virtual.updateComplete;
  expect(virtual.open).to.be.false;
});

it('activates Escape ownership when showAt converts an already-open trigger overlay to a virtual anchor', async () => {
  const popover = (await fixture(
    html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
  )) as LyraPopover;
  await popover.updateComplete;
  popover.showAt({ x: 30, y: 30 });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await popover.updateComplete;
  expect(popover.open).to.be.false;

  const tooltip = (await fixture(
    html`<lr-tooltip open manual><button slot="trigger">Help</button>Info</lr-tooltip>`,
  )) as LyraTooltip;
  await tooltip.updateComplete;
  tooltip.showAt({ x: 30, y: 30 });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await tooltip.updateComplete;
  expect(tooltip.open).to.be.false;
});

it('contains long tooltip content within a 320px allocation', async () => {
  const wrapper = (await fixture(html`
    <div style="inline-size:320px">
      <lr-tooltip open manual>${'unbroken'.repeat(150)}<button slot="trigger">Help</button></lr-tooltip>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-tooltip') as LyraTooltip;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  await waitForOverlayPosition(el, () => popup.getBoundingClientRect().width > 0);
  expect(popup.getBoundingClientRect().width).to.be.at.most(320);
  expect(popup.scrollWidth).to.be.at.most(popup.clientWidth);
});

it('lets a consumer retheme the popover popup width via --lr-overlay-max-inline-size', async () => {
  const el = (await fixture(
    html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
  )) as LyraPopover;
  await el.updateComplete;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  expect(getComputedStyle(popup).maxInlineSize).to.include(`${20 * remPx}px`);

  el.style.setProperty('--lr-overlay-max-inline-size', '5rem');
  await el.updateComplete;
  expect(getComputedStyle(popup).maxInlineSize).to.include(`${5 * remPx}px`);
});

it('does not poison popover/tooltip positioning with NaN when distance is invalid', async () => {
  const popover = (await fixture(
    html`<lr-popover open distance="not-a-number"><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
  )) as LyraPopover;
  const popoverPopup = popover.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  await waitForOverlayPosition(popover);
  expect(popoverPopup.style.left).to.not.be.empty;
  expect(popoverPopup.style.top).to.not.be.empty;
  expect(popoverPopup.style.left).to.not.include('NaN');
  expect(popoverPopup.style.top).to.not.include('NaN');

  const tooltip = (await fixture(
    html`<lr-tooltip show-delay="0" distance="not-a-number">Info<button slot="trigger">Help</button></lr-tooltip>`,
  )) as LyraTooltip;
  const trigger = tooltip.querySelector('button') as HTMLButtonElement;
  await focusByKeyboard(trigger);
  const tooltipPopup = tooltip.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  await waitForOverlayPosition(tooltip);
  expect(tooltipPopup.style.left).to.not.be.empty;
  expect(tooltipPopup.style.top).to.not.be.empty;
  expect(tooltipPopup.style.left).to.not.include('NaN');
  expect(tooltipPopup.style.top).to.not.include('NaN');
});

it('falls back to the default 150ms delay when delay is NaN, instead of opening instantly', async () => {
  const el = (await fixture(html`<lr-tooltip>Info<button slot="trigger">Help</button></lr-tooltip>`)) as LyraTooltip;
  el.showDelay = NaN;
  await el.updateComplete;
  const trigger = el.querySelector('button') as HTMLButtonElement;
  trigger.dispatchEvent(new MouseEvent('mouseenter'));
  expect(el.open, 'must not open synchronously on an invalid delay').to.be.false;
  await waitUntil(() => el.open, 'must still open, via the normalized default delay', { timeout: 2000 });
  expect(el.open, 'must still open, via the normalized default delay').to.be.true;
});

it('lets a consumer retheme the tooltip via --lr-tooltip-max-inline-size/-background/-color', async () => {
  const el = (await fixture(html`<lr-tooltip show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`)) as LyraTooltip;
  await el.updateComplete;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  expect(getComputedStyle(popup).maxInlineSize).to.equal(`${20 * remPx}px`);

  el.style.setProperty('--lr-tooltip-max-inline-size', '10rem');
  el.style.setProperty('--lr-tooltip-bg', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-tooltip-color', 'rgb(4, 5, 6)');
  await el.updateComplete;

  expect(getComputedStyle(popup).maxInlineSize).to.equal(`${10 * remPx}px`);
  expect(getComputedStyle(popup).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(popup).color).to.equal('rgb(4, 5, 6)');
});

for (const tag of ['lr-popover', 'lr-tooltip'] as const) {
  describe(`${tag} retired arrow alias`, () => {
    const body = tag === 'lr-popover'
      ? '<button slot="trigger">Open</button><p>Details</p>'
      : '<button slot="trigger">Help</button>Explanation';
    const mount = async (attributes: string): Promise<LyraPopover | LyraTooltip> => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      host.innerHTML = `<${tag} open ${attributes}>${body}</${tag}>`;
      const el = host.firstElementChild as LyraPopover | LyraTooltip;
      await el.updateComplete;
      return el;
    };
    const arrows = (el: Element): number => el.shadowRoot!.querySelectorAll('[part~="arrow"]').length;

    it('renders the arrow by default and drops it for without-arrow', async () => {
      const bare = await mount('');
      expect(arrows(bare)).to.equal(1);
      expect(bare.withoutArrow).to.be.false;
      expect(bare.hasAttribute('arrow')).to.be.false;
      const without = await mount('without-arrow');
      expect(arrows(without)).to.equal(0);
      expect('arrow' in without).to.equal(false);
    });

  });
}

for (const guard of ['aria-disabled', 'inert action', 'inert ancestor'] as const) {
  it(`keeps a declarative close action inactive while guarded by ${guard} and enables it again`, async () => {
    const el = await fixture<LyraPopover>(html`<lr-popover style="--show-duration:0ms;--hide-duration:0ms">
      <button slot="trigger">Open details</button><div id="actions"><button data-popover="close">Close details</button></div>
    </lr-popover>`);
    const action = el.querySelector<HTMLButtonElement>('[data-popover="close"]')!;
    const owner = guard === 'inert ancestor' ? action.parentElement! : action;
    const attribute = guard === 'aria-disabled' ? 'aria-disabled' : 'inert';
    owner.setAttribute(attribute, guard === 'aria-disabled' ? ' TRUE ' : '');
    await el.show(); let hides = 0;
    el.addEventListener('lr-hide', () => hides++);
    action.click(); await el.updateComplete;
    expect(el.open).to.equal(true); expect(hides).to.equal(0);
    owner.removeAttribute(attribute);
    action.click(); await waitUntil(() => !el.open, 'enabled close action closes the popover');
    expect(hides).to.equal(1);
  });
}

it('honors an application-cancelled close activation and accepts the next uncancelled one', async () => {
  const el = await fixture<LyraPopover>(html`<lr-popover style="--show-duration:0ms;--hide-duration:0ms">
    <button slot="trigger">Open details</button><button data-popover="close">Close details</button>
  </lr-popover>`);
  const action = el.querySelector<HTMLButtonElement>('[data-popover="close"]')!;
  await el.show(); let hides = 0;
  el.addEventListener('lr-hide', () => hides++);
  action.addEventListener('click', event => event.preventDefault(), { once: true });
  action.click(); await el.updateComplete;
  expect(el.open).to.equal(true); expect(hides).to.equal(0);
  action.click(); await waitUntil(() => !el.open, 'uncancelled close succeeds');
  expect(hides).to.equal(1);
});

it('contains a nested declarative close activation even when its own hide is vetoed', async () => {
  const outer = await fixture<LyraPopover>(html`<lr-popover style="--show-duration:0ms;--hide-duration:0ms">
    <button slot="trigger">Outer details</button>
    <lr-popover style="--show-duration:0ms;--hide-duration:0ms">
      <button slot="trigger">Inner details</button><button data-popover="close">Close inner</button>
    </lr-popover>
  </lr-popover>`);
  const inner = outer.querySelector<LyraPopover>('lr-popover')!;
  await outer.show(); await inner.show();
  let outerHides = 0;
  outer.addEventListener('lr-hide', event => { if (event.target === outer) outerHides++; });
  inner.addEventListener('lr-hide', event => event.preventDefault(), { once: true });
  const action = inner.querySelector<HTMLButtonElement>('[data-popover="close"]')!;
  action.click(); await inner.updateComplete;
  expect(inner.open).to.equal(true); expect(outer.open).to.equal(true); expect(outerHides).to.equal(0);
  action.click(); await waitUntil(() => !inner.open, 'next inner close succeeds');
  expect(outer.open).to.equal(true); expect(outerHides).to.equal(0);
});

it('keeps declaratively open nested popovers and their ancestor open across reconnection', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const outer = document.createElement('lr-popover');
  outer.open = true;
  outer.innerHTML = '<button slot="trigger">Outer</button><lr-popover open><button slot="trigger">Inner</button>Contents</lr-popover>';
  const inner = outer.querySelector('lr-popover')!;
  const events: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
    outer.addEventListener(name, () => events.push(name));
  }
  for (let connection = 0; connection < 2; connection++) {
    host.append(outer);
    await Promise.all([outer.updateComplete, inner.updateComplete]);
    expect([outer.open, inner.open]).to.deep.equal([true, true]);
    expect(events).to.deep.equal([]);
    outer.remove();
  }
});
