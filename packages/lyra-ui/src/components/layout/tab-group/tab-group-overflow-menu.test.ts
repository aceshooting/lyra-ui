import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ifDefined } from 'lit/directives/if-defined.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraTabGroup, LyraTabGroupSelectRequestDetail } from '../../lr-tab-group.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';

const names = ['Overview', 'Activity', 'Artifacts', 'History', 'Settings', 'Reports', 'Exports'];
const shown = (element: HTMLElement) => element.getClientRects().length > 0;
const text = (element: HTMLElement) => element.textContent!.trim();
const parts = (el: LyraTabGroup, selector: string) =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)].filter(shown);
const strip = (el: LyraTabGroup) => parts(el, '[role="tab"][data-slot]');
const trigger = (el: LyraTabGroup) => parts(el, '[part~="overflow-trigger"]')[0];
const menu = (el: LyraTabGroup) => parts(el, '[role="menu"]')[0];
const items = (el: LyraTabGroup) => parts(el, '[role="menuitemradio"]');
const focused = (el: LyraTabGroup) => el.shadowRoot!.activeElement as HTMLElement | null;

async function mount(options: { menu?: boolean; rtl?: boolean } = {}) {
  const el = await fixture<LyraTabGroup>(html`
    <lr-tab-group label="Sections" dir=${options.rtl ? 'rtl' : 'ltr'}
      overflow=${ifDefined(options.menu === false ? undefined : 'menu')}
      style="display: block; width: 360px; --lr-tab-group-tab-padding: 6px 12px; font: 16px monospace">
      ${names.map(name => html`<lr-tab panel=${name} ?disabled=${name === 'Reports'}>${name}</lr-tab>`)}
      <lr-tab panel="private" hidden>Unlisted</lr-tab>
      ${[...names, 'private'].map(name => html`<lr-tab-panel name=${name}>${name} content</lr-tab-panel>`)}
    </lr-tab-group>`);
  await el.updateComplete;
  await twoFrames();
  return el;
}

async function open(el: LyraTabGroup) {
  const button = trigger(el);
  expect(Boolean(button), 'overflow trigger is visible').to.equal(true);
  button!.click();
  await waitUntil(() => Boolean(menu(el)) && items(el).includes(focused(el)!), 'menu opens and focuses a choice');
}

