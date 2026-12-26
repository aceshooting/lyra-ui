import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import type { LyraDropdown } from './dropdown.class.js';
import type { LyraMenu } from '../../layout/menu/menu.class.js';
import { setAnimation } from '../../../utilities/animation-registry.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { positionedPopup, hasFinitePosition, waitForOverlayPosition, composedPopoverTriggerTag } from '../../../../test/overlay-fixtures.js';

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

describe('lr-popover focus return', () => {
  async function setup(): Promise<{
    wrapper: HTMLElement;
    el: LyraPopover;
    trigger: HTMLButtonElement;
    action: HTMLButtonElement;
    outside: HTMLButtonElement;
  }> {
    const wrapper = (await fixture(html`
      <div>
        <button id="outside">Outside</button>
        <lr-popover>
          <button slot="trigger">Open</button>
          <button id="action">Action</button>
        </lr-popover>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-popover') as LyraPopover;
    const trigger = el.querySelector('[slot="trigger"]') as HTMLButtonElement;
    const action = el.querySelector('#action') as HTMLButtonElement;
    const outside = wrapper.querySelector('#outside') as HTMLButtonElement;
    trigger.click();
    await waitForOverlayPosition(el);
    expect(el.open).to.be.true;
    return { wrapper, el, trigger, action, outside };
  }

  it('returns focus to the trigger after light dismiss on non-focusable background, and leaves focusable outside controls alone', async () => {
    const { wrapper, el, trigger, action, outside } = await setup();
    action.focus();
    expect(document.activeElement === action).to.equal(true);

    wrapper.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(document.activeElement === trigger).to.equal(true);

    trigger.click();
    await waitForOverlayPosition(el);
    action.focus();
    expect(document.activeElement === action).to.equal(true);

    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(document.activeElement === trigger).to.equal(false);
  });

  it('returns focus to the trigger after a programmatic open=false assignment', async () => {
    const { el, trigger, action } = await setup();
    action.focus();
    expect(document.activeElement === action).to.equal(true);

    el.open = false;
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(document.activeElement === trigger).to.equal(true);
  });

  it('returns focus to the trigger after Escape on the trigger', async () => {
    const { el, trigger } = await setup();
    trigger.focus();

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(document.activeElement === trigger).to.equal(true);
  });

  it('returns focus to the trigger after Escape in the popup', async () => {
    const { el, trigger, action } = await setup();
    action.focus();
    expect(document.activeElement === action).to.equal(true);

    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(document.activeElement === trigger).to.equal(true);
  });
});

describe('lr-popover hide()', () => {
  it('returns focus to the trigger by default when focus is inside the popover, and preserves unrelated external focus', async () => {
    const el = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><button id="inside">Details</button></lr-popover>`,
    )) as LyraPopover;
    await waitForOverlayPosition(el);
    const trigger = el.querySelector('button[slot="trigger"]') as HTMLButtonElement;
    const inside = el.querySelector('#inside') as HTMLButtonElement;
    inside.focus();
    expect(document.activeElement === inside).to.equal(true);
    el.hide();
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(document.activeElement === trigger).to.equal(true);

    // Non-modal close must not steal focus already sitting on an unrelated outside control.
    await el.show();
    await el.updateComplete;
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    try {
      el.hide();
      await el.updateComplete;
      expect(el.open).to.be.false;
      expect((document.activeElement) === (outside)).to.equal(true);
    } finally {
      document.body.removeChild(outside);
    }
  });

  it('preserves focus when called with { focusTrigger: false }', async () => {
    const el = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    try {
      el.hide({ focusTrigger: false });
      await el.updateComplete;
      expect(el.open).to.be.false;
      expect((document.activeElement) === (outside)).to.equal(true);
    } finally {
      document.body.removeChild(outside);
    }
  });

  it('returns focus to the trigger when called with { focusTrigger: true }', async () => {
    const el = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    el.hide({ focusTrigger: true });
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect((document.activeElement) === (trigger)).to.equal(true);
  });

  it('is a no-op when already closed', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    let hideCount = 0;
    el.addEventListener('lr-hide', () => hideCount++);
    el.hide({ focusTrigger: true });
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(hideCount).to.equal(0);
  });
});

