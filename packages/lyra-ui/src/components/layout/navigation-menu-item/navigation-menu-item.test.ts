import { loadAnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type {
  LyraNavigationMenuItem,
  LyraNavigationMenuToggleDetail,
} from './navigation-menu-item.class.js';
import '../../lr-navigation-menu-item.js';
import '../../lr-popover.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

ignoreResizeObserverLoopErrors('collapse toggles host block size');

function base(item: LyraNavigationMenuItem): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
}

function panel(item: LyraNavigationMenuItem): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
}

function part(item: LyraNavigationMenuItem, name: string): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
}

function recordToggles(item: LyraNavigationMenuItem): LyraNavigationMenuToggleDetail[] {
  const events: LyraNavigationMenuToggleDetail[] = [];
  item.addEventListener('lr-toggle', (event) => {
    if (event.target !== item) return;
    events.push((event as CustomEvent<LyraNavigationMenuToggleDetail>).detail);
  });
  return events;
}

async function settle(item: LyraNavigationMenuItem): Promise<void> {
  await item.updateComplete;
  await nextFrame();
  await item.updateComplete;
}

describe('<lr-navigation-menu-item> host blur()', () => {
  it('removes focus from the internal link', async () => {
    const el = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item href="/blog">Blog</lr-navigation-menu-item>`,
    );
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(false);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });
});

describe('<lr-navigation-menu-item>', () => {
  it('renders a link item as a native anchor with aria-current page or false', async () => {
    const current = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item href="/docs" current>Docs</lr-navigation-menu-item>`,
    );
    await settle(current);
    expect(base(current).localName).to.equal('a');
    expect(base(current).getAttribute('href')).to.equal('/docs');
    expect(base(current).getAttribute('aria-current')).to.equal('page');
    expect(base(current).getAttribute('part')).to.equal('base base-current');

    const other = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item href="/blog">Blog</lr-navigation-menu-item>`,
    );
    await settle(other);
    expect(base(other).getAttribute('aria-current')).to.equal('false');
    expect(base(other).getAttribute('part')).to.equal('base');
  });

  it('renders an unsafe javascript href as a button', async () => {
    const el = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item href="javascript:alert(1)">Unsafe</lr-navigation-menu-item>`,
    );
    await settle(el);
    expect(base(el).localName).to.equal('button');
    expect(base(el).hasAttribute('href')).to.equal(false);
  });

  it('merges rel through the shared guard', async () => {
    const cases: Array<[string | null, string | null, string | null]> = [
      [null, '_blank', 'noopener noreferrer'],
      ['nofollow OPENER', '_blank', 'nofollow noopener noreferrer'],
      ['me', null, 'me'],
      [null, null, null],
    ];
    for (const [rel, target, expected] of cases) {
      const el = await fixture<LyraNavigationMenuItem>(
        html`<lr-navigation-menu-item href="https://example.com/">External</lr-navigation-menu-item>`,
      );
      if (rel !== null) el.rel = rel;
      if (target !== null) el.target = target;
      await settle(el);
      expect(base(el).getAttribute('rel'), `rel=${rel} target=${target}`).to.equal(expected);
      expect(base(el).getAttribute('target')).to.equal(target);
    }
  });

  it('never displays a link item panel and refuses open without announcing it', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item href="/products">
        Products
        <div slot="panel"><a href="/a">A</a></div>
      </lr-navigation-menu-item>
    `);
    await settle(el);
    const events = recordToggles(el);
    expect(base(el).localName).to.equal('a');
    el.open = true;
    await settle(el);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(panel(el).hidden).to.equal(true);
    el.setAttribute('open', '');
    await settle(el);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    // wait-reason: negative assertion, no toggle event may fire for the ignored open state
    await aTimeout(20);
    expect(events).to.have.length(0);
  });

  it('renders a plain button with no disclosure state when the panel slot is empty', async () => {
    const el = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item>Sign in</lr-navigation-menu-item>`,
    );
    await settle(el);
    expect(base(el).localName).to.equal('button');
    expect(base(el).hasAttribute('aria-expanded')).to.equal(false);
    expect(base(el).hasAttribute('aria-controls')).to.equal(false);
    expect(base(el).hasAttribute('aria-current')).to.equal(false);
    expect(part(el, 'expand-icon').hidden).to.equal(true);
    el.open = true;
    await settle(el);
    expect(el.open).to.equal(false);
  });

  it('keeps a trigger current state visual only', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item current>Products<div slot="panel"><a href="/a">A</a></div></lr-navigation-menu-item>
    `);
    await settle(el);
    expect(base(el).hasAttribute('aria-current')).to.equal(false);
    expect(base(el).getAttribute('part')).to.equal('base base-current');
    expect(base(el).getAttribute('aria-expanded')).to.equal('false');
  });

  it('forwards a host aria-label by presence, including an empty value', async () => {
    const named = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item aria-label="Home page" href="/">Home</lr-navigation-menu-item>`,
    );
    await settle(named);
    expect(base(named).getAttribute('aria-label')).to.equal('Home page');

    const empty = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item aria-label="">Menu</lr-navigation-menu-item>`,
    );
    await settle(empty);
    expect(base(empty).hasAttribute('aria-label')).to.equal(true);
    expect(base(empty).getAttribute('aria-label')).to.equal('');

    const unset = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item>Menu</lr-navigation-menu-item>`,
    );
    await settle(unset);
    expect(base(unset).hasAttribute('aria-label')).to.equal(false);
  });

  it('forwards focus() and click() to the base', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>Products<div slot="panel"><a href="/a">A</a></div></lr-navigation-menu-item>
    `);
    await settle(el);
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.contain('base');
    el.click();
    await settle(el);
    expect(el.open).to.equal(true);
    el.click();
    await settle(el);
    expect(el.open).to.equal(false);
  });

  it('keeps the caret wrapper inert and aria-hidden and renders a slotted replacement', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item
        >Products<span slot="expand-icon" id="custom-caret">v</span
        ><div slot="panel"><a href="/a">A</a></div></lr-navigation-menu-item
      >
    `);
    await settle(el);
    const wrapper = part(el, 'expand-icon');
    expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
    expect(wrapper.hasAttribute('inert')).to.equal(true);
    expect(wrapper.hidden).to.equal(false);
    const slot = wrapper.querySelector('slot')!;
    expect(slot.assignedElements().map((node) => node.id)).to.deep.equal(['custom-caret']);
    const custom = el.querySelector<HTMLElement>('#custom-caret')!;
    expect(custom.getBoundingClientRect().width).to.be.greaterThan(0);
  });

  it('opens in flow when unowned, without positioning or hover, and passes axe while open', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>
        Products
        <ul slot="panel"><li><a href="/a">Analytics</a></li><li><a href="/b">Billing</a></li></ul>
      </lr-navigation-menu-item>
    `);
    await settle(el);
    const events = recordToggles(el);
    try {
      await hoverUntilMatched(base(el), 'the pointer never reached the unowned trigger');
      // wait-reason: negative assertion, an unowned item must not open on hover after the hover delay
      await aTimeout(300);
      expect(el.open, 'an unowned item never opens on hover').to.equal(false);
    } finally {
      await resetMouse();
    }
    base(el).click();
    await settle(el);
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal([{ expanded: true, source: 'user' }]);
    const surface = panel(el);
    expect(surface.hidden).to.equal(false);
    expect(surface.getBoundingClientRect().height).to.be.greaterThan(0);
    expect(getComputedStyle(surface).position).to.equal('static');
    expect(surface.style.left).to.equal('');
    expect(base(el).getAttribute('aria-expanded')).to.equal('true');
    expect(base(el).getAttribute('aria-controls')).to.equal(surface.id);
    expect(base(el).getAttribute('part')).to.equal('base base-open');
    await expect(el).to.be.accessible();
    base(el).click();
    await settle(el);
    expect(el.open).to.equal(false);
    expect(surface.hidden).to.equal(true);
    expect(events).to.deep.equal([
      { expanded: true, source: 'user' },
      { expanded: false, source: 'user' },
    ]);
  });

  it('closes an unowned in-flow panel on Escape and returns focus to the trigger', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>
        Products
        <ul slot="panel"><li><a id="analytics" href="/a">Analytics</a></li></ul>
      </lr-navigation-menu-item>
    `);
    await settle(el);
    const events = recordToggles(el);
    base(el).click();
    await settle(el);
    expect(el.open).to.equal(true);

    const link = el.querySelector<HTMLAnchorElement>('#analytics')!;
    link.focus();
    expect(document.activeElement === link).to.equal(true);

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await settle(el);

    expect(el.open, 'Escape must close a standalone item panel').to.equal(false);
    expect(panel(el).hidden).to.equal(true);
    expect(events).to.deep.equal([
      { expanded: true, source: 'user' },
      { expanded: false, source: 'user' },
    ]);
    expect(el.shadowRoot!.activeElement === base(el), 'focus returns to the trigger').to.equal(true);
  });

  it('leaves an unowned closed item, and a plain Escape elsewhere, untouched', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>
        Products
        <ul slot="panel"><li><a href="/a">Analytics</a></li></ul>
      </lr-navigation-menu-item>
    `);
    await settle(el);
    expect(() =>
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })),
    ).to.not.throw();
    await settle(el);
    expect(el.open).to.equal(false);
  });

  it('leaves modified and composing Escape presses in an unowned panel alone', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>
        Products
        <div slot="panel"><input id="search" aria-label="Search" /></div>
      </lr-navigation-menu-item>
    `);
    await settle(el);
    base(el).click();
    await settle(el);
    const input = el.querySelector<HTMLInputElement>('#search')!;
    for (const init of [{ isComposing: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, ...init });
      input.dispatchEvent(event);
      await settle(el);
      expect(el.open, JSON.stringify(init)).to.equal(true);
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(false);
    }
  });

  it('leaves Escape to a popover open inside an unowned panel, then closes the panel', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>
        Products
        <div slot="panel">
          <lr-popover id="item-nested"
            ><button slot="trigger" id="item-nested-trigger">More</button>
            <button id="item-nested-inner">Inner</button></lr-popover
          >
        </div>
      </lr-navigation-menu-item>
    `);
    await settle(el);
    base(el).click();
    await settle(el);
    const nested = el.querySelector<LyraPopover>('#item-nested')!;
    await nested.show();
    await waitUntil(() => nested.open, 'nested popover never opened');
    await focusByKeyboard(el.querySelector<HTMLElement>('#item-nested-inner')!);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !nested.open, 'the nested popover kept Escape from closing it');
    await settle(el);
    expect(el.open, 'the panel closed together with the nested popover').to.equal(true);
    await focusByKeyboard(el.querySelector<HTMLElement>('#item-nested-trigger')!);
    await sendKeys({ press: 'Escape' });
    await settle(el);
    expect(el.open).to.equal(false);
  });

  it('emits no lr-toggle for initial open markup and announces programmatic writes', async () => {
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-navigation-menu-item') as LyraNavigationMenuItem;
    el.innerHTML = 'Products<div slot="panel"><a href="/a">A</a></div>';
    el.setAttribute('open', '');
    const events = recordToggles(el);
    container.append(el);
    await settle(el);
    expect(el.open).to.equal(true);
    expect(panel(el).hidden).to.equal(false);
    // wait-reason: negative assertion, no toggle event may fire after the initial open attribute
    await aTimeout(20);
    expect(events).to.have.length(0);
    el.open = false;
    await settle(el);
    expect(events).to.deep.equal([{ expanded: false, source: 'programmatic' }]);
  });

  it('follows focus to the new base when href is set on a focused trigger', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item>Products<div slot="panel"><a href="/a">A</a></div></lr-navigation-menu-item>
    `);
    await settle(el);
    base(el).focus();
    expect(el.shadowRoot!.activeElement?.localName).to.equal('button');
    el.href = '/products';
    await settle(el);
    await waitUntil(
      () => el.shadowRoot!.activeElement?.localName === 'a',
      'focus did not follow the base from button to link',
    );
  });

  it('floors the unowned base hit area at the icon-button size', async () => {
    const el = await fixture<LyraNavigationMenuItem>(
      html`<lr-navigation-menu-item>A</lr-navigation-menu-item>`,
    );
    await settle(el);
    const probe = document.createElement('div');
    probe.style.inlineSize = 'var(--lr-icon-button-size)';
    el.shadowRoot!.append(probe);
    const floor = probe.getBoundingClientRect().width;
    probe.remove();
    const style = getComputedStyle(base(el));
    expect(floor).to.be.at.least(36);
    expect(Number.parseFloat(style.minBlockSize)).to.be.at.least(floor - 0.5);
    expect(Number.parseFloat(style.minInlineSize)).to.be.at.least(floor - 0.5);
    const rect = base(el).getBoundingClientRect();
    expect(rect.height).to.be.at.least(floor - 0.5);
    expect(rect.width).to.be.at.least(floor - 0.5);
  });
});

