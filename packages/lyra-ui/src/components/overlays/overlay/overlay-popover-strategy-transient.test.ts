import { aTimeout, fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import type { LyraDropdown } from './dropdown.class.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { type PositionedOverlay, positionedPopup, waitForOverlayPosition, composedPopoverTriggerTag } from '../../../../test/overlay-fixtures.js';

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

describe('lr-dropdown arrow and hyphenated popup parts', () => {
  it('shows its arrow by default and hides it with without-arrow', async () => {
    let bare!: LyraDropdown;
    let opted!: LyraDropdown;
    bare = await fixture<LyraDropdown>(
      html`<lr-dropdown open><button slot="trigger">Menu</button><button>Action</button></lr-dropdown>`,
    );
    opted = await fixture<LyraDropdown>(
      html`<lr-dropdown open without-arrow><button slot="trigger">Menu</button><button>Action</button></lr-dropdown>`,
    );
    expect(bare.withoutArrow).to.equal(false);
    expect(bare.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(1);
    expect(opted.withoutArrow).to.equal(true);
    expect(opted.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(0);
    const arrow = bare.shadowRoot!.querySelector('[part~="arrow"]')!;
    expect(arrow.getAttribute('part')!.split(/\s+/)).to.include.members(['arrow', 'popup-arrow']);
    bare.withoutArrow = true;
    await bare.updateComplete;
    expect(bare.shadowRoot!.querySelectorAll('[part~="arrow"]').length).to.equal(0);
  });

  it('carries popup-popup without popup__popup, while lr-popover keeps its mapped names only', async () => {
    const dropdown = await fixture<LyraDropdown>(
      html`<lr-dropdown open><button slot="trigger">Menu</button><button>Action</button></lr-dropdown>`,
    );
    const popover = await fixture<LyraPopover>(
      html`<lr-popover open><button slot="trigger">Open</button><p>Details</p></lr-popover>`,
    );
    const partsOf = (el: Element, selector: string): string[] =>
      el.shadowRoot!.querySelector(selector)!.getAttribute('part')!.split(/\s+/);
    expect(partsOf(dropdown, '[part~="popup"]')).to.include.members(['popup-popup']);
    expect(partsOf(dropdown, '[part~="popup"]')).to.not.include('popup__popup');
    expect(partsOf(dropdown, '[part~="arrow"]')).to.not.include('popup__arrow');
    expect(partsOf(popover, '[part~="popup"]')).to.include('popup__popup');
    expect(partsOf(popover, '[part~="popup"]')).to.not.include('popup-popup');
    expect(partsOf(popover, '[part~="arrow"]')).to.not.include('popup-arrow');
  });
});

describe('lr-tooltip background custom property', () => {
  for (const [name, style] of [
    ['canonical --lr-tooltip-bg', '--lr-tooltip-bg: rgb(1, 2, 3);'],
    ['retired --lr-tooltip-background', '--lr-tooltip-background: rgb(1, 2, 3);'],
    ['canonical over retired', '--lr-tooltip-bg: rgb(1, 2, 3); --lr-tooltip-background: rgb(9, 9, 9);'],
  ] as const) {
    it(`paints the bubble and its arrow from ${name}`, async () => {
      const el = await fixture<LyraTooltip>(
        html`<lr-tooltip open style=${style}><button slot="trigger">Help</button>Explanation</lr-tooltip>`,
      );
      const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const arrow = el.shadowRoot!.querySelector<HTMLElement>('[part~="arrow"]')!;
      expect(getComputedStyle(popup).backgroundColor === 'rgb(1, 2, 3)').to.equal(!name.startsWith('retired'));
      expect(getComputedStyle(arrow).backgroundColor === 'rgb(1, 2, 3)').to.equal(!name.startsWith('retired'));
    });
  }
});

describe('popover strategy, transient state, and external anchor teardown', () => {
  it('releases top-layer promotion when positioning-strategy switches from fixed to absolute while open inside a transformed ancestor', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="transform: translateZ(0); position: relative; padding: 3rem;">
        <lr-popover positioning-strategy="fixed" style="--show-duration: 0ms; --hide-duration: 0ms">
          <button slot="trigger">Open</button>
          <p>Details</p>
        </lr-popover>
      </div>
    `);
    const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const popup = positionedPopup(el);
    await el.show();
    await waitForOverlayPosition(el);
    if (!popup.matches(':popover-open')) return;
    expect(popup.hasAttribute('data-lr-top-layer')).to.equal(true);

    el.positioningStrategy = 'absolute';
    await el.updateComplete;
    await waitUntil(() => !popup.hasAttribute('data-lr-top-layer'), 'top-layer promotion was not released');
    expect(popup.matches(':popover-open')).to.equal(false);
    expect(popup.hasAttribute('popover')).to.equal(false);
    expect(getComputedStyle(popup).position).to.equal('absolute');
  });

  it('cancels a pending delayed open when disabled becomes true while closed', async () => {
    const el = await fixture<LyraPopover>(html`
      <lr-popover trigger="hover" show-delay="60" style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Hover</button>
        <p>Preview</p>
      </lr-popover>
    `);
    await nextFrame();
    const trigger = el.querySelector<HTMLButtonElement>('[slot="trigger"]')!;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    el.disabled = true;
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    // wait-reason: wait past the original 60ms show-delay to prove the cancelled timer never fires
    await aTimeout(110);
    expect(el.open).to.equal(false);
  });

  it('does not leak openedByInteraction when a transient open is vetoed', async () => {
    const el = await fixture<LyraPopover>(html`
      <lr-popover trigger="hover" style="--show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Hover</button>
        <button id="inside" autofocus>Inside</button>
      </lr-popover>
    `);
    await nextFrame();
    const trigger = el.querySelector<HTMLButtonElement>('[slot="trigger"]')!;
    const inside = el.querySelector<HTMLButtonElement>('#inside')!;
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(el.open).to.equal(false);

    await el.show();
    await waitForOverlayPosition(el);
    await waitUntil(() => document.activeElement === inside, 'subsequent programmatic show should honor autofocus');
  });

  it('does not convert an already-open programmatic popover into an interaction-opened surface on hover', async () => {
    await resetMouse();
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-popover trigger="hover" show-delay="40" style="--show-duration: 0ms; --hide-duration: 0ms">
          <button slot="trigger">Hover</button>
          <button id="inside">Inside</button>
        </lr-popover>
        <button id="outside">Outside</button>
      </div>
    `);
    await nextFrame();
    const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const trigger = el.querySelector<HTMLButtonElement>('[slot="trigger"]')!;
    const inside = el.querySelector<HTMLButtonElement>('#inside')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;

    // Arm a delayed hover open, then open programmatically before it fires, and also hover once open.
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await el.show();
    await waitForOverlayPosition(el);
    // wait-reason: wait past the 40ms show-delay to ensure the queued timer does not mutate the open popover
    await aTimeout(100);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));

    await focusByKeyboard(inside);
    await focusByKeyboard(outside);
    await el.updateComplete;
    expect(el.open, 'leaving focus inside a programmatically opened hover popover must not dismiss it').to.equal(true);
  });

  for (const mode of ['for', 'forElement'] as const) {
    it(`closes an open popover in a single render without change-in-update when ${mode} is cleared`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <button id="ext-anchor">External anchor</button>
          <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
            <p>Anchored details</p>
          </lr-popover>
        </div>
      `);
      const anchor = wrapper.querySelector<HTMLButtonElement>('#ext-anchor')!;
      const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
      if (mode === 'for') el.for = 'ext-anchor';
      else el.forElement = anchor;
      await el.updateComplete;

      await el.show();
      await waitForOverlayPosition(el);
      expect(el.open).to.equal(true);

      const originalWarn = console.warn;
      const warnings: string[] = [];
      console.warn = (...args: unknown[]) => {
        warnings.push(args.map(String).join(' '));
        originalWarn.apply(console, args);
      };
      try {
        const afterHide = oneEvent(el, 'lr-after-hide');
        if (mode === 'for') el.for = '';
        else el.forElement = null;
        const settledInOneRender = await el.updateComplete;
        expect(settledInOneRender, 'clearing the anchor should not schedule a follow-up update from updated()').to.equal(true);
        expect(el.open).to.equal(false);
        expect(warnings.filter((message) => message.includes('change-in-update'))).to.deep.equal([]);
        await afterHide;
      } finally {
        console.warn = originalWarn;
      }
      expect(anchor.hasAttribute('aria-expanded')).to.equal(false);
    });
  }
});

describe('template whitespace under a preserving white-space', () => {
  const cases = {
    'lr-popover': html`<lr-popover closable><button slot="trigger">Open</button><span>Body</span></lr-popover>`,
    'lr-popover with a hover bridge': html`<lr-popover trigger="click hover" hover-bridge><button slot="trigger">Open</button><span>Body</span></lr-popover>`,
    'lr-dropdown with an owned menu': html`<lr-dropdown aria-label="Actions"><button slot="trigger">Open</button><lr-menu-item>Copy</lr-menu-item></lr-dropdown>`,
    'lr-tooltip': html`<lr-tooltip><button>Open</button><span slot="content">Body</span></lr-tooltip>`,
    'lr-tooltip with a named trigger': html`<lr-tooltip><button slot="trigger">Open</button>Body</lr-tooltip>`,
  };
  for (const [name, template] of Object.entries(cases)) {
    it(`renders none of its own formatting: ${name}`, async () => {
      // The part rule covers a surface whose own white-space reset the application overrides.
      // The block margins leave room on both sides, so both twins resolve the same placement.
      const scope = await fixture<HTMLDivElement>(html`<div style="padding-block: 120px"
        ><style>.ws-pre > ::part(popup) { white-space: pre-wrap; }</style
        ><div class="ws-pre" style="white-space: pre-wrap">${template}</div
        ><div style="white-space: normal">${template}</div
      ></div>`);
      const [preserved, normal] = [...scope.querySelectorAll(':scope > div')] as [HTMLElement, HTMLElement];
      const el = preserved.querySelector('lr-popover, lr-dropdown, lr-tooltip') as PositionedOverlay;
      const twin = normal.querySelector('lr-popover, lr-dropdown, lr-tooltip') as PositionedOverlay;
      await el.updateComplete;
      await twin.updateComplete;
      expect(renderedTemplateWhitespace(el.shadowRoot!), 'closed').to.deep.equal([]);
      expect(preserved.getBoundingClientRect().height).to.be.closeTo(normal.getBoundingClientRect().height, 0.5);
      expect(el.getBoundingClientRect().width).to.be.closeTo(twin.getBoundingClientRect().width, 0.5);

      const size = async (overlay: PositionedOverlay): Promise<DOMRect> => {
        const shown = oneEvent(overlay, 'lr-after-show');
        void overlay.show();
        await shown;
        if (overlay === el) expect(renderedTemplateWhitespace(el.shadowRoot!), 'open').to.deep.equal([]);
        const rect = positionedPopup(overlay).getBoundingClientRect();
        const hidden = oneEvent(overlay, 'lr-after-hide');
        void overlay.hide();
        await hidden;
        return rect;
      };
      const open = await size(el);
      const expected = await size(twin);
      expect(open.height, 'surface height').to.be.closeTo(expected.height, 0.5);
      expect(open.width, 'surface width').to.be.closeTo(expected.width, 0.5);
    });
  }
});
