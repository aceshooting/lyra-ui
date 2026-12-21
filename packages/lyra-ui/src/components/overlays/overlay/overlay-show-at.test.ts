import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';

import { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { waitForOverlayPosition } from '../../../../test/overlay-fixtures.js';

// --- showAt() virtual-anchor contract -------------------------------------------------------

it('opens a popover anchored to an arbitrary rect via showAt(), with no slotted trigger', async () => {
  const el = (await fixture(html`<lr-popover><p>Node details</p></lr-popover>`)) as LyraPopover;
  const afterShow = oneEvent(el, 'lr-after-show');
  el.showAt({ x: 120, y: 80 });
  await afterShow;
  await waitForOverlayPosition(el);

  expect(el.open).to.be.true;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect(popup.hasAttribute('data-hidden')).to.be.false;
  expect(popup.style.left).to.not.be.empty;
  expect(popup.style.top).to.not.be.empty;
  await expect(el).to.be.accessible();
});

it('re-anchors an already-open showAt() popover when called again with fresh coordinates', async () => {
  const el = (await fixture(html`<lr-popover><p>Node details</p></lr-popover>`)) as LyraPopover;
  el.showAt({ x: 10, y: 10 });
  await waitForOverlayPosition(el);
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  const firstTop = popup.style.top;
  const internals = el as unknown as { cleanup?: () => void };
  const firstCleanup = internals.cleanup!;
  let cleanupCount = 0;
  internals.cleanup = () => {
    cleanupCount++;
    firstCleanup();
  };

  el.showAt({ x: 10, y: 400 });
  await waitForOverlayPosition(el, () => popup.style.top !== firstTop && cleanupCount === 1);

  expect(el.open, 'showAt() called again while open must stay open, not toggle').to.be.true;
  expect(cleanupCount, 're-anchoring must stop the previous auto-update subscription').to.equal(1);
  expect(popup.style.top, 'a second showAt() call must reposition against the new rect').to.not.equal(firstTop);
});

it('returns focus to options.returnFocusTo on Escape after showAt()', async () => {
  const el = (await fixture(html`<lr-popover><p>Node details</p></lr-popover>`)) as LyraPopover;
  const returnTarget = document.createElement('button');
  returnTarget.textContent = 'Back';
  document.body.appendChild(returnTarget);
  returnTarget.focus();

  el.showAt({ x: 50, y: 50 }, { returnFocusTo: returnTarget });
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect((document.activeElement) === (returnTarget), 'Escape must return focus to returnFocusTo').to.equal(true);
  returnTarget.remove();
});

it('does not throw on Escape after showAt() without returnFocusTo, and closes without focusing anything', async () => {
  const el = (await fixture(html`<lr-popover><p>Node details</p></lr-popover>`)) as LyraPopover;
  el.showAt({ x: 50, y: 50 });
  await el.updateComplete;
  expect(el.open).to.be.true;

  expect(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  }, 'Escape with no returnFocusTo and no real trigger must not throw trying to call .focus()').to.not.throw();
  await el.updateComplete;

  expect(el.open).to.be.false;
});

it('closes a showAt()-opened popover on an outside pointerdown (light dismiss)', async () => {
  const el = (await fixture(html`<lr-popover><p>Node details</p></lr-popover>`)) as LyraPopover;
  el.showAt({ x: 50, y: 50 });
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;

  expect(el.open, 'an outside pointerdown must still light-dismiss a showAt()-opened popover').to.be.false;
});

it('keeps slotted-trigger Escape focus return when showAt() is never used', async () => {
  // Regression guard for the virtual-anchor path: a popover that never calls showAt() restores
  // focus to its real trigger through the same manager-backed close policy.
  const el = await fixture(html`
    <lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>
  `);
  const trigger = el.querySelector('button') as HTMLButtonElement;
  trigger.click();
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  expect((el as HTMLElement).hasAttribute('open')).to.be.true;

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  expect((el as HTMLElement).hasAttribute('open')).to.be.false;
  expect((document.activeElement) === (trigger), 'Escape must return focus to the real slotted trigger, as before').to.equal(true);
});

it('opens a tooltip anchored to an arbitrary rect via showAt(), with no slotted trigger', async () => {
  const el = (await fixture(html`<lr-tooltip>Node info</lr-tooltip>`)) as LyraTooltip;
  const afterShow = oneEvent(el, 'lr-after-show');
  el.showAt({ x: 200, y: 150 });
  await afterShow;
  await waitForOverlayPosition(el);

  expect(el.open).to.be.true;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect(popup.hasAttribute('data-hidden')).to.be.false;
  expect(popup.style.left).to.not.be.empty;
  expect(popup.style.top).to.not.be.empty;
  await expect(el).to.be.accessible();
});

