import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-page.js';
import type { LyraPage } from '../../lr-page.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';

const part = (el: LyraPage, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

describe('lr-page interactions', () => {
  it('gives the sticky menu and aside an opaque default background', async () => {
    const el = await fixture<LyraPage>(html`<lr-page><nav slot="menu">M</nav><p slot="aside">A</p>Main</lr-page>`);
    expect(getComputedStyle(part(el, 'menu')).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(part(el, 'aside')).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('retints the sticky menu and aside through public tokens', async () => {
    const el = await fixture<LyraPage>(html`<lr-page
      style="--lr-page-menu-bg: rgb(1, 2, 3); --lr-page-aside-bg: rgb(4, 5, 6)"
      ><nav slot="menu">M</nav><p slot="aside">A</p>Main</lr-page
    >`);
    expect(getComputedStyle(part(el, 'menu')).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(part(el, 'aside')).backgroundColor).to.equal('rgb(4, 5, 6)');
  });

  it('leaves the background unpainted when sticky is disabled for the region', async () => {
    const el = await fixture<LyraPage>(html`<lr-page disable-sticky="menu"><nav slot="menu">M</nav>Main</lr-page>`);
    expect(getComputedStyle(part(el, 'menu')).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('renders no aside or footer landmark while their slots are empty', async () => {
    const el = await fixture<LyraPage>(html`<lr-page>Main</lr-page>`);
    for (const name of ['aside', 'footer']) {
      expect(part(el, name).hidden, `${name} hidden`).to.equal(true);
      expect(getComputedStyle(part(el, name)).display).to.equal('none');
    }
  });

  it('renders the aside and footer once their slots have content', async () => {
    const el = await fixture<LyraPage>(html`<lr-page><p slot="aside">A</p><p slot="footer">F</p>Main</lr-page>`);
    for (const name of ['aside', 'footer']) {
      expect(part(el, name).hidden, `${name} hidden`).to.equal(false);
      expect(getComputedStyle(part(el, name)).display).to.not.equal('none');
    }
    el.querySelector('[slot="aside"]')!.remove();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;
    expect(part(el, 'aside').hidden).to.equal(true);
  });
});

it('preserves an explicit navOpen write by a request listener', async () => {
  const el = await fixture<LyraPage>(html`<lr-page>Body</lr-page>`);
  let commits = 0;
  el.addEventListener('lr-nav-toggle-request', () => { el.navOpen = false; });
  el.addEventListener('lr-nav-open-change', () => commits++);
  el.showNavigation();
  await el.updateComplete;
  expect(el.navOpen).to.equal(false);
  expect(commits).to.equal(0);
});

it('classifies a scaled container by its layout width before observer delivery', async () => {
  const saved = window.ResizeObserver;
  Reflect.set(window, 'ResizeObserver', undefined);
  try {
    const wrapper = await fixture<HTMLElement>(html`<div style="transform: scale(0.5)">
      <lr-page style="inline-size: 900px">Content</lr-page>
    </div>`);
    const el = wrapper.querySelector('lr-page')!;
    await el.updateComplete;
    expect(el.view).to.equal('desktop');
  } finally {
    Reflect.set(window, 'ResizeObserver', saved);
  }
});

it('accepts a programmatic accessibleLabel on the navigation', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-page']>(html`<lr-page >Body<a slot="navigation" href="#q">Q4</a></lr-page>`);
  el.accessibleLabel = 'Quarterly results';
  await el.updateComplete;
  const owner = el.shadowRoot!.querySelector('[part~="navigation"]')!;
  expect(owner.getAttribute('aria-label')).to.equal('Quarterly results');
});

it('exposes the header landmark only when the header has content or a mobile toggle', async () => {
  const el = await fixture<LyraPage>(html`<lr-page style="inline-size:1200px">Body</lr-page>`);
  const header = part(el, 'header');
  expect(header.getAttribute('role')).to.equal('presentation');
  const heading = document.createElement('h1');
  heading.slot = 'header';
  heading.textContent = 'Projects';
  el.append(heading);
  await waitUntil(() => header.getAttribute('role') === null, 'the slotted header becomes a landmark');
  heading.remove();
  el.style.inlineSize = '320px';
  await waitUntil(() => el.view === 'mobile', 'mobile navigation appears');
  expect(header.getAttribute('role')).to.equal(null);
});

describe('lr-page disableSticky and nonce', () => {
  it('keeps disableSticky and disable-sticky in sync, defaulting to null', async () => {
    const el = await fixture<LyraPage>(html`<lr-page><nav slot="menu">M</nav>Main</lr-page>`);
    expect(el.disableSticky).to.equal(null);
    expect(el.hasAttribute('disable-sticky')).to.equal(false);
    el.disableSticky = 'menu';
    await el.updateComplete;
    expect(el.getAttribute('disable-sticky')).to.equal('menu');
    expect(getComputedStyle(part(el, 'menu')).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    el.setAttribute('disable-sticky', 'header aside');
    expect(el.disableSticky).to.equal('header aside');
    el.disableSticky = null;
    await el.updateComplete;
    expect(el.hasAttribute('disable-sticky')).to.equal(false);
    expect(getComputedStyle(part(el, 'menu')).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('accepts and reflects nonce without injecting any element', async () => {
    const el = await fixture<LyraPage>(html`<lr-page nonce="abc">Main</lr-page>`);
    expect(el.nonce).to.equal('abc');
    el.nonce = 'def';
    await el.updateComplete;
    expect(el.getAttribute('nonce')).to.equal('def');
    expect(el.shadowRoot!.querySelectorAll('style, script').length).to.equal(0);
  });
});

it('transfers custom-toggle ARIA to a new control inside the same shadow host', async () => {
  const page = await fixture<LyraPage>(html`
    <lr-page without-navigation-toggle style="inline-size:320px">
      <div id="trigger" slot="navigation-toggle"></div>
      <button slot="navigation">Dashboard</button>
    </lr-page>
  `);
  const trigger = page.querySelector<HTMLElement>('#trigger')!;
  const root = trigger.attachShadow({ mode: 'open' });
  const button = (label: string) => {
    const control = document.createElement('button');
    control.textContent = label;
    control.setAttribute('aria-label', label);
    return control;
  };
  const oldControl = button('Navigation');
  root.append(oldControl);
  page.accessibleLabel = 'Page navigation';
  await waitUntil(() => page.view === 'mobile' && oldControl.getAttribute('aria-expanded') === 'false');

  const newControl = button('Sections');
  oldControl.replaceWith(newControl);
  // A page update observes the changed target even though the slotted host is unchanged.
  page.accessibleLabel = 'Dashboard navigation';
  await page.updateComplete;
  expect(oldControl.getAttribute('aria-expanded')).to.equal(null);
  expect(oldControl.getAttribute('aria-label')).to.equal('Navigation');
  expect(newControl.getAttribute('aria-label')).to.equal('Sections');
  expect(newControl.getAttribute('aria-expanded')).to.equal('false');

  newControl.click();
  await waitUntil(() => page.navOpen && newControl.getAttribute('aria-expanded') === 'true');
  page.hideNavigation();
  await waitUntil(() => newControl.getAttribute('aria-expanded') === 'false');
});

it('cancels a navigation request when its listener moves the page', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-page style="inline-size:320px">Main</lr-page><section></section></div>
  `);
  const page = wrapper.querySelector('lr-page')!;
  const destination = wrapper.querySelector('section')!;
  const changes: boolean[] = [];
  page.addEventListener('lr-nav-toggle-request', () => destination.append(page), { once: true });
  page.addEventListener('lr-nav-open-change', ({ detail }) => changes.push(detail.open));

  page.showNavigation();
  await page.updateComplete;
  expect(page.parentElement === destination).to.equal(true);
  expect(page.navOpen).to.equal(false);
  expect(changes).to.deep.equal([]);

  page.showNavigation();
  await page.updateComplete;
  expect(page.navOpen).to.equal(true);
  expect(changes).to.deep.equal([true]);
});

describe('lr-page drawer ownership and resilience', () => {
  const mobilePage = async (content: ReturnType<typeof html>): Promise<LyraPage> => {
    const page = await fixture<LyraPage>(content);
    await waitUntil(() => page.view === 'mobile', 'the page never entered its mobile view');
    return page;
  };

  it('returns focus to the delegated or built-in control that opened the drawer', async () => {
    const page = await mobilePage(html`<lr-page style="inline-size:320px">
      <button id="slotted-toggle" slot="navigation-toggle">Menu</button>
      <button id="delegated-toggle" slot="header" data-toggle-nav>Sections</button>
      <button slot="navigation">Inside</button>
    </lr-page>`);
    // A programmatic click does not focus the control, like a WebKit pointer click.
    page.querySelector<HTMLButtonElement>('#delegated-toggle')!.click();
    await page.updateComplete;
    expect(page.navOpen).to.equal(true);
    page.hideNavigation();
    await page.updateComplete;
    expect(document.activeElement?.id).to.equal('delegated-toggle');

    const plain = await mobilePage(html`<lr-page style="inline-size:320px"><button slot="navigation">Inside</button></lr-page>`);
    part(plain, 'navigation-toggle').click();
    await plain.updateComplete;
    expect(plain.navOpen).to.equal(true);
    plain.hideNavigation();
    await plain.updateComplete;
    expect(plain.shadowRoot!.activeElement?.getAttribute('part') ?? '').to.contain('navigation-toggle');
  });

  it('ignores unavailable data-toggle-nav controls and leaves a nested page its own controls', async () => {
    const outer = await mobilePage(html`<lr-page style="inline-size:320px">
      <button id="unavailable" slot="header" data-toggle-nav aria-disabled="true">Off</button>
      <lr-page style="inline-size:320px">
        <button id="inner-toggle" slot="header" data-toggle-nav>Inner</button>
        <button slot="navigation">Inner link</button>
      </lr-page>
      <button slot="navigation">Outer link</button>
    </lr-page>`);
    const inner = outer.querySelector('lr-page')!;
    await waitUntil(() => inner.view === 'mobile', 'the nested page never entered its mobile view');
    outer.querySelector<HTMLButtonElement>('#unavailable')!.click();
    await outer.updateComplete;
    expect(outer.navOpen).to.equal(false);

    inner.querySelector<HTMLButtonElement>('#inner-toggle')!.click();
    await inner.updateComplete;
    await outer.updateComplete;
    expect([inner.navOpen, outer.navOpen]).to.deep.equal([true, false]);
    inner.hideNavigation();
    await inner.updateComplete;
  });

  it('normalizes removed or unsupported placement and view values and coerces navOpen', async () => {
    const page = await mobilePage(html`<lr-page style="inline-size:320px"><button slot="navigation">Inside</button></lr-page>`);
    const wrapper = part(page, 'dialog-wrapper');
    const drawer = part(page, 'drawer');
    page.removeAttribute('navigation-placement');
    await page.updateComplete;
    expect(page.navigationPlacement).to.equal('start');
    expect(wrapper.hidden).to.equal(true);
    expect(getComputedStyle(wrapper).display).to.equal('none');
    wrapper.hidden = false;
    await waitUntil(() => {
      const rect = drawer.getBoundingClientRect();
      return rect.width > 0 && rect.right <= 1;
    }, 'a closed drawer without a placement attribute is not parked off the start edge');

    page.navigationPlacement = 'end';
    await page.updateComplete;
    page.setAttribute('navigation-placement', 'sideways');
    await page.updateComplete;
    expect(page.navigationPlacement).to.equal('start');
    wrapper.hidden = false;
    await waitUntil(() => drawer.getBoundingClientRect().right <= 1, 'an unsupported placement does not use the start edge');
    wrapper.hidden = true;
    (page as unknown as { navigationPlacement: string }).navigationPlacement = 'diagonal';
    await page.updateComplete;
    expect([page.navigationPlacement, page.getAttribute('navigation-placement')]).to.deep.equal(['start', 'start']);

    page.setAttribute('view', 'tablet');
    await page.updateComplete;
    expect(page.view).to.equal('desktop');

    (page as unknown as { navOpen: unknown }).navOpen = 1;
    expect(page.navOpen).to.equal(true);
    page.navOpen = false;
    await page.updateComplete;
  });

  it('keeps the sticky menu and aside scrollable when measured offsets meet disabled sticky regions', async () => {
    for (const breakpoint of ['0px', '10000px']) {
      const page = await fixture<LyraPage>(html`<lr-page
        auto-sticky-offsets
        disable-sticky="banner header subheader"
        mobile-breakpoint=${breakpoint}
      >
        <div slot="banner">Banner</div>
        <div slot="menu" style="block-size: 5000px">Menu</div>
        <div slot="aside" style="block-size: 5000px">Aside</div>
        Main
      </lr-page>`);
      await page.updateComplete;
      for (const name of ['menu', 'aside']) {
        const region = part(page, name);
        expect(region.scrollHeight > region.clientHeight, `${page.view} ${name} scrolls internally`).to.equal(true);
      }
    }
  });

  it('follows description targets that change while the mobile drawer stays open', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-page style="inline-size:320px" aria-describedby="late-hint"><button slot="navigation">Inside</button></lr-page>
    </div>`);
    const page = wrapper.querySelector('lr-page')!;
    await waitUntil(() => page.view === 'mobile', 'the page never entered its mobile view');
    const drawer = part(page, 'drawer') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
    if (!('ariaDescribedByElements' in drawer)) return;
    page.showNavigation();
    await page.updateComplete;
    const described = (): string => (drawer.ariaDescribedByElements ?? []).map((element) => element.id).join(' ');
    expect(described()).to.equal('');

    const hint = document.createElement('span');
    hint.id = 'late-hint';
    hint.hidden = true;
    wrapper.append(hint);
    await waitUntil(() => described() === 'late-hint', 'a late description target was not related');

    const other = document.createElement('span');
    other.id = 'other-hint';
    other.hidden = true;
    wrapper.append(other);
    page.setAttribute('aria-describedby', 'other-hint');
    await waitUntil(() => described() === 'other-hint', 'a replaced host reference was not followed');

    page.hideNavigation();
    await page.updateComplete;
    expect(described()).to.equal('');
  });

  it('draws a forced-colors drawer edge and keeps disabled custom toggles unpainted on hover', async () => {
    const page = await mobilePage(html`<lr-page style="inline-size:320px" without-navigation-toggle>
      <button id="enabled-toggle" slot="navigation-toggle">Menu</button>
      <button id="disabled-toggle" slot="navigation-toggle" aria-disabled="true">Off</button>
      <button slot="navigation">Inside</button>
    </lr-page>`);
    const hoverFill = resolvedInShadow(page, 'background: var(--lr-color-brand-quiet)', 'background-color');
    try {
      for (const [id, painted] of [['enabled-toggle', true], ['disabled-toggle', false]] as const) {
        const toggle = page.querySelector<HTMLButtonElement>(`#${id}`)!;
        await hoverUntilMatched(toggle, `${id} never reported :hover`);
        expect(getComputedStyle(toggle).backgroundColor === hoverFill, `${id} hover fill`).to.equal(painted);
      }
    } finally {
      await resetMouse();
    }

    page.showNavigation();
    await page.updateComplete;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const edge = getComputedStyle(part(page, 'drawer'));
      expect([edge.borderInlineEndStyle, parseFloat(edge.borderInlineEndWidth) > 0]).to.deep.equal(['solid', true]);
    } finally {
      await setForcedColors('none');
      page.hideNavigation();
      await page.updateComplete;
    }
  });
});
