import { toRgba } from '../../../../test/color-contrast.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-popover.js';
import type { LyraNavigationMenuItem } from '../navigation-menu-item/navigation-menu-item.class.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import '../../lr-navigation-menu.js';
import {
  items,
  itemsOf,
  item,
  base,
  panel,
  part,
  deepActive,
  activePart,
  settle,
  menuFixture,
  waitPlaced,
  recordToggles,
  recordExpanded,
  pointer,
  hoverSynthetic,
  leaveSynthetic,
} from '../../../../test/navigation-menu-fixtures.js';

ignoreResizeObserverLoopErrors('collapse toggles host block size');

it('releases ownership when a disconnected menu item is reparented outside the menu', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-navigation-menu>
    <lr-navigation-menu-item>Products<ul slot="panel"><li><a href="#product">Product</a></li></ul></lr-navigation-menu-item>
  </lr-navigation-menu></div>`);
  const menu = wrapper.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  const child = menu.querySelector<LyraNavigationMenuItem>('lr-navigation-menu-item')!;
  await menu.updateComplete;
  await child.updateComplete;
  await waitUntil(() => child.getAttribute('role') === 'listitem');
  menu.remove();
  wrapper.append(child);
  await child.updateComplete;
  expect(child.hasAttribute('role'), 'the detached owner releases its list role').to.equal(false);
  base(child).click();
  await child.updateComplete;
  await waitUntil(() => child.open);
  expect(getComputedStyle(panel(child)).position, 'unowned disclosures stay in flow').to.equal('static');

  menu.append(child);
  wrapper.append(menu);
  await menu.updateComplete;
  await child.updateComplete;
  await waitUntil(() => child.getAttribute('role') === 'listitem', 'reconnected menu did not reacquire its item');
});

afterEach(async () => {
  await resetMouse();
});

describe('<lr-navigation-menu> lifecycle', () => {
  it('re-measures after the root is re-appended and tolerates later document presses', async () => {
    const container = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem">${items()}</lr-navigation-menu>
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await waitUntil(() => menu.collapsed, 'never collapsed');
    menu.remove();
    container.style.inlineSize = '800px';
    container.append(menu);
    await waitUntil(() => !menu.collapsed, 'did not re-measure after re-append');
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => {
      errors.push(event.message);
    };
    window.addEventListener('error', onError);
    try {
      pointer(document.body, 'pointerdown');
      pointer(document.body, 'pointerup');
      // wait-reason: negative assertion, no error may be raised by the pointer events
      await aTimeout(10);
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(errors).to.deep.equal([]);
  });

  it('drops a hover open across a detach but keeps a pinned one', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    hoverSynthetic(products);
    await waitPlaced(products);
    const next = products.nextElementSibling;
    products.remove();
    menu.insertBefore(products, next);
    await settle(menu);
    expect(products.open).to.equal(false);
    // The dropped hover open must not linger as the menu's open item: hovering it opens it again.
    hoverSynthetic(products);
    await waitPlaced(products, 'a reattached item never hover-opened again');
    leaveSynthetic(products);
    await waitUntil(() => !products.open, 'the re-hovered panel never closed on leave');

    base(products).click();
    await waitPlaced(products);
    products.remove();
    await nextFrame();
    menu.insertBefore(products, next);
    await settle(menu);
    expect(products.open).to.equal(true);
    await waitPlaced(products);
    leaveSynthetic(products);
    // wait-reason: negative assertion, pointer-leave must not close a reattached panel
    await aTimeout(50);
    expect(products.open, 'pointer-leave closed a reattached panel').to.equal(true);
    base(products).click();
    await settle(menu);
    expect(products.open).to.equal(false);
    products.open = true;
    await waitPlaced(products);
    await sendKeys({ press: 'Escape' });
    await settle(menu);
    expect(products.open).to.equal(false);
  });

  it('hides the indicator when the open item is removed and navigates to appended items', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu indicator>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    const indicator = part(menu, 'indicator')!;
    await waitUntil(() => Number(getComputedStyle(indicator).opacity) === 1, 'indicator never showed');
    products.remove();
    await settle(menu);
    await waitUntil(() => Number(getComputedStyle(indicator).opacity) === 0, 'indicator stayed visible');
    const appended = document.createElement('lr-navigation-menu-item') as LyraNavigationMenuItem;
    appended.id = 'appended';
    appended.textContent = 'Appended';
    menu.append(appended);
    await settle(menu);
    base(item(menu, 'pricing')).focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(activePart(appended)).to.contain('base');
    expect(appended.getAttribute('role')).to.equal('listitem');
  });

  it('keeps only the first open item from initial markup, silently', async () => {
    const container = await fixture<HTMLElement>(html`<div></div>`);
    const events: string[] = [];
    container.addEventListener('lr-toggle', () => events.push('toggle'));
    container.innerHTML = `
      <lr-navigation-menu>
        <lr-navigation-menu-item id="first" open>First<div slot="panel"><a href="#a">A</a></div></lr-navigation-menu-item>
        <lr-navigation-menu-item id="second" open>Second<div slot="panel"><a href="#b">B</a></div></lr-navigation-menu-item>
      </lr-navigation-menu>`;
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    await waitPlaced(item(menu, 'first'));
    expect(item(menu, 'second').open).to.equal(false);
    expect(panel(item(menu, 'second')).hidden).to.equal(true);
    // wait-reason: negative assertion, no toggle event may fire for the repaired open items
    await aTimeout(20);
    expect(events).to.have.length(0);
  });

  it('closes an open item whose panel content is removed and repairs focus', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    const events = recordToggles(menu);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    products.querySelector('[slot="panel"]')!.remove();
    await waitUntil(() => !products.open, 'removing the panel content did not close');
    await settle(menu);
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'programmatic' });
    expect(activePart(products)).to.contain('base');
  });

  it('announces programmatic opens and closes everything from close()', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    const events = recordToggles(menu);
    const expanded = recordExpanded(menu);
    const products = item(menu, 'products');
    products.open = true;
    await settle(menu);
    expect(events).to.deep.equal([{ id: 'products', expanded: true, source: 'programmatic' }]);
    menu.close();
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(menu.expanded).to.equal(false);
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'programmatic' });
    expect(expanded).to.deep.equal([{ expanded: false, source: 'programmatic' }]);
  });
});

describe('<lr-navigation-menu> styling', () => {
  it('declares a hover state and an interactive transition on the trigger, link and toggle', async () => {
    const container = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--lr-theme-transition-fast: 0s linear">
        <lr-navigation-menu show-delay="100000">${items()}</lr-navigation-menu>
        <div style="inline-size: 320px">
          <lr-navigation-menu id="collapsed" mobile-breakpoint="40rem">${items('t-')}</lr-navigation-menu>
        </div>
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    const collapsed = container.querySelector<LyraNavigationMenu>('#collapsed')!;
    await settle(menu);
    await waitUntil(() => part(collapsed, 'toggle') !== null, 'toggle never rendered');
    const targets = [base(item(menu, 'products')), base(item(menu, 'pricing')), part(collapsed, 'toggle')!];
    for (const target of targets) {
      const resting = getComputedStyle(target).backgroundColor;
      expect(getComputedStyle(target).transitionProperty).to.contain('background-color');
      await hoverUntilMatched(target, `pointer never reached ${target.getAttribute('part')}`);
      await waitUntil(
        () => getComputedStyle(target).backgroundColor !== resting,
        `${target.getAttribute('part')} has no hover background`,
      );
      await resetMouse();
    }
  });

  it('floors the owned base hit area at the icon-button size', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const probe = document.createElement('div');
    probe.style.inlineSize = 'var(--lr-icon-button-size)';
    menu.shadowRoot!.append(probe);
    const floor = probe.getBoundingClientRect().width;
    probe.remove();
    expect(floor).to.be.at.least(36);
    for (const entry of itemsOf(menu)) {
      const style = getComputedStyle(base(entry));
      expect(Number.parseFloat(style.minBlockSize)).to.be.at.least(floor - 0.5);
      expect(Number.parseFloat(style.minInlineSize)).to.be.at.least(floor - 0.5);
    }
  });

  it('keeps a non-colour current cue and a system panel edge in forced colors', async function () {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    products.open = true;
    await waitPlaced(products);
    if (!(await enterForcedColors())) this.skip();
    try {
      await nextFrame();
      expect(getComputedStyle(base(item(menu, 'docs'))).textDecorationLine).to.contain('underline');
      const probe = document.createElement('div');
      probe.style.color = 'CanvasText';
      document.body.append(probe);
      const canvasText = getComputedStyle(probe).color;
      probe.remove();
      expect(getComputedStyle(panel(products)).borderTopColor).to.equal(canvasText);
    } finally {
      await setForcedColors('none');
    }
  });

  it('paints the floating panel with the dark overlay surface', async () => {
    const menu = await menuFixture(html`
      <lr-navigation-menu>
        <lr-navigation-menu-item id="dark" data-lr-theme="dark"
          >Dark<div slot="panel"><a href="#a">A</a></div></lr-navigation-menu-item
        >
      </lr-navigation-menu>
    `);
    const dark = item(menu, 'dark');
    dark.open = true;
    await waitPlaced(dark);
    const probe = document.createElement('div');
    probe.style.background = 'var(--lr-color-surface-overlay)';
    dark.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    expect(toRgba(getComputedStyle(panel(dark)).backgroundColor)).to.deep.equal(toRgba(expected));
  });
});

describe('<lr-navigation-menu> top-layer escape', () => {
  it('promotes a trapped bar panel and releases it when the bar collapses', async () => {
    const menu = await menuFixture(html`
      <div id="trap" style="transform: translateY(0); overflow: hidden; block-size: 48px; inline-size: 900px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items('tl-')}</lr-navigation-menu>
      </div>
    `);
    const trap = menu.parentElement as HTMLElement;
    const products = item(menu, 'tl-products');
    base(products).click();
    await waitPlaced(products);
    await waitUntil(() => panel(products).matches(':popover-open'), 'the trapped bar panel is promoted');

    trap.style.inlineSize = '320px';
    trap.style.blockSize = 'auto';
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    await waitUntil(() => !panel(products).matches(':popover-open'), 'crossing into flow releases the top layer');
    expect(panel(products).hasAttribute('data-lr-top-layer')).to.equal(false);
    expect(panel(products).hasAttribute('popover')).to.equal(false);

    products.open = true;
    await settle(menu);
    expect(panel(products).hidden).to.equal(false);
    expect(panel(products).matches(':popover-open'), 'a collapsed-layout panel is never promoted').to.equal(false);
    const panelRect = panel(products).getBoundingClientRect();
    const triggerRect = base(products).getBoundingClientRect();
    expect(panelRect.top, 'the panel renders in flow below its trigger').to.be.at.least(triggerRect.bottom - 1);
  });

  it('releases a promoted panel that stays open when its item leaves the menu', async () => {
    const menu = await menuFixture(html`
      <div style="transform: translateY(0); overflow: hidden; block-size: 48px; inline-size: 900px">
        <lr-navigation-menu>${items('lo-')}</lr-navigation-menu>
      </div>
    `);
    const products = item(menu, 'lo-products');
    base(products).click();
    await waitPlaced(products);
    await waitUntil(() => panel(products).matches(':popover-open'), 'the trapped bar panel is promoted');
    const outside = document.createElement('div');
    menu.parentElement!.after(outside);
    outside.append(products);
    await products.updateComplete;
    await nextFrame();
    await waitUntil(() => !panel(products).hasAttribute('data-lr-top-layer'), 'the unowned panel is released');
    expect(panel(products).matches(':popover-open')).to.equal(false);
    expect(products.open, 'the moved item keeps its panel open').to.equal(true);
    expect(panel(products).hidden).to.equal(false);
    expect(getComputedStyle(panel(products)).position, 'an unowned open panel is in flow').to.equal('static');
    outside.remove();
  });
});

describe('navigation menu label and glass foregrounds', () => {
  it('names the nav from label, with the host aria-label winning and an empty label unset', async () => {
    const labelled = await menuFixture(html`<lr-navigation-menu label="Main">${items('l-')}</lr-navigation-menu>`);
    expect(part(labelled, 'base')!.getAttribute('aria-label')).to.equal('Main');
    const empty = await menuFixture(html`<lr-navigation-menu label="">${items('m-')}</lr-navigation-menu>`);
    expect(part(empty, 'base')!.getAttribute('aria-label')).to.equal('Navigation');
    const both = await menuFixture(html`<lr-navigation-menu label="Main" aria-label="Primary">${items('b-')}</lr-navigation-menu>`);
    expect(part(both, 'base')!.getAttribute('aria-label')).to.equal('Primary');
  });

  it('qualifies bar-item hover, current and collapsed-toggle foregrounds for a glass surface', async () => {
    const menu = await menuFixture(html`
      <div
        data-lr-theme-scope
        style="inline-size: 320px; color-scheme: light; --_lr-surface-enabled: 1; --_lr-surface-foreground-weight: 100%; --_lr-surface-chromatic-light-l: 0; --_lr-surface-chromatic-light-c: 0; --lr-theme-color-brand-fill-loud: rgb(0, 180, 220); --lr-theme-color-text-normal: rgb(0, 0, 0); --lr-theme-transition-fast: 0s"
      >
        <lr-navigation-menu mobile-breakpoint="40rem">${items('g-')}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    const isText = (target: Element): boolean =>
      toRgba(getComputedStyle(target).color).slice(0, 3).every((channel) => channel <= 1);
    try {
      const toggle = part(menu, 'toggle')!;
      await hoverUntilMatched(toggle, 'the collapsed toggle receives the pointer');
      await waitUntil(() => isText(toggle), 'toggle hover foreground follows the glass token');
      menu.expanded = true;
      await settle(menu);
      const current = base(item(menu, 'g-docs'));
      await waitUntil(() => isText(current), 'the current item foreground follows the glass token');
      const pricing = base(item(menu, 'g-pricing'));
      await hoverUntilMatched(pricing, 'the item receives the pointer');
      await waitUntil(() => isText(pricing), 'item hover foreground follows the glass token');
    } finally {
      await resetMouse();
    }
  });
});