it('returns focus to options.returnFocusTo on Escape after tooltip showAt()', async () => {
  const el = (await fixture(html`<lr-tooltip>Node info</lr-tooltip>`)) as LyraTooltip;
  const returnTarget = document.createElement('button');
  returnTarget.textContent = 'Back';
  document.body.appendChild(returnTarget);
  returnTarget.focus();

  el.showAt({ x: 50, y: 50 }, { returnFocusTo: returnTarget });
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect((document.activeElement) === (returnTarget), 'Escape must return focus to returnFocusTo').to.equal(true);
  returnTarget.remove();
});

it('does not throw on Escape after tooltip showAt() without returnFocusTo', async () => {
  const el = (await fixture(html`<lr-tooltip>Node info</lr-tooltip>`)) as LyraTooltip;
  el.showAt({ x: 50, y: 50 });
  await el.updateComplete;
  expect(el.open).to.be.true;

  expect(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  }, 'Escape with no returnFocusTo and no real trigger must not throw trying to call .focus()').to.not.throw();
  await el.updateComplete;

  expect(el.open).to.be.false;
});

it('routes a single Escape press to only the topmost of two nested showAt()-opened popovers', async () => {
  const outer = (await fixture(html`<lr-popover><p>Outer</p></lr-popover>`)) as LyraPopover;
  const inner = (await fixture(html`<lr-popover><p>Inner</p></lr-popover>`)) as LyraPopover;
  outer.showAt({ x: 10, y: 10 });
  await outer.updateComplete;
  inner.showAt({ x: 50, y: 50 });
  await inner.updateComplete;
  expect(outer.open).to.be.true;
  expect(inner.open).to.be.true;

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await outer.updateComplete;
  await inner.updateComplete;

  expect(inner.open, 'Escape must close the topmost (most recently activated) popover').to.be.false;
  expect(outer.open, 'a single Escape press must not also close the popover underneath').to.be.true;

  // A second Escape press then closes the next one down the stack.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await outer.updateComplete;
  expect(outer.open, 'a second Escape press closes the next overlay down the stack').to.be.false;
});

it('routes Escape from a focused lower tooltip trigger to a newer showAt tooltip', async () => {
  const lower = (await fixture(html`
    <lr-tooltip show-delay="0">
      <button id="lower-tooltip-trigger" slot="trigger">Lower trigger</button>
      Lower description
    </lr-tooltip>
  `)) as LyraTooltip;
  const upper = (await fixture(html`<lr-tooltip>Upper description</lr-tooltip>`)) as LyraTooltip;
  const trigger = lower.querySelector<HTMLButtonElement>('#lower-tooltip-trigger')!;
  await focusByKeyboard(trigger);
  await waitUntil(() => lower.open);

  upper.showAt({ x: 50, y: 50 });
  await upper.updateComplete;
  expect(document.activeElement?.id).to.equal('lower-tooltip-trigger');
  expect(lower.open).to.equal(true);
  expect(upper.open).to.equal(true);

  trigger.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    })
  );
  await lower.updateComplete;
  await upper.updateComplete;

  expect(upper.open).to.equal(false);
  expect(lower.open).to.equal(true);
  expect(document.activeElement?.id).to.equal('lower-tooltip-trigger');
});

