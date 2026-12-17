import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import type { LyraDropdown } from './dropdown.class.js';
import type { LyraMenu } from '../../layout/menu/menu.class.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

it('keeps an open orphan popover hidden until a live trigger is assigned', async () => {
  const el = await fixture<LyraPopover>(html`<lr-popover open><p>Details</p></lr-popover>`);
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  expect(surface.hasAttribute('data-hidden')).to.equal(true);
  expect(getComputedStyle(surface).pointerEvents).to.equal('none');

  const trigger = document.createElement('button');
  trigger.slot = 'trigger';
  trigger.textContent = 'Open';
  el.append(trigger);
  await el.updateComplete;
  await waitUntil(
    () => !surface.hasAttribute('data-hidden'),
    'popover did not become visible after receiving a live trigger',
    { timeout: 5000 },
  );
});

it('keeps an open popover on its direct anchor when its slotted trigger is removed', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="anchor">Anchor</button>
      <lr-popover open
        ><button slot="trigger">Trigger</button>
        <p>Details</p></lr-popover
      >
    </div>
  `);
  const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
  // Keep the stub installed until the deferred placement update has actually committed.
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    el.anchor = wrapper.querySelector('#anchor');
    await el.updateComplete;

    el.querySelector('[slot="trigger"]')!.remove();
    await el.updateComplete;
    await waitForOverlayPosition(el);
  } finally {
    console.warn = originalWarn;
  }
  expect(el.open).to.equal(true);
});

it('force-closes a popover when its sole connected direct anchor is removed despite a hide veto', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="sole-popover-anchor">Anchor</button>
      <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms"><p>Details</p></lr-popover>
    </div>
  `);
  const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
  const anchor = wrapper.querySelector<HTMLElement>('#sole-popover-anchor')!;
  el.anchor = anchor;
  await el.updateComplete;
  await el.show();
  el.addEventListener('lr-hide', (event) => event.preventDefault());

  anchor.remove();
  await waitUntil(() => !el.open);
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);
});

it('force-closes a tooltip when its sole connected direct anchor is removed despite a hide veto', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="sole-tooltip-anchor">Anchor</button>
      <lr-tooltip data-lr-theme-scope manual style="--lr-transition-fast: 0ms">Helpful description</lr-tooltip>
    </div>
  `);
  const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  const anchor = wrapper.querySelector<HTMLElement>('#sole-tooltip-anchor')!;
  el.anchor = anchor;
  await el.updateComplete;
  await el.show();
  el.addEventListener('lr-hide', (event) => event.preventDefault());

  anchor.remove();
  await waitUntil(() => !el.open);
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);
});

it('force-closes a popover when its direct anchor property is cleared or replaced by a disconnected element', async () => {
  for (const replacement of ['cleared', 'disconnected'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="property-popover-anchor">Anchor</button>
        <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms"><p>Details</p></lr-popover>
      </div>
    `);
    const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
    el.anchor = wrapper.querySelector<HTMLElement>('#property-popover-anchor')!;
    await el.updateComplete;
    await el.show();
    el.addEventListener('lr-hide', (event) => event.preventDefault());

    el.anchor = replacement === 'cleared' ? null : document.createElement('button');
    const updateSettledWithoutFollowup = await el.updateComplete;
    expect(updateSettledWithoutFollowup, replacement).to.equal(true);
    await waitUntil(() => !el.open);
    expect(el.open, replacement).to.equal(false);
    expect(el.hasAttribute('open'), replacement).to.equal(false);
  }
});