describe('unified show/hide lifecycle', () => {
  it('emits lr-show before a popover opens and lr-after-show once the transition finishes', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const order: string[] = [];
    let openWhenShowFired: boolean | undefined;
    el.addEventListener('lr-show', () => {
      order.push('lr-show');
      openWhenShowFired = el.open;
    });
    el.addEventListener('lr-after-show', () => order.push('lr-after-show'));

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    expect(el.open).to.be.true;
    await afterShow;

    expect(order).to.deep.equal(['lr-show', 'lr-after-show']);
    expect(openWhenShowFired, 'lr-show announces an impending open').to.be.false;
  });

  it('emits lr-hide before a popover closes and lr-after-hide once the transition finishes', async () => {
    const el = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    const order: string[] = [];
    el.addEventListener('lr-hide', () => order.push('lr-hide'));
    el.addEventListener('lr-after-hide', () => order.push('lr-after-hide'));

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;
    expect(order).to.deep.equal(['lr-hide', 'lr-after-hide']);
  });

  it('vetoing lr-show keeps a popover closed for the trigger click, show() and open=true alike', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    let cancelable: boolean | undefined;
    el.addEventListener('lr-show', (event) => {
      cancelable = (event as Event).cancelable;
      (event as Event).preventDefault();
    });

    trigger.click();
    await el.updateComplete;
    expect(cancelable).to.be.true;
    expect(el.open, 'trigger click').to.be.false;

    el.show();
    await el.updateComplete;
    expect(el.open, 'show()').to.be.false;

    el.open = true;
    await el.updateComplete;
    expect(el.open, 'open = true').to.be.false;
    expect(el.hasAttribute('open')).to.be.false;
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
  });

  it('vetoing lr-hide keeps a popover open for every dismissal path', async () => {
    const el = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await el.updateComplete;
    el.addEventListener('lr-hide', (event) => (event as Event).preventDefault());

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(el.open, 'Escape').to.be.true;

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open, 'light dismiss').to.be.true;

    el.hide();
    await el.updateComplete;
    expect(el.open, 'hide()').to.be.true;

    el.open = false;
    await el.updateComplete;
    expect(el.open, 'open = false').to.be.true;
    expect(el.hasAttribute('open')).to.be.true;
  });

  it('emits nothing for popover markup that renders open from the start', async () => {
    let fired = 0;
    const el = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
      el.addEventListener(name, () => fired++);
    }
    await el.updateComplete;
    expect(fired).to.equal(0);
  });

  it('runs the full lifecycle on a tooltip, including from the trigger', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="0" hide-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    const order: string[] = [];
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
      el.addEventListener(name, () => order.push(name));
    }

    const afterShow = oneEvent(el, 'lr-after-show');
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await afterShow;

    const afterHide = oneEvent(el, 'lr-after-hide');
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    await afterHide;

    expect(order).to.deep.equal(['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);
  });

  it('vetoing a tooltip lr-show keeps it closed', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    el.addEventListener('lr-show', (event) => (event as Event).preventDefault());
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('exposes the same show()/hide()/open surface on lr-dropdown', async () => {
    const el = (await fixture(
      html`<lr-dropdown><button slot="trigger">Menu</button><p>Items</p></lr-dropdown>`,
    )) as LyraPopover;
    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    expect(el.open).to.be.true;
    await afterShow;
    const afterHide = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;
  });

  it('lr-after-show and lr-after-hide are not cancelable', async () => {
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const shown = oneEvent(el, 'lr-after-show');
    el.show();
    expect((await shown).cancelable).to.be.false;
    const hidden = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect((await hidden).cancelable).to.be.false;
  });
});

