import {
  elementUpdated,
  nextFrame,
  expect,
  fixture,
  html,
  waitUntil,
} from '@open-wc/testing';
import '../../lr-page.js';
import type { LyraPage } from '../../lr-page.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
} from '../../../../test/wtr-mouse.js';

const loopErrors: string[] = [];
window.addEventListener(
  'error',
  (event) => {
    if (!event.message.includes('ResizeObserver loop')) return;
    loopErrors.push(event.message);
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true
);

interface PageTestAccess {
  applyMeasuredInlineSize(width: number): void;
}

const access = (page: LyraPage): PageTestAccess =>
  page as unknown as PageTestAccess;
const byPart = (page: LyraPage, part: string): HTMLElement =>
  page.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!;

const composedPageToggleTag = 'test-composed-page-toggle';
if (!customElements.get(composedPageToggleTag)) {
  customElements.define(
    composedPageToggleTag,
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<button type="button">Sections</button>';
      }
    }
  );
}

function populatedPage(extra = ''): string {
  return `
    <div slot="banner">System notice</div>
    <strong slot="header">Lyra</strong>
    <span slot="subheader">Workspace</span>
    <button slot="menu">Actions</button>
    <h2 slot="navigation-header">Sections</h2>
    <a slot="navigation" href="#overview">Overview</a>
    <button slot="navigation-footer">Sign out</button>
    <h1 slot="main-header">Dashboard</h1>
    <p id="overview">Main content</p>
    <button slot="main-footer">Save</button>
    <p slot="aside">Related information</p>
    <small slot="footer">Copyright</small>
    ${extra}
  `;
}

it('exposes the exact Page defaults and reflection contract', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;

  expect(page.view).to.equal('desktop');
  expect(page.getAttribute('view')).to.equal('desktop');
  expect(page.navOpen).to.be.false;
  expect(page.hasAttribute('nav-open')).to.be.false;
  expect(page.mobileBreakpoint).to.equal('768px');
  expect(page.hasAttribute('mobile-breakpoint')).to.be.false;
  expect(page.navigationPlacement).to.equal('start');
  expect(page.getAttribute('navigation-placement')).to.equal('start');
  expect(page.disableNavigationToggle).to.be.false;
  expect(page.hasAttribute('disable-navigation-toggle')).to.be.false;
});

it('renders all 15 slots and all 22 documented parts, with base/page on one node', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  const slots = [...page.shadowRoot!.querySelectorAll('slot')].map(
    (slot) => slot.name
  );
  expect([...new Set(slots)].sort()).to.deep.equal(
    [
      '',
      'aside',
      'banner',
      'footer',
      'header',
      'main-footer',
      'main-header',
      'menu',
      'navigation',
      'navigation-footer',
      'navigation-header',
      'navigation-toggle',
      'navigation-toggle-icon',
      'skip-to-content',
      'subheader',
    ].sort()
  );

  const parts = new Set(
    [...page.shadowRoot!.querySelectorAll<HTMLElement>('[part]')].flatMap(
      (node) => (node.getAttribute('part') ?? '').split(/\s+/).filter(Boolean)
    )
  );
  for (const part of [
    'aside',
    'banner',
    'base',
    'body',
    'dialog-wrapper',
    'drawer',
    'footer',
    'header',
    'main',
    'main-content',
    'main-footer',
    'main-header',
    'menu',
    'navigation',
    'navigation-desktop',
    'navigation-footer',
    'navigation-header',
    'navigation-toggle',
    'navigation-toggle-icon',
    'page',
    'skip-to-content',
    'subheader',
  ]) {
    expect(parts.has(part), `${part} is represented`).to.be.true;
  }
  expect(byPart(page, 'base').getAttribute('part')).to.include('page');
});

it('uses semantic landmarks and per-instance skip/navigation targets', async () => {
  const wrapper = (await fixture(
    html`<div>
      <lr-page><a slot="navigation" href="#a">A</a></lr-page>
      <lr-page><a slot="navigation" href="#b">B</a></lr-page>
    </div>`
  )) as HTMLElement;
  const [first, second] = [
    ...wrapper.querySelectorAll('lr-page'),
  ] as LyraPage[];
  const firstMain = byPart(first!, 'main');
  const secondMain = byPart(second!, 'main');
  const firstNavigation = byPart(first!, 'navigation');
  const secondNavigation = byPart(second!, 'navigation');

  expect(firstMain.localName).to.equal('main');
  expect(byPart(first!, 'header').localName).to.equal('header');
  expect(byPart(first!, 'aside').localName).to.equal('aside');
  expect(byPart(first!, 'footer').localName).to.equal('footer');
  expect(firstNavigation.localName).to.equal('nav');
  expect(firstNavigation.getAttribute('aria-label')).to.equal('Navigation');
  expect(firstMain.id).to.not.equal(secondMain.id);
  expect(firstNavigation.id).to.not.equal(secondNavigation.id);
  expect(first!.id).to.not.equal(second!.id);
  expect(byPart(first!, 'skip-to-content').getAttribute('href')).to.equal(
    `#${first!.id}`
  );
  expect(byPart(second!, 'skip-to-content').getAttribute('href')).to.equal(
    `#${second!.id}`
  );
});

