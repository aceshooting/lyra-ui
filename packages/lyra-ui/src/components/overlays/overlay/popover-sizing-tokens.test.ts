import { expect, fixture, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-popover.js';
import '../../lr-dropdown.js';
import '../../lr-dropdown-item.js';
import type { LyraPopover } from '../../lr-popover.js';
import type { LyraDropdown } from '../../lr-dropdown.js';

const NO_MOTION = '--lr-duration-base: 0ms; --lr-duration-fast: 0ms; --lr-transition-fast: 0ms; --show-duration: 0ms; --hide-duration: 0ms';

const popupOf = (el: LyraPopover): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

async function openPopover(tag: 'lr-popover' | 'lr-dropdown', attrs = '', style = ''): Promise<LyraPopover> {
  const body = tag === 'lr-dropdown' ? '<lr-dropdown-item>One</lr-dropdown-item>' : '<span>Hi</span>';
  const wrapper = await fixture<HTMLDivElement>(
    `<div style="padding: 40px"><${tag} ${attrs} style="${NO_MOTION}; ${style}"><button slot="trigger">Open</button>${body}</${tag}></div>`,
  );
  const el = wrapper.querySelector<LyraPopover>(tag)!;
  await el.updateComplete;
  await el.show();
  await waitUntil(() => popupOf(el).getBoundingClientRect().width > 0 && popupOf(el).style.left !== '', 'the popup is placed');
  return el;
}

async function close(el: LyraPopover): Promise<void> {
  await el.hide({ focusTrigger: false });
}

describe('lr-popover sizing tokens', () => {
  it('pads the content with --lr-overlay-content-padding, var(--lr-space-m) while unset', async () => {
    const el = await openPopover('lr-popover');
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
    const unset = getComputedStyle(content).paddingInlineStart;
    el.style.setProperty('--lr-overlay-content-padding', 'var(--lr-space-m)');
    const explicitDefault = getComputedStyle(content).paddingInlineStart;
    el.style.setProperty('--lr-overlay-content-padding', '3px 5px');
    const custom = [getComputedStyle(content).paddingBlockStart, getComputedStyle(content).paddingInlineStart];
    await close(el);
    expect(unset).to.equal(explicitDefault);
    expect(custom).to.deep.equal(['3px', '5px']);
  });

  for (const attrs of ['', 'without-arrow']) {
    it(`caps and scrolls the popover content ${attrs || 'with an arrow'}`, async () => {
      const el = await openPopover('lr-popover', attrs, '--lr-overlay-content-max-block-size: 64px');
      el.firstElementChild!.insertAdjacentHTML('afterend', '<div style="block-size:240px">Long details</div>');
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
      expect(content.clientHeight).to.equal(64);
      expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
      expect(getComputedStyle(content).overflowY).to.equal('auto');
      await close(el);
    });
  }

  it('offers an opt-in localized close action with cancellable dismissal and focus return', async () => {
    const el = await openPopover('lr-popover');
    expect(el.shadowRoot!.querySelector('[part="close-button"]') === null).to.equal(true);
    el.setAttribute('closable', '');
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
    expect(button.getAttribute('aria-label')).to.equal('Close');
    el.strings = { close: 'Dismiss details' };
    await el.updateComplete;
    expect(button.getAttribute('aria-label')).to.equal('Dismiss details');
    await expect(el).to.be.accessible();
    el.addEventListener('lr-hide', event => { event.preventDefault(); }, { once: true });
    button.click();
    expect(el.open).to.equal(true);
    const hidden = oneEvent(el, 'lr-after-hide');
    button.click();
    await hidden;
    expect(el.open).to.equal(false);
    expect(document.activeElement === el.querySelector('button[slot="trigger"]')).to.equal(true);
  });

  for (const tag of ['lr-popover', 'lr-dropdown'] as const) {
    it(`${tag}: sizes the popup with --lr-overlay-inline-size and floors it with --lr-overlay-min-inline-size`, async () => {
      const el = await openPopover(tag);
      const natural = popupOf(el).getBoundingClientRect().width;
      el.style.setProperty('--lr-overlay-min-inline-size', '300px');
      const floored = popupOf(el).getBoundingClientRect().width;
      el.style.removeProperty('--lr-overlay-min-inline-size');
      el.style.setProperty('--lr-overlay-inline-size', '250px');
      const sized = popupOf(el).getBoundingClientRect().width;
      await close(el);
      expect(natural).to.be.lessThan(250);
      expect(Math.round(floored)).to.equal(300);
      expect(Math.round(sized)).to.equal(250);
    });
  }

  it('lr-dropdown top-layer popup honours --lr-overlay-inline-size too', async () => {
    const el = await openPopover('lr-dropdown', 'top-layer', '--lr-overlay-inline-size: 250px');
    const width = popupOf(el).getBoundingClientRect().width;
    await close(el);
    expect(Math.round(width)).to.equal(250);
  });

  it('caps the min-inline-size floor at the available viewport space', async () => {
    const el = await openPopover('lr-popover', '', '--lr-overlay-min-inline-size: 5000px');
    const width = popupOf(el).getBoundingClientRect().width;
    await close(el);
    expect(width).to.be.at.most(window.innerWidth);
  });

  for (const tag of ['lr-popover', 'lr-dropdown'] as const) {
    it(`${tag}: full-width-trigger stretches the host, the trigger wrapper and the slotted trigger`, async () => {
      const wrapper = await fixture<HTMLDivElement>(
        `<div style="inline-size: 400px"><${tag} style="${NO_MOTION}"><button slot="trigger">Open</button><span>Hi</span></${tag}><${tag} full-width-trigger style="${NO_MOTION}"><button slot="trigger">Open</button><span>Hi</span></${tag}></div>`,
      );
      const [plain, full] = [...wrapper.querySelectorAll<LyraPopover | LyraDropdown>(tag)];
      await Promise.all([plain!.updateComplete, full!.updateComplete]);
      const width = (node: Element) => Math.round(node.getBoundingClientRect().width);
      const trigger = full!.shadowRoot!.querySelector('[part="trigger"]')!;
      expect(plain!.fullWidthTrigger).to.equal(false);
      expect(full!.fullWidthTrigger).to.equal(true);
      expect(width(plain!)).to.be.lessThan(400);
      expect([width(full!), width(trigger), width(full!.querySelector('button')!)]).to.deep.equal([400, 400, 400]);
    });
  }

  for (const tag of ['lr-popover', 'lr-dropdown'] as const) {
    it(`${tag}: resets inherited display/header typography on the popup while keeping author overrides on slotted content`, async () => {
      const body = tag === 'lr-dropdown'
        ? '<lr-dropdown-item>One</lr-dropdown-item>'
        : '<p id="prose">Explanation body copy that wraps normally.</p><span id="override" style="text-transform: uppercase; font-weight: 700">Loud</span>';
      const wrapper = await fixture<HTMLDivElement>(
        `<div style="text-transform: uppercase; white-space: nowrap; font-weight: 700; letter-spacing: 0.2em; text-align: right"><${tag} style="${NO_MOTION}"><button slot="trigger">Open</button>${body}</${tag}></div>`,
      );
      const el = wrapper.querySelector<LyraPopover>(tag)!;
      await el.updateComplete;
      await el.show();
      const popup = popupOf(el);
      await waitUntil(() => popup.getBoundingClientRect().width > 0 && popup.style.left !== '', 'the popup is placed');
      const style = getComputedStyle(popup);
      expect(style.whiteSpace).to.equal('normal');
      expect(style.overflowWrap).to.equal('break-word');
      expect(style.textTransform).to.equal('none');
      expect(style.letterSpacing).to.equal('normal');
      expect(style.fontWeight).to.equal('400');
      expect(style.textAlign).to.equal('start');
      if (tag === 'lr-popover') {
        const override = getComputedStyle(el.querySelector('#override')!);
        expect(override.textTransform).to.equal('uppercase');
        expect(override.fontWeight).to.equal('700');
      }
      await close(el);
    });
  }

  it('exposes resolvedPlacement and getPopupRect() across closed, open, flipped and hidden states', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      `<div style="position: fixed; top: 4px; left: 40px"><lr-popover placement="top" style="${NO_MOTION}"><button slot="trigger">Top edge</button><div style="block-size: 160px; inline-size: 140px">Tall content</div></lr-popover></div>`,
    );
    const el = wrapper.querySelector<LyraPopover>('lr-popover')!;
    await el.updateComplete;
    expect(el.resolvedPlacement).to.equal(null);
    expect(el.getPopupRect()).to.equal(null);

    await el.show();
    await waitUntil(() => el.resolvedPlacement !== null, 'resolvedPlacement updates after placement');
    expect(el.placement).to.equal('top');
    expect(el.resolvedPlacement).to.equal('bottom');
    const popup = popupOf(el);
    expect(el.resolvedPlacement).to.equal('bottom');
    const rect = el.getPopupRect();
    expect(rect !== null).to.equal(true);
    const live = popup.getBoundingClientRect();
    expect(Math.round(rect!.width)).to.equal(Math.round(live.width));
    expect(Math.round(rect!.height)).to.equal(Math.round(live.height));
    expect(Math.round(rect!.top)).to.equal(Math.round(live.top));

    await close(el);
    expect(el.resolvedPlacement).to.equal(null);
    expect(el.getPopupRect()).to.equal(null);
  });
});
