import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import '../../lr-popover.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import '../../lr-navigation-menu.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';
import {
  isWebKit,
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
  pointer,
  hoverSynthetic,
  leaveSynthetic,
} from '../../../../test/navigation-menu-fixtures.js';

ignoreResizeObserverLoopErrors('collapse toggles host block size');

function farPoint(): [number, number] {
  return [Math.max(0, window.innerWidth - 4), Math.max(0, window.innerHeight - 4)];
}

async function clickAt(element: Element): Promise<void> {
  await sendMouse({ type: 'click', position: center(element) });
}

/** Records whether keydowns reaching the document were already handled. */
function keyLog(): { prevented: boolean[]; stop(): void } {
  const prevented: boolean[] = [];
  const listener = (event: KeyboardEvent): void => {
    prevented.push(event.defaultPrevented);
  };
  document.addEventListener('keydown', listener);
  return {
    prevented,
    stop: () => document.removeEventListener('keydown', listener),
  };
}

afterEach(async () => {
  await resetMouse();
});

describe('<lr-navigation-menu> structure and ARIA', () => {
  it('renders a named nav landmark with a list of listitem hosts and passes axe closed', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const nav = part(menu, 'base')!;
    const list = part(menu, 'list')!;
    expect(nav.localName).to.equal('nav');
    expect(nav.getAttribute('aria-label')).to.equal('Navigation');
    expect(list.getAttribute('role')).to.equal('list');
    expect(list.parentElement?.getAttribute('part')).to.equal('base');
    expect(itemsOf(menu).map((entry) => entry.getAttribute('role'))).to.deep.equal([
      'listitem',
      'listitem',
      'listitem',
      'listitem',
    ]);
    expect(part(menu, 'toggle') === null).to.equal(true);
    await expect(menu).to.be.accessible();
  });

  it('passes axe with a panel open', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    expect(panel(products).hidden).to.equal(false);
    await expect(menu).to.be.accessible();
  });

  it('passes axe collapsed and expanded with an item open in flow', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    const products = item(menu, 'products');
    products.open = true;
    await settle(menu);
    expect(panel(products).hidden).to.equal(false);
    expect(panel(products).getBoundingClientRect().height).to.be.greaterThan(0);
    await expect(menu).to.be.accessible();
  });

  it('names the nav from the host label, the localized default, or an explicit empty label', async () => {
    const named = await menuFixture(
      html`<lr-navigation-menu aria-label="Primary">${items()}</lr-navigation-menu>`,
    );
    expect(part(named, 'base')!.getAttribute('aria-label')).to.equal('Primary');

    const empty = await menuFixture(
      html`<lr-navigation-menu aria-label="">${items('e-')}</lr-navigation-menu>`,
    );
    expect(part(empty, 'base')!.hasAttribute('aria-label')).to.equal(true);
    expect(part(empty, 'base')!.getAttribute('aria-label')).to.equal('');

    const overridden = await menuFixture(
      html`<lr-navigation-menu .strings=${{ navigation: 'Site' }}>${items('s-')}</lr-navigation-menu>`,
    );
    expect(part(overridden, 'base')!.getAttribute('aria-label')).to.equal('Site');

    const property = await menuFixture(html`<lr-navigation-menu>${items('p-')}</lr-navigation-menu>`);
    property.accessibleLabel = 'Main';
    await settle(property);
    expect(part(property, 'base')!.getAttribute('aria-label')).to.equal('Main');
  });

  it('passes landmark-unique with two distinctly labelled menus', async () => {
    const container = await fixture<HTMLElement>(html`
      <div>
        <lr-navigation-menu aria-label="Primary">${items('a-')}</lr-navigation-menu>
        <lr-navigation-menu aria-label="Footer">${items('b-')}</lr-navigation-menu>
      </div>
    `);
    for (const menu of container.querySelectorAll<LyraNavigationMenu>('lr-navigation-menu')) {
      await settle(menu);
    }
    await expect(container).to.be.accessible();
  });

  it('warns once in dev mode about a non-item child', async () => {
    const originalWarn = console.warn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssued = runtime.litIssuedWarnings;
    const calls: string[] = [];
    console.warn = (...args: unknown[]) => {
      calls.push(args.map(String).join(' '));
    };
    runtime.litIssuedWarnings = new Set();
    try {
      await menuFixture(
        html`<lr-navigation-menu><a href="#logo">Logo</a>${items()}</lr-navigation-menu>`,
      );
      await nextFrame();
      const own = calls.filter((message) => message.includes('lr-navigation-menu'));
      expect(own).to.have.length(1);
      expect(own[0]).to.contain('<a>');
      await menuFixture(
        html`<lr-navigation-menu><span>Search</span>${items('w-')}</lr-navigation-menu>`,
      );
      // wait-reason: negative assertion, no second warning may be issued
      await aTimeout(20);
      expect(calls.filter((message) => message.includes('lr-navigation-menu'))).to.have.length(1);
    } finally {
      console.warn = originalWarn;
      runtime.litIssuedWarnings = originalIssued;
    }
  });

  it('wires trigger ARIA with both expanded values and no menu semantics', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const trigger = base(products);
    expect(trigger.localName).to.equal('button');
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    const controls = trigger.getAttribute('aria-controls')!;
    expect(products.shadowRoot!.getElementById(controls)?.getAttribute('part')).to.equal('panel');
    expect(trigger.hasAttribute('aria-haspopup')).to.equal(false);
    trigger.click();
    await settle(menu);
    expect(trigger.getAttribute('aria-expanded')).to.equal('true');
    const roots: ParentNode[] = [menu, menu.shadowRoot!, ...itemsOf(menu).map((entry) => entry.shadowRoot!)];
    for (const root of roots) {
      expect(root.querySelectorAll('[role="menu"], [role="menuitem"], [role="menubar"]').length).to.equal(0);
    }
    const docs = item(menu, 'docs');
    expect(base(docs).localName).to.equal('a');
    expect(base(docs).getAttribute('aria-current')).to.equal('page');
    expect(base(item(menu, 'pricing')).getAttribute('aria-current')).to.equal('false');
  });

  it('keeps the toggle glyph wrapper inert and aria-hidden and renders a slotted replacement', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem"
          ><span slot="toggle-icon" id="custom-toggle-icon">=</span>${items()}</lr-navigation-menu
        >
      </div>
    `);
    await waitUntil(() => part(menu, 'toggle') !== null, 'toggle never rendered');
    const wrapper = part(menu, 'toggle-icon')!;
    expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
    expect(wrapper.hasAttribute('inert')).to.equal(true);
    const slot = wrapper.querySelector('slot')!;
    expect(slot.assignedElements().map((node) => node.id)).to.deep.equal(['custom-toggle-icon']);
    expect(menu.querySelector('#custom-toggle-icon')!.getBoundingClientRect().width).to.be.greaterThan(0);
    const caret = item(menu, 'products').shadowRoot!.querySelector('[part~="expand-icon"]')!;
    expect(caret.getAttribute('aria-hidden')).to.equal('true');
    expect(caret.hasAttribute('inert')).to.equal(true);
  });
});

describe('<lr-navigation-menu> click and keyboard', () => {
  it('opens on click, keeps focus on the trigger, and closes on a second click', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    base(products).focus();
    base(products).click();
    await settle(menu);
    expect(products.open).to.equal(true);
    expect(activePart(products)).to.contain('base');
    expect(events).to.deep.equal([{ id: 'products', expanded: true, source: 'user' }]);
    base(products).click();
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'user' });
  });

  it('acts on the focused trigger for Enter and Space while the pointer hovers another', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    base(products).focus();
    await hoverUntilMatched(base(resources), 'pointer never reached resources');
    await waitUntil(() => resources.open, 'resources never hover-opened');
    base(products).focus();
    await sendKeys({ press: 'Enter' });
    await settle(menu);
    expect(products.open).to.equal(true);
    expect(resources.open).to.equal(false);
    await sendKeys({ press: 'Space' });
    await settle(menu);
    expect(products.open).to.equal(false);
  });

  it('announces the peer close before the new open and keeps one item open', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    base(products).click();
    await waitPlaced(products);
    const events = recordToggles(menu);
    base(resources).click();
    await settle(menu);
    await nextFrame();
    expect(events).to.deep.equal([
      { id: 'products', expanded: false, source: 'peer' },
      { id: 'resources', expanded: true, source: 'user' },
    ]);
    expect(menu.querySelectorAll('lr-navigation-menu-item[open]').length).to.equal(1);
  });

  it('closes on Escape from inside a panel and returns focus to the trigger', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    await sendKeys({ press: 'Escape' });
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(activePart(products)).to.contain('base');
  });

  it('closes a hover-opened panel on Escape without taking focus from an outside field', async () => {
    const container = await fixture<HTMLElement>(html`
      <div>
        <lr-navigation-menu show-delay="0" hide-delay="100000">${items()}</lr-navigation-menu>
        <input id="outside" aria-label="Search" />
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    const products = item(menu, 'products');
    container.querySelector<HTMLInputElement>('#outside')!.focus();
    hoverSynthetic(products);
    await waitPlaced(products);
    await sendKeys({ press: 'Escape' });
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(deepActive()?.id).to.equal('outside');
  });

  it('tabs from an open trigger into its panel and closes when focus leaves the item', async () => {
    const menu = await menuFixture(
      isWebKit
        ? html`<lr-navigation-menu>
            <lr-navigation-menu-item id="products"
              >Products<div slot="panel"
                ><button id="products-a">Analytics</button><button id="products-b">Billing</button></div
              ></lr-navigation-menu-item
            >
            <lr-navigation-menu-item id="resources">Resources</lr-navigation-menu-item>
          </lr-navigation-menu>`
        : html`<lr-navigation-menu>${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    base(products).focus();
    base(products).click();
    await waitPlaced(products);
    await sendKeys({ press: 'Tab' });
    expect(deepActive()?.id).to.equal('products-a');
    await sendKeys({ press: 'Tab' });
    expect(deepActive()?.id).to.equal('products-b');
    await sendKeys({ press: 'Tab' });
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'user' });
    expect(activePart(item(menu, 'resources'))).to.contain('base');
  });

  it('moves between navigable top-level bases with arrows, Home and End, without wrapping', async () => {
    const menu = await menuFixture(html`
      <lr-navigation-menu>
        <lr-navigation-menu-item id="one">One<div slot="panel"><a href="#a">A</a></div></lr-navigation-menu-item>
        <lr-navigation-menu-item id="two" hidden>Two</lr-navigation-menu-item>
        <lr-navigation-menu-item id="three" inert>Three</lr-navigation-menu-item>
        <lr-navigation-menu-item id="four" aria-hidden="true">Four</lr-navigation-menu-item>
        <lr-navigation-menu-item id="five" href="#five">Five</lr-navigation-menu-item>
        <lr-navigation-menu-item id="six">Six</lr-navigation-menu-item>
      </lr-navigation-menu>
    `);
    const log = keyLog();
    try {
      base(item(menu, 'one')).focus();
      await sendKeys({ press: 'ArrowLeft' });
      expect(activePart(item(menu, 'one'))).to.contain('base');
      await sendKeys({ press: 'ArrowRight' });
      expect(activePart(item(menu, 'five'))).to.contain('base');
      await sendKeys({ press: 'ArrowRight' });
      expect(activePart(item(menu, 'six'))).to.contain('base');
      await sendKeys({ press: 'ArrowRight' });
      expect(activePart(item(menu, 'six'))).to.contain('base');
      await sendKeys({ press: 'Home' });
      expect(activePart(item(menu, 'one'))).to.contain('base');
      await sendKeys({ press: 'End' });
      expect(activePart(item(menu, 'six'))).to.contain('base');
      await sendKeys({ press: 'ArrowLeft' });
      expect(activePart(item(menu, 'five'))).to.contain('base');
      expect(log.prevented.slice(1)).to.deep.equal([true, true, true, true, true, true]);
      expect(item(menu, 'one').open).to.equal(false);
    } finally {
      log.stop();
    }
  });

  it('swaps ArrowLeft and ArrowRight under RTL', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu dir="rtl">${items()}</lr-navigation-menu>`);
    base(item(menu, 'products')).focus();
    await sendKeys({ press: 'ArrowLeft' });
    expect(activePart(item(menu, 'resources'))).to.contain('base');
    await sendKeys({ press: 'ArrowLeft' });
    expect(activePart(item(menu, 'docs'))).to.contain('base');
    await sendKeys({ press: 'ArrowRight' });
    expect(activePart(item(menu, 'resources'))).to.contain('base');
  });

  it('enters an open panel with ArrowDown and moves within it, ignoring closed triggers and fields', async () => {
    const menu = await menuFixture(html`
      <lr-navigation-menu show-delay="0">
        ${items()}
        <lr-navigation-menu-item id="search"
          >Search<div slot="panel"><input id="field" aria-label="Query" /><a id="after" href="#x">X</a></div
        ></lr-navigation-menu-item>
      </lr-navigation-menu>
    `);
    const products = item(menu, 'products');
    const log = keyLog();
    try {
      base(products).focus();
      await sendKeys({ press: 'ArrowDown' });
      expect(log.prevented.at(-1)).to.equal(false);
      expect(products.open).to.equal(false);
      expect(activePart(products)).to.contain('base');

      products.open = true;
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => deepActive()?.id === 'products-a', 'ArrowDown did not enter the open panel');
      expect(log.prevented.at(-1)).to.equal(true);
      await sendKeys({ press: 'ArrowDown' });
      expect(deepActive()?.id).to.equal('products-b');
      await sendKeys({ press: 'ArrowDown' });
      expect(deepActive()?.id).to.equal('products-b');
      await sendKeys({ press: 'ArrowUp' });
      expect(deepActive()?.id).to.equal('products-a');
      await sendKeys({ press: 'ArrowUp' });
      expect(deepActive()?.id).to.equal('products-a');
      await sendKeys({ press: 'End' });
      expect(deepActive()?.id).to.equal('products-b');
      await sendKeys({ press: 'Home' });
      expect(deepActive()?.id).to.equal('products-a');

      const search = item(menu, 'search');
      search.open = true;
      await waitPlaced(search);
      menu.querySelector<HTMLInputElement>('#field')!.focus();
      const before = log.prevented.length;
      await sendKeys({ press: 'ArrowDown' });
      expect(log.prevented.slice(before)).to.deep.equal([false]);
      expect(deepActive()?.id).to.equal('field');
    } finally {
      log.stop();
    }
  });

  it('ignores modified arrows and arrows in the stacked layout', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const log = keyLog();
    try {
      base(item(menu, 'products')).focus();
      await sendKeys({ press: 'Alt+ArrowRight' });
      expect(log.prevented.at(-1)).to.equal(false);
      expect(activePart(item(menu, 'products'))).to.contain('base');
    } finally {
      log.stop();
    }
    const stacked = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items('st-')}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => stacked.collapsed, 'menu never collapsed');
    await settle(stacked);
    const stackedLog = keyLog();
    try {
      base(item(stacked, 'st-products')).focus();
      await sendKeys({ press: 'ArrowRight' });
      await sendKeys({ press: 'ArrowDown' });
      expect(stackedLog.prevented).to.deep.equal([false, false]);
      expect(activePart(item(stacked, 'st-products'))).to.contain('base');
    } finally {
      stackedLog.stop();
    }
  });
});