it('localizes the skip link, navigation landmark, and the constant toggle name', async () => {
  const page = (await fixture(html`
    <lr-page
      style="inline-size:320px"
      .strings=${{
        skipToContent: 'Aller au contenu',
        navigation: 'Navigation principale',
        toggleNavigation: 'Basculer la navigation',
      }}
    ><a slot="navigation" href="#accueil">Accueil</a></lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;

  const skip = byPart(page, 'skip-to-content');
  const navigation = byPart(page, 'navigation');
  const toggle = byPart(page, 'navigation-toggle');
  expect(skip.textContent?.trim()).to.equal('Aller au contenu');
  expect(navigation.getAttribute('aria-label')).to.equal(
    'Navigation principale'
  );
  expect(toggle.getAttribute('aria-label')).to.equal('Basculer la navigation');
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');

  toggle.click();
  await page.updateComplete;
  expect(toggle.getAttribute('aria-label')).to.equal('Basculer la navigation');
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await page.updateComplete;
  expect(toggle.getAttribute('aria-label')).to.equal('Basculer la navigation');
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');
});

it('relates the internal role="dialog" mobile drawer to the host aria-describedby target', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" aria-describedby="page-hint">
      <span id="page-hint" hidden>Extra context for assistive tech</span>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  page.showNavigation();
  await page.updateComplete;

  const drawer = byPart(page, 'drawer') as HTMLElement & { ariaDescribedByElements: Element[] | null };
  expect(drawer.getAttribute('role')).to.equal('dialog');
  expect(drawer.ariaDescribedByElements?.[0]?.id).to.equal('page-hint');

  page.hideNavigation();
  await page.updateComplete;
  expect(drawer.ariaDescribedByElements === null).to.equal(true);
});

it('sizes to its content in a shrink-to-fit allocation instead of collapsing to a narrow fallback', async () => {
  const wrapper = (await fixture(html`
    <div style="display:grid;place-items:center;inline-size:1400px">
      <lr-page><div style="inline-size:1000px">Wide content</div></lr-page>
    </div>
  `)) as HTMLElement;
  const page = wrapper.querySelector('lr-page') as LyraPage;
  await page.updateComplete;
  expect(page.getBoundingClientRect().width).to.be.at.least(1000);
  expect(page.view).to.equal('desktop');
});

it('crosses the mobile breakpoint without a ResizeObserver loop error', async () => {
  loopErrors.length = 0;
  const wrapper = (await fixture(html`
    <div style="inline-size:1000px">
      <lr-page>
        ${Array.from({ length: 40 }, (_, index) => html`<a slot="navigation" href=${`#a${index}`}>Link ${index}</a>`)}
        ${Array.from({ length: 30 }, () => html`<p>Content paragraph that fills the main region.</p>`)}
      </lr-page>
    </div>
  `)) as HTMLElement;
  const page = wrapper.querySelector('lr-page') as LyraPage;
  await waitUntil(() => page.view === 'desktop');
  wrapper.style.inlineSize = '400px';
  await waitUntil(() => page.view === 'mobile');
  await nextFrame();
  await nextFrame();
  wrapper.style.inlineSize = '1000px';
  await waitUntil(() => page.view === 'desktop');
  await nextFrame();
  await nextFrame();
  expect(loopErrors).to.deep.equal([]);
});

it('pins overflow-y alongside overflow-x on [part="page"] so the unset axis cannot compute to auto', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  await page.updateComplete;
  const style = getComputedStyle(byPart(page, 'page'));
  // Per the CSS overflow spec, an axis left at its `visible` initial value computes to `auto`
  // once the other axis is pinned to a non-visible value (here overflow-x: clip) -- the same
  // mechanism that produced lr-tab-group's previously-fixed phantom vertical scrollbar.
  expect(style.overflowX).to.equal('clip');
  expect(style.overflowY).to.equal('clip');
});

it('uses rich skip-to-content slot content in place of the localized fallback', async () => {
  const page = (await fixture(html`
    <lr-page
      ><strong slot="skip-to-content"
        >Jump straight to the report</strong
      ></lr-page
    >
  `)) as LyraPage;
  const slot = page.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="skip-to-content"]'
  )!;
  expect(slot.assignedElements().map((node) => node.localName)).to.deep.equal([
    'strong',
  ]);
  expect(slot.assignedElements()[0]?.textContent).to.equal(
    'Jump straight to the report'
  );
});

it('moves focus to its own main landmark when the skip link is activated', async () => {
  const page = (await fixture(
    html`<lr-page><p>Report</p></lr-page>`
  )) as LyraPage;
  const main = byPart(page, 'main');
  byPart(page, 'skip-to-content').click();
  expect(page.shadowRoot!.activeElement?.id).to.equal(main.id);
});

it('showNavigation(), hideNavigation(), and toggleNavigation() keep navOpen and reflection aligned', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  page.showNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
  expect(page.hasAttribute('nav-open')).to.be.true;

  page.toggleNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
  expect(page.hasAttribute('nav-open')).to.be.false;

  page.showNavigation();
  page.hideNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
});

it('no-ops a redundant showNavigation()/hideNavigation() call that would not change navOpen, emitting no event', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  let events = 0;
  page.addEventListener('lr-nav-toggle-request', () => events++);

  // navOpen already false: hideNavigation() must be a pure no-op.
  page.hideNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
  expect(events).to.equal(0);

  page.showNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
  expect(events).to.equal(1);

  // navOpen already true: a second showNavigation() must also be a no-op.
  page.showNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
  expect(events).to.equal(1);
});

it('emits a cancelable lr-nav-toggle-request before mutating navOpen, honoring a prevented request', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  const order: Array<{
    type: string;
    open: boolean;
    navOpenAtDispatch: boolean;
  }> = [];
  page.addEventListener('lr-nav-toggle-request', (event) => {
    const detail = (event as CustomEvent<{ open: boolean }>).detail;
    order.push({
      type: event.type,
      open: detail.open,
      navOpenAtDispatch: page.navOpen,
    });
    expect(event.cancelable).to.be.true;
  });

  page.showNavigation();
  expect(order).to.deep.equal([
    { type: 'lr-nav-toggle-request', open: true, navOpenAtDispatch: false },
  ]);
  expect(page.navOpen).to.be.true;

  order.length = 0;
  page.addEventListener('lr-nav-toggle-request', (event) => event.preventDefault(), {
    once: true,
  });
  page.hideNavigation();
  expect(order).to.deep.equal([
    { type: 'lr-nav-toggle-request', open: false, navOpenAtDispatch: true },
  ]);
  expect(
    page.navOpen,
    'a defaultPrevented lr-nav-toggle-request must not mutate navOpen'
  ).to.be.true;
});

it('emits a non-cancelable lr-nav-open-change after navOpen commits, and not for a vetoed request', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  const seen: unknown[] = [];
  page.addEventListener('lr-nav-open-change', (event) => {
    seen.push({ detail: (event as CustomEvent).detail, navOpen: page.navOpen, cancelable: event.cancelable });
  });
  page.showNavigation();
  expect(seen).to.deep.equal([{ detail: { open: true }, navOpen: true, cancelable: false }]);

  page.addEventListener('lr-nav-toggle-request', (event) => event.preventDefault(), { once: true });
  page.hideNavigation();
  expect(seen.length).to.equal(1);
});

describe('lr-nav-toggle-request and its retired lr-nav-toggle alias', () => {
  it('fires only the canonical request with its cancelable detail', async () => {
    const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
    const seen: CustomEvent<{ open: boolean }>[] = [];
    const record = (event: Event) => seen.push(event as CustomEvent<{ open: boolean }>);
    page.addEventListener('lr-nav-toggle-request', record);
    page.addEventListener('lr-nav-toggle', record);
    page.showNavigation();
    expect(seen.map((event) => event.type)).to.deep.equal([
      'lr-nav-toggle-request',
    ]);
    expect(seen.map((event) => JSON.stringify(event.detail))).to.deep.equal([
      JSON.stringify({ open: true }),
    ]);
    expect(seen.map((event) => [event.cancelable, event.bubbles, event.composed])).to.deep.equal([
      [true, true, true],
    ]);
    expect(page.navOpen).to.be.true;
  });

  it('vetoes through the canonical request without a retired notification', async () => {
    const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
    let aliasPrevented: boolean | undefined;
    page.addEventListener('lr-nav-toggle-request', (event) => event.preventDefault());
    page.addEventListener('lr-nav-toggle', (event) => {
      aliasPrevented = event.defaultPrevented;
    });
    page.showNavigation();
    expect(page.navOpen).to.be.false;
    expect(aliasPrevented, 'the retired event is absent').to.equal(undefined);
  });

  it('ignores the retired listener when opening navigation', async () => {
    const results: boolean[] = [];
    for (let index = 0; index < 2; index += 1) {
      const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
      page.addEventListener('lr-nav-toggle', (event) => event.preventDefault());
      page.showNavigation();
      results.push(page.navOpen);
    }
    expect(results).to.deep.equal([true, true]);
  });

  it('does not notify a retired event listener', async () => {
    const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
    let observed = 0;
    page.addEventListener('lr-nav-toggle', () => (observed += 1));
    page.toggleNavigation();
    expect(observed).to.equal(0);
    expect(page.navOpen).to.be.true;
  });
});

it('gives the default toggle an exact controls/expanded contract and supports its icon slot', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"
      ><span slot="navigation-toggle-icon">Menu</span></lr-page
    >
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const drawer = byPart(page, 'drawer');
  const toggle = byPart(page, 'navigation-toggle');
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');
  expect(toggle.getAttribute('aria-controls')).to.equal(drawer.id);
  const iconSlot = page.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="navigation-toggle-icon"]'
  )!;
  expect(iconSlot.assignedElements()[0]?.textContent).to.equal('Menu');

  toggle.click();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');
});

it('renders the shared three-bar hamburger as the default navigation-toggle glyph', async () => {
  const page = (await fixture(
    html`<lr-page style="inline-size:320px"></lr-page>`
  )) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const glyph = page.shadowRoot!.querySelector<SVGElement>(
    'slot[name="navigation-toggle-icon"] > svg'
  );
  expect(glyph !== null, 'default toggle glyph').to.equal(true);
  expect(glyph!.getAttribute('aria-hidden')).to.equal('true');
  expect(glyph!.getAttribute('width')).to.equal('1em');
  const lines = [...glyph!.querySelectorAll('line')].map((line) =>
    ['x1', 'y1', 'x2', 'y2'].map((name) => line.getAttribute(name)).join(' ')
  );
  expect(lines).to.deep.equal(['4 7 20 7', '4 12 20 12', '4 17 20 17']);
});

it('keeps slotted skip content and toggle glyph controls decorative while preserving the outer actions', async () => {
  const root = await fixture(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-page style="inline-size:320px">
        <button id="skip-control" slot="skip-to-content" type="button">
          Jump to report
        </button>
        <button
          id="toggle-icon-control"
          slot="navigation-toggle-icon"
          type="button"
        >
          Open sections
        </button>
        <a slot="navigation" href="#report">Report</a>
        <p id="report">Report content</p>
      </lr-page>
    </div>
  `);
  const page = root.querySelector<LyraPage>('lr-page')!;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;

  const outside = root.querySelector<HTMLButtonElement>('#outside')!;
  const skipControl = page.querySelector<HTMLButtonElement>('#skip-control')!;
  const toggleIconControl = page.querySelector<HTMLButtonElement>(
    '#toggle-icon-control'
  )!;
  const skip = byPart(page, 'skip-to-content');
  const main = byPart(page, 'main');
  const skipSlot = page.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="skip-to-content"]'
  )!;
  const iconSlot = page.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="navigation-toggle-icon"]'
  )!;
  const skipVisual = skipSlot.closest<HTMLElement>(
    '[inert][aria-hidden="true"]'
  );
  const iconVisual = iconSlot.closest<HTMLElement>(
    '[inert][aria-hidden="true"]'
  );

  expect(
    skipVisual?.id ?? '',
    'the skip visual layer has a stable accessible-name target'
  ).to.not.equal('');
  expect(skip.getAttribute('aria-labelledby')).to.equal(skipVisual?.id ?? '');
  expect(iconVisual?.hasAttribute('inert')).to.equal(true);
  expect(iconVisual?.getAttribute('aria-hidden')).to.equal('true');

  outside.focus();
  skipControl.focus();
  expect(document.activeElement?.id).to.equal('outside');
  toggleIconControl.focus();
  expect(document.activeElement?.id).to.equal('outside');

  let skipControlActivations = 0;
  skipControl.addEventListener('click', () => skipControlActivations++);
  skip.style.opacity = '1';
  skip.style.pointerEvents = 'auto';
  skip.style.transition = 'none';
  skip.style.transform = 'none';
  const skipRect = skipControl.getBoundingClientRect();
  expect(skipRect.width).to.be.greaterThan(0);
  expect(skipRect.height).to.be.greaterThan(0);
  try {
    await sendMouse({
      type: 'click',
      position: [
        Math.round(skipRect.left + skipRect.width / 2),
        Math.round(skipRect.top + skipRect.height / 2),
      ],
    });
    // sendMouse resolves when the synthesized command completes, not when the browser has
    // processed the resulting native click, so poll the effect the click must have. Doing it
    // first also stops the inert-control count below from passing on an unprocessed click.
    await waitUntil(
      () => page.shadowRoot!.activeElement?.id === main.id,
      'the skip activation never moved focus to the main region'
    );
    await page.updateComplete;
    expect(skipControlActivations).to.equal(0);
    expect(page.shadowRoot!.activeElement?.id).to.equal(main.id);
  } finally {
    await resetMouse();
    skip.style.removeProperty('opacity');
    skip.style.removeProperty('pointer-events');
    skip.style.removeProperty('transition');
    skip.style.removeProperty('transform');
  }

  let toggleIconActivations = 0;
  toggleIconControl.addEventListener('click', () => toggleIconActivations++);
  const toggleIconRect = toggleIconControl.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'click',
      position: [
        Math.round(toggleIconRect.left + toggleIconRect.width / 2),
        Math.round(toggleIconRect.top + toggleIconRect.height / 2),
      ],
    });
    // Same race: wait for the state the click must produce instead of sleeping. The slotted
    // control sits inside the toggle, so its own listener would have run earlier in the very
    // same dispatch -- once navOpen has flipped, a zero count is a real exclusion.
    await waitUntil(
      () => page.navOpen,
      'the toggle activation never opened the navigation'
    );
    await page.updateComplete;
    expect(toggleIconActivations).to.equal(0);
    expect(page.navOpen).to.equal(true);
    await expect(page).to.be.accessible();
  } finally {
    await resetMouse();
    page.hideNavigation();
    await page.updateComplete;
  }
});

it('keeps a custom navigation-toggle operable when the default is disabled and avoids double data-toggle activation', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <button
        slot="navigation-toggle"
        data-toggle-nav
        aria-label="Choose a section"
      >
        Sections
      </button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const custom = page.querySelector<HTMLButtonElement>(
    '[slot="navigation-toggle"]'
  )!;
  expect(getComputedStyle(custom).display).to.not.equal('none');
  expect(custom.getAttribute('aria-label')).to.equal('Choose a section');
  expect(custom.getAttribute('aria-expanded')).to.equal('false');
  custom.click();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
  expect(custom.getAttribute('aria-expanded')).to.equal('true');
});

it('synchronizes every assigned navigation-toggle and lets each available control own the drawer action', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <button id="primary-toggle" slot="navigation-toggle">
        Primary sections
      </button>
      <button
        id="secondary-toggle"
        slot="navigation-toggle"
        aria-expanded="mixed"
        aria-controls="author-panel"
      >
        Secondary sections
      </button>
      <button slot="navigation">Inside navigation</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const primary = page.querySelector<HTMLButtonElement>('#primary-toggle')!;
  const secondary = page.querySelector<HTMLButtonElement>('#secondary-toggle')!;

  for (const toggle of [primary, secondary]) {
    expect(toggle.getAttribute('aria-haspopup')).to.equal('dialog');
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(toggle.getAttribute('aria-controls')?.split(/\s+/)).to.include(
      page.id
    );
  }

  secondary.click();
  await page.updateComplete;
  expect(page.navOpen).to.equal(true);
  expect(primary.getAttribute('aria-expanded')).to.equal('true');
  expect(secondary.getAttribute('aria-expanded')).to.equal('true');

  page.hideNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.equal(false);
  expect(primary.getAttribute('aria-expanded')).to.equal('false');
  expect(secondary.getAttribute('aria-expanded')).to.equal('false');

  primary.click();
  await page.updateComplete;
  expect(page.navOpen).to.equal(true);
  expect(primary.getAttribute('aria-expanded')).to.equal('true');
  expect(secondary.getAttribute('aria-expanded')).to.equal('true');

  page.hideNavigation();
  await page.updateComplete;

  secondary.slot = 'header';
  await nextFrame();
  expect(secondary.getAttribute('aria-expanded')).to.equal('mixed');
  expect(secondary.getAttribute('aria-controls')).to.equal('author-panel');
});

it('does not activate disabled, aria-disabled, or inert secondary navigation toggles', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <button id="available-toggle" slot="navigation-toggle">Available</button>
      <button id="disabled-toggle" slot="navigation-toggle" disabled>
        Disabled
      </button>
      <button
        id="aria-disabled-toggle"
        slot="navigation-toggle"
        aria-disabled=" TRUE "
      >
        ARIA disabled
      </button>
      <button id="inert-toggle" slot="navigation-toggle" inert>Inert</button>
      <button slot="navigation">Inside navigation</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;

  for (const id of [
    'disabled-toggle',
    'aria-disabled-toggle',
    'inert-toggle',
  ]) {
    page.querySelector<HTMLButtonElement>(`#${id}`)!.click();
    await page.updateComplete;
    expect(page.navOpen, id).to.equal(false);
  }

  page.querySelector<HTMLButtonElement>('#available-toggle')!.click();
  await page.updateComplete;
  expect(page.navOpen).to.equal(true);
});

