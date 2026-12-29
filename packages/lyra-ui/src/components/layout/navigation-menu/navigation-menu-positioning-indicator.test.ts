import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { setAnimation } from '../../../utilities/animation-registry.js';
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
  content,
  part,
  activePart,
  settle,
  menuFixture,
  waitPlaced,
  recordToggles,
  recordExpanded,
  hoverSynthetic,
  leaveSynthetic,
} from '../../../../test/navigation-menu-fixtures.js';

ignoreResizeObserverLoopErrors('collapse toggles host block size');

function parseTimes(value: string): number[] {
  return value.split(',').map((entry) => {
    const match = /^\s*(-?[\d.e+-]+)(ms|s)\s*$/i.exec(entry);
    if (!match) return Number.NaN;
    const amount = Number(match[1]);
    return match[2]?.toLowerCase() === 's' ? amount * 1000 : amount;
  });
}

afterEach(async () => {
  await resetMouse();
});

describe('<lr-navigation-menu> positioning and indicator', () => {
  it('anchors every panel to the list start edge, and to its end edge under RTL', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const list = part(menu, 'list')!;
    for (const id of ['products', 'resources']) {
      const target = item(menu, id);
      target.open = true;
      await waitPlaced(target);
      await waitUntil(
        () => Math.abs(panel(target).getBoundingClientRect().left - list.getBoundingClientRect().left) <= 1,
        `${id} panel is not aligned with the list start`,
      );
    }
    const rtl = await menuFixture(html`<lr-navigation-menu dir="rtl">${items('r-')}</lr-navigation-menu>`);
    const rtlList = part(rtl, 'list')!;
    const resources = item(rtl, 'r-resources');
    resources.open = true;
    await waitPlaced(resources);
    await waitUntil(
      () => Math.abs(panel(resources).getBoundingClientRect().right - rtlList.getBoundingClientRect().right) <= 1,
      'RTL panel is not aligned with the list end',
    );
  });

  it('anchors to the trigger with panel-anchor=item and normalizes unsupported writes', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu panel-anchor="item">${items()}</lr-navigation-menu>`,
    );
    const resources = item(menu, 'resources');
    resources.open = true;
    await waitPlaced(resources);
    await waitUntil(
      () => Math.abs(panel(resources).getBoundingClientRect().left - base(resources).getBoundingClientRect().left) <= 1,
      'panel is not aligned with its trigger',
    );
    (menu as unknown as { panelAnchor: string }).panelAnchor = 'banana';
    await settle(menu);
    expect(menu.panelAnchor).to.equal('menu');
    expect(menu.getAttribute('panel-anchor')).to.equal('menu');
  });

  it('escapes an overflow:hidden ancestor with the default fixed strategy', async () => {
    const menu = await menuFixture(html`
      <div style="overflow: hidden; block-size: 3.5rem">
        <lr-navigation-menu>${items()}</lr-navigation-menu>
      </div>
    `);
    const products = item(menu, 'products');
    products.open = true;
    await waitPlaced(products);
    const [x, y] = center(panel(products));
    const hit = document.elementFromPoint(x, y);
    expect(hit !== null && (hit === products || products.contains(hit))).to.equal(true);
  });

  it('honours an inherited --lr-positioning-strategy', async () => {
    const menu = await menuFixture(html`
      <div style="--lr-positioning-strategy: absolute">
        <lr-navigation-menu>${items()}</lr-navigation-menu>
      </div>
    `);
    const products = item(menu, 'products');
    products.open = true;
    await waitPlaced(products);
    expect(panel(products).style.position).to.equal('absolute');
  });

  it('keeps unset defaults unchanged', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px"><lr-navigation-menu>${items()}</lr-navigation-menu></div>
    `);
    // wait-reason: negative assertion, no indicator may render under unset defaults
    await aTimeout(50);
    expect(part(menu, 'indicator') === null).to.equal(true);
    expect(menu.panelAnchor).to.equal('menu');
    expect(menu.indicator).to.equal(false);
    expect(menu.expanded).to.equal(false);
    expect(menu.mobileBreakpoint).to.equal(undefined);
    expect(menu.collapsed).to.equal(false);
    expect(part(menu, 'toggle') === null).to.equal(true);
    const list = part(menu, 'list')!;
    expect(list.scrollWidth).to.be.at.most(list.clientWidth + 1);
    expect([menu.showDelay, menu.hideDelay, menu.skipDelay, menu.distance]).to.deep.equal([200, 150, 300, 6]);
    const products = item(menu, 'products');
    products.open = true;
    await waitPlaced(products);
    const gap = panel(products).getBoundingClientRect().top - list.getBoundingClientRect().bottom;
    expect(Math.abs(gap - 6)).to.be.at.most(1);
  });

  it('guards the distance property against junk', async () => {
    const cases: Array<{ value: string; menu: Awaited<ReturnType<typeof menuFixture>> }> = [];
    for (const value of ['banana', 'NaN', '-1', 'Infinity']) {
      const attributeMenu = await menuFixture(
        html`<lr-navigation-menu distance=${value}>${items(`d${value.length}-`)}</lr-navigation-menu>`,
      );
      const propertyMenu = await menuFixture(html`<lr-navigation-menu>${items(`q${value.length}-`)}</lr-navigation-menu>`);
      propertyMenu.distance = Number(value);
      await settle(propertyMenu);
      cases.push({ value, menu: attributeMenu }, { value, menu: propertyMenu });
    }
    // Every menu is independent, so open all panels first and let their placements settle together
    // instead of serialising one positioning round per menu.
    for (const { menu } of cases) itemsOf(menu)[0]!.open = true;
    for (const { value, menu } of cases) {
      const target = itemsOf(menu)[0]!;
      await waitPlaced(target);
      const expected = value === '-1' ? 0 : 6;
      await waitUntil(() => {
        const gap = panel(target).getBoundingClientRect().top - part(menu, 'list')!.getBoundingClientRect().bottom;
        return Math.abs(gap - expected) <= 1;
      }, `distance=${value} did not resolve to ${expected}px`);
      target.open = false;
      await settle(menu);
    }
  });

  it('guards the show-delay property against junk', async () => {
    const targets: Array<{ value: string; target: ReturnType<typeof itemsOf>[number] }> = [];
    for (const value of ['banana', 'NaN', 'Infinity', '-1']) {
      const attributeMenu = await menuFixture(
        html`<lr-navigation-menu show-delay=${value} skip-delay="0">${items(`s${value.length}-`)}</lr-navigation-menu>`,
      );
      const propertyMenu = await menuFixture(
        html`<lr-navigation-menu skip-delay="0">${items(`t${value.length}-`)}</lr-navigation-menu>`,
      );
      propertyMenu.showDelay = (value === 'banana' ? value : Number(value)) as unknown as number;
      await settle(propertyMenu);
      for (const target of [itemsOf(attributeMenu)[0]!, itemsOf(propertyMenu)[0]!]) targets.push({ value, target });
    }
    // The menus are independent: hover them all, then check the shared negative window once, so the
    // default delay elapses concurrently rather than once per menu.
    for (const { target } of targets) hoverSynthetic(target);
    for (const { value, target } of targets) {
      if (value === '-1') expect(target.open, 'show-delay=-1 did not behave like 0').to.equal(true);
    }
    // wait-reason: negative assertion, no hover may open before the invalid show-delay falls back to the default
    await aTimeout(50);
    for (const { value, target } of targets) {
      if (value !== '-1') expect(target.open, `show-delay=${value} did not behave like the default`).to.equal(false);
    }
    for (const { value, target } of targets) {
      if (value !== '-1') await waitUntil(() => target.open, `show-delay=${value} never opened`);
    }
  });

  it('guards the hide-delay and skip-delay properties against junk', async () => {
    for (const value of ['banana', 'NaN', 'Infinity']) {
      const menu = await menuFixture(
        html`<lr-navigation-menu show-delay="0" hide-delay=${value} skip-delay=${value}>${items(`h${value.length}-`)}</lr-navigation-menu>`,
      );
      const [first, second] = itemsOf(menu);
      hoverSynthetic(first!);
      expect(first!.open).to.equal(true);
      leaveSynthetic(first!);
      // wait-reason: negative assertion, an invalid hide-delay must not close before the default delay
      await aTimeout(50);
      expect(first!.open, `hide-delay=${value} did not behave like the default`).to.equal(true);
      await waitUntil(() => !first!.open, `hide-delay=${value} never closed`);
      // Read synchronously at hover time, so no render is awaited inside the skip-delay window
      // that opened when the first item closed (a slow engine would otherwise outlast it).
      menu.showDelay = 400;
      hoverSynthetic(second!);
      expect(second!.open, `skip-delay=${value} did not behave like the default`).to.equal(true);
      await settle(menu);
    }
  });

  it('follows layout width on resize in a document without ResizeObserver', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu mobile-breakpoint="250px"
      style="inline-size:300px; transform:scale(2)">${items()}</lr-navigation-menu>`);
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Navigation preview"></iframe>`);
    const view = frame.contentWindow!;
    const descriptor = Object.getOwnPropertyDescriptor(view, 'ResizeObserver')!;
    try {
      Object.defineProperty(view, 'ResizeObserver', { configurable: true, value: undefined });
      view.document.body.append(view.document.adoptNode(menu));
      menu.style.inlineSize = '180px';
      view.dispatchEvent(new Event('resize'));
      await waitUntil(() => menu.collapsed, 'narrow allocation shows the toggle');
      menu.style.inlineSize = '300px';
      view.dispatchEvent(new Event('resize'));
      await waitUntil(() => !menu.collapsed, 'wide allocation restores the bar');
    } finally {
      menu.remove();
      Object.defineProperty(view, 'ResizeObserver', descriptor);
    }
  });

  it('measures a scaled navigation bar in layout pixels and aligns its indicator', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu indicator mobile-breakpoint="100px"
      style="inline-size:300px; transform:scale(1.5); transform-origin:top left">${items()}</lr-navigation-menu>`);
    const target = item(menu, 'resources');
    base(target).click();
    await waitPlaced(target);
    const indicator = part(menu, 'indicator')!;
    await waitUntil(() => {
      const rect = indicator.getBoundingClientRect();
      const trigger = base(target).getBoundingClientRect();
      return Math.abs(rect.left - trigger.left) <= 1 && Math.abs(rect.width - trigger.width) <= 1;
    }, 'indicator follows the scaled trigger');
    menu.mobileBreakpoint = '350px';
    await menu.updateComplete;
    expect(menu.collapsed).to.equal(true);
  });

  it('tracks the open trigger with the indicator, in both directions', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu indicator>${items()}</lr-navigation-menu>`);
    const indicator = part(menu, 'indicator')!;
    expect(indicator.getAttribute('aria-hidden')).to.equal('true');
    expect(Number(getComputedStyle(indicator).opacity)).to.equal(0);
    for (const id of ['products', 'resources']) {
      const target = item(menu, id);
      base(target).click();
      await waitPlaced(target);
      await waitUntil(() => {
        const rect = indicator.getBoundingClientRect();
        const trigger = base(target).getBoundingClientRect();
        return (
          Math.abs(rect.left - trigger.left) <= 1 &&
          Math.abs(rect.width - trigger.width) <= 1 &&
          Number(getComputedStyle(indicator).opacity) === 1
        );
      }, `indicator did not follow ${id}`);
    }
    const rtl = await menuFixture(html`<lr-navigation-menu indicator dir="rtl">${items('r-')}</lr-navigation-menu>`);
    const rtlIndicator = part(rtl, 'indicator')!;
    const resources = item(rtl, 'r-resources');
    resources.open = true;
    await waitPlaced(resources);
    await waitUntil(() => {
      const rect = rtlIndicator.getBoundingClientRect();
      const trigger = base(resources).getBoundingClientRect();
      return Math.abs(rect.right - trigger.right) <= 1 && Math.abs(rect.width - trigger.width) <= 1;
    }, 'RTL indicator did not match its trigger');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`keeps the indicator aligned when a preceding sibling resizes in ${direction}`, async () => {
      const menu = await menuFixture(html`<lr-navigation-menu indicator dir=${direction}
        style="inline-size: 900px">${items()}</lr-navigation-menu>`);
      const preceding = item(menu, 'products');
      const target = item(menu, 'resources');
      const indicator = part(menu, 'indicator')!;
      const list = part(menu, 'list')!;
      target.open = true;
      await waitPlaced(target);
      const aligned = (): boolean => {
        const actual = indicator.getBoundingClientRect();
        const trigger = base(target).getBoundingClientRect();
        return Math.abs(actual.left - trigger.left) <= 1 && Math.abs(actual.width - trigger.width) <= 1;
      };
      await waitUntil(aligned, 'the initial indicator did not align');
      await nextFrame();
      await nextFrame();
      const previousTrigger = base(target).getBoundingClientRect();
      const previousList = list.getBoundingClientRect();
      const previousHost = menu.getBoundingClientRect();
      const previousTarget = target.getBoundingClientRect();

      preceding.style.inlineSize = `${preceding.getBoundingClientRect().width + 70}px`;
      await waitUntil(() => Math.abs(base(target).getBoundingClientRect().left - previousTrigger.left) > 32,
        'the sibling resize did not move the open trigger');
      // None of the previously observed boxes resized: only a sibling reports this movement.
      for (const [element, previous] of [[menu, previousHost], [list, previousList], [target, previousTarget]] as const) {
        const current = element.getBoundingClientRect();
        expect(current.width).to.be.closeTo(previous.width, 1);
        expect(current.height).to.be.closeTo(previous.height, 1);
      }
      await waitUntil(aligned, 'the indicator kept the offset from before its sibling resized');
    });
  }
});

