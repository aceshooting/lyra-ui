import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-page.js';
import type { LyraPage } from '../../lr-page.js';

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
    <lr-page disable-navigation-toggle style="inline-size:320px">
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