for (const pending of ['show', 'hide'] as const) {
  it(`retires a pending ${pending} when its menu item is removed and reacquires it after reinsertion`, async () => {
    const menu = await menuFixture(html`<lr-navigation-menu show-delay="0" hide-delay="300" skip-delay="0">${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    if (pending === 'show') { menu.showDelay = 300; await settle(menu); }
    hoverSynthetic(products);
    if (pending === 'hide') {
      await waitPlaced(products);
      leaveSynthetic(products);
    }
    products.remove();
    await settle(menu);
    // wait-reason: outlast the removed item's hover timer to reject obsolete reopen/close work.
    await aTimeout(350);
    expect(products.open).to.equal(false);
    expect(products.hasAttribute('role')).to.equal(false);
    menu.prepend(products); menu.showDelay = 0;
    await settle(menu);
    expect(products.getAttribute('role')).to.equal('listitem');
    hoverSynthetic(products);
    await waitPlaced(products);
    expect(products.open).to.equal(true);
  });
}

it('cancels a pending hide when the pointer returns to the open item', async () => {
  const menu = await menuFixture(html`<lr-navigation-menu show-delay="0" hide-delay="200">${items()}</lr-navigation-menu>`);
  const products = item(menu, 'products');
  const events = recordToggles(menu);
  hoverSynthetic(products);
  await waitPlaced(products);
  leaveSynthetic(products);
  hoverSynthetic(products);
  // wait-reason: reentry must cancel the pending hide after its original deadline has elapsed.
  await aTimeout(250);
  expect(products.open).to.equal(true);
  expect(events.filter(event => event.id === 'products').map(event => event.expanded)).to.deep.equal([true]);
});

it('retains a panel when keyboard focus enters after its hover hide was scheduled', async () => {
  const menu = await menuFixture(html`<lr-navigation-menu show-delay="0" hide-delay="300">${items()}</lr-navigation-menu>`);
  const products = item(menu, 'products');
  hoverSynthetic(products);
  await waitPlaced(products);
  leaveSynthetic(products);
  const link = products.querySelector<HTMLElement>('#products-a')!;
  await focusByKeyboard(link);
  // wait-reason: focus acquired after scheduling must protect the panel when the hide timer fires.
  await aTimeout(350);
  expect(products.open).to.equal(true);
  expect(deepActive() === link).to.equal(true);
});

for (const ignored of [{ button: 1, isPrimary: true }, { button: 0, isPrimary: false }]) {
  it(`does not defer focus dismissal for an item press with button=${ignored.button} and primary=${ignored.isPrimary}`, async () => {
    const menu = await menuFixture(html`<div><lr-navigation-menu>${items()}</lr-navigation-menu><input id="outside-press" aria-label="Outside" /></div>`);
    const products = item(menu, 'products');
    products.open = true;
    await waitPlaced(products);
    await focusByKeyboard(products.querySelector<HTMLElement>('#products-a')!);
    pointer(base(products), 'pointerdown', ignored);
    expect(products.open).to.equal(true);
    await focusByKeyboard(menu.parentElement!.querySelector<HTMLElement>('#outside-press')!);
    await settle(menu);
    expect(products.open, 'a non-primary item press must not postpone focus dismissal until pointerup').to.equal(false);
    pointer(document.body, 'pointerup', ignored);
  });
}

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-navigation-menu show-delay="" hide-delay="" skip-delay="" distance=""></lr-navigation-menu>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['showDelay', 'hideDelay', 'skipDelay', 'distance'].map((key) => props[key])).to.deep.equal([200, 150, 300, 6]);
});

it('exposes toggle, collapsed-list, and current-indicator tokens plus forced-colors hover outlines', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const { hoverUntilMatched, resetMouse } = await import('../../../../test/wtr-mouse.js');
  const menu = await menuFixture(html`
    <lr-navigation-menu
      mobile-breakpoint="100rem"
      expanded
      style="
        inline-size: 320px;
        --lr-navigation-menu-toggle-bg: rgb(10, 20, 30);
        --lr-navigation-menu-toggle-color: rgb(240, 240, 240);
        --lr-navigation-menu-toggle-border: 1px solid rgb(50, 60, 70);
        --lr-navigation-menu-toggle-radius: 9px;
        --lr-navigation-menu-collapsed-gap: 12px;
        --lr-navigation-menu-collapsed-padding: 8px;
        --lr-navigation-menu-collapsed-bg: rgb(20, 30, 40);
        --lr-navigation-menu-collapsed-border: 1px solid rgb(80, 90, 100);
        --lr-navigation-menu-item-current-indicator-color: rgb(1, 2, 3);
        --lr-navigation-menu-item-current-indicator-size: 4px;
      "
    >
      <lr-navigation-menu-item id="docs" href="#docs" current>Docs</lr-navigation-menu-item>
      <lr-navigation-menu-item id="blog" href="#blog">Blog</lr-navigation-menu-item>
    </lr-navigation-menu>
  `);
  await waitUntil(() => menu.collapsed);
  await settle(menu);
  const toggle = menu.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
  const listEl = menu.shadowRoot!.querySelector<HTMLElement>('[part~="list"]')!;
  const docsBase = base(item(menu, 'docs'));
  expect(getComputedStyle(toggle).backgroundColor).to.equal('rgb(10, 20, 30)');
  expect(getComputedStyle(toggle).color).to.equal('rgb(240, 240, 240)');
  expect(getComputedStyle(toggle).borderTopColor).to.equal('rgb(50, 60, 70)');
  expect(getComputedStyle(toggle).borderTopLeftRadius).to.equal('9px');
  expect(getComputedStyle(listEl).rowGap).to.equal('12px');
  expect(getComputedStyle(listEl).paddingTop).to.equal('8px');
  expect(getComputedStyle(listEl).backgroundColor).to.equal('rgb(20, 30, 40)');
  expect(getComputedStyle(listEl).borderTopColor).to.equal('rgb(80, 90, 100)');
  expect(getComputedStyle(docsBase, '::after').backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(docsBase, '::after').inlineSize).to.equal('4px');

  await setForcedColors('active');
  try {
    await hoverUntilMatched(toggle, 'navigation menu toggle hover');
    expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');
    await hoverUntilMatched(docsBase, 'navigation menu item hover');
    expect(getComputedStyle(docsBase).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