describe('lr-tab-group menu overflow', () => {
  it('retains native link destinations on collapsed items and follows their fragments', async () => {
    const el = await mount();
    const previousUrl = location.href;
    const previousState: unknown = history.state;
    try {
      el.querySelector('lr-tab[panel="Exports"]')!.setAttribute('href', '#exports');
      await open(el);
      const item = items(el).find(choice => choice.dataset['slot'] === 'Exports')!;
      expect(item.localName).to.equal('a');
      expect(item.getAttribute('href')).to.equal('#exports');
      item.click();
      await waitUntil(() => location.hash === '#exports');
      expect(el.active).to.equal('Exports');
    } finally {
      history.replaceState(previousState, '', previousUrl);
    }
  });

  it('closes the open menu when every tab fits again or the tabs leave the strip', async () => {
    const el = await mount();
    await open(el);
    el.style.width = '1200px';
    await waitUntil(() => !menu(el), 'no collapsed tab is left to choose');
    expect(strip(el).length).to.equal(names.length);

    el.style.width = '360px';
    await waitUntil(() => Boolean(trigger(el)));
    await open(el);
    el.overflow = 'scroll';
    await waitUntil(() => !menu(el), 'the menu mode ended');

    el.overflow = 'menu';
    await waitUntil(() => Boolean(trigger(el)));
    await open(el);
    el.placement = 'start';
    await waitUntil(() => !menu(el), 'a vertical strip has no overflow menu');
  });

  it('activates the focused collapsed link with Space after ignoring a repeated press', async () => {
    const el = await mount();
    const previousUrl = location.href;
    const previousState: unknown = history.state;
    try {
      el.querySelector('lr-tab[panel="Exports"]')!.setAttribute('href', '#overflow-keyboard-link');
      await open(el);
      await sendKeys({ press: 'End' });
      const link = focused(el)!;
      expect(link.localName).to.equal('a');
      expect(link.dataset['slot']).to.equal('Exports');
      const repeat = new KeyboardEvent('keydown', {
        key: ' ', repeat: true, bubbles: true, cancelable: true, composed: true,
      });
      link.dispatchEvent(repeat);
      expect(repeat.defaultPrevented).to.equal(true);
      expect(el.active).to.equal('Overview');
      expect(Boolean(menu(el))).to.equal(true);

      await sendKeys({ press: 'Space' });
      await waitUntil(() => location.hash === '#overflow-keyboard-link' && !menu(el));
      expect(el.active).to.equal('Exports');
      expect(focused(el) === trigger(el)).to.equal(true);
    } finally {
      history.replaceState(previousState, '', previousUrl);
    }
  });

  it('cancels the pending More menu on Escape and accepts a fresh open', async () => {
    const el = await mount();
    const more = trigger(el)!;
    await focusByKeyboard(more);
    more.click();
    // Dispatch before yielding so the lazy import cannot complete before Escape.
    const escape = new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true, composed: true,
    });
    more.dispatchEvent(escape);
    await import('../../../internal/nonmodal-popup.js');
    await twoFrames();
    expect(escape.defaultPrevented).to.equal(true);
    expect(Boolean(menu(el))).to.equal(false);
    expect(more.getAttribute('aria-expanded')).to.equal('false');
    expect(focused(el) === more).to.equal(true);
    await open(el);
  });

  it('keeps Delete on More from closing a tab and keeps a disabled overflow list keyboard-dismissible', async () => {
    const el = await mount();
    const more = trigger(el)!;
    for (const descriptor of el.querySelectorAll('lr-tab')) descriptor.closable = true;
    const closes: string[] = [];
    el.addEventListener('lr-close', e => closes.push((e.target as HTMLElement).getAttribute('panel') ?? ''));
    await focusByKeyboard(more);
    await sendKeys({ press: 'Delete' });
    expect(closes).to.deep.equal([]);

    await open(el);
    const collapsed = items(el).map(item => item.dataset['slot']!);
    for (const descriptor of el.querySelectorAll('lr-tab')) {
      if (collapsed.includes(descriptor.panel)) descriptor.disabled = true;
    }
    await waitUntil(() => items(el).every(item => item.getAttribute('aria-disabled') === 'true') &&
      focused(el) === menu(el));
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !menu(el) && focused(el) === trigger(el));
    expect(el.active).to.equal('Overview');
  });

  it('preserves the More trigger and permits a fresh keyboard open after its lazy menu fails to load', async () => {
    const el = await mount();
    const more = trigger(el)!;
    await focusByKeyboard(more);
    let fail!: (error: Error) => void;
    const pending = new Promise<typeof import('../../../internal/nonmodal-popup.js')>((_resolve, reject) => { fail = reject; });
    // Model a failed chunk fetch on this instance. The next opening loads the real menu module.
    (el as unknown as { menuRuntime: typeof pending }).menuRuntime = pending;
    await sendKeys({ press: 'ArrowDown' });
    fail(new Error('Menu module unavailable'));
    await twoFrames();
    expect(more.getAttribute('aria-expanded')).to.equal('false');
    expect(focused(el) === more).to.equal(true);
    expect(menu(el) === undefined).to.equal(true);
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => !!menu(el) && focused(el) === items(el).at(-1));
    expect(focused(el)?.dataset['slot']).to.equal('Exports');
  });

  it('focuses More and selects a collapsed tab through focusTab()', async () => {
    const el = await mount();
    await waitUntil(() => Boolean(trigger(el)), 'overflow trigger is visible');
    expect(strip(el).some(tab => tab.dataset['slot'] === 'Exports')).to.equal(false);

    expect(el.focusTab('Exports')).to.equal(true);
    await el.updateComplete;
    expect(focused(el) === trigger(el)).to.equal(true);
    expect(el.active).to.equal('Exports');
    expect(trigger(el)?.getAttribute('tabindex')).to.equal('0');
  });

  it('preserves a reentrant focus request when two collapsed tabs share More', async () => {
    const el = await mount();
    await waitUntil(() => Boolean(trigger(el)), 'overflow trigger is visible');
    const visible = strip(el).map(tab => tab.dataset['slot']);
    expect(visible).to.not.include('Settings');
    expect(visible).to.not.include('Exports');
    trigger(el)!.addEventListener('focus', () => el.focusTab('Exports'), { once: true });

    expect(el.focusTab('Settings')).to.equal(true);
    await el.updateComplete;
    expect(focused(el) === trigger(el)).to.equal(true);
    expect(el.active).to.equal('Exports');
  });

  it('drops the strip overflow state once folding tabs makes the rest fit', async () => {
    for (const width of [180, 205, 230, 255, 280]) {
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group active="six" overflow="menu"
        style="display: block; inline-size: ${width}px; --lr-tab-group-tab-padding: 6px 12px; font: 16px monospace">
        ${['one', 'two', 'three', 'four', 'five', 'six'].map((name) => html`<lr-tab panel=${name}>Section ${name}</lr-tab>`)}
      </lr-tab-group>`);
      const list = el.shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!;
      await waitUntil(() => Boolean(trigger(el)), `tabs fold at ${width}px`);
      await twoFrames();
      await el.updateComplete;
      expect(list.hasAttribute('data-scroll-overflow'), `${width}px`).to.equal(list.scrollWidth - list.clientWidth > 1);
    }
  });

  it('repartitions intrinsically resized visible and overflowed tabs at a fixed strip width', async () => {
    const wrapper = await fixture<HTMLElement>(html`<section>
      <lr-tab-group active="last" label="Sections" overflow="menu"
        style="display: block; inline-size: 300px; font: 16px monospace">
        <lr-tab panel="first">Overview</lr-tab>
        <lr-tab panel="middle">Activity</lr-tab>
        <lr-tab panel="last">Settings<span aria-hidden="true"
          style="display: inline-block; inline-size: var(--example-icon-width, 0px)"></span></lr-tab>
        <lr-tab-panel name="first">Overview content</lr-tab-panel>
        <lr-tab-panel name="middle">Activity content</lr-tab-panel>
        <lr-tab-panel name="last">Settings content</lr-tab-panel>
      </lr-tab-group>
    </section>`);
    const el = wrapper.querySelector('lr-tab-group')!;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!;
    const last = list.querySelector<HTMLElement>('[data-slot="last"]')!;
    wrapper.style.setProperty('--lr-tab-group-tab-padding', '6px');
    await waitUntil(() => strip(el).length === 3);
    await twoFrames();
    const width = list.clientWidth;
    const expectPartition = async (collapsed: boolean, change: string) => {
      await waitUntil(() => Boolean(trigger(el)) === collapsed && strip(el).includes(last) !== collapsed, change);
      expect(list.clientWidth).to.equal(width);
      expect(el.active).to.equal('last');
      expect(last.getAttribute('aria-hidden')).to.equal(collapsed ? 'true' : null);
      if (collapsed) expect(trigger(el)?.getAttribute('aria-selected')).to.equal('true');
    };

    await focusByKeyboard(last);
    wrapper.style.setProperty('--lr-tab-group-tab-padding', '6px 30px');
    await expectPartition(true, 'padding growth moves the selected tab to More');
    await waitUntil(() => focused(el) === trigger(el));
    wrapper.style.setProperty('--lr-tab-group-tab-padding', '6px');
    await expectPartition(false, 'padding reduction restores the selected tab');
    await waitUntil(() => focused(el) === last);

    wrapper.style.setProperty('--lr-tab-group-tab-font-size', '28px');
    await expectPartition(true, 'font growth moves the selected tab to More');
    wrapper.style.removeProperty('--lr-tab-group-tab-font-size');
    await expectPartition(false, 'font reduction restores the selected tab');

    wrapper.style.setProperty('--example-icon-width', '100px');
    await expectPartition(true, 'projected adornment growth moves the selected tab to More');
    wrapper.style.removeProperty('--example-icon-width');
    await expectPartition(false, 'projected adornment reduction restores the selected tab');

    el.remove();
    wrapper.append(el);
    await el.updateComplete;
    await twoFrames();
    wrapper.style.setProperty('--lr-tab-group-tab-padding', '6px 30px');
    await expectPartition(true, 'padding changes are still observed after reconnect');
  });

  it('reserves both navigation slots during menu measurement and leaves their controls outside tab roving', async () => {
    const el = await mount({ rtl: true });
    const initial = strip(el).length;
    const brand = el.ownerDocument.createElement('button');
    const action = el.ownerDocument.createElement('button');
    brand.slot = 'nav-start';
    action.slot = 'nav-end';
    brand.textContent = 'Brand';
    action.textContent = 'Action';
    brand.style.inlineSize = '90px';
    action.style.inlineSize = '70px';
    el.prepend(brand);
    el.append(action);
    await waitUntil(() => strip(el).length < initial, 'adornments reserve their inline size');
    const list = el.shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!;
    expect(brand.assignedSlot?.name).to.equal('nav-start');
    expect(action.assignedSlot?.name).to.equal('nav-end');
    expect(list.contains(brand.assignedSlot)).to.equal(false);
    expect(list.contains(action.assignedSlot)).to.equal(false);
    expect(brand.getBoundingClientRect().left).to.be.at.least(list.getBoundingClientRect().right);
    expect(action.getBoundingClientRect().right).to.be.at.most(list.getBoundingClientRect().left);
    await focusByKeyboard(brand);
    await sendKeys({ press: 'ArrowLeft' });
    expect(document.activeElement === brand).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(strip(el).includes(focused(el)!)).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === action).to.equal(true);
    brand.style.inlineSize = '16px';
    action.style.inlineSize = '16px';
    await waitUntil(() => strip(el).length === initial, 'adornment resize restores the previous partition');
    expect(document.activeElement === action).to.equal(true);
  });

  it('flanks the tablist in each placement and preserves panels named like the slots', async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group label="Sections" style="inline-size: 380px; block-size: 180px; --lr-tab-group-nav-slot-gap: 9px">
        <button slot="nav-start">Brand</button>
        <lr-tab panel="nav-start">First panel</lr-tab><lr-tab-panel name="nav-start">First</lr-tab-panel>
        <lr-tab panel="nav-end">Last panel</lr-tab><lr-tab-panel name="nav-end">Last</lr-tab-panel>
        <button slot="nav-end">Action</button>
      </lr-tab-group>
    `);
    await waitUntil(() => strip(el).length === 2);
    const [brand, action] = el.querySelectorAll('button');
    const panel = el.querySelector('lr-tab-panel')!;
    expect(Boolean(panel.assignedSlot?.closest('[role="tabpanel"]:not([hidden])'))).to.equal(true);
    const list = el.shadowRoot!.querySelector('[role="tablist"]')!;
    el.dir = 'rtl';
    for (const placement of ['top', 'bottom', 'start', 'end'] as const) {
      el.placement = placement;
      await el.updateComplete;
      const listRect = list.getBoundingClientRect();
      if (placement === 'start' || placement === 'end') {
        expect(getComputedStyle(brand!).marginBlockEnd).to.equal('9px');
        expect(brand!.getBoundingClientRect().bottom).to.be.at.most(listRect.top);
        expect(action!.getBoundingClientRect().top).to.be.at.least(listRect.bottom);
      } else {
        expect(getComputedStyle(brand!).marginInlineEnd).to.equal('9px');
        expect(brand!.getBoundingClientRect().left).to.be.at.least(listRect.right);
        expect(action!.getBoundingClientRect().right).to.be.at.most(listRect.left);
      }
    }
  });

  it('reveals scroll controls when navigation content makes an otherwise fitting strip overflow', async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group label="Sections"
        style="inline-size: 360px; --lr-tab-group-tab-padding: 6px 12px; font: 16px monospace">
        <lr-tab panel="overview">Overview</lr-tab><lr-tab-panel name="overview">Overview</lr-tab-panel>
        <lr-tab panel="activity">Activity</lr-tab><lr-tab-panel name="activity">Activity</lr-tab-panel>
      </lr-tab-group>
    `);
    const list = el.shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!;
    await waitUntil(() => strip(el).length === 2);
    expect(list.hasAttribute('data-scroll-overflow')).to.equal(false);
    const action = el.ownerDocument.createElement('button');
    action.slot = 'nav-end';
    action.style.inlineSize = '200px';
    action.textContent = 'Action';
    el.append(action);
    await waitUntil(() => list.hasAttribute('data-scroll-overflow'), 'the strip now scrolls');
    expect(parts(el, '[part~="scroll-button-end"]').length).to.equal(1);
    action.remove();
    await waitUntil(() => !list.hasAttribute('data-scroll-overflow'), 'removing the action restores the space');
    expect(parts(el, '[part~="scroll-button"]').length).to.equal(0);
  });

  it('keeps outside focus when a pointer dismisses More before its menu runtime loads', async () => {
    const el = await mount();
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    await focusByKeyboard(outside);
    trigger(el)!.click();
    // Dispatch in the same turn so even a cached dynamic import has not resumed the open.
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await import('../../../internal/nonmodal-popup.js');
    await twoFrames();
    expect(Boolean(menu(el))).to.equal(false);
    expect(trigger(el)!.getAttribute('aria-expanded')).to.equal('false');
    expect(document.activeElement === outside).to.equal(true);
    await open(el);
  });

  it('preserves a tab focus request issued during the pending menu open', async () => {
    const el = await mount();
    const more = trigger(el)!;
    await focusByKeyboard(more);
    // An application listener requests a tab in the same click before the import can resume.
    let moved = false;
    el.addEventListener('click', () => { moved = el.focusTab('Overview'); }, { once: true });
    more.click();
    await import('../../../internal/nonmodal-popup.js');
    await twoFrames();
    expect(moved).to.equal(true);
    expect(focused(el)?.dataset['slot']).to.equal('Overview');
    expect(Boolean(menu(el))).to.equal(false);
    expect(more.getAttribute('aria-expanded')).to.equal('false');
    await open(el);
  });

  it('returns selected focus to its tab when overflow switches to scrolling', async () => {
    const el = await mount();
    expect(el.focusTab('Exports')).to.equal(true);
    await open(el);
    expect(focused(el)?.dataset['slot']).to.equal('Exports');

    el.overflow = 'scroll';
    await waitUntil(() => !menu(el) && !trigger(el) && focused(el)?.dataset['slot'] === 'Exports');
    const selected = focused(el)!;
    expect(selected.getAttribute('role')).to.equal('tab');
    expect(selected.getAttribute('aria-selected')).to.equal('true');
    expect(selected.tabIndex).to.equal(0);
    expect(el.active).to.equal('Exports');
  });

  it('retains scroll controls by default and uses ordinary vertical navigation in menu mode', async () => {
    const el = await mount({ menu: false });
    expect(el.overflow).to.equal('scroll');
    expect(parts(el, '[part~="scroll-button"]').length).to.be.greaterThan(0);
    expect(Boolean(trigger(el))).to.equal(false);
    el.placement = 'start';
    el.overflow = 'menu';
    await el.updateComplete;
    await twoFrames();
    expect(Boolean(trigger(el))).to.equal(false);
    expect(strip(el).map(text)).to.deep.equal(names);
  });

  it('returns the strip tab stop to the selected tab once focus leaves More', async () => {
    const el = await mount();
    const more = trigger(el)!;
    await focusByKeyboard(strip(el).at(-1)!);
    await sendKeys({ press: 'ArrowRight' });
    expect(focused(el) === more).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(focused(el)?.getAttribute('role')).to.equal('tabpanel');
    await el.updateComplete;
    expect(more.tabIndex).to.equal(-1);
    await sendKeys({ press: 'Shift+Tab' });
    expect(focused(el)?.getAttribute('data-slot')).to.equal('Overview');
  });

  it('partitions the measured row in source order and restores every tab after expansion', async () => {
    const el = await mount();
    const prefix = strip(el).map(text);
    expect(prefix.length).to.be.within(1, names.length - 1);
    expect(prefix).to.deep.equal(names.slice(0, prefix.length));
    expect(parts(el, '[part~="scroll-button"]').length).to.equal(0);
    const list = parts(el, '[role="tablist"]')[0]!;
    expect(list.scrollWidth).to.be.at.most(list.clientWidth + 1);
    expect(text(trigger(el)!)).to.equal('More');
    await open(el);
    expect(items(el).map(text)).to.deep.equal(names.slice(prefix.length));
    expect(items(el).find(item => text(item) === 'Reports')?.getAttribute('aria-disabled')).to.equal('true');
    await expect(el).to.be.accessible();
    el.style.width = '1200px';
    await waitUntil(() => strip(el).length === names.length && !trigger(el), 'all tabs fit after widening');
    expect(Boolean(menu(el))).to.equal(false);
    el.style.width = '200px';
    await waitUntil(() => Boolean(trigger(el)) && strip(el).length < prefix.length, 'fewer tabs fit after narrowing');
    expect(strip(el).map(text)).to.deep.equal(names.slice(0, strip(el).length));
  });

  it('represents a selected overflow panel on More and transfers its indicator when it fits again', async () => {
    const el = await mount();
    el.show('Exports');
    await el.updateComplete;
    const more = trigger(el);
    expect(Boolean(more)).to.equal(true);
    expect(more!.getAttribute('aria-selected')).to.equal('true');
    expect(more!.tabIndex).to.equal(0);
    expect(parts(el, '[role="tab"][tabindex="0"]').length).to.equal(1);
    expect(Boolean(more!.querySelector('[part~="active-tab-indicator"]'))).to.equal(true);
    const panel = parts(el, '[role="tabpanel"]')[0]!;
    expect(panel.querySelector('slot')?.name).to.equal('Exports');
    await open(el);
    expect(items(el).filter(item => item.getAttribute('aria-checked') === 'true').map(text)).to.deep.equal(['Exports']);
    el.style.width = '1200px';
    await waitUntil(() => !trigger(el), 'the active tab fits on the strip');
    expect(el.active).to.equal('Exports');
    const selected = strip(el).find(tab => tab.getAttribute('aria-selected') === 'true');
    expect(text(selected!)).to.equal('Exports');
    expect(selected!.tabIndex).to.equal(0);
    expect(Boolean(selected!.querySelector('[part~="active-tab-indicator"]'))).to.equal(true);
  });

  it('supports a veto and commits the same tab request and panel events from a menu item', async () => {
    const el = await mount();
    await open(el);
    const log: string[] = [];
    const requests: LyraTabGroupSelectRequestDetail[] = [];
    let veto = true;
    el.addEventListener('lr-tab-group-select-request', event => {
      requests.push({ ...event.detail });
      if (veto) event.preventDefault();
    });
    for (const type of ['lr-tab-hide', 'lr-tab-show', 'lr-activate']) {
      el.addEventListener(type, () => log.push(type));
    }
    items(el).find(item => text(item) === 'Reports')!.click();
    expect(requests.length).to.equal(0);
    items(el).find(item => text(item) === 'Exports')!.click();
    await el.updateComplete;
    expect(el.active).to.equal('Overview');
    expect(Boolean(menu(el))).to.equal(true);
    expect(log).to.deep.equal([]);
    veto = false;
    items(el).find(item => text(item) === 'Exports')!.click();
    await waitUntil(() => el.active === 'Exports' && !menu(el), 'accepted item selects its panel');
    expect(requests).to.deep.equal(Array.from({ length: 2 }, () => ({ value: 'Exports', previousValue: 'Overview' })));
    expect(log).to.deep.equal(['lr-tab-hide', 'lr-tab-show', 'lr-activate']);
    expect(focused(el) === trigger(el)).to.equal(true);
  });

  for (const rtl of [false, true]) {
    it(`navigates More and its items by keyboard in ${rtl ? 'RTL' : 'LTR'}`, async () => {
      const el = await mount({ rtl });
      const more = trigger(el)!;
      expect(Boolean(more)).to.equal(true);
      const last = strip(el).at(-1)!;
      await focusByKeyboard(last);
      const previous = el.active;
      await sendKeys({ press: rtl ? 'ArrowLeft' : 'ArrowRight' });
      expect(focused(el) === more).to.equal(true);
      expect(el.active).to.equal(previous);
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => items(el).includes(focused(el)!), 'keyboard opens More and focuses a choice');
      expect(more.getAttribute('aria-expanded')).to.equal('true');
      expect(items(el).includes(focused(el)!)).to.equal(true);
      await sendKeys({ press: 'End' });
      expect(text(focused(el)!)).to.equal('Exports');
      await sendKeys({ press: 'ArrowUp' });
      expect(text(focused(el)!)).to.equal('Settings');
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !menu(el) && focused(el) === more, 'Escape returns to More');
      expect(more.getAttribute('aria-expanded')).to.equal('false');
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => items(el).includes(focused(el)!), 'Enter reopens More and focuses a choice');
      await sendKeys({ press: 'End' });
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.active === 'Exports' && !menu(el), 'Enter selects the focused item');
      expect(focused(el) === more).to.equal(true);
    });
  }

  it('returns focus to More on positioning failure and retries successfully', async () => {
    const el = await mount();
    const more = trigger(el)!;
    await focusByKeyboard(more);
    let attempts = 0;
    __setAnchoredOverlayRuntimeLoaderForTesting(() => {
      attempts++;
      return Promise.reject(new Error('Positioning unavailable'));
    });
    try {
      more.click();
      await waitUntil(() => attempts === 1 && !menu(el), 'unpositioned menu closes');
      expect(more.getAttribute('aria-expanded')).to.equal('false');
      expect(focused(el) === more).to.equal(true);
      expect(el.active).to.equal('Overview');
    } finally {
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }
    await open(el);
    expect(items(el).map(text)).to.include('Exports');
  });

  it('opens at the last available item with ArrowUp and lets Tab proceed into the active panel', async () => {
    const el = await mount();
    el.placement = 'bottom';
    await el.updateComplete;
    const more = trigger(el)!;
    await focusByKeyboard(more);
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => focused(el)?.getAttribute('data-slot') === 'Exports', 'last menu item receives focus');
    await sendKeys({ press: 'Home' });
    expect(focused(el) === items(el)[0]).to.equal(true);
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => !menu(el), 'Tab dismisses the menu');
    expect(focused(el)?.getAttribute('role')).to.equal('tabpanel');
    expect(el.active).to.equal('Overview');
  });

  it('closes an open menu on an outside press and can reopen after disconnecting', async () => {
    const el = await mount();
    await open(el);
    const outside = document.createElement('button');
    const parent = el.parentElement!;
    el.after(outside);
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await waitUntil(() => !menu(el), 'outside press dismisses the menu');
    await open(el);
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(Boolean(menu(el))).to.equal(false);
    await open(el);
    expect(el.active).to.equal('Overview');
    expect(trigger(el)!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('routes Delete on a collapsed closable tab through its descriptor without activating it', async () => {
    const el = await mount();
    const descriptor = el.querySelector<HTMLElement>('lr-tab[panel="Exports"]')!;
    descriptor.setAttribute('closable', '');
    await open(el);
    const item = items(el).find(candidate => text(candidate) === 'Exports')!;
    expect(item.getAttribute('aria-keyshortcuts')).to.equal('Delete');
    const closed: EventTarget[] = [];
    el.addEventListener('lr-close', event => closed.push(event.target!));
    await focusByKeyboard(item);
    await sendKeys({ press: 'Delete' });
    expect(closed.length).to.equal(1);
    expect(closed[0] === descriptor).to.equal(true);
    expect(el.active).to.equal('Overview');
    expect(descriptor.parentElement === el).to.equal(true);
  });

  it('keeps keyboard focus reachable if the focused menu item becomes disabled', async () => {
    const el = await mount();
    await open(el);
    const selected = items(el).find(item => text(item) === 'Settings')!;
    await focusByKeyboard(selected);
    const descriptor = el.querySelector<HTMLElement>('lr-tab[panel="Settings"]')!;
    descriptor.setAttribute('disabled', '');
    await waitUntil(() => selected.getAttribute('aria-disabled') === 'true', 'disabled descriptor updates its menu choice');
    await twoFrames();
    const current = focused(el);
    expect(Boolean(current && (current === trigger(el) ||
      (items(el).includes(current) && current.getAttribute('aria-disabled') !== 'true')))).to.equal(true);
    expect(el.active).to.equal('Overview');
  });

  it('uses the localized More label and drops hidden descriptors from an open menu', async () => {
    const el = await mount();
    el.strings = { tabGroupMore: 'Weitere' };
    await el.updateComplete;
    const more = trigger(el)!;
    expect(Boolean(more)).to.equal(true);
    expect(text(more)).to.equal('Weitere');
    await open(el);
    expect(items(el).map(text)).to.include('Settings');
    el.querySelector<HTMLElement>('lr-tab[panel="Settings"]')!.hidden = true;
    await waitUntil(() => !items(el).some(item => text(item) === 'Settings'), 'hidden descriptor leaves the menu');
    expect(items(el).map(text)).to.include('Exports');
    await expect(el).to.be.accessible();
  });
});

it('keeps focus and manual selection when a visible tab changes between a button and link', async () => {
  const el = await mount();
  el.activation = 'manual';
  await el.updateComplete;
  const activity = el.querySelector('lr-tab[panel="Activity"]')!;
  const rendered = () => strip(el).find(tab => tab.dataset['slot'] === 'Activity');
  expect(rendered()?.localName).to.equal('button');
  expect(el.focusTab('Activity')).to.equal(true);

  activity.setAttribute('href', '#activity-focus');
  await waitUntil(() => rendered()?.localName === 'a' && focused(el) === rendered());
  expect(rendered()?.getAttribute('href')).to.equal('#activity-focus');
  expect(rendered()?.tabIndex).to.equal(0);
  expect(el.active).to.equal('Overview');

  activity.removeAttribute('href');
  await waitUntil(() => rendered()?.localName === 'button' && focused(el) === rendered());
  expect(rendered()?.hasAttribute('href')).to.equal(false);
  expect(rendered()?.tabIndex).to.equal(0);
  expect(el.active).to.equal('Overview');
});

it('focuses More’s menu itself when every collapsed choice is disabled', async () => {
  const el = await mount();
  const collapsed = names.filter(name => !strip(el).some(tab => tab.dataset['slot'] === name));
  expect(collapsed.length).to.be.greaterThan(0);
  for (const name of collapsed) el.querySelector(`lr-tab[panel="${name}"]`)!.setAttribute('disabled', '');
  await twoFrames();
  const more = trigger(el)!;
  await focusByKeyboard(more);
  more.click();
  await waitUntil(() => Boolean(menu(el)) && focused(el) === menu(el));
  expect(items(el).every(choice => choice.getAttribute('aria-disabled') === 'true')).to.equal(true);
  await sendKeys({ press: 'ArrowDown' });
  expect(focused(el) === menu(el)).to.equal(true);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !menu(el));
  expect(focused(el) === more).to.equal(true);
  expect(el.active).to.equal('Overview');
});

it('leaves a canceled choice and unhandled menu keys with the embedding app', async () => {
  const el = await mount();
  await open(el);
  const item = focused(el)!;
  await focusByKeyboard(item);
  const before = item.dataset['slot'];
  const composition = new KeyboardEvent('keydown', {
    key: 'End', isComposing: true, bubbles: true, cancelable: true, composed: true,
  });
  item.dispatchEvent(composition);
  expect(composition.defaultPrevented).to.equal(false);
  expect(focused(el)?.dataset['slot']).to.equal(before);

  const deleteKey = new KeyboardEvent('keydown', {
    key: 'Delete', bubbles: true, cancelable: true, composed: true,
  });
  item.dispatchEvent(deleteKey);
  expect(deleteKey.defaultPrevented).to.equal(false);
  expect(focused(el)?.dataset['slot']).to.equal(before);

  const cancel = (event: Event) => event.preventDefault();
  el.addEventListener('click', cancel, { capture: true, once: true });
  item.click();
  await el.updateComplete;
  expect(el.active).to.equal('Overview');
  expect(Boolean(menu(el))).to.equal(true);
  item.click();
  await waitUntil(() => !menu(el));
  expect(el.active).to.equal(before);
});

it('cancels the mounted menu when More is clicked again before positioning completes', async () => {
  const el = await mount();
  const more = trigger(el)!;
  await focusByKeyboard(more);
  let releasePositioning!: () => void;
  const positioningGate = new Promise<void>(resolve => { releasePositioning = resolve; });
  let loading = false;
  __setAnchoredOverlayRuntimeLoaderForTesting(async () => {
    loading = true;
    await positioningGate;
    const runtime = await import('../../../internal/positioner.js');
    return { place: runtime.placeAnchoredSurface, trackRect: runtime.trackRect };
  });
  try {
    more.click();
    await waitUntil(() => loading && more.getAttribute('aria-expanded') === 'true');
    more.click();
    await el.updateComplete;
    expect(more.getAttribute('aria-expanded')).to.equal('false');
    expect(focused(el) === more).to.equal(true);
    releasePositioning();
    await twoFrames();
    expect(Boolean(menu(el))).to.equal(false);
    expect(focused(el) === more).to.equal(true);
  } finally {
    releasePositioning();
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
  await open(el);
});

it('preserves a sibling shadow control focus change while the More menu loads', async () => {
  const group = await mount();
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'closed' });
  const first = document.createElement('button');
  const second = await mount({ menu: false });
  root.append(first, second, group);
  await twoFrames();
  await focusByKeyboard(first);
  // A listener can select an external field without another pointer event.
  group.addEventListener('click', () => second.focusTab('Overview'), { once: true });
  trigger(group)!.click();
  await import('../../../internal/nonmodal-popup.js');
  await twoFrames();
  expect(root.activeElement === second).to.equal(true);
  expect(Boolean(menu(group))).to.equal(false);
});

it('opens More once for a second activation key that arrives while the first open is pending', async () => {
  const el = await mount();
  const more = trigger(el)!;
  await focusByKeyboard(more);
  const press = () => more.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowDown', bubbles: true, cancelable: true, composed: true,
  }));
  press();
  press();
  await waitUntil(() => Boolean(menu(el)) && items(el).includes(focused(el)!), 'menu opens and focuses a choice');
  await twoFrames();
  expect(parts(el, '[role="menu"]').length).to.equal(1);
  expect(items(el).includes(focused(el)!), 'the second key closed or re-targeted the menu').to.equal(true);
});

it('keeps the More indicator inside a bottom strip', async () => {
  const el = await mount();
  el.placement = 'bottom';
  el.show('Exports');
  await el.updateComplete;
  await twoFrames();
  const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
  const indicator = trigger(el)!.querySelector('[part="active-tab-indicator"]')!;
  const box = list.getBoundingClientRect();
  const rect = indicator.getBoundingClientRect();
  const visible = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top + parseFloat(getComputedStyle(list).borderTopWidth));
  expect(visible).to.be.greaterThan(0);
});

it('marks the selected More trigger and checked choice under forced colors', async () => {
  const el = await mount();
  el.show('Exports');
  await el.updateComplete;
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    expect(getComputedStyle(trigger(el)!).outlineStyle, 'selected More').to.equal('solid');
    await open(el);
    const fill = (checked: string) =>
      getComputedStyle(items(el).find(item => item.getAttribute('aria-checked') === checked)!).backgroundColor;
    expect(fill('true'), 'checked choice fill').not.to.equal(fill('false'));
  } finally {
    await setForcedColors('none');
  }
});

it('selects an overflow item pressed inside a closed app root', async () => {
  const group = await mount();
  const host = await fixture<HTMLElement>(html`<div></div>`);
  host.attachShadow({ mode: 'closed' }).append(group);
  await twoFrames();
  await open(group);
  const item = items(group).find(entry => entry.getAttribute('aria-disabled') === 'false' && entry.getAttribute('aria-checked') === 'false')!;
  const slot = item.dataset['slot'];
  item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0, isPrimary: true }));
  await twoFrames();
  expect(Boolean(menu(group))).to.equal(true);
  item.click();
  await waitUntil(() => !menu(group));
  expect(group.active).to.equal(slot);
});