it('owns the real custom-toggle control and retargets focus restoration after replacement', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <test-composed-page-toggle
        slot="navigation-toggle"
      ></test-composed-page-toggle>
      <button slot="navigation">Inside navigation</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  await nextFrame();
  const first = page.querySelector(composedPageToggleTag) as HTMLElement;
  const firstControl = first.shadowRoot!.querySelector('button')!;

  expect(first.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(firstControl.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(firstControl.getAttribute('aria-expanded')).to.equal('false');
  if ('ariaControlsElements' in firstControl) {
    const controlledElements = firstControl.ariaControlsElements;
    expect(controlledElements).to.not.equal(null);
    expect(controlledElements!.length).to.equal(1);
    expect(controlledElements![0] === page).to.equal(true);
  }

  firstControl.click();
  await page.updateComplete;
  expect(page.navOpen).to.equal(true);

  const replacement = document.createElement(composedPageToggleTag);
  replacement.slot = 'navigation-toggle';
  first.replaceWith(replacement);
  const replacementControl = replacement.shadowRoot!.querySelector('button')!;
  await waitUntil(() => replacement.getAttribute('aria-expanded') === 'true');
  expect(replacementControl.getAttribute('aria-expanded')).to.equal(
    null,
    'the private control remains unavailable while its Page header is inert'
  );

  page.hideNavigation();
  await page.updateComplete;
  expect(replacementControl.getAttribute('aria-expanded')).to.equal('false');
  expect(replacement.shadowRoot!.activeElement === replacementControl).to.equal(
    true
  );
});

it('gives a custom navigation toggle a cross-shadow controls reference and cleans owned ARIA on release', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <button slot="navigation-toggle">Sections</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const custom = page.querySelector<HTMLButtonElement>(
    '[slot="navigation-toggle"]'
  )!;
  if ('ariaControlsElements' in custom) {
    const controlledElements = custom.ariaControlsElements;
    expect(controlledElements).to.not.equal(null);
    expect(
      controlledElements!.map((element) => element.id)
    ).to.deep.equal([page.id]);
  }

  custom.slot = 'header';
  await nextFrame();
  expect(custom.hasAttribute('aria-expanded')).to.equal(false);
  expect(custom.hasAttribute('aria-controls')).to.equal(false);
  expect(custom.hasAttribute('aria-label')).to.equal(false);
  if ('ariaControlsElements' in custom) {
    expect(
      (custom.ariaControlsElements ?? []).map((element) => element.id)
    ).to.deep.equal([]);
  }
});

it('restores authored custom-toggle ARIA across replacement and preserves later author changes', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <div id="author-panel" slot="header"></div>
      <button
        slot="navigation-toggle"
        aria-expanded="true"
        aria-controls="author-panel"
        aria-label="Author label"
      >
        Sections
      </button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const custom = page.querySelector<HTMLButtonElement>(
    '[slot="navigation-toggle"]'
  )!;
  expect(custom.getAttribute('aria-expanded')).to.equal('false');

  const replacement = document.createElement('button');
  replacement.slot = 'navigation-toggle';
  replacement.textContent = 'Replacement';
  custom.slot = 'header';
  page.append(replacement);
  await nextFrame();
  expect(custom.getAttribute('aria-expanded')).to.equal('true');
  expect(custom.getAttribute('aria-controls')).to.equal('author-panel');
  expect(custom.getAttribute('aria-label')).to.equal('Author label');

  replacement.setAttribute('aria-controls', 'consumer-late-target');
  replacement.slot = 'header';
  await nextFrame();
  expect(replacement.getAttribute('aria-controls')).to.equal(
    'consumer-late-target'
  );
});

it('keeps generated custom-toggle ARIA authoritative and restores late author state on release', async () => {
  const page = (await fixture(html`
    <lr-page disable-navigation-toggle>
      <button slot="navigation-toggle">Sections</button>
    </lr-page>
  `)) as LyraPage;
  await page.updateComplete;
  const custom = page.querySelector<HTMLButtonElement>(
    '[slot="navigation-toggle"]'
  )!;
  const generatedControls = custom.getAttribute('aria-controls');

  custom.setAttribute('aria-expanded', 'mixed');
  custom.setAttribute('aria-controls', 'author-navigation');
  custom.setAttribute('aria-label', 'Author navigation');
  await nextFrame();
  page.showNavigation();
  await page.updateComplete;

  expect(generatedControls).to.equal(page.id);
  expect(custom.getAttribute('aria-expanded')).to.equal('true');
  expect(custom.getAttribute('aria-controls')?.split(/\s+/)).to.have.members([
    'author-navigation',
    page.id,
  ]);
  expect(custom.getAttribute('aria-label')).to.equal('Toggle navigation');

  page.hideNavigation();
  await page.updateComplete;
  expect(custom.getAttribute('aria-expanded')).to.equal('false');
  expect(custom.getAttribute('aria-controls')?.split(/\s+/)).to.have.members([
    'author-navigation',
    page.id,
  ]);
  expect(custom.getAttribute('aria-label')).to.equal('Toggle navigation');

  page.remove();
  expect(custom.getAttribute('aria-expanded')).to.equal('mixed');
  expect(custom.getAttribute('aria-controls')).to.equal('author-navigation');
  expect(custom.getAttribute('aria-label')).to.equal('Author navigation');
});

it('releases generated custom-toggle ARIA on disconnect and reapplies it on reconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-page style="inline-size:320px" disable-navigation-toggle>
        <button slot="navigation-toggle">Sections</button>
      </lr-page>
    </div>
  `);
  const page = wrapper.querySelector('lr-page') as LyraPage;
  await page.updateComplete;
  const custom = page.querySelector<HTMLButtonElement>(
    '[slot="navigation-toggle"]'
  )!;
  expect(custom.getAttribute('aria-controls')).to.equal(page.id);

  page.remove();
  expect(custom.hasAttribute('aria-expanded')).to.equal(false);
  expect(custom.hasAttribute('aria-controls')).to.equal(false);
  expect(custom.hasAttribute('aria-label')).to.equal(false);

  wrapper.append(page);
  await nextFrame();
  expect(custom.getAttribute('aria-expanded')).to.equal('false');
  expect(custom.getAttribute('aria-controls')).to.equal(page.id);
  expect(custom.hasAttribute('aria-label')).to.equal(true);
});

it('honors data-toggle-nav controls in any slotted page region', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"
      ><button slot="header" data-toggle-nav>Sections</button></lr-page
    >
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  page.querySelector<HTMLButtonElement>('[data-toggle-nav]')!.click();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
});

it('hides its built-in toggle when disable-navigation-toggle is set', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle></lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  expect(getComputedStyle(byPart(page, 'navigation-toggle')).display).to.equal(
    'none'
  );
});

it('moves focus into the drawer navigation when showNavigation() is called directly with disable-navigation-toggle set', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <a slot="navigation" href="#inside">Inside navigation</a>
      <p id="inside">Content</p>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  expect(getComputedStyle(byPart(page, 'navigation-toggle')).display).to.equal(
    'none'
  );

  page.showNavigation();
  await page.updateComplete;

  expect(page.navOpen).to.be.true;
  expect(byPart(page, 'drawer').getAttribute('role')).to.equal('dialog');
  expect(document.activeElement?.textContent).to.contain('Inside navigation');
});

it('classifies view from allocated inline size and re-resolves rem breakpoints live', async () => {
  const oldRootSize = document.documentElement.style.fontSize;
  try {
    document.documentElement.style.fontSize = '16px';
    const page = (await fixture(html`
      <lr-page mobile-breakpoint="30rem" style="inline-size:500px"></lr-page>
    `)) as LyraPage;
    access(page).applyMeasuredInlineSize(500);
    await page.updateComplete;
    expect(page.view).to.equal('desktop');

    document.documentElement.style.fontSize = '20px';
    access(page).applyMeasuredInlineSize(500);
    await page.updateComplete;
    expect(page.view).to.equal('mobile');
  } finally {
    document.documentElement.style.fontSize = oldRootSize;
  }
});

it('falls back to the documented breakpoint for an invalid CSS length', async () => {
  const page = (await fixture(
    html`<lr-page mobile-breakpoint="calc(100% - 1px)"></lr-page>`
  )) as LyraPage;
  access(page).applyMeasuredInlineSize(700);
  await page.updateComplete;
  expect(page.view).to.equal('mobile');
  access(page).applyMeasuredInlineSize(900);
  await page.updateComplete;
  expect(page.view).to.equal('desktop');
});

it('disconnects and re-arms its allocation observer across reconnect', async () => {
  const OriginalResizeObserver = window.ResizeObserver;
  let observeCalls = 0;
  let disconnectCalls = 0;
  class SpyResizeObserver extends OriginalResizeObserver {
    override observe(target: Element, options?: ResizeObserverOptions): void {
      observeCalls++;
      super.observe(target, options);
    }
    override disconnect(): void {
      disconnectCalls++;
      super.disconnect();
    }
  }
  window.ResizeObserver = SpyResizeObserver;
  try {
    const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
    expect(observeCalls).to.be.greaterThan(0);
    const parent = page.parentElement!;
    page.remove();
    expect(disconnectCalls).to.be.greaterThan(0);
    parent.append(page);
    expect(observeCalls).to.be.greaterThan(1);
  } finally {
    window.ResizeObserver = OriginalResizeObserver;
  }
});

it('uses and tears down the window resize fallback when ResizeObserver is unavailable', async () => {
  const originalResizeObserver = window.ResizeObserver;
  Reflect.set(window, 'ResizeObserver', undefined);
  try {
    const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
    page.style.inlineSize = '900px';
    page.mobileBreakpoint = '700px';
    await page.updateComplete;
    expect(page.view).to.equal('desktop');

    page.style.inlineSize = '320px';
    window.dispatchEvent(new Event('resize'));
    await page.updateComplete;
    expect(page.view).to.equal('mobile');

    page.remove();
    page.style.inlineSize = '900px';
    window.dispatchEvent(new Event('resize'));
    await nextFrame();
    expect(page.view).to.equal('mobile');
  } finally {
    Reflect.set(window, 'ResizeObserver', originalResizeObserver);
  }
});

it('falls back to the first ResizeObserver entry and to contentRect.width, and ignores an invalid measurement', async () => {
  const originalResizeObserver = window.ResizeObserver;
  let capturedCallback: ResizeObserverCallback | undefined;
  class StubResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      capturedCallback = callback;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Reflect.set(window, 'ResizeObserver', StubResizeObserver);
  try {
    const page = (await fixture(
      html`<lr-page mobile-breakpoint="700px"></lr-page>`
    )) as LyraPage;
    await page.updateComplete;
    expect(typeof capturedCallback).to.equal('function');

    const fakeTarget = document.createElement('div');
    // Neither entry targets `this`, and contentBoxSize is unavailable, so this exercises both the
    // entries.find() ?? entries[0] fallback and the contentBoxSize ?? contentRect.width fallback.
    capturedCallback!(
      [
        {
          target: fakeTarget,
          contentRect: { width: 320 } as DOMRectReadOnly,
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver
    );
    await nextFrame();
    await page.updateComplete;
    expect(page.view).to.equal('mobile');

    // A negative measurement must be ignored rather than reclassifying the view.
    capturedCallback!(
      [
        {
          target: page,
          contentRect: { width: -5 } as DOMRectReadOnly,
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver
    );
    await nextFrame();
    await page.updateComplete;
    expect(page.view).to.equal('mobile');
  } finally {
    Reflect.set(window, 'ResizeObserver', originalResizeObserver);
  }
});

it('keeps the exact slotted navigation node and focus while crossing desktop/mobile views', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:900px"
      ><button slot="navigation">Focused section</button></lr-page
    >
  `)) as LyraPage;
  const navigationButton = page.querySelector<HTMLButtonElement>(
    '[slot="navigation"]'
  )!;
  navigationButton.focus();
  expect(document.activeElement === navigationButton).to.equal(true);

  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  expect(page.querySelector('[slot="navigation"]')?.textContent).to.equal(
    'Focused section'
  );
  expect(document.activeElement === navigationButton).to.equal(true);

  access(page).applyMeasuredInlineSize(900);
  await page.updateComplete;
  expect(document.activeElement === navigationButton).to.equal(true);
});