describe('<lr-navigation-menu> motion', () => {
  it('animates a switch between panels without a reduced-motion preference', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: no-preference)').matches).to.equal(true);
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    base(products).click();
    await waitPlaced(products);
    await waitUntil(() => [panel(products), content(products)].every((element) => element.getAnimations().every((animation) => animation.playState === 'finished')), 'the show animation never finished');
    base(resources).click();
    await waitUntil(
      () => [panel(resources), content(resources)].some((element) => element.getAnimations().length > 0),
      'a switch ran no animation or transition',
    );
  });

  it('flattens motion under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      // WebKit applies the emulated preference on the next rendering update.
      await nextFrame();
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      const menu = await menuFixture(html`<lr-navigation-menu indicator>${items()}</lr-navigation-menu>`);
      const products = item(menu, 'products');
      const resources = item(menu, 'resources');
      const caret = products.shadowRoot!.querySelector<HTMLElement>('[part~="expand-icon"]')!;
      const flattened = (element: Element): boolean =>
        parseTimes(getComputedStyle(element).transitionDuration).every((duration) => duration <= 0.001);
      // WebKit does not re-evaluate the token sheet's media rule for a constructed stylesheet that
      // an earlier test already adopted, so an emulated preference change never reaches the shared
      // duration tokens there. The script-driven assertions below still run on every engine.
      const tokensCollapsed =
        getComputedStyle(menu).getPropertyValue('--lr-duration-base').trim() === '0.001ms';
      if (tokensCollapsed || !isWebKit) {
        await waitUntil(() => flattened(caret), `caret transition ${getComputedStyle(caret).transitionDuration}`);
        await waitUntil(() => flattened(part(menu, 'indicator')!), 'indicator transition was not flattened');
      }
      base(products).click();
      await waitPlaced(products);
      base(resources).click();
      await waitPlaced(resources);
      // wait-reason: negative assertion, no inline size may be set after the switch
      await aTimeout(50);
      expect(panel(resources).style.inlineSize).to.equal('');
      expect(panel(resources).style.blockSize).to.equal('');
      for (const element of [panel(resources), content(resources)]) {
        for (const animation of element.getAnimations()) {
          const duration = Number(animation.effect?.getComputedTiming().duration ?? 0);
          expect(duration).to.be.at.most(1);
        }
      }
      const collapsed = await menuFixture(html`
        <div style="inline-size: 320px">
          <lr-navigation-menu mobile-breakpoint="40rem">${items('m-')}</lr-navigation-menu>
        </div>
      `);
      await waitUntil(() => part(collapsed, 'toggle') !== null, 'toggle never rendered');
      if (tokensCollapsed || !isWebKit) {
        await waitUntil(() => flattened(part(collapsed, 'toggle')!), 'toggle transition was not flattened');
      }
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('times the resize from the duration token alone', async () => {
    const menu = await menuFixture(html`
      <div data-lr-theme-scope style="--lr-theme-duration-normal: 400ms">
        <lr-navigation-menu>${items()}</lr-navigation-menu>
      </div>
    `);
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    base(products).click();
    await waitPlaced(products);
    await waitUntil(() => [panel(products), content(products)].every((element) => element.getAnimations().every((animation) => animation.playState === 'finished')), 'the show animation never finished');
    base(resources).click();
    await waitUntil(() => panel(resources).style.inlineSize !== '', 'the resize never started');
    // wait-reason: real timing semantics, the resize must still be running within the token duration
    await aTimeout(150);
    expect(panel(resources).style.inlineSize, 'the resize ended before the token duration').to.not.equal('');
    await waitUntil(() => panel(resources).style.inlineSize === '', 'the resize never cleaned up', {
      timeout: 800,
    });
    expect(panel(resources).hasAttribute('data-morphing')).to.equal(false);
  });

  it('opens with no animation when the show animation is disabled, and still announces', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const release = setAnimation(menu, 'navigation-menu.show', null);
    try {
      const products = item(menu, 'products');
      const events = recordToggles(menu);
      base(products).click();
      await waitPlaced(products);
      // wait-reason: negative assertion, no animation may run when show is disabled
      await aTimeout(20);
      expect(panel(products).getAnimations().length).to.equal(0);
      expect(events).to.deep.equal([{ id: 'products', expanded: true, source: 'user' }]);
    } finally {
      release();
    }
  });
});