it('reports only the latest rendered toggle and drops pending toggles on detach', async () => {
  const el = await fixture<LyraNavigationMenuItem>(html`
    <lr-navigation-menu-item>Products<div slot="panel"><a href="/a">A</a></div></lr-navigation-menu-item>
  `);
  await settle(el);
  const events = recordToggles(el);
  el.open = true;
  el.open = false;
  await settle(el);
  expect(panel(el).hidden).to.equal(true);
  expect(events).to.deep.equal([{ expanded: false, source: 'programmatic' }]);

  const parent = el.parentNode!;
  el.open = true;
  el.remove();
  parent.appendChild(el);
  await settle(el);
  expect(events).to.have.length(1);
});

it('mirrors an item-anchored panel to the trigger end edge under RTL', async () => {
  await import('../../lr-navigation-menu.js');
  const menu = await fixture<HTMLElement>(html`<lr-navigation-menu dir="rtl" panel-anchor="item">
    <lr-navigation-menu-item>Products<div slot="panel" style="inline-size: 240px"><a href="/a">Analytics</a></div></lr-navigation-menu-item>
    <lr-navigation-menu-item>Resources<div slot="panel" style="inline-size: 240px"><a href="/b">Guides</a></div></lr-navigation-menu-item>
  </lr-navigation-menu>`);
  const item = menu.querySelectorAll<LyraNavigationMenuItem>('lr-navigation-menu-item')[1]!;
  await settle(item);
  item.open = true;
  await loadAnchoredOverlayRuntime();
  const surface = panel(item);
  await waitUntil(() => !surface.hidden && surface.style.position !== '' && getComputedStyle(surface).visibility === 'visible', 'the RTL panel never placed');
  const trigger = base(item).getBoundingClientRect();
  await waitUntil(() => Math.abs(surface.getBoundingClientRect().right - trigger.right) <= 1, 'the RTL panel is not aligned with the trigger end edge');
  expect(surface.getBoundingClientRect().left).to.be.lessThan(trigger.left - 1);
});

