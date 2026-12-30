import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { setAnimation } from '../../../utilities/animation-registry.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import '../../lr-button.js';
import '../../lr-dropdown.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import type { LyraDropdown } from './dropdown.class.js';
import type { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';

const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function popupOf(host: HTMLElement): HTMLElement {
  return host.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
}

async function waitPositioned(host: HTMLElement): Promise<void> {
  const popup = popupOf(host);
  await waitUntil(
    () =>
      !popup.hidden &&
      !popup.hasAttribute('data-hidden') &&
      popup.style.left !== '' &&
      getComputedStyle(popup).visibility === 'visible',
    'popup became visible and positioned',
  );
}

async function waitClosed(host: HTMLElement): Promise<void> {
  const popup = popupOf(host);
  await waitUntil(() => popup.hidden && popup.hasAttribute('data-hidden'), 'popup settled closed');
}

describe('overlay open/close forced style-read avoidance', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  it('eliminates redundant style, visibility, and eager arrow layout reads on lr-dropdown open/close', async () => {
    const dropdown = await fixture<LyraDropdown>(html`
      <lr-dropdown>
        <lr-button slot="trigger">Menu</lr-button>
        ${Array.from({ length: 10 }, (_, i) => html`<lr-dropdown-item value=${String(i)}>Item ${i}</lr-dropdown-item>`)}
      </lr-dropdown>
    `);
    await dropdown.updateComplete;
    await twoFrames();

    // Warm up one cycle so lazy positioner + inherited-context chunks are already loaded.
    dropdown.open = true;
    await waitPositioned(dropdown);
    dropdown.open = false;
    await waitClosed(dropdown);
    await twoFrames();

    const popup = popupOf(dropdown);
    const arrow = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="arrow"]')!;
    const trigger = dropdown.querySelector<HTMLElement>('lr-button')!;
    const items = new Set<Element>(dropdown.querySelectorAll('lr-dropdown-item'));

    let itemStyleReadsWhilePopupInert = 0;
    let hostStrategyReadsAfterUnhide = 0;
    let eagerArrowOffsetReadsBeforeConceal = 0;
    let closeTriggerCheckVisibilityCalls = 0;
    let popupVisibilityHiddenWrites = 0;
    let updatedSettled = false;
    let closing = false;

    const origComputed = window.getComputedStyle;
    const origCheckVis = Element.prototype.checkVisibility;
    const origSetProp = popup.style.setProperty;
    const offsetWidthDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!;

    const strategyDesc = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(Object.getPrototypeOf(dropdown)),
      'resolvedPositioningStrategy',
    )!;
    Object.defineProperty(dropdown, 'resolvedPositioningStrategy', {
      configurable: true,
      get() {
        if (!closing && !popup.hidden && popup.hasAttribute('data-hidden')) {
          hostStrategyReadsAfterUnhide += 1;
        }
        return strategyDesc.get!.call(this);
      },
    });

    window.getComputedStyle = function (this: Window, el: Element, pseudo?: string | null) {
      if (items.has(el) && dropdown.resolvedPlacement === null) {
        itemStyleReadsWhilePopupInert += 1;
      }
      return origComputed.call(this, el, pseudo);
    } as typeof window.getComputedStyle;

    Element.prototype.checkVisibility = function (this: Element, ...args) {
      if (closing && this === trigger) {
        closeTriggerCheckVisibilityCalls += 1;
      }
      return origCheckVis.apply(this, args);
    };

    popup.style.setProperty = function (this: CSSStyleDeclaration, prop: string, value: string | null, priority?: string) {
      if (!closing && prop === 'visibility' && value === 'hidden') {
        popupVisibilityHiddenWrites += 1;
      }
      return origSetProp.call(this, prop, value, priority);
    };

    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get() {
        if (this === arrow && !updatedSettled) {
          eagerArrowOffsetReadsBeforeConceal += 1;
        }
        return offsetWidthDesc.get!.call(this);
      },
    });

    try {
      dropdown.open = true;
      await dropdown.updateComplete;
      updatedSettled = true;
      await waitUntil(
        () => !popup.hidden && !popup.hasAttribute('data-hidden') && popup.style.left !== '',
        'dropdown opened and positioned',
      );
      await frame();
      closing = true;
      dropdown.open = false;
      await waitClosed(dropdown);
      await frame();
    } finally {
      delete (dropdown as unknown as Record<string, unknown>)['resolvedPositioningStrategy'];
      window.getComputedStyle = origComputed;
      Element.prototype.checkVisibility = origCheckVis;
      popup.style.setProperty = origSetProp;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidthDesc);
    }

    expect(
      popupVisibilityHiddenWrites,
      'subsequent opens with positioner loaded must not toggle inherited visibility: hidden on popup',
    ).to.equal(0);

    expect(
      itemStyleReadsWhilePopupInert,
      'contained lr-menu must not read item computed styles while dropdown popup is still inert/unpositioned',
    ).to.equal(0);
    expect(
      hostStrategyReadsAfterUnhide,
      'positioning strategy must be read before render() unhides the popup subtree',
    ).to.equal(0);
    expect(
      eagerArrowOffsetReadsBeforeConceal,
      'arrow tip allowance must be measured inside positioning rather than forcing a layout pass beforehand',
    ).to.equal(0);
    expect(
      closeTriggerCheckVisibilityCalls,
      'closing an unchanged trigger must not re-run checkVisibility via uncached trigger resolution',
    ).to.equal(0);
  });

  it('eliminates double content inspection, host visibility read, reduced-motion token read, direction read, and text-tooltip focus scan on lr-tooltip open/close', async () => {
    const tooltip = await fixture<LyraTooltip>(html`
      <lr-tooltip trigger="manual">
        <lr-button>Save</lr-button>
        <span slot="content">Short explanation of this entry.</span>
      </lr-tooltip>
    `);
    await tooltip.updateComplete;
    await twoFrames();

    // Warm up one cycle.
    tooltip.open = true;
    await waitPositioned(tooltip);
    tooltip.open = false;
    await waitClosed(tooltip);
    await twoFrames();

    const popup = popupOf(tooltip);
    const contentSpan = tooltip.querySelector<HTMLElement>('span[slot="content"]')!;
    const access = tooltip as unknown as { inspectContent: () => unknown };
    const origInspect = access.inspectContent.bind(tooltip);
    const origComputed = window.getComputedStyle;
    const origCheckVis = Element.prototype.checkVisibility;
    const dirDesc = Object.getOwnPropertyDescriptor(LyraElement.prototype, 'effectiveDirection')!;

    let inspectCalls = 0;
    let hostStyleReadsDuringInspect = 0;
    let inInspect = false;
    let popupStyleReadsAfterVisible = 0;
    let closeContentCheckVisibilityCalls = 0;
    let directionReads = 0;
    let closing = false;
    let visibleOnce = false;

    access.inspectContent = () => {
      inspectCalls += 1;
      inInspect = true;
      try {
        return origInspect();
      } finally {
        inInspect = false;
      }
    };

    Object.defineProperty(tooltip, 'effectiveDirection', {
      configurable: true,
      get() {
        directionReads += 1;
        return dirDesc.get!.call(this);
      },
    });

    window.getComputedStyle = function (this: Window, el: Element, pseudo?: string | null) {
      if (inInspect && el === tooltip && popup.hidden) hostStyleReadsDuringInspect += 1;
      if (visibleOnce && el === popup) popupStyleReadsAfterVisible += 1;
      return origComputed.call(this, el, pseudo);
    } as typeof window.getComputedStyle;

    Element.prototype.checkVisibility = function (this: Element, ...args) {
      if (closing && (this === popup || this === contentSpan)) {
        closeContentCheckVisibilityCalls += 1;
      }
      return origCheckVis.apply(this, args);
    };

    try {
      tooltip.open = true;
      await waitUntil(
        () => !popup.hidden && !popup.hasAttribute('data-hidden') && popup.style.left !== '',
        'tooltip opened and positioned',
      );
      visibleOnce = true;
      await frame();
      closing = true;
      tooltip.open = false;
      await waitClosed(tooltip);
      await frame();
    } finally {
      access.inspectContent = origInspect;
      delete (tooltip as unknown as Record<string, unknown>)['effectiveDirection'];
      window.getComputedStyle = origComputed;
      Element.prototype.checkVisibility = origCheckVis;
    }

    expect(inspectCalls, 'opening lr-tooltip must inspect content exactly once, not twice').to.equal(1);
    expect(
      hostStyleReadsDuringInspect,
      'inspectContent must use CSS visibility: inherit instead of reading getComputedStyle(host)',
    ).to.equal(0);
    expect(
      popupStyleReadsAfterVisible,
      'reduced-motion tooltip open/close without custom animation must not read popup computed styles',
    ).to.equal(0);
    expect(
      closeContentCheckVisibilityCalls,
      'closing a plain-text tooltip must not force checkVisibility via collectFocusableElements',
    ).to.equal(0);
    expect(
      directionReads,
      'default top placement with anchor arrow must not read effectiveDirection',
    ).to.equal(0);
  });

  it('skips hidden, disabled, inert, display:none, and visibility:hidden items when focusing lr-dropdown on open', async () => {
    const dropdown = await fixture<LyraDropdown>(html`
      <lr-dropdown>
        <button id="trig" slot="trigger">Actions</button>
        <lr-dropdown-item id="i0" disabled>Disabled</lr-dropdown-item>
        <lr-dropdown-item id="i1" hidden>Hidden attr</lr-dropdown-item>
        <lr-dropdown-item id="i2" inert>Inert</lr-dropdown-item>
        <lr-dropdown-item id="i3" style="display: none">Display none</lr-dropdown-item>
        <lr-dropdown-item id="i4" style="visibility: hidden">Visibility hidden</lr-dropdown-item>
        <lr-dropdown-item id="i5">First visible</lr-dropdown-item>
        <lr-dropdown-item id="i6">Last visible</lr-dropdown-item>
        <lr-dropdown-item id="i7" style="display: none">Trailing display none</lr-dropdown-item>
        <lr-dropdown-item id="i8" style="visibility: hidden">Trailing visibility hidden</lr-dropdown-item>
      </lr-dropdown>
    `);
    await dropdown.updateComplete;
    const trigger = dropdown.querySelector<HTMLButtonElement>('#trig')!;
    await focusByKeyboard(trigger);

    // Default open (Enter) lands on #i5.
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => document.activeElement?.id === 'i5', 'first truly visible item focused');
    expect(dropdown.querySelector<HTMLElement>('#i5')!.tabIndex).to.equal(0);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !dropdown.open && document.activeElement === trigger, 'closed and returned to trigger');

    // ArrowUp opens and lands on #i6, skipping trailing display:none and visibility:hidden rows.
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => document.activeElement?.id === 'i6', 'last truly visible item focused');
    expect(dropdown.querySelector<HTMLElement>('#i6')!.tabIndex).to.equal(0);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !dropdown.open && document.activeElement === trigger);
  });

  it('preserves RTL placement mirroring, arrow alignment, and live dir changes on dropdown and tooltip', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="padding: 160px;">
        <lr-dropdown placement="right-start">
          <button slot="trigger">Menu</button>
          <lr-dropdown-item value="a">Alpha</lr-dropdown-item>
        </lr-dropdown>
        <lr-tooltip trigger="manual" placement="right" arrow-placement="start">
          <button>Info</button>
          <span slot="content">Details</span>
        </lr-tooltip>
      </div>
    `);
    const dropdown = wrap.querySelector<LyraDropdown>('lr-dropdown')!;
    const tooltip = wrap.querySelector<LyraTooltip>('lr-tooltip')!;
    await Promise.all([dropdown.updateComplete, tooltip.updateComplete]);

    dropdown.open = true;
    await waitPositioned(dropdown);
    expect(dropdown.resolvedPlacement?.startsWith('left')).to.equal(true);

    // Live dir change from rtl -> ltr while open must mirror back to right.
    wrap.dir = 'ltr';
    await waitUntil(() => dropdown.resolvedPlacement?.startsWith('right') === true, 'dropdown mirrored on live dir change');
    dropdown.open = false;
    await waitClosed(dropdown);

    wrap.dir = 'rtl';
    await twoFrames();
    tooltip.open = true;
    await waitPositioned(tooltip);
    const tipPopup = popupOf(tooltip);
    const tipTrigger = tooltip.querySelector('button')!;
    expect(tipPopup.getBoundingClientRect().right).to.be.at.most(tipTrigger.getBoundingClientRect().left + 2);
    tooltip.open = false;
    await waitClosed(tooltip);
  });

  it('moves an open centered popup with skidding when the text direction changes', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="display: grid; justify-items: center; gap: 120px; padding: 40px 0;">
        <lr-popover placement="bottom" skidding="40"><button slot="trigger">Open</button>Body</lr-popover>
        <lr-tooltip trigger="manual" placement="bottom" skidding="40">
          <button>Info</button><span slot="content">Details</span>
        </lr-tooltip>
      </div>
    `);
    // The anchors are centered: a direction change does not move them, which would place the popup anyway.
    for (const host of [
      wrap.querySelector<LyraPopover>('lr-popover')!,
      wrap.querySelector<LyraTooltip>('lr-tooltip')!,
    ]) {
      wrap.dir = 'rtl';
      await host.updateComplete;
      host.open = true;
      await waitPositioned(host);
      const shift = (): number => {
        const popup = popupOf(host).getBoundingClientRect();
        const anchor = host.querySelector('button')!.getBoundingClientRect();
        return popup.left + popup.width / 2 - (anchor.left + anchor.width / 2);
      };
      expect(shift(), `${host.localName} rtl`).to.be.closeTo(-40, 2);
      wrap.dir = 'ltr';
      await waitUntil(() => Math.abs(shift() - 40) <= 2, `${host.localName} follows the new direction`);
      host.open = false;
      await waitClosed(host);
    }
  });

  it('honours cascading --lr-positioning-strategy, top-layer escape under transformed ancestors, and dropdown arrow tip offset', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="--lr-positioning-strategy: fixed; transform: translate3d(10px, 10px, 0); overflow: hidden; height: 70px; padding: 12px;">
        <lr-dropdown>
          <button slot="trigger">Menu</button>
          <lr-dropdown-item value="a">Alpha</lr-dropdown-item>
          <lr-dropdown-item value="b">Bravo</lr-dropdown-item>
        </lr-dropdown>
      </div>
    `);
    const dropdown = wrap.querySelector<LyraDropdown>('lr-dropdown')!;
    await dropdown.updateComplete;
    dropdown.open = true;
    await waitPositioned(dropdown);

    const popup = popupOf(dropdown);
    const triggerRect = dropdown.querySelector('button')!.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    expect(popup.style.position).to.equal('fixed');
    if (typeof popup.showPopover === 'function') {
      expect(popup.hasAttribute('data-lr-top-layer')).to.equal(true);
    }
    // Default arrow adds a tip allowance so the popup panel sits clear of the trigger edge.
    const withArrowGap = popupRect.top - triggerRect.bottom;
    expect(withArrowGap).to.be.greaterThan(2);

    dropdown.withoutArrow = true;
    await dropdown.updateComplete;
    await twoFrames();
    const flushGap = popup.getBoundingClientRect().top - triggerRect.bottom;
    expect(flushGap).to.be.lessThan(withArrowGap);
    dropdown.open = false;
    await waitClosed(dropdown);
  });

  it('preserves tooltip visibility inheritance under external-trigger, overflowing body detection, and hover timing', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <button id="ext-btn">External</button>
        <div id="vis-wrap" style="visibility: hidden">
          <lr-tooltip id="ext-tip" for="ext-btn" trigger="manual">
            <span>Hidden inherited</span>
            <span style="visibility: visible">Shown override</span>
          </lr-tooltip>
        </div>
        <lr-tooltip id="hover-tip" trigger="hover" show-delay="25" hide-delay="0">
          <button slot="trigger" id="hover-btn">Hover</button>
          <span>Hover body</span>
        </lr-tooltip>
      </div>
    `);
    const extTip = wrap.querySelector<LyraTooltip>('#ext-tip')!;
    await extTip.updateComplete;
    extTip.open = true;
    const extPopup = popupOf(extTip);
    await waitUntil(() => !extPopup.hidden && !extPopup.hasAttribute('data-hidden') && extPopup.style.left !== '');
    const proxy = extTip.querySelector('[data-lyra-tooltip-description]')!;
    expect(proxy.textContent).to.equal('Shown override');
    extTip.open = false;
    await waitClosed(extTip);

    const hoverTip = wrap.querySelector<LyraTooltip>('#hover-tip')!;
    const hoverBtn = wrap.querySelector<HTMLButtonElement>('#hover-btn')!;
    hoverBtn.dispatchEvent(new MouseEvent('mouseenter'));
    expect(hoverTip.open, 'respects show-delay before opening').to.equal(false);
    await waitUntil(() => hoverTip.open, 'opens after hover show-delay');
    hoverBtn.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }));
    await waitUntil(() => !hoverTip.open, 'closes on mouseleave');
  });

  it('invalidates cached popover trigger when the inner button becomes disabled before close', async () => {
    const popover = await fixture<LyraPopover>(html`
      <lr-popover>
        <div slot="trigger">
          <button id="first">First</button>
          <button id="second">Second</button>
        </div>
        <button id="inside">Inside</button>
      </lr-popover>
    `);
    await popover.updateComplete;
    const first = popover.querySelector<HTMLButtonElement>('#first')!;
    const second = popover.querySelector<HTMLButtonElement>('#second')!;
    await focusByKeyboard(first);
    await popover.show();
    await waitPositioned(popover);
    popover.querySelector<HTMLButtonElement>('#inside')!.focus();
    first.disabled = true;
    await frame();
    await popover.hide({ focusTrigger: true });
    await waitUntil(() => document.activeElement === second, 'focus falls through to surviving trigger button');
  });

  it('still selects rtlKeyframes and honours registered animations under reduced motion', async () => {
    const tooltip = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-tooltip data-lr-theme-scope trigger="manual" style="--lr-transition-fast: 180ms">
          <button slot="trigger">Tip</button>
          <span>Body</span>
        </lr-tooltip>
      </div>
    `);
    const tip = tooltip.querySelector<LyraTooltip>('lr-tooltip')!;
    await tip.updateComplete;
    const popup = popupOf(tip);
    let capturedKeyframes: Keyframe[] | undefined;
    const origAnimate = popup.animate.bind(popup);
    popup.animate = ((keyframes: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) => {
      capturedKeyframes = keyframes as Keyframe[];
      return origAnimate(keyframes, options);
    }) as typeof popup.animate;
    const cleanup = setAnimation(tip, 'tooltip.show', {
      keyframes: [{ opacity: 0, transform: 'translateX(4px)' }, { opacity: 1, transform: 'translateX(0)' }],
      rtlKeyframes: [{ opacity: 0, transform: 'translateX(-4px)' }, { opacity: 1, transform: 'translateX(0)' }],
      options: { duration: 180 },
    });
    try {
      await tip.show();
      await waitPositioned(tip);
      expect(capturedKeyframes?.[0]?.['transform']).to.equal('translateX(-4px)');
      await tip.hide();
    } finally {
      popup.animate = origAnimate;
      cleanup();
    }
  });
});