it('force-closes a tooltip when its direct anchor property is cleared or replaced by a disconnected element', async () => {
  for (const replacement of ['cleared', 'disconnected'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="property-tooltip-anchor">Anchor</button>
        <lr-tooltip data-lr-theme-scope manual style="--lr-transition-fast: 0ms">Helpful description</lr-tooltip>
      </div>
    `);
    const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
    el.anchor = wrapper.querySelector<HTMLElement>('#property-tooltip-anchor')!;
    await el.updateComplete;
    await el.show();
    el.addEventListener('lr-hide', (event) => event.preventDefault());

    el.anchor = replacement === 'cleared' ? null : document.createElement('button');
    const updateSettledWithoutFollowup = await el.updateComplete;
    expect(updateSettledWithoutFollowup, replacement).to.equal(true);
    await waitUntil(() => !el.open);
    expect(el.open, replacement).to.equal(false);
    expect(el.hasAttribute('open'), replacement).to.equal(false);
  }
});

it('repositions an open popover to its slotted fallback when a direct anchor is removed', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="popover-primary-anchor" style="position: fixed; left: 250px; top: 20px">Anchor</button>
      <lr-popover placement="bottom-start" distance="0" style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger" style="position: fixed; left: 10px; top: 80px">Trigger</button>
        <p>Details</p>
      </lr-popover>
    </div>
  `);
  const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
  const anchor = wrapper.querySelector<HTMLElement>('#popover-primary-anchor')!;
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  el.anchor = anchor;
  await el.updateComplete;
  await el.show();
  await waitUntil(() => !surface.hasAttribute('data-hidden'));
  const anchoredLeft = surface.getBoundingClientRect().left;

  anchor.remove();
  await waitUntil(() => Math.abs(surface.getBoundingClientRect().left - anchoredLeft) > 100);
  expect(el.open).to.equal(true);
  expect(surface.hasAttribute('data-hidden')).to.equal(false);
});

it('restores data-hidden on the popup after a full open-then-close cycle', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover placement="bottom-start" distance="0" style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Trigger</button>
      <p>Details</p>
    </lr-popover>
  `);
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  await el.show();
  await waitUntil(() => !surface.hasAttribute('data-hidden'));

  await el.hide();
  await waitUntil(() => !el.open);

  expect(
    surface.hasAttribute('data-hidden'),
    'data-hidden is restored once the popover has fully closed'
  ).to.equal(true);
  expect(getComputedStyle(surface).pointerEvents).to.equal('none');
});

it('repositions an open tooltip to its for fallback when a direct anchor is removed', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="tooltip-primary-anchor" style="position: fixed; left: 250px; top: 20px">Anchor</button>
      <button id="tooltip-for-fallback" style="position: fixed; left: 10px; top: 80px">Fallback</button>
      <lr-tooltip data-lr-theme-scope
        manual
        for="tooltip-for-fallback"
        hoist
        placement="bottom-start"
        distance="0"
        style="--lr-transition-fast: 0ms"
        >Helpful description</lr-tooltip
      >
    </div>
  `);
  const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  const anchor = wrapper.querySelector<HTMLElement>('#tooltip-primary-anchor')!;
  const fallback = wrapper.querySelector<HTMLElement>('#tooltip-for-fallback')!;
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  el.anchor = anchor;
  await el.updateComplete;
  await el.show();
  await waitUntil(() => !surface.hasAttribute('data-hidden'));
  const anchoredLeft = surface.getBoundingClientRect().left;

  anchor.remove();
  await waitUntil(() => Math.abs(surface.getBoundingClientRect().left - anchoredLeft) > 100);
  expect(el.open).to.equal(true);
  expect(fallback.hasAttribute('aria-describedby')).to.equal(true);
});

it('restores data-hidden on the tooltip popup after a full open-then-close cycle', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip data-lr-theme-scope placement="top-start" distance="0" style="--lr-transition-fast: 0ms">
      <button slot="trigger" style="position: fixed; left: 10px; top: 400px">Trigger</button>
      Helpful description
    </lr-tooltip>
  `);
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  await el.show();
  await waitUntil(() => !surface.hasAttribute('data-hidden'));

  await el.hide();
  await waitUntil(() => !el.open);

  expect(
    surface.hasAttribute('data-hidden'),
    'data-hidden is restored once the tooltip has fully closed'
  ).to.equal(true);
  expect(getComputedStyle(surface).pointerEvents).to.equal('none');
});

it('repositions an open popover to its slotted fallback when its direct anchor property becomes unavailable', async () => {
  for (const replacement of ['cleared', 'disconnected'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="property-popover-primary" style="position: fixed; left: 250px; top: 20px">Anchor</button>
        <lr-popover placement="bottom-start" distance="0" style="--show-duration: 0ms; --hide-duration: 0ms">
          <button slot="trigger" style="position: fixed; left: 10px; top: 80px">Trigger</button>
          <p>Details</p>
        </lr-popover>
      </div>
    `);
    const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    el.anchor = wrapper.querySelector<HTMLElement>('#property-popover-primary')!;
    await el.updateComplete;
    await el.show();
    await waitUntil(() => !surface.hasAttribute('data-hidden'));
    const anchoredLeft = surface.getBoundingClientRect().left;

    el.anchor = replacement === 'cleared' ? null : document.createElement('button');
    await waitUntil(() => Math.abs(surface.getBoundingClientRect().left - anchoredLeft) > 100);
    expect(el.open, replacement).to.equal(true);
    expect(surface.hasAttribute('data-hidden'), replacement).to.equal(false);
  }
});