it('keeps stack ownership and top-overlay focus when an underlying popover is re-anchored with showAt()', async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-popover id="underlying"><button id="underlying-action">Underlying action</button></lr-popover>
      <lr-popover id="top"><button id="top-action">Top action</button></lr-popover>
    </div>
  `);
  const underlying = wrapper.querySelector('#underlying') as LyraPopover;
  const top = wrapper.querySelector('#top') as LyraPopover;
  underlying.showAt({ x: 10, y: 10 });
  await underlying.updateComplete;
  top.showAt({ x: 50, y: 50 });
  await top.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const topAction = top.querySelector('#top-action') as HTMLButtonElement;
  topAction.focus();
  expect(topAction.matches(':focus'), 'test precondition: focus starts within the top overlay').to.be.true;

  underlying.showAt({ x: 100, y: 100 });
  await underlying.updateComplete;

  expect(
    (document.activeElement as HTMLElement | null)?.id,
    're-anchoring an underlying popover must not disturb focus in the top overlay',
  ).to.equal(topAction.id);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await underlying.updateComplete;
  await top.updateComplete;
  expect(top.open, 're-anchoring must not promote the underlying popover to the top of the overlay stack').to.be.false;
  expect(underlying.open).to.be.true;
});

it('keeps stack ownership when a separate-root underlying popover receives a replacement trigger', async () => {
  const wrapper = await fixture(html`
    <div>
      <div id="underlying-root"></div>
      <lr-popover id="top">
        <button slot="trigger">Top trigger</button>
        <button id="top-action">Top action</button>
      </lr-popover>
    </div>
  `);
  const underlyingRoot = wrapper.querySelector<HTMLElement>('#underlying-root')!.attachShadow({ mode: 'open' });
  underlyingRoot.innerHTML = `
    <lr-popover id="underlying">
      <button slot="trigger">Underlying trigger</button>
      <button id="underlying-action">Underlying action</button>
    </lr-popover>`;
  const underlying = underlyingRoot.querySelector('#underlying') as LyraPopover;
  const top = wrapper.querySelector('#top') as LyraPopover;
  await underlying.updateComplete;
  (underlying.querySelector('[slot="trigger"]') as HTMLButtonElement).click();
  await underlying.updateComplete;
  (top.querySelector('[slot="trigger"]') as HTMLButtonElement).click();
  await top.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const topAction = top.querySelector('#top-action') as HTMLButtonElement;
  topAction.focus();
  expect(topAction.matches(':focus'), 'test precondition: focus starts within the top overlay').to.be.true;

  const replacement = document.createElement('button');
  replacement.slot = 'trigger';
  replacement.textContent = 'Replacement underlying trigger';
  underlying.querySelector('[slot="trigger"]')!.replaceWith(replacement);
  await nextFrame();
  await underlying.updateComplete;

  expect(
    (document.activeElement as HTMLElement | null)?.id,
    'replacing an underlying trigger must preserve focus in the top overlay',
  ).to.equal(topAction.id);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await underlying.updateComplete;
  await top.updateComplete;
  expect(top.open, 'a trigger refresh must not promote the underlying popover to the top of the stack').to.be.false;
  expect(underlying.open).to.be.true;
});

it('does not transiently focus a separate-root underlying popover when the top popover receives a replacement trigger', async () => {
  const wrapper = await fixture(html`
    <div>
      <div id="underlying-root"></div>
      <lr-popover id="top">
        <button slot="trigger">Top trigger</button>
        <button id="top-action">Top action</button>
      </lr-popover>
    </div>
  `);
  const underlyingRoot = wrapper.querySelector<HTMLElement>('#underlying-root')!.attachShadow({ mode: 'open' });
  underlyingRoot.innerHTML = `
    <lr-popover id="underlying">
      <button slot="trigger">Underlying trigger</button>
      <button id="underlying-action">Underlying action</button>
    </lr-popover>`;
  const underlying = underlyingRoot.querySelector('#underlying') as LyraPopover;
  const top = wrapper.querySelector('#top') as LyraPopover;
  await underlying.updateComplete;
  (underlying.querySelector('[slot="trigger"]') as HTMLButtonElement).click();
  await underlying.updateComplete;
  (top.querySelector('[slot="trigger"]') as HTMLButtonElement).click();
  await top.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const underlyingAction = underlying.querySelector('#underlying-action') as HTMLButtonElement;
  const topAction = top.querySelector('#top-action') as HTMLButtonElement;
  topAction.focus();
  expect(topAction.matches(':focus'), 'test precondition: focus starts within the top overlay').to.be.true;
  let underlyingFocusCount = 0;
  underlyingAction.addEventListener('focus', () => underlyingFocusCount++);

  const replacement = document.createElement('button');
  replacement.slot = 'trigger';
  replacement.textContent = 'Replacement top trigger';
  top.querySelector('[slot="trigger"]')!.replaceWith(replacement);
  await nextFrame();
  await top.updateComplete;

  expect(underlyingFocusCount, 'refreshing the top popover target must not focus the overlay underneath').to.equal(0);
  expect((document.activeElement as HTMLElement | null)?.id, 'the existing focus within the top popover must be preserved')
    .to.equal(topAction.id);
});

it('routes a single Escape press to only the topmost of a showAt()-opened popover nested under a showAt()-opened tooltip', async () => {
  const tooltip = (await fixture(html`<lr-tooltip>Outer</lr-tooltip>`)) as LyraTooltip;
  const popover = (await fixture(html`<lr-popover><p>Inner</p></lr-popover>`)) as LyraPopover;
  tooltip.showAt({ x: 10, y: 10 });
  await tooltip.updateComplete;
  popover.showAt({ x: 50, y: 50 });
  await popover.updateComplete;
  expect(tooltip.open).to.be.true;
  expect(popover.open).to.be.true;

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await tooltip.updateComplete;
  await popover.updateComplete;

  expect(popover.open, 'Escape must close the topmost overlay (the popover opened second)').to.be.false;
  expect(tooltip.open, 'a single Escape press must not also close the tooltip underneath').to.be.true;
});

it('leaves normal slotted-trigger tooltip behavior unchanged when showAt() is never used', async () => {
  // Regression guard for the virtual-anchor widening, mirroring the popover one above.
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
  expect((document.activeElement) === (trigger), 'Escape must not move focus off the trigger, as before').to.equal(true);
});