describe('<lr-navigation-menu> hover', () => {
  it('opens on hover and closes on leave with zero delays', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    await hoverUntilMatched(base(products), 'pointer never reached products');
    await waitUntil(() => products.open, 'hover did not open');
    await sendMouse({ type: 'move', position: farPoint() });
    await waitUntil(() => !products.open, 'leaving did not close');
    expect(events).to.deep.equal([
      { id: 'products', expanded: true, source: 'user' },
      { id: 'products', expanded: false, source: 'user' },
    ]);
  });

  it('waits for show-delay before a hover opens', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="300" skip-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    hoverSynthetic(products);
    // wait-reason: negative assertion, the hover must not open before show-delay elapses
    await aTimeout(50);
    expect(products.open).to.equal(false);
    await waitUntil(() => products.open, 'delayed hover never opened');
  });

  it('switches immediately when another panel is open', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="300">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    base(products).click();
    await waitPlaced(products);
    hoverSynthetic(resources);
    expect(resources.open).to.equal(true);
    expect(products.open).to.equal(false);
  });

  it('pins a hover-opened panel on click and keeps programmatic panels open on leave', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    await hoverUntilMatched(base(products), 'pointer never reached products');
    await waitUntil(() => products.open, 'hover did not open');
    await clickAt(base(products));
    await sendMouse({ type: 'move', position: farPoint() });
    // wait-reason: negative assertion, a pinned panel must not close on pointer leave
    await aTimeout(200);
    expect(products.open, 'a pinned panel closed on leave').to.equal(true);
    await clickAt(base(products));
    await waitUntil(() => !products.open, 'second click did not close the pinned panel');

    const resources = item(menu, 'resources');
    resources.open = true;
    await waitPlaced(resources);
    hoverSynthetic(resources);
    leaveSynthetic(resources);
    // wait-reason: negative assertion, pointer-leave must not close a programmatic panel
    await aTimeout(100);
    expect(resources.open, 'pointer-leave closed a programmatic panel').to.equal(true);
    base(resources).click();
    await settle(menu);
    expect(resources.open).to.equal(false);
  });

  it('keeps the panel open while the pointer crosses the gap through the hover bridge', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="0" distance="40">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    await hoverUntilMatched(base(products), 'pointer never reached products');
    await waitPlaced(products);
    await waitUntil(
      () => products.shadowRoot!.querySelector('.hover-bridge') !== null,
      'hover bridge never rendered',
    );
    const trigger = base(products).getBoundingClientRect();
    const list = part(menu, 'list')!.getBoundingClientRect();
    const surface = panel(products).getBoundingClientRect();
    const x = Math.round(trigger.left + trigger.width / 2);
    await sendMouse({ type: 'move', position: [x, Math.round(list.bottom + 10)] });
    await sendMouse({ type: 'move', position: [x, Math.round(list.bottom + 30)] });
    await sendMouse({ type: 'move', position: [Math.round(surface.left + 10), Math.round(surface.top + 10)] });
    // wait-reason: negative assertion, the panel must stay open while the pointer crosses the hover bridge
    await aTimeout(100);
    expect(products.open).to.equal(true);
  });

  it('keeps a hover-opened panel open while focus is inside it', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    hoverSynthetic(products);
    await waitPlaced(products);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    leaveSynthetic(products);
    // wait-reason: negative assertion, leaving must not close a panel that holds focus
    await aTimeout(100);
    expect(products.open).to.equal(true);
  });

  it('does not switch away from a panel that holds focus', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    base(products).click();
    await waitPlaced(products);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    await hoverUntilMatched(base(resources), 'pointer never reached resources');
    // wait-reason: negative assertion, hover must not switch away from a focused panel
    await aTimeout(350);
    expect(products.open).to.equal(true);
    expect(resources.open).to.equal(false);
    expect(deepActive()?.id).to.equal('products-a');
  });

  it('never opens on a touch pointerover', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    pointer(base(products), 'pointerover', { pointerType: 'touch' });
    pointer(base(products), 'pointerover', { pointerType: 'pen' });
    // wait-reason: negative assertion, touch and pen pointerover must never open
    await aTimeout(50);
    expect(products.open).to.equal(false);
  });

  it('opens immediately inside the skip-delay window and not after it', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="400" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    hoverSynthetic(products);
    await waitUntil(() => products.open, 'first hover never opened');
    leaveSynthetic(products);
    expect(products.open).to.equal(false);
    // wait-reason: real timing semantics, stay inside the skip-delay grace window
    await aTimeout(50);
    hoverSynthetic(resources);
    expect(resources.open, 'a hover inside the grace window waited').to.equal(true);
    leaveSynthetic(resources);
    // wait-reason: real timing semantics, skip-delay grace window
    await aTimeout(500);
    hoverSynthetic(products);
    // wait-reason: negative assertion, a hover after the grace window must not open early
    await aTimeout(100);
    expect(products.open, 'a hover after the grace window opened early').to.equal(false);
    leaveSynthetic(products);

    menu.skipDelay = 0;
    await settle(menu);
    hoverSynthetic(products);
    await waitUntil(() => products.open, 'hover never opened');
    leaveSynthetic(products);
    hoverSynthetic(resources);
    // wait-reason: negative assertion, skip-delay=0 must not skip the show delay
    await aTimeout(100);
    expect(resources.open, 'skip-delay=0 still skipped the delay').to.equal(false);
  });
});