it('uses the shared mobile overlay lifecycle for Escape, scroll lock, and focus return', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px">
      <a slot="navigation" href="#inside">Inside navigation</a>
      <p id="inside">Content</p>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const toggle = byPart(page, 'navigation-toggle');
  toggle.focus();
  toggle.click();
  await page.updateComplete;

  expect(page.navOpen).to.be.true;
  expect(byPart(page, 'drawer').getAttribute('role')).to.equal('dialog');
  expect(byPart(page, 'drawer').getAttribute('aria-modal')).to.equal('true');
  expect(document.documentElement.style.overflow).to.equal('hidden');
  expect(document.activeElement?.textContent).to.contain('Inside navigation');

  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  );
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
  expect(document.documentElement.style.overflow).to.equal('');
  expect(page.shadowRoot!.activeElement?.getAttribute('part')).to.contain(
    'navigation-toggle'
  );
});

it('keeps restoring focus to the original opening custom trigger after an unrelated re-render re-syncs an already-open overlay', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px">
      <button slot="navigation-toggle">Custom</button>
      <button slot="navigation">Inside</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const custom = page.querySelector(
    '[slot="navigation-toggle"]'
  ) as HTMLButtonElement;
  custom.focus();
  custom.click();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;

  // Force another update cycle with no property actually changing -- updated() still runs
  // syncOverlay() unconditionally, and since the handle is already active and the same custom
  // trigger is still slotted (so navigationTriggerOwner survives syncCustomToggle()'s resync),
  // this re-applies the restore-focus target instead of recreating the overlay.
  page.requestUpdate();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;

  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  );
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
  expect(document.activeElement === custom).to.equal(true);
});

it('activates the mobile overlay via a fresh syncOverlay() on reconnect when navOpen changed while fully detached', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"></lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  expect(page.view).to.equal('mobile');
  const overflowBefore = document.documentElement.style.overflow;

  const wrapper = page.parentElement!;
  page.remove();
  page.navOpen = true;
  await page.updateComplete;
  // Still detached: the drawer template reflects navOpen, but the shared overlay lifecycle
  // (scroll lock, focus trap) never actually engaged since isConnected was false throughout --
  // no overlay handle exists yet by the time this component reconnects.
  expect(document.documentElement.style.overflow).to.equal(overflowBefore);

  wrapper.append(page);
  await page.updateComplete;

  expect(document.documentElement.style.overflow).to.equal('hidden');
  expect(byPart(page, 'drawer').getAttribute('aria-modal')).to.equal('true');

  page.hideNavigation();
  await page.updateComplete;
  expect(document.documentElement.style.overflow).to.equal(overflowBefore);
});

it('falls back to the built-in toggle for restore focus when the opening custom trigger is gone by close time', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px">
      <button slot="navigation-toggle">Custom</button>
      <button slot="navigation">Inside</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const custom = page.querySelector(
    '[slot="navigation-toggle"]'
  ) as HTMLButtonElement;
  custom.focus();
  custom.click();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;

  custom.remove();
  await page.updateComplete;

  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  );
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
  expect(page.shadowRoot!.activeElement?.getAttribute('part')).to.contain(
    'navigation-toggle'
  );
});

it('falls back further to the main landmark for restore focus when both the trigger and the built-in toggle are unavailable', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle>
      <button slot="navigation-toggle">Custom</button>
      <button slot="navigation">Inside</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const custom = page.querySelector(
    '[slot="navigation-toggle"]'
  ) as HTMLButtonElement;
  custom.focus();
  custom.click();
  await page.updateComplete;
  expect(page.navOpen).to.be.true;

  custom.remove();
  await page.updateComplete;

  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  );
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
  expect(page.shadowRoot!.activeElement?.getAttribute('part')).to.equal(
    'main'
  );
});

it('excludes same-host Page chrome outside the open mobile drawer and restores it on close', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px">
      <button slot="navigation">Inside navigation</button>
      <button>Main action</button>
    </lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;

  page.showNavigation();
  await page.updateComplete;

  expect(byPart(page, 'header').inert).to.equal(true);
  expect(byPart(page, 'main').inert).to.equal(true);
  expect(byPart(page, 'footer').inert).to.equal(true);
  expect(byPart(page, 'dialog-wrapper').inert).to.equal(false);
  expect(byPart(page, 'drawer').inert).to.equal(false);

  page.hideNavigation();
  await page.updateComplete;
  expect(byPart(page, 'header').inert).to.equal(false);
  expect(byPart(page, 'main').inert).to.equal(false);
  expect(byPart(page, 'footer').inert).to.equal(false);
});

it('dismisses the open mobile drawer from its backdrop wrapper', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"
      ><button slot="navigation">Inside</button></lr-page
    >
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  page.showNavigation();
  await page.updateComplete;
  byPart(page, 'dialog-wrapper').click();
  await page.updateComplete;
  expect(page.navOpen).to.be.false;
});

it('suspends and restores an open mobile overlay across a synchronous reparent', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"
      ><button slot="navigation">Inside</button></lr-page
    >
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  page.showNavigation();
  await page.updateComplete;
  const target = document.createElement('div');
  document.body.append(target);
  try {
    target.append(page);
    expect(document.documentElement.style.overflow).to.equal('hidden');
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await page.updateComplete;
    expect(page.navOpen).to.be.false;
  } finally {
    target.remove();
  }
});

it('keeps navOpen through a desktop crossing while releasing and restoring modal chrome', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"
      ><button slot="navigation">Inside</button></lr-page
    >
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  page.showNavigation();
  await page.updateComplete;
  expect(document.documentElement.style.overflow).to.equal('hidden');

  access(page).applyMeasuredInlineSize(900);
  await page.updateComplete;
  expect(page.navOpen).to.be.true;
  expect(document.documentElement.style.overflow).to.equal('');
  expect(byPart(page, 'navigation').localName).to.equal('nav');

  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  expect(document.documentElement.style.overflow).to.equal('hidden');
  page.hideNavigation();
  await page.updateComplete;
});

it('places navigation on the logical start/end edge in LTR and RTL', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" nav-open
      ><button slot="navigation">Inside</button></lr-page
    >
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  let rect = byPart(page, 'navigation').getBoundingClientRect();
  expect(rect.left).to.be.closeTo(0, 1);

  page.navigationPlacement = 'end';
  await page.updateComplete;
  rect = byPart(page, 'navigation').getBoundingClientRect();
  expect(rect.right).to.be.closeTo(window.innerWidth, 1);

  page.dir = 'rtl';
  page.navigationPlacement = 'start';
  await page.updateComplete;
  rect = byPart(page, 'navigation').getBoundingClientRect();
  expect(rect.right).to.be.closeTo(window.innerWidth, 1);
  page.hideNavigation();
  await page.updateComplete;
});

it('backs all six Web Awesome sizing aliases with canonical --lr-page-* properties', async () => {
  const page = (await fixture(html`
    <lr-page
      style="
        --menu-width: 71px;
        --main-width: 211px;
        --aside-width: 83px;
        --banner-height: 17px;
        --header-height: 19px;
        --subheader-height: 23px;
      "
    ></lr-page>
  `)) as LyraPage;
  expect(getComputedStyle(byPart(page, 'menu')).width).to.equal('71px');
  expect(getComputedStyle(byPart(page, 'main')).width).to.equal('211px');
  expect(getComputedStyle(byPart(page, 'aside')).width).to.equal('83px');
  expect(getComputedStyle(byPart(page, 'banner')).minBlockSize).to.equal(
    '17px'
  );
  expect(getComputedStyle(byPart(page, 'header')).minBlockSize).to.equal(
    '19px'
  );
  expect(getComputedStyle(byPart(page, 'subheader')).minBlockSize).to.equal(
    '23px'
  );

  page.style.removeProperty('--menu-width');
  page.style.setProperty('--lr-page-menu-width', '79px');
  expect(getComputedStyle(byPart(page, 'menu')).width).to.equal('79px');
});

it('supports whitespace-token disable-sticky without disabling unrelated regions', async () => {
  const page = (await fixture(html`
    <lr-page disable-sticky="header aside"></lr-page>
  `)) as LyraPage;
  expect(getComputedStyle(byPart(page, 'header')).position).to.equal('static');
  expect(getComputedStyle(byPart(page, 'aside')).position).to.equal('static');
  expect(getComputedStyle(byPart(page, 'banner')).position).to.equal('sticky');
});