describe('anchored-overlay arrows and external anchoring', () => {
  it('uses the mapped popover arrow default and supports without-arrow', async () => {
    const popover = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    await popover.updateComplete;
    expect(popover.withoutArrow).to.be.false;
    expect(popover.arrowPlacement).to.equal('anchor');
    expect(popover.arrowPadding).to.equal(0);
    expect(popover.skidding).to.equal(0);
    expect(popover.for).to.equal('');
    expect(popover.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(1);

    popover.withoutArrow = true;
    await popover.updateComplete;
    expect(popover.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(0);
  });

  it('renders an arrow carrying the resolved side in its part name', async () => {
    const popover = (await fixture(
      html`<lr-popover open placement="bottom"
        ><button slot="trigger">Open</button><p>Details</p></lr-popover
      >`,
    )) as LyraPopover;
    const arrow = popover.shadowRoot!.querySelector('[part~="arrow"]') as HTMLElement;
    await waitForOverlayPosition(popover, () => {
      const parts = (arrow.getAttribute('part') ?? '').split(/\s+/);
      return parts.some((token) => ['arrow-top', 'arrow-bottom', 'arrow-left', 'arrow-right'].includes(token));
    });
    expect((arrow) != null).to.equal(true);
    const parts = (arrow.getAttribute('part') ?? '').split(/\s+/);
    expect(parts).to.include('arrow');
    expect(parts.some((token) => ['arrow-top', 'arrow-bottom', 'arrow-left', 'arrow-right'].includes(token))).to
      .be.true;
    expect(getComputedStyle(arrow).position).to.equal('absolute');
  });

  it('centres the arrow along the popup edge for arrow-placement="center"', async () => {
    const popover = (await fixture(
      html`<lr-popover open arrow-placement="center" placement="bottom"
        ><button slot="trigger">Open</button><p>Some reasonably wide popover body text</p></lr-popover
      >`,
    )) as LyraPopover;
    const popup = popover.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    const arrow = popover.shadowRoot!.querySelector('[part~="arrow"]') as HTMLElement;
    await waitForOverlayPosition(popover, () => {
      const popupBox = popup.getBoundingClientRect();
      const arrowBox = arrow.getBoundingClientRect();
      return Math.abs(arrowBox.left + arrowBox.width / 2 - (popupBox.left + popupBox.width / 2)) <= 1.5;
    });
    const popupBox = popup.getBoundingClientRect();
    const arrowBox = arrow.getBoundingClientRect();
    expect(Math.abs(arrowBox.left + arrowBox.width / 2 - (popupBox.left + popupBox.width / 2))).to.be.at.most(1.5);
  });

  it('keeps a start-placed arrow arrow-padding away from the popup corner', async () => {
    const popover = (await fixture(
      html`<lr-popover open arrow-placement="start" arrow-padding="20" placement="bottom"
        ><button slot="trigger">Open</button><p>Some reasonably wide popover body text</p></lr-popover
      >`,
    )) as LyraPopover;
    const popup = popover.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    const arrow = popover.shadowRoot!.querySelector('[part~="arrow"]') as HTMLElement;
    await waitForOverlayPosition(
      popover,
      () => Math.abs(arrow.getBoundingClientRect().left - popup.getBoundingClientRect().left - 20) <= 1.5,
    );
    expect(arrow.getBoundingClientRect().left - popup.getBoundingClientRect().left).to.be.closeTo(20, 1.5);
  });

  it('offsets the popup along the anchor edge by skidding', async () => {
    const popover = (await fixture(
      html`<lr-popover open placement="bottom-start"
        ><button slot="trigger">Open</button><p>Details</p></lr-popover
      >`,
    )) as LyraPopover;
    const popup = popover.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    await waitForOverlayPosition(popover);
    const before = popup.getBoundingClientRect().left;

    popover.skidding = 24;
    await waitForOverlayPosition(
      popover,
      () => Math.abs(popup.getBoundingClientRect().left - before - 24) <= 1.5,
    );
    expect(popup.getBoundingClientRect().left - before).to.be.closeTo(24, 1.5);
  });

  it('anchors against the element named by `for` instead of the slotted trigger', async () => {
    const frame = (await fixture(html`
      <div>
        <button id="near" style="position: absolute; inset-block-start: 0; inset-inline-start: 0;">Near</button>
        <button id="far" style="position: absolute; inset-block-start: 300px; inset-inline-start: 320px;">
          Far
        </button>
        <lr-popover open for="far" placement="bottom-start"
          ><button slot="trigger">Open</button><p>Details</p></lr-popover
        >
      </div>
    `)) as HTMLElement;
    const popover = frame.querySelector('lr-popover') as LyraPopover;
    const popup = popover.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    const far = frame.querySelector('#far') as HTMLElement;
    await waitForOverlayPosition(
      popover,
      () => Math.abs(popup.getBoundingClientRect().left - far.getBoundingClientRect().left) <= 2,
    );
    expect(popup.getBoundingClientRect().left).to.be.closeTo(far.getBoundingClientRect().left, 2);
  });

  it('gives lr-tooltip the same arrow, skidding and `for` surface', async () => {
    const frame = (await fixture(html`
      <div>
        <button id="tip-anchor" style="position: absolute; inset-block-start: 280px; inset-inline-start: 300px;">
          Anchor
        </button>
        <lr-tooltip open manual for="tip-anchor" placement="bottom-start" show-delay="0"
          >Info<button slot="trigger">Help</button></lr-tooltip
        >
      </div>
    `)) as HTMLElement;
    const tooltip = frame.querySelector('lr-tooltip') as LyraTooltip;
    const popup = tooltip.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    const anchor = frame.querySelector('#tip-anchor') as HTMLElement;
    await waitForOverlayPosition(
      tooltip,
      () => Math.abs(popup.getBoundingClientRect().left - anchor.getBoundingClientRect().left) <= 2,
    );
    expect(tooltip.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(1);
    expect(popup.getBoundingClientRect().left).to.be.closeTo(anchor.getBoundingClientRect().left, 2);
  });

  it('is accessible with an arrow rendered', async () => {
    const popover = (await fixture(
      html`<lr-popover open aria-label="Details"
        ><button slot="trigger">Open</button><p>Details</p></lr-popover
      >`,
    )) as LyraPopover;
    await popover.updateComplete;
    expect(popover.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(1);
    await expect(popover).to.be.accessible();
  });
});

describe('lr-tooltip trigger and delays', () => {
  it('defaults to hover and focus, matching the previous behaviour', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    // String()-wrapped: while `trigger` was still the private slotted-element state, a failing
    // assertion here would have handed chai a DOM node and hung the whole file (see
    // docs/agents/testing.md).
    expect(String(el.trigger)).to.equal('hover focus');
    const trigger = el.querySelector('button') as HTMLButtonElement;

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open, 'hover').to.be.true;
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    await el.updateComplete;
    expect(el.open).to.be.false;

    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(el.open, 'focus').to.be.true;
  });

  it('opens on click and only on click when trigger="click"', async () => {
    const el = (await fixture(
      html`<lr-tooltip trigger="click" show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open, 'hover must not open a click tooltip').to.be.false;

    trigger.click();
    await el.updateComplete;
    expect(el.open).to.be.true;

    trigger.click();
    await el.updateComplete;
    expect(el.open, 'a second click closes it again').to.be.false;
  });

  it('honours a single trigger keyword, ignoring the other interaction', async () => {
    const el = (await fixture(
      html`<lr-tooltip trigger="focus" show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.be.false;

    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(el.open).to.be.true;
  });

  it('ignores every interaction under trigger="manual", exactly like the manual boolean', async () => {
    const el = (await fixture(
      html`<lr-tooltip trigger="manual" show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await focusByKeyboard(trigger);
    trigger.click();
    await el.updateComplete;
    expect(el.open).to.be.false;

    el.show();
    await el.updateComplete;
    expect(el.open, 'manual still opens programmatically').to.be.true;
  });

  it('delays showing and hiding independently', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="60" hide-delay="120">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open, 'show-delay has not elapsed yet').to.be.false;
    await waitUntil(() => el.open, 'show-delay elapsed', { timeout: 2000 });
    expect(el.open).to.be.true;

    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    await el.updateComplete;
    expect(el.open, 'hide-delay has not elapsed yet').to.be.true;
    await waitUntil(() => !el.open, 'hide-delay elapsed', { timeout: 2000 });
    expect(el.open).to.be.false;
  });

  it('defaults hide-delay to 0, so blur closes immediately as it did before', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    expect(el.hideDelay).to.equal(0);
    expect(el.showDelay).to.equal(0);
    const trigger = el.querySelector('button') as HTMLButtonElement;
    await focusByKeyboard(trigger);
    await el.updateComplete;
    expect(el.open).to.be.true;
    trigger.blur();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('show() and hide() bypass both delays', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="5000" hide-delay="5000">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.true;
    el.hide();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('normalizes a non-finite hide-delay to the default instead of hanging open', async () => {
    const el = (await fixture(
      html`<lr-tooltip show-delay="0">Info<button slot="trigger">Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    el.hideDelay = Number.NaN;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.be.true;
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    await el.updateComplete;
    expect(el.open).to.be.false;
  });
});

describe('mapped popover and tooltip compatibility', () => {
  it('publishes the mapped popover open custom state', async function () {
    try {
      document.createElement('div').matches(':state(open)');
    } catch {
      this.skip();
    }
    const el = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    expect(el.matches(':state(open)')).to.equal(false);
    await el.show();
    expect(el.matches(':state(open)')).to.equal(true);
    await el.hide();
    expect(el.matches(':state(open)')).to.equal(false);
  });

  it('uses mapped defaults while dropdown keeps its action-menu defaults', async () => {
    const popover = (await fixture(
      html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const tooltip = (await fixture(
      html`<lr-tooltip><button slot="trigger">Help</button>Helpful context</lr-tooltip>`,
    )) as LyraTooltip;
    const dropdown = (await fixture(
      html`<lr-dropdown><button slot="trigger">Menu</button><span>Item</span></lr-dropdown>`,
    )) as LyraDropdown;

    expect(popover.placement).to.equal('top');
    expect(popover.distance).to.equal(8);
    expect(popover.withoutArrow).to.equal(false);
    expect(tooltip.placement).to.equal('top');
    expect(tooltip.distance).to.equal(8);
    expect(tooltip.withoutArrow).to.equal(false);
    expect(dropdown.placement).to.equal('bottom-start');
    expect(dropdown.distance).to.equal(0);
    expect(dropdown.withoutArrow).to.equal(false);
  });

  it('supports the Shoelace default-trigger plus content slot shape', async () => {
    const el = (await fixture(html`
      <lr-tooltip show-delay="0">
        <button id="default-trigger">Help</button>
        <span slot="content">Default-trigger help</span>
      </lr-tooltip>
    `)) as LyraTooltip;
    const trigger = el.querySelector('#default-trigger') as HTMLButtonElement;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;

    const triggerSlot = el.shadowRoot!.querySelector('[part="trigger"] slot:not([name])') as HTMLSlotElement;
    const contentSlot = el.shadowRoot!.querySelector('[part="body"] slot[name="content"]') as HTMLSlotElement;
    const assignedTriggers = triggerSlot.assignedElements();
    expect(assignedTriggers.length).to.equal(1);
    expect(assignedTriggers[0] === trigger).to.equal(true);
    expect(contentSlot.assignedElements()[0]?.textContent).to.equal('Default-trigger help');
    expect(el.open).to.equal(true);
    expect(trigger.getAttribute('aria-describedby')).to.not.equal(null);
  });

  it('retains the Web Awesome named-trigger plus default-content shape', async () => {
    const el = (await fixture(html`
      <lr-tooltip open manual>
        <button slot="trigger">Help</button>
        <span id="named-content">Named-trigger help</span>
      </lr-tooltip>
    `)) as LyraTooltip;
    await el.updateComplete;
    const contentSlot = el.shadowRoot!.querySelector('[part="body"] slot:not([name])') as HTMLSlotElement;
    expect(contentSlot.assignedElements()[0]?.id).to.equal('named-content');
    expect(el.shadowRoot!.querySelector('[part="trigger"] slot[name="trigger"]')).to.exist;
  });

  it('accepts content as an attribute fallback in default-trigger mode', async () => {
    const el = (await fixture(html`
      <lr-tooltip open manual content="Attribute help"><button>Help</button></lr-tooltip>
    `)) as LyraTooltip;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="body"]')?.textContent?.trim()).to.equal('Attribute help');
  });

  it('supports disabled, without-arrow, hoist, and their unset regressions', async () => {
    const el = (await fixture(html`
      <lr-tooltip disabled without-arrow hoist show-delay="0" content="Help"><button>Help</button></lr-tooltip>
    `)) as LyraTooltip;
    const trigger = el.querySelector('button') as HTMLButtonElement;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect((el.shadowRoot!.querySelector('[part~="arrow"]')) === (null)).to.equal(true);

    el.disabled = false;
    el.withoutArrow = false;
    el.hoist = false;
    await el.updateComplete;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part~="arrow"]')).to.exist;
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="popup"]')!).position).to.equal('absolute');
  });

  it('positions against explicit anchor properties ahead of id aliases and triggers', async () => {
    const frame = await fixture<HTMLElement>(html`
      <div>
        <button id="near" style="position: fixed; inset-block-start: 20px; inset-inline-start: 20px;">Near</button>
        <button id="far" style="position: fixed; inset-block-start: 240px; inset-inline-start: 260px;">Far</button>
        <lr-popover open for="near" placement="bottom-start">
          <button slot="trigger">Open</button><p>Details</p>
        </lr-popover>
      </div>
    `);
    const popover = frame.querySelector('lr-popover') as LyraPopover;
    const far = frame.querySelector('#far') as HTMLElement;
    popover.anchor = far;
    await waitForOverlayPosition(
      popover,
      (popup) => Math.abs(popup.getBoundingClientRect().left - far.getBoundingClientRect().left) <= 2,
    );
    expect(
      (popover.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement).getBoundingClientRect().left,
    ).to.be.closeTo(far.getBoundingClientRect().left, 2);
  });

  it('publishes additive mapped parts without removing the stable popup/base/tooltip seams', async () => {
    const popover = (await fixture(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    )) as LyraPopover;
    const tooltip = (await fixture(
      html`<lr-tooltip open manual content="Help"><button>Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const popoverParts = popover.shadowRoot!.querySelector('[part~="popup"]')!.getAttribute('part')!.split(/\s+/);
    const tooltipParts = tooltip.shadowRoot!.querySelector('[part~="popup"]')!.getAttribute('part')!.split(/\s+/);
    expect(popoverParts).to.include.members(['popup', 'dialog', 'popup__popup']);
    expect(popover.shadowRoot!.querySelector('[part~="body"]')).to.exist;
    expect(popover.shadowRoot!.querySelector('[part~="popup__arrow"]')).to.exist;
    expect(tooltipParts).to.include.members(['popup', 'base', 'tooltip', 'base__popup', 'tooltip__popup']);
    expect(tooltip.shadowRoot!.querySelector('[part~="tooltip__arrow"]')).to.exist;
    expect(tooltip.shadowRoot!.querySelector('[part~="body"]')).to.exist;
    expect(tooltip.shadowRoot!.querySelector('[part~="base__arrow"]')).to.exist;
  });

  it('returns promises that settle after the matching tooltip after-event', async () => {
    const el = (await fixture(
      html`<lr-tooltip manual content="Help"><button>Help</button></lr-tooltip>`,
    )) as LyraTooltip;
    const order: string[] = [];
    el.addEventListener('lr-after-show', () => order.push('after-show'));
    el.addEventListener('lr-after-hide', () => order.push('after-hide'));
    const shown = el.show().then(() => order.push('show-promise'));
    await shown;
    const hidden = el.hide().then(() => order.push('hide-promise'));
    await hidden;
    expect(order).to.deep.equal(['after-show', 'show-promise', 'after-hide', 'hide-promise']);
  });
});

describe('public animation registry integration', () => {
  it('resolves the popover, tooltip, and dropdown namespaces and preserves lifecycle promises when motion is disabled', async () => {
    const cases = [
      {
        namespace: 'popover',
        element: (await fixture(
          html`<lr-popover><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
        )) as LyraPopover,
      },
      {
        namespace: 'tooltip',
        element: (await fixture(
          html`<lr-tooltip manual content="Help"><button>Help</button></lr-tooltip>`,
        )) as LyraTooltip,
      },
      {
        namespace: 'dropdown',
        element: (await fixture(
          html`<lr-dropdown><button slot="trigger">Actions</button><button role="menuitem">Item</button></lr-dropdown>`,
        )) as LyraDropdown,
      },
    ];

    for (const { namespace, element } of cases) {
      const showName = `${namespace}.show`;
      const hideName = `${namespace}.hide`;
      const releaseShow = setAnimation(element, showName, {
        keyframes: [{ opacity: 0.2 }, { opacity: 0.8 }],
        options: { duration: 10_000 },
      });
      const releaseHide = setAnimation(element, hideName, null);
      const order: string[] = [];
      element.addEventListener('lr-after-show', () => order.push('after-show'));
      element.addEventListener('lr-after-hide', () => order.push('after-hide'));
      try {
        const shown = element.show().then(() => order.push('show-promise'));
        await element.updateComplete;
        const popup = element.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
        await waitUntil(
          () => popup.getAnimations().some((animation) => animation.id === showName),
          `${showName} registry animation did not start`,
          { timeout: 5000 },
        );
        const nativeAnimation = popup.getAnimations().find((animation) => animation.id === showName);
        expect(nativeAnimation?.id).to.equal(showName);
        const effect = nativeAnimation?.effect;
        if (!(effect instanceof KeyframeEffect)) {
          throw new Error(`expected ${showName} to use a KeyframeEffect`);
        }
        expect(String(effect.getKeyframes()[0]?.['opacity'])).to.equal('0.2');
        nativeAnimation?.finish();
        await shown;

        await element.hide().then(() => order.push('hide-promise'));
        expect(order).to.deep.equal(['after-show', 'show-promise', 'after-hide', 'hide-promise']);
        expect(popup.getAnimations().some((animation) => animation.id === hideName)).to.equal(false);
      } finally {
        releaseHide();
        releaseShow();
      }
    }
  });
});

describe('top-layer escape specifics', () => {
  for (const strategy of ['fixed', 'absolute'] as const) {
    it(`promotes a trapped hover bridge with a ${strategy} popup so the gap stays hoverable`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="transform: translateY(0); padding: 40px">
          <lr-popover data-lr-theme-scope trigger="hover" hover-bridge distance="16" positioning-strategy=${strategy}
            style="--lr-transition-fast: 0ms">
            <button slot="trigger">Hover me</button>
            <p>Details</p>
          </lr-popover>
        </div>
      `);
      const el = wrapper.querySelector('lr-popover') as LyraPopover;
      await el.show();
      const popup = positionedPopup(el);
      await waitUntil(() => hasFinitePosition(popup), 'placed');
      const bridge = el.shadowRoot!.querySelector<HTMLElement>('[part~="hover-bridge"]')!;
      await waitUntil(
        () => bridge.style.getPropertyValue('--lr-positioner-hover-bridge-top-left-x') !== '',
        'the bridge quad is written',
      );
      expect(bridge.matches(':popover-open'), 'the fixed bridge is trapped too, so it is promoted').to.equal(true);
      expect(popup.matches(':popover-open')).to.equal(strategy === 'fixed');
      const trigger = el.querySelector('button')!.getBoundingClientRect();
      const popupRect = popup.getBoundingClientRect();
      const x = trigger.left + trigger.width / 2;
      const y = (trigger.bottom + popupRect.top) / 2;
      expect(popupRect.top - trigger.bottom, 'a real gap separates trigger and popup').to.be.greaterThan(4);
      const hit = el.shadowRoot!.elementFromPoint(x, y);
      expect(hit?.getAttribute('part')).to.equal('hover-bridge');
      await el.hide();
    });
  }

  it('rests an open popup at transform: none so a nested fixed surface is not trapped', async () => {
    const el = await fixture<LyraPopover>(html`
      <lr-popover data-lr-theme-scope style="--lr-transition-fast: 0ms">
        <button slot="trigger">Open</button>
        <div id="probe" style="position: fixed; left: 0; top: 0; inline-size: 4px; block-size: 4px"></div>
      </lr-popover>
    `);
    await el.show();
    const popup = positionedPopup(el);
    await waitUntil(() => hasFinitePosition(popup));
    expect(getComputedStyle(popup).transform).to.equal('none');
    const probe = el.querySelector('#probe')!.getBoundingClientRect();
    expect(probe.left).to.be.closeTo(0, 0.5);
    expect(probe.top).to.be.closeTo(0, 0.5);
    await el.hide();
  });

  it('rests an open submenu surface at transform: none', async () => {
    await import('../../lr-menu-item.js');
    const el = await fixture<LyraDropdown>(html`
      <lr-dropdown data-lr-theme-scope style="--lr-transition-fast: 0ms">
        <button slot="trigger">Actions</button>
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu slot="submenu"><lr-menu-item value="email">Email</lr-menu-item></lr-menu>
        </lr-menu-item>
      </lr-dropdown>
    `);
    await el.show();
    const share = el.querySelector('#share') as HTMLElement & { openSubmenu(focus?: string): void; submenuOpen: boolean };
    share.openSubmenu('first');
    await waitUntil(() => share.submenuOpen);
    const submenu = share.querySelector('lr-menu[slot="submenu"]') as LyraMenu;
    await waitUntil(() => submenu.shadowRoot?.querySelector('.submenu-surface.open'), 'submenu surface open');
    const surface = submenu.shadowRoot!.querySelector<HTMLElement>('.submenu-surface.open')!;
    await waitUntil(() => getComputedStyle(surface).transform === 'none', 'the open submenu rests at none');
    await el.hide({ focusTrigger: false });
  });
});