describe('<lr-navigation-menu> dismissal', () => {
  it('light-dismisses on an outside press without moving focus, but not on another trigger', async () => {
    const container = await fixture<HTMLElement>(html`
      <div>
        <lr-navigation-menu>${items()}</lr-navigation-menu>
        <div id="outside" style="block-size: 40px">Outside</div>
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    const products = item(menu, 'products');
    base(products).focus();
    base(products).click();
    await waitPlaced(products);
    pointer(base(item(menu, 'resources')), 'pointerdown');
    pointer(document.body, 'pointerup');
    // wait-reason: negative assertion, a press on another trigger must not light-dismiss
    await aTimeout(10);
    expect(products.open, 'a press on another trigger light-dismissed').to.equal(true);
    pointer(container.querySelector('#outside')!, 'pointerdown');
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(activePart(products)).to.contain('base');
  });

  it('closes on a plain-button press and on a press in the list gap', async () => {
    const menu = await menuFixture(html`
      <lr-navigation-menu style="--lr-navigation-menu-gap: 4rem">
        ${items()}
        <lr-navigation-menu-item id="plain">Sign in</lr-navigation-menu-item>
      </lr-navigation-menu>
    `);
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    base(products).click();
    await waitPlaced(products);
    await clickAt(base(item(menu, 'plain')));
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(base(products).getAttribute('aria-expanded')).to.equal('false');
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'user' });

    base(products).click();
    await waitPlaced(products);
    const first = base(products).getBoundingClientRect();
    const second = base(item(menu, 'resources')).getBoundingClientRect();
    const gapX = Math.round((first.right + second.left) / 2);
    const gapY = Math.round(first.top + first.height / 2);
    await sendMouse({ type: 'move', position: [gapX, gapY] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'user' });
  });

  it('lets a nested popover close first on an outside press', async () => {
    const menu = await menuFixture(html`
      <lr-navigation-menu>
        <lr-navigation-menu-item id="products"
          >Products<div slot="panel">
            <lr-popover id="nested"
              ><button slot="trigger" id="nested-trigger">More</button>
              <p>Nested content</p></lr-popover
            >
          </div></lr-navigation-menu-item
        >
      </lr-navigation-menu>
    `);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    const nested = menu.querySelector<LyraPopover>('#nested')!;
    await clickAt(menu.querySelector('#nested-trigger')!);
    await waitUntil(() => nested.open, 'nested popover never opened');
    await sendMouse({ type: 'click', position: farPoint() });
    await waitUntil(() => !nested.open, 'nested popover did not close');
    await settle(menu);
    expect(products.open, 'the panel closed together with the nested popover').to.equal(true);
    await sendMouse({ type: 'click', position: farPoint() });
    await waitUntil(() => !products.open, 'second outside press did not close the panel');
  });

  it('suppresses the focus-leaving close during a press inside the menu', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    const events = recordToggles(menu);
    base(products).click();
    await waitPlaced(products);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    await clickAt(base(resources));
    await settle(menu);
    await nextFrame();
    expect(resources.open).to.equal(true);
    expect(events.filter((event) => event.id === 'products').at(-1)).to.deep.equal({
      id: 'products',
      expanded: false,
      source: 'peer',
    });

    base(products).click();
    await waitPlaced(products);
    const inside = menu.querySelector<HTMLElement>('#products-b')!;
    inside.focus();
    pointer(inside, 'pointerdown');
    pointer(document.body, 'pointercancel');
    // wait-reason: negative assertion, pointercancel must not close the panel
    await aTimeout(10);
    expect(products.open).to.equal(true);
    await sendKeys({ press: 'Tab' });
    await settle(menu);
    expect(products.open, 'Tab away after pointercancel did not close').to.equal(false);
  });

  it('closes one task after a press that left focus outside the open item without a click', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    const firstAction = products.querySelector<HTMLElement>('#products-a')!;
    await focusByKeyboard(firstAction, firstAction.parentElement!);
    expect(deepActive()?.id).to.equal('products-a');
    const destination = base(item(menu, 'resources'));
    await sendMouse({ type: 'move', position: center(destination) });
    await sendMouse({ type: 'down' });
    try {
      await focusByKeyboard(destination);
      expect(products.open, 'focus leaving during a held press keeps the panel open').to.equal(true);
      await sendMouse({ type: 'move', position: farPoint() });
    } finally {
      await sendMouse({ type: 'up' });
    }
    await waitUntil(() => !products.open, 'the abandoned press never closed the panel');
    expect(item(menu, 'resources').open).to.equal(false);
  });

  it('closes on link activation, honouring modifiers and prevented router clicks', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const prevent = (event: Event): void => event.preventDefault();
    document.addEventListener('click', prevent, true);
    try {
      base(products).click();
      await waitPlaced(products);
      const link = menu.querySelector<HTMLAnchorElement>('#products-a')!;
      link.focus();
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ctrlKey: true }));
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, metaKey: true }));
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, button: 1 }));
      await settle(menu);
      expect(products.open, 'a modified click closed the panel').to.equal(true);
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
      await settle(menu);
      expect(products.open).to.equal(false);
      expect(activePart(products)).to.contain('base');
    } finally {
      document.removeEventListener('click', prevent, true);
    }
  });

  it('collapses the stacked list on link activation and focuses the toggle', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    const products = item(menu, 'products');
    const prevent = (event: Event): void => event.preventDefault();
    document.addEventListener('click', prevent, true);
    try {
      base(products).click();
      await settle(menu);
      const link = menu.querySelector<HTMLAnchorElement>('#products-a')!;
      link.focus();
      link.click();
      await settle(menu);
      expect(products.open).to.equal(false);
      expect(menu.expanded).to.equal(false);
      expect(menu.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
    } finally {
      document.removeEventListener('click', prevent, true);
    }
  });

  it('close() repairs focus only when the close would hide it', async () => {
    const container = await fixture<HTMLElement>(html`
      <div>
        <lr-navigation-menu>${items()}</lr-navigation-menu>
        <input id="outside" aria-label="Search" />
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    const products = item(menu, 'products');
    base(products).click();
    await waitPlaced(products);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    menu.close();
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(activePart(products)).to.contain('base');

    base(products).click();
    await waitPlaced(products);
    container.querySelector<HTMLInputElement>('#outside')!.focus();
    menu.close();
    await settle(menu);
    expect(deepActive()?.id).to.equal('outside');

    const stacked = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items('c-')}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => stacked.collapsed, 'menu never collapsed');
    await settle(stacked);
    base(item(stacked, 'c-docs')).focus();
    stacked.close();
    await settle(stacked);
    expect(stacked.expanded).to.equal(false);
    expect(stacked.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
  });

  it('leaves focus and an unrelated popover alone when a hover panel closes', async () => {
    const container = await fixture<HTMLElement>(html`
      <div>
        <lr-navigation-menu show-delay="0" hide-delay="0">${items()}</lr-navigation-menu>
        <lr-popover id="page-popover"
          ><button slot="trigger" id="page-trigger">Account</button><button>Sign out</button></lr-popover
        >
        <input id="outside" aria-label="Search" />
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    const popover = container.querySelector<LyraPopover>('#page-popover')!;
    container.querySelector<HTMLElement>('#page-trigger')!.click();
    await waitUntil(() => popover.open, 'page popover never opened');
    container.querySelector<HTMLInputElement>('#outside')!.focus();
    const products = item(menu, 'products');
    hoverSynthetic(products);
    await waitPlaced(products);
    leaveSynthetic(products);
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(deepActive()?.id).to.equal('outside');
    expect(popover.open).to.equal(true);
  });
});