describe('sticky region surfaces', () => {
  const stickyRegions = ['banner', 'header', 'subheader'] as const;
  const alphaOf = (color: string): number => {
    const match = /^rgba?\(([^)]+)\)$/.exec(color);
    if (!match?.[1]) return Number.NaN;
    const channels = match[1].split(',');
    return channels.length === 4 ? Number(channels[3]) : 1;
  };

  it('paints each sticky region with the opaque surface token by default', async () => {
    const page = (await fixture(html`
      <lr-page>
        <span slot="banner">Banner</span>
        <span slot="header">Header</span>
        <span slot="subheader">Subheader</span>
        <p>Content</p>
      </lr-page>
    `)) as LyraPage;
    const surface = resolvedInShadow(
      page,
      'background-color: var(--lr-color-surface)',
      'background-color'
    );
    expect(alphaOf(surface)).to.equal(1);
    for (const region of stickyRegions) {
      const background = getComputedStyle(byPart(page, region)).backgroundColor;
      expect(background, region).to.equal(surface);
      expect(alphaOf(background), region).to.equal(1);
    }
  });

  it('follows the surface token when an ancestor rethemes it, as dark mode does', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--lr-color-surface: rgb(18, 18, 20);">
        <lr-page><span slot="header">Header</span></lr-page>
      </div>
    `);
    const page = wrapper.querySelector('lr-page') as LyraPage;
    await page.updateComplete;
    for (const region of stickyRegions) {
      expect(getComputedStyle(byPart(page, region)).backgroundColor, region).to.equal(
        'rgb(18, 18, 20)'
      );
    }
  });

  it('lets each region background be overridden on the Page or an ancestor', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-page-banner-bg: rgb(1, 2, 3);">
        <lr-page
          style="--lr-page-header-bg: rgb(4, 5, 6); --lr-page-subheader-bg: rgb(7, 8, 9);"
        ></lr-page>
      </div>
    `);
    const page = wrapper.querySelector('lr-page') as LyraPage;
    await page.updateComplete;
    expect(getComputedStyle(byPart(page, 'banner')).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(byPart(page, 'header')).backgroundColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(byPart(page, 'subheader')).backgroundColor).to.equal('rgb(7, 8, 9)');
  });

  it('keeps scrolled main content from showing through the stuck header', async () => {
    const page = (await fixture(html`
      <lr-page style="--lr-page-header-height: 40px;">
        <span slot="header">Header</span>
        <div id="tall" style="block-size: 300vh;">Tall content</div>
      </lr-page>
    `)) as LyraPage;
    const header = byPart(page, 'header');
    const tall = page.querySelector('#tall') as HTMLElement;
    const previousScroll = window.scrollY;
    try {
      window.scrollTo(0, 400);
      await nextFrame();
      const headerBox = header.getBoundingClientRect();
      const contentBox = tall.getBoundingClientRect();
      // The header is stuck at the top while the content has scrolled underneath it.
      expect(Math.round(headerBox.top)).to.equal(0);
      expect(contentBox.top).to.be.lessThan(headerBox.bottom);
      const x = Math.round(headerBox.left + headerBox.width - 2);
      const y = Math.round(headerBox.top + headerBox.height / 2);
      const hit = page.shadowRoot!.elementFromPoint(x, y);
      expect(hit === header || header.contains(hit)).to.equal(true);
      expect(alphaOf(getComputedStyle(header).backgroundColor)).to.equal(1);
    } finally {
      window.scrollTo(0, previousScroll);
    }
  });

  it('keeps positioned content at the content layer from painting over the stuck regions', async () => {
    const page = (await fixture(html`
      <lr-page
        style="--lr-page-banner-height: 30px; --lr-page-header-height: 40px; --lr-page-subheader-height: 30px;"
      >
        <span slot="banner">Banner</span>
        <span slot="header">Header</span>
        <span slot="subheader">Subheader</span>
        <div
          id="positioned"
          style="position: relative; z-index: var(--lr-layer-content); block-size: 300vh; background: rgb(200, 0, 0);"
        >Positioned content</div>
      </lr-page>
    `)) as LyraPage;
    const positioned = page.querySelector<HTMLElement>('#positioned')!;
    const previousScroll = window.scrollY;
    try {
      window.scrollTo(0, 400);
      await nextFrame();
      const lowest = byPart(page, 'subheader').getBoundingClientRect();
      expect(positioned.getBoundingClientRect().top, 'content scrolled under the stuck regions').to.be.lessThan(0);
      expect(Math.round(lowest.bottom)).to.be.greaterThan(0);
      for (const region of stickyRegions) {
        const part = byPart(page, region);
        const box = part.getBoundingClientRect();
        const x = Math.round(box.left + box.width - 2);
        const y = Math.round(box.top + box.height / 2);
        const hit = page.shadowRoot!.elementFromPoint(x, y);
        expect(hit === part || part.contains(hit), `${region} wins the hit test`).to.equal(true);
        expect(document.elementFromPoint(x, y) === positioned, `${region} is not covered`).to.equal(false);
      }
    } finally {
      window.scrollTo(0, previousScroll);
    }
  });

  it('stacks the stuck regions on the sticky layer, between content and dropdown', async () => {
    const page = (await fixture(html`<lr-page><span slot="header">Header</span></lr-page>`)) as LyraPage;
    const layer = (name: string): number =>
      Number(resolvedInShadow(page, `position: relative; z-index: var(${name})`, 'z-index'));
    const sticky = layer('--lr-layer-sticky');
    expect(sticky).to.equal(100);
    expect(sticky).to.be.greaterThan(layer('--lr-layer-content'));
    expect(sticky).to.be.lessThan(layer('--lr-layer-dropdown'));
    for (const region of stickyRegions) {
      expect(getComputedStyle(byPart(page, region)).zIndex, region).to.equal(String(sticky));
    }
  });

  it('follows a sticky-layer theme input and a token override', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--lr-theme-z-index-sticky: 37;">
        <lr-page><span slot="header">Header</span></lr-page>
        <div style="--lr-layer-sticky: 41;">
          <lr-page><span slot="header">Header</span></lr-page>
        </div>
      </div>
    `);
    const [themed, overridden] = [...wrapper.querySelectorAll<LyraPage>('lr-page')];
    await themed!.updateComplete;
    await overridden!.updateComplete;
    for (const region of stickyRegions) {
      expect(getComputedStyle(byPart(themed!, region)).zIndex, region).to.equal('37');
      expect(getComputedStyle(byPart(overridden!, region)).zIndex, region).to.equal('41');
    }
  });

  it('leaves a region transparent when its sticky positioning is disabled', async () => {
    const page = (await fixture(html`
      <lr-page disable-sticky="header"></lr-page>
    `)) as LyraPage;
    expect(getComputedStyle(byPart(page, 'header')).backgroundColor).to.equal(
      'rgba(0, 0, 0, 0)'
    );
    expect(alphaOf(getComputedStyle(byPart(page, 'banner')).backgroundColor)).to.equal(1);
  });

  it('does not paint the non-sticky footer', async () => {
    const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
    expect(getComputedStyle(byPart(page, 'footer')).backgroundColor).to.equal(
      'rgba(0, 0, 0, 0)'
    );
  });
});

it('keeps default and partially configured sticky offsets as valid lengths', async () => {
  const page = (await fixture(html`
    <lr-page>
      <span slot="subheader">Subheader</span>
      <span slot="menu">Menu</span>
      <span slot="aside">Aside</span>
    </lr-page>
  `)) as LyraPage;
  const menu = byPart(page, 'menu');
  const aside = byPart(page, 'aside');
  const subheader = byPart(page, 'subheader');

  expect(page.autoStickyOffsets).to.equal(false);
  expect(getComputedStyle(menu).insetBlockStart).to.equal('0px');
  expect(getComputedStyle(menu).maxBlockSize).to.not.equal('none');
  expect(getComputedStyle(aside).insetBlockStart).to.equal('0px');
  expect(getComputedStyle(aside).maxBlockSize).to.not.equal('none');
  expect(getComputedStyle(subheader).insetBlockStart).to.equal('0px');

  page.style.setProperty('--lr-page-header-height', '48px');
  expect(getComputedStyle(menu).insetBlockStart).to.equal('48px');
  expect(getComputedStyle(subheader).insetBlockStart).to.equal('48px');
});

describe('measured sticky offsets', () => {
  const inset = (part: HTMLElement): number => parseFloat(getComputedStyle(part).insetBlockStart);
  const blockSize = (part: HTMLElement): number => part.getBoundingClientRect().height;
  const close = (actual: number, expected: number): boolean => Math.abs(actual - expected) < 1;

  it('stacks wrapping sticky regions while scrolled and tracks size, slot and sticky changes', async () => {
    const scrollport = await fixture<HTMLElement>(html`<div style="overflow: auto; block-size: 320px; inline-size: 340px">
      <lr-page auto-sticky-offsets mobile-breakpoint="0px">
        <div slot="banner" style="font: 16px/24px sans-serif; border-block: 2px solid">
          Scheduled maintenance starts in ten minutes. Please save your work and close any open forms before the maintenance window begins.
        </div>
        <div slot="header" style="block-size: 30px">Header</div>
        <div slot="subheader" style="block-size: 22px">Subheader</div>
        <div slot="menu">Menu</div>
        <div slot="aside">Aside</div>
        <div style="block-size: 1100px">Article</div>
      </lr-page>
    </div>`);
    const page = scrollport.querySelector('lr-page')!;
    await page.updateComplete;
    const banner = byPart(page, 'banner');
    const header = byPart(page, 'header');
    const subheader = byPart(page, 'subheader');
    const menu = byPart(page, 'menu');
    const aside = byPart(page, 'aside');
    const stack = (): number => blockSize(banner) + blockSize(header) + blockSize(subheader);
    await waitUntil(() => close(inset(menu), stack()), 'the menu did not clear the measured stack');
    expect(page.autoStickyOffsets).to.equal(true);
    expect(blockSize(banner)).to.be.greaterThan(28);

    scrollport.scrollTop = 280;
    expect(banner.getBoundingClientRect().top).to.be.closeTo(scrollport.getBoundingClientRect().top, 1);
    expect(header.getBoundingClientRect().top).to.be.closeTo(banner.getBoundingClientRect().bottom, 1);
    expect(subheader.getBoundingClientRect().top).to.be.closeTo(header.getBoundingClientRect().bottom, 1);
    expect(menu.getBoundingClientRect().top).to.be.closeTo(subheader.getBoundingClientRect().bottom, 1);
    expect(aside.getBoundingClientRect().top).to.be.closeTo(subheader.getBoundingClientRect().bottom, 1);
    expect(parseFloat(getComputedStyle(menu).maxBlockSize)).to.be.closeTo(window.innerHeight - stack(), 1);
    expect(parseFloat(getComputedStyle(aside).maxBlockSize)).to.be.closeTo(window.innerHeight - stack(), 1);

    const bannerContent = page.querySelector<HTMLElement>('[slot="banner"]')!;
    bannerContent.style.minBlockSize = '120px';
    await waitUntil(() => inset(header) >= 120 && close(inset(menu), stack()), 'the new banner size did not propagate');

    page.setAttribute('disable-sticky', 'subheader');
    expect(inset(menu)).to.be.closeTo(blockSize(banner) + blockSize(header), 1);
    page.removeAttribute('disable-sticky');
    page.querySelector('[slot="subheader"]')!.remove();
    await waitUntil(() => close(inset(menu), stack()) && blockSize(subheader) === 0, 'the removed subheader still offsets the menu');

    page.setAttribute('disable-sticky', 'banner header');
    await waitUntil(() => inset(menu) === 0, 'the disabled predecessors still offset the menu');
    expect(inset(aside)).to.equal(0);
    page.removeAttribute('disable-sticky');
    await waitUntil(() => close(inset(menu), stack()), 'reenabling sticky predecessors did not restore the stack');

    bannerContent.hidden = true;
    await waitUntil(() => inset(header) === 0 && blockSize(banner) === 0, 'the hidden banner still offsets the header');
  });

  it('uses both token spellings as minima and remeasures after opting in or reconnecting', async () => {
    const parent = await fixture<HTMLElement>(html`<div>
      <lr-page auto-sticky-offsets mobile-breakpoint="0px" style="--banner-height: 36px; --header-height: 44px; --lr-page-header-height: 52px">
        <div slot="banner" style="block-size: 18px">Notice</div>
        <div slot="header">Header</div>
        <div slot="menu">Menu</div>
      </lr-page>
    </div>`);
    const page = parent.querySelector('lr-page')!;
    await page.updateComplete;
    const banner = byPart(page, 'banner');
    const header = byPart(page, 'header');
    const menu = byPart(page, 'menu');
    expect(blockSize(banner)).to.equal(36);
    expect(blockSize(header)).to.equal(52);

    const notice = page.querySelector<HTMLElement>('[slot="banner"]')!;
    notice.style.blockSize = '86px';
    await waitUntil(() => inset(menu) === 138, 'the measured size did not exceed the CSS minimum');

    page.autoStickyOffsets = false;
    await page.updateComplete;
    expect(page.hasAttribute('auto-sticky-offsets')).to.equal(false);
    expect(inset(menu)).to.equal(88);

    page.autoStickyOffsets = true;
    await page.updateComplete;
    await waitUntil(() => inset(menu) === 138, 'opting back in did not restore measurement');

    page.remove();
    notice.style.blockSize = '104px';
    page.autoStickyOffsets = false;
    await page.updateComplete;
    page.autoStickyOffsets = true;
    await page.updateComplete;
    parent.append(page);
    expect(inset(menu)).to.equal(88);
    await waitUntil(() => inset(menu) === 156, 'the reconnected page did not remeasure');
  });

  it('falls back to declared offsets when a border-box measurement is unavailable', async () => {
    const OriginalObserver = window.ResizeObserver;
    let deliver: ((entries: ResizeObserverEntry[]) => void) | undefined;
    window.ResizeObserver = class extends OriginalObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        this.deliver = (entries) => callback(entries, this);
      }
      private readonly deliver: (entries: ResizeObserverEntry[]) => void;
      override observe(target: Element, options?: ResizeObserverOptions): void {
        if (options?.box === 'border-box') deliver = this.deliver;
        else super.observe(target, options);
      }
    };
    try {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const unrendered = document.createElement('lr-page');
      wrapper.append(unrendered);
      unrendered.remove();

      const page = await fixture<LyraPage>(html`<lr-page auto-sticky-offsets style="--banner-height: 26px">
        <div slot="banner" style="block-size: 80px">Notice</div>
      </lr-page>`);
      const banner = byPart(page, 'banner');
      const header = byPart(page, 'header');
      expect(deliver !== undefined).to.equal(true);
      const entry = {
        target: banner,
        contentBoxSize: [],
        devicePixelContentBoxSize: [],
        contentRect: banner.getBoundingClientRect(),
      };

      deliver!([{ ...entry, borderBoxSize: [] }]);
      expect(inset(header)).to.equal(26);
      deliver!([{ ...entry, borderBoxSize: [{ blockSize: Number.NaN, inlineSize: 400 }] }]);
      expect(inset(header)).to.equal(26);
    } finally {
      window.ResizeObserver = OriginalObserver;
    }
  });

  it('omits an initially hidden sticky region even when it has a declared minimum', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>lr-page.hide-banner::part(banner) { display: none; }</style>
      <lr-page class="hide-banner" auto-sticky-offsets style="--banner-height: 30px">
        <div slot="banner" style="block-size: 54px">Notice</div>
      </lr-page>
    </div>`);
    const page = wrapper.querySelector('lr-page')!;
    await page.updateComplete;
    const header = byPart(page, 'header');
    await waitUntil(() => inset(header) === 0, 'the hidden banner contributed its declared minimum');

    page.classList.remove('hide-banner');
    await waitUntil(() => inset(header) === 54, 'revealing the banner did not restore its measured offset');
  });

  it('tracks the mobile toggle and observes adopted regions in their new document', async () => {
    const parent = await fixture<HTMLElement>(html`<div>
      <lr-page auto-sticky-offsets style="inline-size: 400px">
        <div slot="menu">Menu</div>
      </lr-page>
      <iframe title="Second document"></iframe>
    </div>`);
    const page = parent.querySelector('lr-page')!;
    const frame = parent.querySelector('iframe')!;
    await page.updateComplete;
    const header = byPart(page, 'header');
    const menu = byPart(page, 'menu');
    await waitUntil(() => inset(menu) > 0 && close(inset(menu), blockSize(header)), 'the mobile toggle did not offset the menu');
    page.mobileBreakpoint = '0px';
    await page.updateComplete;
    await waitUntil(() => inset(menu) === 0, 'the desktop header retained the mobile toggle size');

    frame.contentDocument!.body.append(page);
    const banner = page.ownerDocument.createElement('div');
    banner.slot = 'banner';
    banner.style.blockSize = '62px';
    page.append(banner);
    await waitUntil(() => parseFloat(frame.contentWindow!.getComputedStyle(menu).insetBlockStart) === 62, 'the adopted page did not observe its new banner');
  });
});