describe('<lr-navigation-menu> collapse', () => {
  it('collapses at or below the breakpoint with a named toggle controlling the hidden list', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem">${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    if (CSS.supports('selector(:state(collapsed))')) {
      expect(menu.matches(':state(collapsed)')).to.equal(true);
    }
    const toggle = part(menu, 'toggle')!;
    const list = part(menu, 'list')!;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(toggle.getAttribute('aria-controls')).to.equal(list.id);
    expect(list.hidden).to.equal(true);
    expect(toggle.hasAttribute('aria-haspopup')).to.equal(false);
  });

  it('treats a content box equal to the breakpoint as collapsed', async () => {
    const exact = await menuFixture(html`
      <div style="inline-size: 400px"><lr-navigation-menu mobile-breakpoint="400px">${items()}</lr-navigation-menu></div>
    `);
    await waitUntil(() => exact.collapsed, 'an equal allocation did not collapse');
    const wider = await menuFixture(html`
      <div style="inline-size: 401px"><lr-navigation-menu mobile-breakpoint="400px">${items('w-')}</lr-navigation-menu></div>
    `);
    // wait-reason: negative assertion, a wider allocation must not collapse
    await aTimeout(50);
    expect(wider.collapsed).to.equal(false);
  });

  it('no longer emits the removed lr-expanded-change event', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" show-delay="0">${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => part(menu, 'toggle') !== null, 'toggle never rendered');
    const removed: string[] = [];
    menu.addEventListener('lr-expanded-change', () => removed.push('lr-expanded-change'));
    const ownToggles: string[] = [];
    menu.addEventListener('lr-toggle', (event) => {
      if (event.target === menu) ownToggles.push('lr-toggle');
    });
    part(menu, 'toggle')!.click();
    await settle(menu);
    expect(ownToggles).to.have.length(1);
    expect(removed).to.have.length(0);
  });

  it('expands from the toggle into full-width in-flow items that ignore hover', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" show-delay="0">${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => part(menu, 'toggle') !== null, 'toggle never rendered');
    const expanded = recordExpanded(menu);
    const ownToggles: string[] = [];
    menu.addEventListener('lr-toggle', (event) => {
      if (event.target === menu) ownToggles.push('menu');
    });
    part(menu, 'toggle')!.click();
    await settle(menu);
    expect(expanded).to.deep.equal([{ expanded: true, source: 'user' }]);
    expect(ownToggles).to.have.length(1);
    expect(part(menu, 'toggle')!.getAttribute('aria-expanded')).to.equal('true');
    const listWidth = part(menu, 'list')!.getBoundingClientRect().width;
    for (const entry of itemsOf(menu)) {
      expect(Math.abs(entry.getBoundingClientRect().width - listWidth)).to.be.at.most(1);
      // The control itself fills the row, not just its host.
      expect(Math.abs(base(entry).getBoundingClientRect().width - listWidth)).to.be.at.most(1);
    }
    const products = item(menu, 'products');
    const caret = products.shadowRoot!.querySelector('[part="expand-icon"]')!.getBoundingClientRect();
    const productsBase = base(products).getBoundingClientRect();
    expect(Math.abs(productsBase.right - caret.right)).to.be.at.most(
      Number.parseFloat(getComputedStyle(base(products)).paddingInlineEnd) + 1,
    );
    base(products).click();
    await settle(menu);
    expect(getComputedStyle(panel(products)).position).to.equal('static');
    const resources = item(menu, 'resources');
    hoverSynthetic(resources);
    // wait-reason: negative assertion, hover must not open an item in collapsed mode
    await aTimeout(30);
    expect(resources.open).to.equal(false);
  });

  it('vetoes the canonical list toggle request without suppressing child item toggle events', async () => {
    const menu = await menuFixture(html`<div style="inline-size: 320px"><lr-navigation-menu mobile-breakpoint="40rem" show-delay="0">${items()}</lr-navigation-menu></div>`);
    await waitUntil(() => part(menu, 'toggle') !== null);
    let requests = 0;
    menu.addEventListener('lr-toggle-request', (event) => {
      if (event.target !== menu) return;
      requests += 1;
      event.preventDefault();
    });
    part(menu, 'toggle')!.click();
    await settle(menu);
    expect(menu.expanded).to.equal(false);
    expect(requests).to.equal(1);
    menu.show();
    await settle(menu);
    expect(menu.expanded).to.equal(true);
    menu.hide();
    await settle(menu);
    expect(menu.expanded).to.equal(false);
  });

  it('respects identical host writes and drops superseded queued toggle notifications', async () => {
    const menu = await menuFixture(html`<div style="inline-size: 320px"><lr-navigation-menu mobile-breakpoint="40rem">${items()}</lr-navigation-menu></div>`);
    await waitUntil(() => part(menu, 'toggle') !== null);
    const accepted: boolean[] = [];
    menu.addEventListener('lr-toggle', (event) => {
      if (event.target === menu) accepted.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
    });
    const resolve = () => { menu.expanded = false; };
    menu.addEventListener('lr-toggle-request', resolve);
    part(menu, 'toggle')!.click();
    await settle(menu);
    expect(menu.expanded).to.equal(false);
    expect(accepted).to.deep.equal([]);
    menu.removeEventListener('lr-toggle-request', resolve);
    menu.show();
    menu.hide();
    await settle(menu);
    expect(menu.expanded).to.equal(false);
    expect(accepted).to.deep.equal([false]);
  });

  it('closes and repairs focus when the allocation crosses the breakpoint both ways', async () => {
    const container = await fixture<HTMLElement>(html`
      <div style="inline-size: 800px">
        <lr-navigation-menu mobile-breakpoint="40rem">${items()}</lr-navigation-menu>
      </div>
    `);
    const menu = container.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    const expanded = recordExpanded(menu);
    base(products).click();
    await waitPlaced(products);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    container.style.inlineSize = '320px';
    await waitUntil(() => menu.collapsed, 'never collapsed');
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(events.at(-1)).to.deep.equal({ id: 'products', expanded: false, source: 'programmatic' });
    expect(menu.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
    part(menu, 'toggle')!.click();
    await settle(menu);
    expect(menu.expanded).to.equal(true);
    container.style.inlineSize = '800px';
    await waitUntil(() => !menu.collapsed, 'never uncollapsed');
    await settle(menu);
    expect(part(menu, 'toggle') === null).to.equal(true);
    expect(activePart(products)).to.contain('base');
    expect(menu.expanded).to.equal(false);
    expect(expanded).to.deep.equal([
      { expanded: true, source: 'user' },
      { expanded: false, source: 'programmatic' },
    ]);
  });

  it('never collapses with an unresolvable breakpoint', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="banana">${items()}</lr-navigation-menu>
      </div>
    `);
    // wait-reason: negative assertion, an unresolvable breakpoint must not collapse
    await aTimeout(50);
    expect(menu.collapsed).to.equal(false);
    expect(part(menu, 'toggle') === null).to.equal(true);
  });

  it('does not latch collapsed inside a space-between flex header', async () => {
    const header = await fixture<HTMLElement>(html`
      <header style="display: flex; justify-content: space-between; inline-size: 900px">
        <span>Logo</span>
        <lr-navigation-menu mobile-breakpoint="30rem">${items()}</lr-navigation-menu>
        <span>Actions</span>
      </header>
    `);
    const menu = header.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await settle(menu);
    // wait-reason: negative assertion, a wide header must not collapse
    await aTimeout(30);
    expect(menu.collapsed).to.equal(false);
    header.style.inlineSize = '400px';
    await waitUntil(() => menu.collapsed, 'narrow header did not collapse');
    header.style.inlineSize = '900px';
    await waitUntil(() => !menu.collapsed, 'the collapsed menu latched');
    await settle(menu);
    expect(part(menu, 'toggle') === null).to.equal(true);
  });

  it('closes a stacked disclosure and repairs panel focus when the bar returns', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="600px" expanded>${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed && part(menu, 'toggle') !== null);
    const products = item(menu, 'products');
    const trigger = base(products);
    trigger.click();
    await settle(menu);
    expect(products.open).to.equal(true);
    const link = menu.querySelector<HTMLElement>('#products-a')!;
    await focusByKeyboard(link);
    expect(document.activeElement === link).to.equal(true);

    menu.parentElement!.style.inlineSize = '900px';
    await waitUntil(() => !menu.collapsed && !products.open);
    await settle(menu);
    expect(menu.expanded).to.equal(false);
    expect(activePart(products)).to.contain('base');
    expect(base(products).getAttribute('aria-expanded')).to.equal('false');
    expect(part(menu, 'toggle') === null).to.equal(true);
  });

  it('handles stacked Escape from the open panel first, then the list', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    const products = item(menu, 'products');
    base(products).click();
    await settle(menu);
    menu.querySelector<HTMLElement>('#products-a')!.focus();
    await sendKeys({ press: 'Escape' });
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(menu.expanded).to.equal(true);
    expect(activePart(products)).to.contain('base');
    await sendKeys({ press: 'Escape' });
    await settle(menu);
    expect(menu.expanded).to.equal(false);
    expect(menu.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
  });

  it('leaves Escape to a popover open inside the stacked panel, then closes the panel', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem" expanded>
          <lr-navigation-menu-item id="products"
            >Products<div slot="panel">
              <lr-popover id="stacked-nested"
                ><button slot="trigger" id="stacked-nested-trigger">More</button>
                <button id="stacked-nested-inner">Inner</button></lr-popover
              >
            </div></lr-navigation-menu-item
          >
        </lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => menu.collapsed, 'menu never collapsed');
    await settle(menu);
    const products = item(menu, 'products');
    base(products).click();
    await settle(menu);
    const nested = menu.querySelector<LyraPopover>('#stacked-nested')!;
    await nested.show();
    await waitUntil(() => nested.open, 'nested popover never opened');
    await focusByKeyboard(menu.querySelector<HTMLElement>('#stacked-nested-inner')!);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !nested.open, 'the nested popover kept Escape from closing it');
    await settle(menu);
    expect(products.open, 'the panel closed together with the nested popover').to.equal(true);
    expect(menu.expanded).to.equal(true);
    await focusByKeyboard(menu.querySelector<HTMLElement>('#stacked-nested-trigger')!);
    await sendKeys({ press: 'Escape' });
    await settle(menu);
    expect(products.open).to.equal(false);
    expect(menu.expanded).to.equal(true);
  });

  it('renders the English toggle label and honours a strings override', async () => {
    const menu = await menuFixture(html`
      <div style="inline-size: 320px">
        <lr-navigation-menu mobile-breakpoint="40rem">${items()}</lr-navigation-menu>
      </div>
    `);
    await waitUntil(() => part(menu, 'toggle-label') !== null, 'toggle never rendered');
    expect(part(menu, 'toggle-label')!.textContent?.trim()).to.equal('Menu');
    menu.strings = { menuLabel: 'Sections' };
    await settle(menu);
    expect(part(menu, 'toggle-label')!.textContent?.trim()).to.equal('Sections');
  });
});

it('follows CSS direction for arrow navigation and the open trigger indicator', async () => {
  const menu = await menuFixture(html`<lr-navigation-menu indicator dir="ltr" style="direction:rtl"
    mobile-breakpoint="0">${items()}</lr-navigation-menu>`);
  const products = item(menu, 'products');
  await focusByKeyboard(base(item(menu, 'resources')));
  await sendKeys({ press: 'ArrowRight' });
  expect(activePart(products)).to.contain('base');
  products.open = true;
  await waitPlaced(products);
  const indicator = part(menu, 'indicator')!;
  await waitUntil(() => {
    const rect = indicator.getBoundingClientRect();
    const trigger = base(products).getBoundingClientRect();
    return Math.abs(rect.right - trigger.right) <= 1 && Math.abs(rect.width - trigger.width) <= 1;
  }, 'indicator did not align with the trigger in the RTL layout');
});