it('repositions an open tooltip to its for fallback when its direct anchor property becomes unavailable', async () => {
  for (const replacement of ['cleared', 'disconnected'] as const) {
    const fallbackId = `property-tooltip-fallback-${replacement}`;
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="property-tooltip-primary" style="position: fixed; left: 250px; top: 20px">Anchor</button>
        <button id=${fallbackId} style="position: fixed; left: 10px; top: 80px">Fallback</button>
        <lr-tooltip data-lr-theme-scope
          manual
          for=${fallbackId}
          hoist
          placement="bottom-start"
          distance="0"
          style="--lr-transition-fast: 0ms"
          >Helpful description</lr-tooltip
        >
      </div>
    `);
    const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
    const fallback = wrapper.querySelector<HTMLElement>(`#${fallbackId}`)!;
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    el.anchor = wrapper.querySelector<HTMLElement>('#property-tooltip-primary')!;
    await el.updateComplete;
    await el.show();
    await waitUntil(() => !surface.hasAttribute('data-hidden'));
    const anchoredLeft = surface.getBoundingClientRect().left;

    el.anchor = replacement === 'cleared' ? null : document.createElement('button');
    await waitUntil(() => Math.abs(surface.getBoundingClientRect().left - anchoredLeft) > 100);
    expect(el.open, replacement).to.equal(true);
    expect(fallback.hasAttribute('aria-describedby'), replacement).to.equal(true);
  }
});

it('rebinds and hides a for-target tooltip as the referenced element is replaced and removed', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="position: relative">
      <button id="anchor" style="position: fixed; left: 20px; top: 20px">Anchor</button>
      <lr-tooltip manual open for="anchor">Help</lr-tooltip>
    </div>
  `);
  const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  el.addEventListener('lr-hide', (event) => event.preventDefault());
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  await waitUntil(() => !surface.hasAttribute('data-hidden'));
  const firstLeft = surface.getBoundingClientRect().left;

  const replacement = document.createElement('button');
  replacement.id = 'anchor';
  replacement.textContent = 'Replacement';
  replacement.style.cssText = 'position: fixed; left: 200px; top: 20px';
  wrapper.querySelector('#anchor')!.replaceWith(replacement);
  await waitUntil(() => Math.abs(surface.getBoundingClientRect().left - firstLeft) > 100);

  replacement.remove();
  await waitUntil(() => !el.open);
  expect(surface.hasAttribute('data-hidden')).to.equal(true);
  expect(getComputedStyle(surface).pointerEvents).to.equal('none');
});

it('closes from an enabled data-popover close action and honors a hide veto', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover open style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Open</button>
      <button id="close" data-popover="close"><span>Close</span></button>
    </lr-popover>
  `);
  const close = el.querySelector<HTMLButtonElement>('#close')!;
  el.addEventListener('lr-hide', (event) => event.preventDefault(), {
    once: true,
  });
  close.querySelector('span')!.click();
  await el.updateComplete;
  expect(el.open).to.equal(true);

  close.click();
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('uses a for target as the popover interaction and ARIA owner when no trigger is slotted', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="external">External trigger</button>
      <lr-popover for="external"><p>Details</p></lr-popover>
    </div>
  `);
  const trigger = wrapper.querySelector<HTMLButtonElement>('#external')!;
  const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
  await el.updateComplete;

  expect(trigger.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(trigger.getAttribute('aria-expanded')).to.equal('false');
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(trigger.getAttribute('aria-expanded')).to.equal('true');

  const replacement = document.createElement('button');
  replacement.id = 'external';
  replacement.textContent = 'Replacement';
  trigger.replaceWith(replacement);
  await waitUntil(() => replacement.getAttribute('aria-haspopup') === 'dialog');
  expect(trigger.hasAttribute('aria-haspopup')).to.equal(false);
});

it('lets a pointer activation on a for target close the open popover without reopening it', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="external-pointer">External trigger</button>
      <lr-popover
        for="external-pointer"
        style="--show-duration: 0ms; --hide-duration: 0ms"
      >
        <p>Details</p>
      </lr-popover>
    </div>
  `);
  const trigger = wrapper.querySelector<HTMLButtonElement>('#external-pointer')!;
  const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
  await el.show();
  let shows = 0;
  el.addEventListener('lr-show', () => shows += 1);
  const rect = trigger.getBoundingClientRect();

  try {
    await sendMouse({
      type: 'move',
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await el.updateComplete;

    expect({ open: el.open, shows }).to.deep.equal({ open: false, shows: 0 });
  } finally {
    await resetMouse();
  }
});