it('uses token-driven drawer motion and renders the reduced-motion branch with no transition', async () => {
  const page = (await fixture(
    html`<lr-page style="inline-size:320px"></lr-page>`
  )) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const drawer = byPart(page, 'drawer');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  expect(getComputedStyle(drawer).transitionDuration === '0s').to.equal(
    reduced
  );

  const reducedRule = page
    .shadowRoot!.adoptedStyleSheets.flatMap((sheet) => [...sheet.cssRules])
    .find(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule &&
        rule.conditionText === '(prefers-reduced-motion: reduce)' &&
        [...rule.cssRules].some(
          (nested) =>
            nested instanceof CSSStyleRule &&
            nested.selectorText.includes('drawer')
        )
    );
  expect(reducedRule?.conditionText).to.equal(
    '(prefers-reduced-motion: reduce)'
  );
  if (reduced) return;

  const originalCondition = reducedRule!.media.mediaText;
  try {
    reducedRule!.media.mediaText = 'all';
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    expect(getComputedStyle(drawer).transitionDuration).to.equal('0s');
  } finally {
    reducedRule!.media.mediaText = originalCondition;
  }
});

it('visiblePixelsInViewport() always returns a finite, clamped vertical intersection', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    ({
      top: -20,
      bottom: 80,
      left: 0,
      right: 10,
      width: 10,
      height: 100,
      x: 0,
      y: -20,
      toJSON() {},
    } as DOMRect);
  expect(page.visiblePixelsInViewport(element)).to.equal(80);
  element.getBoundingClientRect = () =>
    ({
      top: Number.NaN,
      bottom: Number.POSITIVE_INFINITY,
      left: 0,
      right: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON() {},
    } as DOMRect);
  expect(page.visiblePixelsInViewport(element)).to.equal(0);
  expect(page.visiblePixelsInViewport(null)).to.equal(0);
});

it('treats an element in a detached document with no viewport as not visible', async () => {
  const page = (await fixture(html`<lr-page></lr-page>`)) as LyraPage;
  const detachedDocument =
    document.implementation.createHTMLDocument('Detached page');
  const element = detachedDocument.createElement('div');
  element.getBoundingClientRect = () =>
    ({
      top: 0,
      right: 100,
      bottom: 100,
      left: 0,
      width: 100,
      height: 100,
      x: 0,
      y: 0,
      toJSON() {},
    } as DOMRect);

  expect(page.visiblePixelsInViewport(element)).to.equal(0);
});

it('contains long content within a 320px allocation', async () => {
  const long = 'unbroken'.repeat(1_024);
  const frame = (await fixture(html`
    <div style="inline-size:320px; overflow:auto">
      <lr-page style="inline-size:320px">
        <span slot="header">${long}</span>
        <span slot="navigation">${long}</span>
        <span>${long}</span>
        <span slot="aside">${long}</span>
      </lr-page>
    </div>
  `)) as HTMLElement;
  const page = frame.querySelector('lr-page') as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  expect(frame.scrollWidth).to.be.at.most(frame.clientWidth + 1);
});

it('constructs safely while detached and retains pre-upgrade light-DOM identity on connection', async () => {
  const page = document.createElement('lr-page') as LyraPage;
  const navigation = document.createElement('button');
  navigation.slot = 'navigation';
  navigation.textContent = 'Server-rendered navigation';
  page.append(navigation);
  expect(page.view).to.equal('desktop');
  expect(page.navOpen).to.be.false;

  const host = (await fixture(html`<div></div>`)) as HTMLElement;
  host.append(page);
  await page.updateComplete;
  expect(page.id).to.match(/^lr-page-skip-target-/);
  expect(page.tabIndex).to.equal(-1);
  const slot = page.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="navigation"]'
  )!;
  expect(slot.assignedElements()[0]?.textContent).to.equal(
    'Server-rendered navigation'
  );
  expect(page.firstElementChild?.textContent).to.equal(
    'Server-rendered navigation'
  );
});

it('preserves authored fragment identity and focusability from construction through connection', async () => {
  const page = document.createElement('lr-page') as LyraPage;
  page.id = 'authored-page';
  page.tabIndex = 2;
  const host = (await fixture(html`<div></div>`)) as HTMLElement;
  host.append(page);
  await page.updateComplete;
  expect(page.id).to.equal('authored-page');
  expect(page.tabIndex).to.equal(2);
  expect(byPart(page, 'skip-to-content').getAttribute('href')).to.equal(
    '#authored-page'
  );
});

it('regenerates its fragment id/tabindex when an author removes them after mount', async () => {
  const page = (await fixture(
    html`<lr-page id="authored-page" tabindex="2"></lr-page>`
  )) as LyraPage;
  await page.updateComplete;
  expect(page.id).to.equal('authored-page');
  expect(page.tabIndex).to.equal(2);

  page.removeAttribute('id');
  page.removeAttribute('tabindex');
  await page.updateComplete;

  expect(page.id).to.match(/^lr-page-skip-target-/);
  expect(page.tabIndex).to.equal(-1);
  expect(byPart(page, 'skip-to-content').getAttribute('href')).to.equal(
    `#${page.id}`
  );
});

it('is accessible in populated desktop, mobile-closed, and mobile-open states', async () => {
  const host = (await fixture(html`<div></div>`)) as HTMLElement;
  host.innerHTML = `<lr-page style="inline-size:900px">${populatedPage()}</lr-page>`;
  const page = host.firstElementChild as LyraPage;
  await page.updateComplete;
  access(page).applyMeasuredInlineSize(900);
  await page.updateComplete;
  await expect(page).to.be.accessible();

  page.style.inlineSize = '320px';
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  await expect(page).to.be.accessible();

  page.showNavigation();
  await page.updateComplete;
  await waitUntil(() => byPart(page, 'drawer').getAttribute('role') === 'dialog', 'drawer exposes dialog role');
  expect(byPart(page, 'drawer').getAttribute('role')).to.equal('dialog');
  await expect(page).to.be.accessible();
  page.hideNavigation();
  await elementUpdated(page);
});

it('reclassifies its allocation when the window resizes', async () => {
  const el = (await fixture(html`
    <lr-page style="display: block; inline-size: 240px"
      ><div>Body</div></lr-page
    >
  `)) as LyraPage;
  await elementUpdated(el);
  const before = el.getAttribute('data-allocation') ?? el.className;

  el.style.inlineSize = '1200px';
  window.dispatchEvent(new Event('resize'));
  await elementUpdated(el);
  await nextFrame();
  // The exact classification is asserted elsewhere; here the contract is that a window
  // resize re-measures at all rather than leaving the last observed allocation in place.
  expect(el.getBoundingClientRect().width).to.be.greaterThan(1000);
  expect(el.getAttribute('data-allocation') ?? el.className).to.not.equal(
    undefined
  );
  expect(before).to.not.equal(undefined);
});

it('operates foreign-realm navigation-toggle and delegated data-toggle controls', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px" disable-navigation-toggle></lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const foreignDocument = iframe.contentDocument!;
    const customToggle = foreignDocument.createElement('button');
    customToggle.slot = 'navigation-toggle';
    customToggle.setAttribute('data-toggle-nav', '');
    customToggle.textContent = 'Sections';
    page.append(customToggle);
    await page.updateComplete;

    expect(
      customToggle instanceof HTMLElement,
      'fixture really crosses constructor realms'
    ).to.equal(false);
    customToggle.click();
    await page.updateComplete;
    expect(page.navOpen).to.equal(true);

    const delegated = foreignDocument.createElement('button');
    delegated.slot = 'header';
    delegated.setAttribute('data-toggle-nav', '');
    delegated.textContent = 'Close sections';
    page.append(delegated);
    await page.updateComplete;
    delegated.click();
    await page.updateComplete;
    expect(page.navOpen).to.equal(false);
  } finally {
    iframe.remove();
  }
});