describe('<lr-navigation-menu-item> open-state paint', () => {
  it('mixes hover and press from the open fill', async () => {
    const el = await fixture<LyraNavigationMenuItem>(html`
      <lr-navigation-menu-item style="--lr-navigation-menu-item-open-bg: rgb(200, 0, 0)"
        >Products<ul slot="panel"><li><a href="/a">Analytics</a></li></ul></lr-navigation-menu-item
      >
    `);
    el.open = true;
    await settle(el);
    const trigger = base(el);
    const settlesOn = (expression: string, message: string): Promise<void> => {
      const expected = resolvedInShadow(el, `background: ${expression}`, 'background-color');
      return waitUntil(() => getComputedStyle(trigger).backgroundColor === expected, `${message} (expected ${expected})`);
    };
    await settlesOn('rgb(200, 0, 0)', 'the open trigger paints its open fill');
    try {
      await hoverUntilMatched(trigger, 'the pointer never reached the open trigger');
      await settlesOn(
        'color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-hover))',
        'hover mixes from the open fill',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(() => trigger.matches(':active'), 'the pointer never pressed the open trigger');
      await settlesOn(
        'color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
        'press mixes from the open fill',
      );
    } finally {
      await resetMouse();
    }
  });

  it('outlines the open trigger in forced colors', async function () {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) this.skip();
      const el = await fixture<LyraNavigationMenuItem>(html`
        <lr-navigation-menu-item>Products<ul slot="panel"><li><a href="/a">Analytics</a></li></ul></lr-navigation-menu-item>
      `);
      await settle(el);
      expect(getComputedStyle(base(el)).outlineStyle, 'closed').to.equal('none');
      el.open = true;
      await settle(el);
      expect(getComputedStyle(base(el)).outlineStyle, 'open').to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });
});