it('uses a for target as the tooltip interaction and description owner', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="external-help">External help</button>
      <lr-tooltip for="external-help" show-delay="0">Helpful description</lr-tooltip>
    </div>
  `);
  const trigger = wrapper.querySelector<HTMLButtonElement>('#external-help')!;
  const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  await el.updateComplete;

  await focusByKeyboard(trigger);
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(trigger.getAttribute('aria-describedby')).to.match(/^lr-tooltip-description-/);

  trigger.dispatchEvent(new FocusEvent('focusout', {
    bubbles: true,
    composed: true,
    relatedTarget: document.body,
  }));
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('gives a slotted trigger interaction and ARIA ownership over for and direct anchors', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="popover-for-owner">Popover for target</button>
      <button id="popover-direct-anchor">Popover direct anchor</button>
      <lr-popover for="popover-for-owner">
        <button id="popover-slotted-owner" slot="trigger">Popover slotted trigger</button>
        <p>Details</p>
      </lr-popover>
      <button id="tooltip-for-owner">Tooltip for target</button>
      <button id="tooltip-direct-anchor">Tooltip direct anchor</button>
      <lr-tooltip for="tooltip-for-owner" show-delay="0">
        <button id="tooltip-slotted-owner" slot="trigger">Tooltip slotted trigger</button>
        Helpful description
      </lr-tooltip>
    </div>
  `);
  const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
  const popoverFor = wrapper.querySelector<HTMLButtonElement>('#popover-for-owner')!;
  const popoverAnchor = wrapper.querySelector<HTMLButtonElement>('#popover-direct-anchor')!;
  const popoverTrigger = wrapper.querySelector<HTMLButtonElement>('#popover-slotted-owner')!;
  popover.anchor = popoverAnchor;
  await popover.updateComplete;

  expect(popoverFor.hasAttribute('aria-haspopup')).to.equal(false);
  expect(popoverAnchor.hasAttribute('aria-haspopup')).to.equal(false);
  expect(popoverTrigger.getAttribute('aria-haspopup')).to.equal('dialog');
  popoverFor.click();
  popoverAnchor.click();
  expect(popover.open).to.equal(false);
  popoverTrigger.click();
  await popover.updateComplete;
  expect(popover.open).to.equal(true);

  const tooltip = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  const tooltipFor = wrapper.querySelector<HTMLButtonElement>('#tooltip-for-owner')!;
  const tooltipAnchor = wrapper.querySelector<HTMLButtonElement>('#tooltip-direct-anchor')!;
  const tooltipTrigger = wrapper.querySelector<HTMLButtonElement>('#tooltip-slotted-owner')!;
  tooltip.anchor = tooltipAnchor;
  await tooltip.updateComplete;

  await focusByKeyboard(tooltipFor);
  await focusByKeyboard(tooltipAnchor);
  await tooltip.updateComplete;
  expect(tooltip.open).to.equal(false);
  expect(tooltipFor.hasAttribute('aria-describedby')).to.equal(false);
  expect(tooltipAnchor.hasAttribute('aria-describedby')).to.equal(false);
  await focusByKeyboard(tooltipTrigger);
  await tooltip.updateComplete;
  expect(tooltip.open).to.equal(true);
  expect(tooltipTrigger.hasAttribute('aria-describedby')).to.equal(true);
});