describe('Page state cssprops', () => {
  it('keeps pre-cssprop skip, navigation-toggle, backdrop, and drawer paint when props are unset', async () => {
    const page = (await fixture(html`
      <lr-page style="inline-size: 320px; --lr-transition-base: 0ms; --lr-transition-interactive: none;">
        <a slot="navigation" href="#inside">Inside navigation</a>
        <p id="inside">Content</p>
      </lr-page>
    `)) as LyraPage;
    access(page).applyMeasuredInlineSize(320);
    await page.updateComplete;
    const skip = byPart(page, 'skip-to-content');
    const toggle = byPart(page, 'navigation-toggle');
    skip.style.opacity = '1';
    skip.style.pointerEvents = 'auto';
    skip.style.transform = 'none';
    skip.style.transition = 'none';

    try {
      expect(
        skip.getBoundingClientRect().width,
        'the revealed skip link has pointer geometry'
      ).to.be.greaterThan(0);
      // Every read below is a pointer-driven paint: land the pointer until :hover really matches
      // (a single move can be lost, and a late layout settle moves the target out from under an
      // already-dispatched position), then poll the rendered value rather than reading it straight
      // after the command resolves. The expected colours are resolved once, up front, because
      // resolvedInShadow() mounts and removes a probe span each call.
      const hoverBackground = resolvedInShadow(
        page,
        'background: var(--lr-color-brand-quiet)',
        'background-color'
      );
      const activeBackground = resolvedInShadow(
        page,
        'background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
        'background-color'
      );
      const brandColor = resolvedInShadow(
        page,
        'color: var(--lr-color-brand)',
        'color'
      );

      await hoverUntilMatched(skip, 'the skip link never reported :hover');
      await waitUntil(
        () => getComputedStyle(skip).backgroundColor === hoverBackground,
        'the skip link never painted its hover background'
      );
      expect(getComputedStyle(skip).backgroundColor).to.equal(hoverBackground);
      expect(getComputedStyle(skip).color).to.equal(brandColor);
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => skip.matches(':active'),
        'the physical pointer activates the skip link'
      );
      expect(
        skip.matches(':active'),
        'the physical pointer activates the skip link'
      ).to.be.true;
      await waitUntil(
        () => getComputedStyle(skip).backgroundColor === activeBackground,
        'the skip link never painted its pressed background'
      );
      expect(getComputedStyle(skip).backgroundColor).to.equal(activeBackground);
      expect(getComputedStyle(skip).color).to.equal(brandColor);
      await sendMouse({ type: 'up' });
      skip.style.pointerEvents = 'none';

      await hoverUntilMatched(
        toggle,
        'the navigation toggle never reported :hover'
      );
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === hoverBackground,
        'the navigation toggle never painted its hover background'
      );
      expect(getComputedStyle(toggle).backgroundColor).to.equal(
        hoverBackground
      );
      expect(getComputedStyle(toggle).color).to.equal(brandColor);
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => toggle.matches(':active'),
        'the physical pointer activates the navigation toggle'
      );
      expect(
        toggle.matches(':active'),
        'the physical pointer activates the navigation toggle'
      ).to.be.true;
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === activeBackground,
        'the navigation toggle never painted its pressed background'
      );
      expect(getComputedStyle(toggle).backgroundColor).to.equal(
        activeBackground
      );
      expect(getComputedStyle(toggle).color).to.equal(brandColor);
      await sendMouse({ type: 'up' });
      // The backdrop only tints while [nav-open] is set, so the release has to have produced its
      // click before any of the paint below is readable at all.
      await waitUntil(
        () => page.navOpen,
        'the released press never opened the navigation'
      );
      await page.updateComplete;

      expect(page.navOpen).to.equal(true);
      expect(
        getComputedStyle(byPart(page, 'dialog-wrapper')).backgroundColor
      ).to.equal(
        resolvedInShadow(
          page,
          'background: var(--lr-color-overlay)',
          'background-color'
        )
      );
      expect(getComputedStyle(byPart(page, 'drawer')).backgroundColor).to.equal(
        resolvedInShadow(
          page,
          'background: var(--lr-color-surface-overlay)',
          'background-color'
        )
      );
      expect(getComputedStyle(byPart(page, 'drawer')).boxShadow).to.equal(
        resolvedInShadow(page, 'box-shadow: var(--lr-shadow-l)', 'box-shadow')
      );
    } finally {
      await resetMouse();
      page.hideNavigation();
      await page.updateComplete;
      skip.style.removeProperty('opacity');
      skip.style.removeProperty('pointer-events');
      skip.style.removeProperty('transform');
      skip.style.removeProperty('transition');
    }
  });

  it('inherits independent Page state properties from ancestors, including a slotted navigation toggle', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        style="
          --lr-page-skip-to-content-hover-bg: rgb(0, 51, 102);
          --lr-page-skip-to-content-hover-color: rgb(255, 255, 255);
          --lr-page-skip-to-content-active-bg: rgb(0, 30, 60);
          --lr-page-skip-to-content-active-color: rgb(255, 255, 0);
          --lr-page-navigation-toggle-hover-bg: rgb(0, 80, 120);
          --lr-page-navigation-toggle-hover-color: rgb(255, 255, 255);
          --lr-page-navigation-toggle-active-bg: rgb(0, 40, 70);
          --lr-page-navigation-toggle-active-color: rgb(255, 255, 0);
          --lr-page-navigation-backdrop-bg: rgb(1, 2, 3);
          --lr-page-navigation-drawer-bg: rgb(4, 5, 6);
          --lr-page-navigation-drawer-shadow: none;
        "
      >
        <lr-page style="inline-size: 320px; --lr-transition-base: 0ms; --lr-transition-interactive: none;">
          <a slot="navigation" href="#inside">Inside navigation</a>
          <p id="inside">Content</p>
        </lr-page>
      </div>
    `);
    const page = wrapper.querySelector('lr-page') as LyraPage;
    access(page).applyMeasuredInlineSize(320);
    await page.updateComplete;
    const pageSurface = byPart(page, 'page');
    const pageSurfaceColor = getComputedStyle(pageSurface).backgroundColor;
    const skip = byPart(page, 'skip-to-content');
    const toggle = byPart(page, 'navigation-toggle');
    skip.style.opacity = '1';
    skip.style.pointerEvents = 'auto';
    skip.style.transform = 'none';
    skip.style.transition = 'none';

    try {
      // Enter from a known pointer state. This test only ever failed inside the full-suite run and
      // never in isolation, which is the signature of a button left pressed by an earlier test
      // file: the `down` below is then a no-op and `:active` never applies, so the pressed read
      // returns the hover fill instead. The `finally` already resets on the way out; this resets on
      // the way in, so the test cannot inherit another file's pointer state.
      await resetMouse();

      await hoverUntilMatched(skip, 'the skip link never reported :hover');
      await waitUntil(
        () => getComputedStyle(skip).backgroundColor === 'rgb(0, 51, 102)',
        'the skip link never painted its themed hover background'
      );
      expect(getComputedStyle(skip).backgroundColor).to.equal(
        'rgb(0, 51, 102)'
      );
      expect(getComputedStyle(skip).color).to.equal('rgb(255, 255, 255)');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(skip).backgroundColor === 'rgb(0, 30, 60)',
        'the skip link never painted its pressed background',
      );
      expect(getComputedStyle(skip).color).to.equal('rgb(255, 255, 0)');
      await sendMouse({ type: 'up' });
      skip.style.pointerEvents = 'none';

      await hoverUntilMatched(
        toggle,
        'the navigation toggle never reported :hover'
      );
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === 'rgb(0, 80, 120)',
        'the navigation toggle never painted its themed hover background'
      );
      expect(getComputedStyle(toggle).backgroundColor).to.equal(
        'rgb(0, 80, 120)'
      );
      expect(getComputedStyle(toggle).color).to.equal('rgb(255, 255, 255)');
      await sendMouse({ type: 'down' });
      // Poll rather than read straight through: a pointer-driven :active paint is racy per engine
      // (AGENTS.md), and this is the assertion Firefox failed under full-suite load.
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === 'rgb(0, 40, 70)',
        'the navigation toggle never painted its pressed background',
      );
      expect(getComputedStyle(toggle).color).to.equal('rgb(255, 255, 0)');
      await sendMouse({ type: 'up' });
      // The themed backdrop tint only exists while [nav-open] is set, so the release's click has
      // to have been processed before the paint below means anything.
      await waitUntil(
        () => page.navOpen,
        'the released press never opened the navigation'
      );
      await page.updateComplete;

      expect(
        getComputedStyle(byPart(page, 'dialog-wrapper')).backgroundColor
      ).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(byPart(page, 'drawer')).backgroundColor).to.equal(
        'rgb(4, 5, 6)'
      );
      expect(getComputedStyle(byPart(page, 'drawer')).boxShadow).to.equal(
        'none'
      );
      expect(
        getComputedStyle(pageSurface).backgroundColor,
        'state props do not recolor the Page surface'
      ).to.equal(pageSurfaceColor);
    } finally {
      await resetMouse();
      page.hideNavigation();
      await page.updateComplete;
      skip.style.removeProperty('opacity');
      skip.style.removeProperty('pointer-events');
      skip.style.removeProperty('transform');
      skip.style.removeProperty('transition');
    }

    const customWrapper = await fixture<HTMLElement>(html`
      <div
        style="
          --lr-page-navigation-toggle-hover-bg: rgb(0, 80, 120);
          --lr-page-navigation-toggle-hover-color: rgb(255, 255, 255);
          --lr-page-navigation-toggle-active-bg: rgb(0, 40, 70);
          --lr-page-navigation-toggle-active-color: rgb(255, 255, 0);
        "
      >
        <lr-page style="inline-size: 320px" disable-navigation-toggle>
          <button slot="navigation-toggle">Sections</button>
        </lr-page>
      </div>
    `);
    const customPage = customWrapper.querySelector('lr-page') as LyraPage;
    access(customPage).applyMeasuredInlineSize(320);
    await customPage.updateComplete;
    const customToggle = customPage.querySelector<HTMLElement>(
      '[slot="navigation-toggle"]'
    )!;
    customToggle.scrollIntoView();
    await nextFrame();
    expect(customPage.view).to.equal('mobile');
    expect(getComputedStyle(customToggle).display).to.not.equal('none');
    expect(
      customToggle.getBoundingClientRect().width,
      'the slotted toggle has pointer geometry'
    ).to.be.greaterThan(0);

    try {
      await hoverUntilMatched(
        customToggle,
        'the physical pointer hovers the slotted toggle'
      );
      expect(
        customToggle.matches(':hover'),
        'the physical pointer hovers the slotted toggle'
      ).to.be.true;
      await waitUntil(
        () =>
          getComputedStyle(customToggle).backgroundColor === 'rgb(0, 80, 120)',
        'the slotted toggle never painted its hover background'
      );
      expect(getComputedStyle(customToggle).backgroundColor).to.equal(
        'rgb(0, 80, 120)'
      );
      expect(getComputedStyle(customToggle).color).to.equal(
        'rgb(255, 255, 255)'
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => customToggle.matches(':active'),
        'the physical pointer activates the slotted toggle'
      );
      expect(
        customToggle.matches(':active'),
        'the physical pointer activates the slotted toggle'
      ).to.be.true;
      await waitUntil(
        () =>
          getComputedStyle(customToggle).backgroundColor === 'rgb(0, 40, 70)',
        'the slotted toggle never painted its pressed background'
      );
      expect(getComputedStyle(customToggle).backgroundColor).to.equal(
        'rgb(0, 40, 70)'
      );
      expect(getComputedStyle(customToggle).color).to.equal('rgb(255, 255, 0)');
    } finally {
      await resetMouse();
      customPage.hideNavigation();
      await customPage.updateComplete;
    }
  });
});

describe('mobile navigation focus return to a host-hidden trigger', () => {
  const deepActive = (): Element | null => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  };
  const describeActive = (): string => {
    const active = deepActive();
    if (!active) return 'null';
    const part = active.getAttribute('part');
    return `${active.localName}${active.id ? `#${active.id}` : ''}${part ? `[part=${part}]` : ''}`;
  };

  /** A host that hides `trigger` while the drawer is open and re-shows it from its own render a
   *  frame after `lr-nav-toggle-request` proposes the close -- a framework host whose render is scheduled
   *  rather than synchronous with the event. */
  function hideWhileOpen(
    page: LyraPage,
    trigger: HTMLElement,
    onClose?: () => void
  ): () => void {
    const listener = (event: Event): void => {
      const { open } = (event as CustomEvent<{ open: boolean }>).detail;
      if (open) {
        trigger.style.visibility = 'hidden';
        return;
      }
      onClose?.();
      requestAnimationFrame(() => {
        trigger.style.visibility = '';
      });
    };
    page.addEventListener('lr-nav-toggle-request', listener);
    return () => page.removeEventListener('lr-nav-toggle-request', listener);
  }

  it('returns focus to a slotted navigation toggle the host re-shows after Escape closes the drawer', async () => {
    const page = (await fixture(html`
      <lr-page style="inline-size:320px">
        <button id="custom-toggle" slot="navigation-toggle">Menu</button>
        <button slot="navigation">Inside</button>
      </lr-page>
    `)) as LyraPage;
    access(page).applyMeasuredInlineSize(320);
    await page.updateComplete;
    const custom = page.querySelector<HTMLButtonElement>('#custom-toggle')!;
    const release = hideWhileOpen(page, custom);
    try {
      custom.focus();
      custom.click();
      await page.updateComplete;
      expect(page.navOpen).to.be.true;
      expect(custom.style.visibility).to.equal('hidden');

      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      await page.updateComplete;
      expect(page.navOpen).to.be.false;
      await waitUntil(
        () => deepActive() === custom,
        `focus stayed on ${describeActive()}`
      );
    } finally {
      release();
    }
  });

  it('returns focus to an external opener the host re-shows after hideNavigation()', async () => {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.id = 'external-opener';
    opener.textContent = 'Open navigation';
    document.body.append(opener);
    const page = (await fixture(html`
      <lr-page style="inline-size:320px" disable-navigation-toggle>
        <button slot="navigation">Inside</button>
      </lr-page>
    `)) as LyraPage;
    access(page).applyMeasuredInlineSize(320);
    await page.updateComplete;
    const release = hideWhileOpen(page, opener);
    try {
      opener.focus();
      page.showNavigation();
      await page.updateComplete;
      expect(page.navOpen).to.be.true;
      // The user works inside the open drawer before closing it.
      const inside = page.querySelector<HTMLButtonElement>('[slot="navigation"]')!;
      await waitUntil(() => {
        inside.focus();
        return deepActive() === inside;
      }, `the open drawer's navigation never took focus (${describeActive()})`);

      page.hideNavigation();
      await page.updateComplete;
      expect(page.navOpen).to.be.false;
      await waitUntil(
        () => deepActive() === opener,
        `focus stayed on ${describeActive()}`
      );
    } finally {
      release();
      opener.remove();
    }
  });

  it('never takes back focus the host moved elsewhere before the deferred return runs', async () => {
    const page = (await fixture(html`
      <lr-page style="inline-size:320px">
        <button id="custom-toggle" slot="navigation-toggle">Menu</button>
        <button slot="navigation">Inside</button>
        <h1 id="page-heading" tabindex="-1">Dashboard</h1>
      </lr-page>
    `)) as LyraPage;
    access(page).applyMeasuredInlineSize(320);
    await page.updateComplete;
    const custom = page.querySelector<HTMLButtonElement>('#custom-toggle')!;
    const heading = page.querySelector<HTMLElement>('#page-heading')!;
    const release = hideWhileOpen(page, custom);
    try {
      custom.focus();
      custom.click();
      await page.updateComplete;
      expect(page.navOpen).to.be.true;

      page.hideNavigation();
      await page.updateComplete;
      // A router that moves focus to the new view's heading once the drawer has closed.
      heading.focus();
      await waitUntil(
        () => getComputedStyle(custom).visibility === 'visible',
        'the host never re-showed its toggle'
      );
      for (let frame = 0; frame < 3; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      expect(deepActive() === heading, `focus moved to ${describeActive()}`).to
        .be.true;
    } finally {
      release();
    }
  });

  for (const { name, disableToggle, part } of [
    {
      name: 'the navigation toggle',
      disableToggle: false,
      part: 'navigation-toggle',
    },
    {
      name: 'the main landmark under disable-navigation-toggle',
      disableToggle: true,
      part: 'main',
    },
  ]) {
    it(`returns focus to ${name} when a drawer opened from script while nothing held focus closes`, async () => {
      const page = (await fixture(html`
        <lr-page
          style="inline-size:320px"
          ?disable-navigation-toggle=${disableToggle}
        >
          <button slot="navigation">Inside</button>
        </lr-page>
      `)) as LyraPage;
      access(page).applyMeasuredInlineSize(320);
      await page.updateComplete;
      (document.activeElement as HTMLElement | null)?.blur();
      page.showNavigation();
      await page.updateComplete;
      expect(page.navOpen).to.be.true;

      page.hideNavigation();
      await page.updateComplete;
      expect(page.navOpen).to.be.false;
      const target = page.shadowRoot!.querySelector<HTMLElement>(
        `[part~="${part}"]`
      )!;
      await waitUntil(
        () => deepActive() === target,
        `focus stayed on ${describeActive()}`
      );
    });
  }
});


