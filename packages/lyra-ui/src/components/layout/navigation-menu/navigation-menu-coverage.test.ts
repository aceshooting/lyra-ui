import { loadAnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-navigation-menu.js';
import '../../lr-navigation-menu-item.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import type { LyraNavigationMenuItem } from '../../lr-navigation-menu-item.js';

ignoreResizeObserverLoopErrors('navigation-menu auto layout transitions');

function baseEl(target: LyraNavigationMenuItem): HTMLElement {
  return target.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
}

describe('lr-navigation-menu coverage backfill', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('opens and morphs panels on hover, handles non-trigger hover, link clicks, press-outside reevaluation, and keyboard panel entry', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 720px">
      <button id="outside-btn" type="button">Outside</button>
      <lr-navigation-menu
        label="Primary"
        panel-anchor="item"
        show-delay="0"
        hide-delay="0"
        skip-delay="200"
      >
        <lr-navigation-menu-item id="item-1">
          Products
          <div slot="panel" style="inline-size: 12rem">
            <a id="panel-link-1" href="#p1" @click=${(e: Event) => e.preventDefault()}>Widget A</a>
            <a href="#p2" @click=${(e: Event) => e.preventDefault()}>Widget B</a>
          </div>
        </lr-navigation-menu-item>
        <lr-navigation-menu-item id="item-2">
          Resources
          <div slot="panel" style="inline-size: 14rem">
            <a id="panel-link-2" href="#r1" @click=${(e: Event) => e.preventDefault()}>Docs</a>
          </div>
        </lr-navigation-menu-item>
        <lr-navigation-menu-item id="item-link" href="#pricing" @click=${(e: Event) => e.preventDefault()}>
          Pricing
        </lr-navigation-menu-item>
        <button id="action-btn" slot="actions" type="button">Sign in</button>
      </lr-navigation-menu>
    </div>`);
    const menu = wrapper.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    const item1 = wrapper.querySelector<LyraNavigationMenuItem>('#item-1')!;
    const item2 = wrapper.querySelector<LyraNavigationMenuItem>('#item-2')!;
    const itemLink = wrapper.querySelector<LyraNavigationMenuItem>('#item-link')!;
    const outsideBtn = wrapper.querySelector<HTMLButtonElement>('#outside-btn')!;
    await Promise.all([menu.updateComplete, item1.updateComplete, item2.updateComplete, itemLink.updateComplete]);
    await nextFrame();

    const trigger1 = baseEl(item1);
    const trigger2 = baseEl(item2);
    const linkBase = baseEl(itemLink);

    // Hover trigger 1 -> scheduleShow with show-delay=0 opens immediately (L646, L661, L737, L822).
    trigger1.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true, composed: true }));
    await waitUntil(() => item1.open, 'item 1 opens on hover');

    // Hover trigger 2 while item 1 is open -> morphs panel from item 1 to item 2 (L715-730).
    trigger2.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true, composed: true }));
    await waitUntil(() => item2.open && !item1.open, 'item 2 opens and morphs from item 1');

    // Hover non-trigger link item -> schedules hide on open item (L770, L843).
    linkBase.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true, composed: true }));
    await waitUntil(() => !item2.open, 'item 2 closes on hovering link item');

    // Click trigger 1 to open in click mode, then click a link inside its panel -> onClickCapture closes panel (L683, L960-968).
    trigger1.click();
    await waitUntil(() => item1.open, 'item 1 opens on click');
    const panelLink1 = wrapper.querySelector<HTMLAnchorElement>('#panel-link-1')!;
    panelLink1.click();
    await waitUntil(() => !item1.open, 'clicking panel link closes panel');

    // Open trigger 1 again, then press pointer outside & focus outside button -> onPressEnd + reevaluatePress (L910-925).
    trigger1.click();
    await waitUntil(() => item1.open, 'item 1 reopens');
    outsideBtn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, isPrimary: true, bubbles: true, composed: true }));
    outsideBtn.focus();
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0, isPrimary: true, bubbles: true }));
    await waitUntil(() => !item1.open, 'outside press closes panel');

    // Keyboard navigation: focus trigger 1, ArrowRight -> trigger 2 (L1032), ArrowLeft -> trigger 1, Enter opens, ArrowDown -> enters panel (L1040-1044).
    await focusByKeyboard(trigger1);
    await sendKeys({ press: 'ArrowRight' });
    await menu.updateComplete;
    await sendKeys({ press: 'ArrowLeft' });
    await menu.updateComplete;
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => item1.open, 'Enter opens item 1');
    await sendKeys({ press: 'ArrowDown' });
    await loadAnchoredOverlayRuntime();
    await waitUntil(() => document.activeElement?.id === 'panel-link-1', 'ArrowDown moves focus into panel');

    // Direct link click triggers onClickCapture branch for isLink() (L964).
    linkBase.click();
    await menu.updateComplete;
  });

  it('exercises auto-compact items and actions, collapsed toggle, content-box sizing, and stacked Escape handling', async () => {
    const frame = await fixture<HTMLDivElement>(html`<div style="inline-size: 720px">
      <lr-navigation-menu
        label="Responsive"
        mobile-breakpoint="auto"
        auto-compact="icon-only"
        auto-compact-actions="before-items"
        style="box-sizing: content-box; padding-inline: 8px; --lr-navigation-menu-auto-collapse-margin: 12px"
      >
        <lr-navigation-menu-item id="nav-a">
          Long Navigation Section One
          <div slot="panel"><a href="#s1" @click=${(e: Event) => e.preventDefault()}>Sub 1</a></div>
        </lr-navigation-menu-item>
        <lr-navigation-menu-item href="#b" @click=${(e: Event) => e.preventDefault()}>
          Long Navigation Section Two
        </lr-navigation-menu-item>
        <lr-navigation-menu-item href="#c" @click=${(e: Event) => e.preventDefault()}>
          Long Navigation Section Three
        </lr-navigation-menu-item>
        <button id="nav-action" slot="actions" type="button">Create Account</button>
      </lr-navigation-menu>
    </div>`);
    const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    const navA = frame.querySelector<LyraNavigationMenuItem>('#nav-a')!;
    const actionBtn = frame.querySelector<HTMLButtonElement>('#nav-action')!;
    await Promise.all([menu.updateComplete, navA.updateComplete]);
    for (let i = 0; i < 4; i++) await nextFrame();

    // Narrow to collapse into mobile stacked layout (L118, L398, L443, L1132-1234).
    frame.style.inlineSize = '150px';
    await waitUntil(() => menu.collapsed, 'collapses at narrow width');
    const toggle = menu.shadowRoot!.querySelector<HTMLButtonElement>('[part~="toggle"]')!;
    toggle.click();
    await waitUntil(() => menu.expanded, 'mobile drawer expands');

    // Open item inside collapsed layout and trigger a resize while openItem is set (L1179).
    const triggerA = baseEl(navA);
    triggerA.click();
    await waitUntil(() => navA.open, 'item opens in stacked layout');
    frame.style.inlineSize = '170px';
    await nextFrame();

    // Escape inside actions slot is ignored in stacked layout (L986); Escape on menu closes expanded drawer.
    actionBtn.focus();
    actionBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await menu.updateComplete;
    expect(menu.expanded).to.equal(true);

    triggerA.focus();
    triggerA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await menu.updateComplete;
  });
});