it('removes DOM-trigger ownership while showAt owns popover and tooltip interaction', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
        <button id="virtual-popover-trigger" slot="trigger">Popover trigger</button>
        <p>Details</p>
      </lr-popover>
      <lr-tooltip data-lr-theme-scope show-delay="0" style="--lr-transition-fast: 0ms">
        <button id="virtual-tooltip-trigger" slot="trigger">Tooltip trigger</button>
        Helpful description
      </lr-tooltip>
    </div>
  `);
  const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
  const popoverTrigger = wrapper.querySelector<HTMLButtonElement>('#virtual-popover-trigger')!;
  const tooltip = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  const tooltipTrigger = wrapper.querySelector<HTMLButtonElement>('#virtual-tooltip-trigger')!;

  popover.showAt({ x: 40, y: 40 });
  tooltip.showAt({ x: 80, y: 80 });
  await popover.updateComplete;
  await tooltip.updateComplete;
  expect(popover.open).to.equal(true);
  expect(tooltip.open).to.equal(true);
  expect(popoverTrigger.hasAttribute('aria-haspopup')).to.equal(false);
  expect(popoverTrigger.hasAttribute('aria-expanded')).to.equal(false);
  expect(tooltipTrigger.hasAttribute('aria-describedby')).to.equal(false);

  popoverTrigger.click();
  tooltipTrigger.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await popover.updateComplete;
  await tooltip.updateComplete;
  expect(popover.open).to.equal(true);
  expect(tooltip.open).to.equal(true);
});

it('tracks popover for-target id loss, gain, and transfer without DOM insertion', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="popover-id-owner">First owner</button>
      <button id="popover-id-candidate">Second owner</button>
      <button id="popover-id-transfer">Transfer owner</button>
      <lr-popover for="popover-id-owner" style="--show-duration: 0ms; --hide-duration: 0ms">
        <p>Details</p>
      </lr-popover>
    </div>
  `);
  const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
  const first = wrapper.querySelector<HTMLButtonElement>('#popover-id-owner')!;
  const second = wrapper.querySelector<HTMLButtonElement>('#popover-id-candidate')!;
  const transfer = wrapper.querySelector<HTMLButtonElement>('#popover-id-transfer')!;

  first.click();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  first.removeAttribute('id');
  await waitUntil(() => !el.open && !first.hasAttribute('aria-haspopup'));
  expect(el.hasAttribute('open')).to.equal(false);

  second.id = 'popover-id-owner';
  await waitUntil(() => second.getAttribute('aria-haspopup') === 'dialog');
  second.click();
  await el.updateComplete;
  expect(el.open).to.equal(true);

  second.id = 'popover-id-retired';
  transfer.id = 'popover-id-owner';
  await waitUntil(() => transfer.getAttribute('aria-expanded') === 'true' && !second.hasAttribute('aria-haspopup'));
  expect(el.open).to.equal(true);
});

it('tracks tooltip for-target id loss, gain, and transfer without DOM insertion', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="tooltip-id-owner">First owner</button>
      <button id="tooltip-id-candidate">Second owner</button>
      <button id="tooltip-id-transfer">Transfer owner</button>
      <lr-tooltip data-lr-theme-scope for="tooltip-id-owner" show-delay="0" style="--lr-transition-fast: 0ms">
        Helpful description
      </lr-tooltip>
    </div>
  `);
  const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  const first = wrapper.querySelector<HTMLButtonElement>('#tooltip-id-owner')!;
  const second = wrapper.querySelector<HTMLButtonElement>('#tooltip-id-candidate')!;
  const transfer = wrapper.querySelector<HTMLButtonElement>('#tooltip-id-transfer')!;

  await focusByKeyboard(first);
  await el.updateComplete;
  expect(el.open).to.equal(true);
  first.removeAttribute('id');
  await waitUntil(() => !el.open && !first.hasAttribute('aria-describedby'));
  expect(el.hasAttribute('open')).to.equal(false);

  second.id = 'tooltip-id-owner';
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.show();
  await waitUntil(() => second.hasAttribute('aria-describedby'));

  second.id = 'tooltip-id-retired';
  transfer.id = 'tooltip-id-owner';
  await waitUntil(() => transfer.hasAttribute('aria-describedby') && !second.hasAttribute('aria-describedby'));
  expect(el.open).to.equal(true);
});

it('ignores disabled close actions and closes only the nearest nested popover', async () => {
  const outer = await fixture<LyraPopover>(html`
    <lr-popover open style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Outer</button>
      <button id="disabled-close" data-popover="close" disabled>Disabled close</button>
      <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Inner</button>
        <button id="inner-close" data-popover="close">Close inner</button>
      </lr-popover>
    </lr-popover>
  `);
  const inner = outer.querySelector<LyraPopover>('lr-popover')!;
  inner.showAt({ x: 20, y: 20 });
  await inner.updateComplete;
  outer.querySelector<HTMLButtonElement>('#disabled-close')!.click();
  await outer.updateComplete;
  expect(outer.open).to.equal(true);

  outer.querySelector<HTMLButtonElement>('#inner-close')!.click();
  await inner.updateComplete;
  expect(inner.open).to.equal(false);
  expect(outer.open).to.equal(true);
});

it('keeps an open ancestor popover open when a nested popover opens from its own trigger', async () => {
  const outer = await fixture<LyraPopover>(html`
    <lr-popover open style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Outer</button>
      <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Inner</button>
        <p>Inner details</p>
      </lr-popover>
    </lr-popover>
  `);
  const inner = outer.querySelector<LyraPopover>('lr-popover')!;
  await outer.updateComplete;
  inner.querySelector('button')!.click();
  await waitUntil(() => inner.open, 'the nested popover never opened');
  await outer.updateComplete;
  expect(outer.open, 'the ancestor stays open').to.equal(true);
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
  expect(description.textContent).to.equal('Initial help');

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