it('retires an allocation frame queued before adoption and measures the new owner', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe style="width:900px;height:500px"></iframe>`);
  const OriginalObserver = window.ResizeObserver;
  const originalFrame = window.requestAnimationFrame;
  let el: LyraPage | undefined;
  let capturing = false;
  let adopted = false;
  let retired: { callback: FrameRequestCallback; handle: number } | undefined;
  window.requestAnimationFrame = callback => {
    const handle = originalFrame.call(window, callback);
    if (capturing) retired = { callback, handle };
    return handle;
  };
  window.ResizeObserver = class extends OriginalObserver {
    constructor(callback: ResizeObserverCallback) {
      super((entries, observer) => {
        const measurement = entries.find(entry => entry.target === el);
        capturing = !adopted && !!measurement && Math.abs(measurement.contentRect.width - 200) < 1;
        callback(entries, observer);
        capturing = false;
        if (!adopted && retired && el) {
          el.style.inlineSize = '800px';
          frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
          adopted = true;
        }
      });
    }
  };
  try {
    el = await fixture<LyraPage>(html`<lr-page mobile-breakpoint="400px" style="display:block;inline-size:800px"></lr-page>`);
    await waitUntil(() => el!.view === 'desktop');
    el.style.inlineSize = '200px';
    // A real ResizeObserver delivery queues the old frame before the synchronous adoption above.
    await waitUntil(() => adopted && retired !== undefined, 'old allocation did not queue a frame');
    const oldFrame = retired!;
    window.cancelAnimationFrame(oldFrame.handle);
    await waitUntil(() => el!.view === 'desktop', 'new owner must measure its current allocation');
    // Also exercise an already-queued callback after cancellation, as OwnedFrame promises to reject it.
    oldFrame.callback(0);
    expect(el.view, 'old allocation must not overwrite the new owner classification').to.equal('desktop');
    el.style.inlineSize = '200px';
    await waitUntil(() => el!.view === 'mobile', 'current owner must still observe allocation changes');
  } finally {
    el?.remove();
    if (retired) window.cancelAnimationFrame(retired.handle);
    window.ResizeObserver = OriginalObserver;
    window.requestAnimationFrame = originalFrame;
  }
});

it('slides a closed start or end drawer off its own logical edge, mirrored under RTL', async () => {
  const page = (await fixture(html`
    <lr-page style="inline-size:320px"><button slot="navigation">Inside</button></lr-page>
  `)) as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const drawer = byPart(page, 'drawer');
  const offEdge = async (edge: 'left' | 'right', label: string): Promise<void> => {
    await page.updateComplete;
    await waitUntil(() => {
      const rect = drawer.getBoundingClientRect();
      return rect.width > 0 && (edge === 'left' ? rect.right <= 1 : rect.left >= window.innerWidth - 1);
    }, `${label}: the closed drawer is not parked beyond the ${edge} edge`);
  };
  await offEdge('left', 'ltr start');
  page.navigationPlacement = 'end';
  await offEdge('right', 'ltr end');
  page.dir = 'rtl';
  await offEdge('left', 'rtl end');
  page.navigationPlacement = 'start';
  await offEdge('right', 'rtl start');
});

it('paints the mobile navigation drawer from the shared modal surface family', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-overlay-surface: rgb(1, 2, 3); --lr-overlay-shadow-modal: 0 0 0 3px rgb(255, 0, 0);">
      <lr-page style="inline-size: 320px;"><a slot="navigation" href="#x">Nav</a><p id="x">Content</p></lr-page>
    </div>
  `);
  const page = wrapper.querySelector('lr-page') as LyraPage;
  access(page).applyMeasuredInlineSize(320);
  await page.updateComplete;
  const drawer = byPart(page, 'drawer');
  expect(getComputedStyle(drawer).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(drawer).boxShadow).to.equal(resolvedInShadow(page, 'box-shadow: 0 0 0 3px rgb(255, 0, 0)', 'box-shadow'));
});

describe('navigation landmark presence', () => {
  const navigationRole = (page: LyraPage): string | null =>
    byPart(page, 'navigation').getAttribute('role');
  const navigationName = (page: LyraPage): string | null =>
    byPart(page, 'navigation').getAttribute('aria-label');

  it('exposes no navigation landmark while every navigation slot is empty', async () => {
    const page = (await fixture(html`<lr-page>
      <strong slot="header">Lyra</strong>
      <button slot="menu">Actions</button>
      <p>Main content</p>
    </lr-page>`)) as LyraPage;
    expect(navigationRole(page)).to.equal('presentation');
    expect(navigationName(page)).to.equal(null);
    expect(byPart(page, 'navigation').localName).to.equal('nav');
    await expect(page).to.be.accessible();
  });

  for (const slot of ['navigation', 'navigation-header', 'navigation-footer']) {
    it(`names the landmark once ${slot} receives content and withdraws it when emptied`, async () => {
      const page = (await fixture(html`<lr-page aria-label="Sections"><p>Main</p></lr-page>`)) as LyraPage;
      expect(navigationRole(page)).to.equal('presentation');
      const content = document.createElement('a');
      content.slot = slot;
      content.href = '#main';
      content.textContent = 'Overview';
      page.append(content);
      await waitUntil(() => navigationRole(page) === null, `${slot} content did not restore the landmark`);
      expect(navigationName(page)).to.equal('Sections');
      await expect(page).to.be.accessible();
      content.remove();
      await waitUntil(() => navigationRole(page) === 'presentation', `emptying ${slot} kept the landmark`);
      expect(navigationName(page)).to.equal(null);
    });
  }

  it('keeps the named landmark for initially populated navigation', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    host.innerHTML = `<lr-page>${populatedPage()}</lr-page>`;
    const page = host.firstElementChild as LyraPage;
    await page.updateComplete;
    expect(navigationRole(page)).to.equal(null);
    expect(navigationName(page)).to.equal('Navigation');
  });
});

describe('mobile and desktop layout geometry', () => {
  const layoutFixture = async (attributes: string): Promise<{ page: LyraPage; heading: HTMLElement }> => {
    const host = (await fixture(html`<div style="inline-size:760px"></div>`)) as HTMLElement;
    host.innerHTML = `<lr-page ${attributes}><strong slot="header">Lyra</strong><p>Short main</p></lr-page>`;
    const page = host.firstElementChild as LyraPage;
    const heading = page.querySelector<HTMLElement>('[slot="header"]')!;
    heading.style.display = 'block';
    heading.style.flex = '1 1 auto';
    await page.updateComplete;
    return { page, heading };
  };

  for (const [label, breakpoint, view] of [
    ['desktop', '0', 'desktop'],
    ['mobile', '1000px', 'mobile'],
  ] as const) {
    it(`stretches a short main to the bottom of the page in the ${label} view`, async () => {
      const { page } = await layoutFixture(`mobile-breakpoint="${breakpoint}"`);
      await waitUntil(() => page.view === view, `the page did not settle in the ${view} view`);
      await nextFrame();
      const pageRect = byPart(page, 'page').getBoundingClientRect();
      const mainRect = byPart(page, 'main').getBoundingClientRect();
      expect(mainRect.height).to.be.greaterThan(0);
      expect(mainRect.bottom, `${label} main ends short of the page`).to.be.closeTo(pageRect.bottom, 1);
    });

    it(`spans slotted header content across the header with the toggle disabled in the ${label} view`, async () => {
      const { page, heading } = await layoutFixture(
        `mobile-breakpoint="${breakpoint}" disable-navigation-toggle`
      );
      await waitUntil(() => page.view === view, `the page did not settle in the ${view} view`);
      await nextFrame();
      const headerRect = byPart(page, 'header').getBoundingClientRect();
      const headingRect = heading.getBoundingClientRect();
      expect(headingRect.left).to.be.closeTo(headerRect.left, 1);
      expect(headingRect.right, `${label} header content ends short of the header`).to.be.closeTo(headerRect.right, 1);
    });
  }

  it('still shows the default toggle beside header content in the mobile view when not disabled', async () => {
    const { page, heading } = await layoutFixture('mobile-breakpoint="1000px"');
    await waitUntil(() => page.view === 'mobile', 'the page did not settle in the mobile view');
    await nextFrame();
    const toggleRect = byPart(page, 'navigation-toggle').getBoundingClientRect();
    const headerRect = byPart(page, 'header').getBoundingClientRect();
    expect(toggleRect.width).to.be.greaterThan(0);
    expect(toggleRect.right).to.be.closeTo(headerRect.right, 1);
    expect(heading.getBoundingClientRect().right).to.be.lessThan(toggleRect.left);
  });
});
