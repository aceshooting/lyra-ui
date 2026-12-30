import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import { LATE_FAMILY, addLateFont, fontListenersLeft } from '../../../../test/late-font.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import type { LyraNavigationMenuItem } from '../../lr-navigation-menu-item.js';
import '../../lr-navigation-menu.js';
import '../../lr-icon.js';

ignoreResizeObserverLoopErrors('auto collapse toggles host block size');

interface AutoFixture {
  frame: HTMLDivElement;
  menu: LyraNavigationMenu;
}

async function autoFixture(width: number, dir = 'ltr', breakpoint: string | null = 'auto'): Promise<AutoFixture> {
  const frame = await fixture<HTMLDivElement>(html`<div dir=${dir} style="inline-size:${width}px">
    <lr-navigation-menu mobile-breakpoint=${breakpoint ?? nothing} style="--lr-navigation-menu-auto-collapse-margin: 24px">
      <lr-navigation-menu-item href="#a">Documentation</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#b">Components</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#c">Design tokens</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#d">Changelog</lr-navigation-menu-item>
    </lr-navigation-menu>
  </div>`);
  const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  await menu.updateComplete;
  await settle();
  return { frame, menu };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) await nextFrame();
}

/** The one-row natural inline size, read while the bar layout is showing. */
function naturalRow(menu: LyraNavigationMenu): number {
  const items = [...menu.querySelectorAll('lr-navigation-menu-item')];
  const list = menu.shadowRoot!.querySelector<HTMLElement>('[part~="list"]')!;
  const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
  return items.reduce((sum, item) => sum + item.getBoundingClientRect().width, 0) + gap * (items.length - 1);
}

for (const dir of ['ltr', 'rtl']) {
  describe(`lr-navigation-menu mobile-breakpoint="auto" (${dir})`, () => {
    it('collapses when the labels do not fit on one row and expands when they do', async () => {
      const { frame, menu } = await autoFixture(160, dir);
      await waitUntil(() => menu.collapsed, 'a narrow menu should collapse');
      expect(menu.shadowRoot!.querySelectorAll('[part="toggle"]').length).to.equal(1);
      frame.style.inlineSize = '2000px';
      await waitUntil(() => !menu.collapsed, 'a wide menu should expand');
      const tops = new Set([...menu.querySelectorAll('lr-navigation-menu-item')].map(item => Math.round(item.getBoundingClientRect().top)));
      expect(tops.size, 'the expanded bar is one row').to.equal(1);
    });

    it('keeps its layout inside the hysteresis band and expands only past the margin', async () => {
      const { frame, menu } = await autoFixture(2000, dir);
      expect(menu.collapsed).to.equal(false);
      const needed = naturalRow(menu);
      frame.style.inlineSize = `${Math.floor(needed - 2)}px`;
      await waitUntil(() => menu.collapsed, 'one row no longer fits');
      let flips = 0;
      const record = (): void => { flips += 1; };
      const observer = new MutationObserver(record);
      observer.observe(menu.shadowRoot!, { childList: true, subtree: true });
      // Inside the band (needed .. needed + 24px margin): stays collapsed through several frames.
      frame.style.inlineSize = `${Math.ceil(needed + 8)}px`;
      await settle();
      await aTimeout(50);
      await settle();
      observer.disconnect();
      expect(menu.collapsed, 'still collapsed inside the band').to.equal(true);
      expect(flips, 'no layout flips inside the band').to.equal(0);
      frame.style.inlineSize = `${Math.ceil(needed + 30)}px`;
      await waitUntil(() => !menu.collapsed, 'expands once available clears needed + margin');
      await settle();
      expect(menu.collapsed, 'stays expanded at needed + margin').to.equal(false);
    });

    it('re-evaluates when an item label changes, in either layout', async () => {
      const { menu } = await autoFixture(2000, dir);
      const needed = naturalRow(menu);
      menu.parentElement!.style.inlineSize = `${Math.ceil(needed + 40)}px`;
      await settle();
      expect(menu.collapsed).to.equal(false);
      const label = menu.querySelector('lr-navigation-menu-item')!;
      label.textContent = 'A considerably longer documentation label';
      await waitUntil(() => menu.collapsed, 'a longer label should collapse the menu');
      label.textContent = 'Docs';
      await waitUntil(() => !menu.collapsed, 'a shorter label should expand the collapsed menu');
    });
  });
}

it('mobile-breakpoint="auto" re-evaluates when an item is added or the mode is removed', async () => {
  const { frame, menu } = await autoFixture(2000);
  frame.style.inlineSize = `${Math.ceil(naturalRow(menu) + 40)}px`;
  await settle();
  expect(menu.collapsed).to.equal(false);
  const extra = document.createElement('lr-navigation-menu-item');
  extra.setAttribute('href', '#e');
  extra.textContent = 'Accessibility guidelines';
  menu.append(extra);
  await waitUntil(() => menu.collapsed, 'an added item should collapse the menu');
  menu.mobileBreakpoint = undefined;
  await menu.updateComplete;
  await waitUntil(() => !menu.collapsed, 'removing the mode leaves the collapsed layout');
});

it('leaves an unset mobile-breakpoint never collapsing, with a wrapping row', async () => {
  const { menu } = await autoFixture(160, 'ltr', null);
  expect(menu.hasAttribute('mobile-breakpoint')).to.equal(false);
  expect(menu.collapsed).to.equal(false);
  expect(menu.shadowRoot!.querySelectorAll('[part="toggle"]').length).to.equal(0);
  const tops = new Set([...menu.querySelectorAll('lr-navigation-menu-item')].map(item => Math.round(item.getBoundingClientRect().top)));
  expect(tops.size, 'the unset row wraps').to.be.greaterThan(1);
  expect(menu.shadowRoot!.querySelector('[part="list"]')!.hasAttribute('data-measure')).to.equal(false);
});

/** Brand and actions beside the menu in the header row take this much of its inline size. */
const CHROME = 360;

interface HeaderFixture {
  header: HTMLDivElement;
  menu: LyraNavigationMenu;
}

/** A desktop app header: brand, the menu, actions; five links with a start icon and short labels. */
async function headerFixture(width: number, zoom = 1, padding?: string): Promise<HeaderFixture> {
  const root = await fixture<HTMLDivElement>(html`<div style="zoom:${zoom}">
    <div style="display:flex;align-items:center;inline-size:${width}px">
      <div style="flex:none;inline-size:160px">Brand</div>
      <lr-navigation-menu
        mobile-breakpoint="auto"
        style="--lr-navigation-menu-auto-collapse-margin: 0${padding ? `; --lr-navigation-menu-item-padding-inline: ${padding}` : ''}"
      >
        ${['Home', 'Projects', 'Reports', 'Team', 'Settings'].map(
          label => html`<lr-navigation-menu-item href="#${label}"><lr-icon slot="start" name="check"></lr-icon>${label}</lr-navigation-menu-item>`,
        )}
      </lr-navigation-menu>
      <div style="flex:none;inline-size:200px">Actions</div>
    </div>
  </div>`);
  const header = root.firstElementChild as HTMLDivElement;
  const menu = header.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  await menu.updateComplete;
  await settle();
  return { header, menu };
}

/** The expanded row's real inline size in layout px (item boxes plus gaps), immune to CSS zoom. */
function layoutRow(menu: LyraNavigationMenu): number {
  const items = [...menu.querySelectorAll('lr-navigation-menu-item')];
  const list = menu.shadowRoot!.querySelector<HTMLElement>('[part~="list"]')!;
  const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
  return items.reduce((sum, item) => sum + Number.parseFloat(getComputedStyle(item).inlineSize), 0) + gap * (items.length - 1);
}

function oneRow(menu: LyraNavigationMenu): boolean {
  const tops = new Set([...menu.querySelectorAll('lr-navigation-menu-item')].map(item => Math.round(item.getBoundingClientRect().top)));
  return tops.size === 1;
}

for (const zoom of [1, 1.25, 0.8]) {
  describe(`lr-navigation-menu mobile-breakpoint="auto" in an app header (zoom ${zoom})`, () => {
    it('stays expanded while the icon row fits and collapses only once it overflows', async () => {
      const { header, menu } = await headerFixture(2000, zoom);
      expect(menu.collapsed).to.equal(false);
      const needed = layoutRow(menu);
      header.style.inlineSize = `${Math.ceil(needed) + 3 + CHROME}px`;
      await settle();
      await aTimeout(30);
      await settle();
      expect(menu.collapsed, `a row of ${needed}px fits ${Math.ceil(needed) + 3}px`).to.equal(false);
      expect(oneRow(menu), 'the expanded items share one row').to.equal(true);
      header.style.inlineSize = `${Math.floor(needed) - 1 + CHROME}px`;
      await waitUntil(() => menu.collapsed, 'a row 1px too wide collapses');
      header.style.inlineSize = `${Math.ceil(needed) + 3 + CHROME}px`;
      await waitUntil(() => !menu.collapsed, 'the fitting row expands again with a zero margin');
      let flips = 0;
      const observer = new MutationObserver(() => { flips += 1; });
      observer.observe(menu.shadowRoot!, { childList: true, subtree: true });
      await settle();
      await aTimeout(50);
      await settle();
      observer.disconnect();
      expect(menu.collapsed, 'stays expanded').to.equal(false);
      expect(flips, 'no layout flips once settled').to.equal(0);
    });

    it('expands when a menu that started narrow is resized until the row just fits', async () => {
      const wide = await headerFixture(2000, zoom);
      const needed = layoutRow(wide.menu);
      const { header, menu } = await headerFixture(CHROME + 120, zoom);
      await waitUntil(() => menu.collapsed, 'a narrow header collapses');
      header.style.inlineSize = `${Math.ceil(needed) + 3 + CHROME}px`;
      await waitUntil(() => !menu.collapsed, 'the row fits once the header widens');
      await settle();
      expect(oneRow(menu)).to.equal(true);
    });
  });
}

it('mobile-breakpoint="auto" re-measures a collapsed menu whose items shrink without a resize', async () => {
  const { header, menu } = await headerFixture(CHROME + 700, 1, '80px');
  await waitUntil(() => menu.collapsed, 'wide item padding overflows the row');
  const list = menu.shadowRoot!.querySelector<HTMLElement>('[part~="list"]')!;
  expect(list.hidden).to.equal(true);
  const listStyle = getComputedStyle(list);
  expect(listStyle.display === 'none' || listStyle.visibility === 'hidden', 'the collapsed list stays invisible').to.equal(true);
  const host = menu.getBoundingClientRect();
  const probe = list.getBoundingClientRect();
  expect(probe.right <= host.right + 0.5, 'the hidden row overflows toward the start edge only').to.equal(true);
  expect(probe.bottom <= host.bottom + 0.5, 'and never below the menu').to.equal(true);
  menu.style.setProperty('--lr-navigation-menu-item-padding-inline', '8px');
  await waitUntil(() => !menu.collapsed, 'narrower items fit the unchanged header');
  expect(header.style.inlineSize).to.equal(`${CHROME + 700}px`);
});

describe('lr-navigation-menu mobile-breakpoint="auto" with collapsed-only item styles', () => {
  let sheet: HTMLStyleElement | undefined;

  beforeEach(() => {
    // Application styles that show a start icon only in the folded list.
    sheet = document.createElement('style');
    sheet.textContent = `
      lr-navigation-menu:state(collapsed) lr-navigation-menu-item .folded-icon { display: inline-block; inline-size: 48px; block-size: 1em; }
      lr-navigation-menu:not(:state(collapsed)) lr-navigation-menu-item .folded-icon { display: none; }
    `;
    document.head.append(sheet);
  });

  afterEach(() => {
    sheet?.remove();
    sheet = undefined;
  });

  async function foldedIconHeader(width: number): Promise<HeaderFixture> {
    const root = await fixture<HTMLDivElement>(html`<div style="display:flex;align-items:center;inline-size:${width}px">
      <div style="flex:none;inline-size:160px">Brand</div>
      <lr-navigation-menu mobile-breakpoint="auto" style="--lr-navigation-menu-auto-collapse-margin: 0">
        ${['Home', 'Projects', 'Reports', 'Team', 'Settings'].map(
          label => html`<lr-navigation-menu-item href="#${label}"><span slot="start" class="folded-icon"></span>${label}</lr-navigation-menu-item>`,
        )}
      </lr-navigation-menu>
      <div style="flex:none;inline-size:200px">Actions</div>
    </div>`);
    const menu = root.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    await menu.updateComplete;
    await settle();
    return { header: root, menu };
  }

  it('measures the expanded row without the collapsed-only icons and unfolds once it fits', async () => {
    const wide = await foldedIconHeader(2000);
    expect(wide.menu.collapsed).to.equal(false);
    const needed = layoutRow(wide.menu);
    const { header, menu } = await foldedIconHeader(CHROME + 120);
    await waitUntil(() => menu.collapsed, 'a narrow header collapses');
    header.style.inlineSize = `${Math.ceil(needed) + 3 + CHROME}px`;
    await waitUntil(() => !menu.collapsed, `the ${needed}px words-only row fits ${Math.ceil(needed) + 3}px`);
    expect(oneRow(menu), 'the expanded items share one row').to.equal(true);
    let flips = 0;
    const observer = new MutationObserver(() => { flips += 1; });
    observer.observe(menu.shadowRoot!, { childList: true, subtree: true });
    await settle();
    await aTimeout(50);
    await settle();
    observer.disconnect();
    expect(menu.collapsed, 'stays expanded').to.equal(false);
    expect(flips, 'no layout flips once settled').to.equal(0);
    header.style.inlineSize = `${Math.floor(needed) - 1 + CHROME}px`;
    await waitUntil(() => menu.collapsed, 'a row 1px too wide still collapses');
  });

  it('lifts the collapsed state for the measurement even when the state set reads back empty', async () => {
    // WebKit can collect a CustomStateSet's script wrapper under memory pressure; the replacement
    // then answers has() with false although :state() still matches. Model that with a stub.
    const wide = await foldedIconHeader(2000);
    const needed = layoutRow(wide.menu);
    const { header, menu } = await foldedIconHeader(CHROME + 120);
    await waitUntil(() => menu.collapsed, 'a narrow header collapses');
    const proto = CustomStateSet.prototype;
    const has = Object.getOwnPropertyDescriptor(proto, 'has')!;
    Object.defineProperty(proto, 'has', { ...has, value: () => false });
    try {
      header.style.inlineSize = `${CHROME + 140}px`;
      await settle();
      await settle();
      expect(menu.collapsed, 'still too narrow').to.equal(true);
      expect(menu.matches(':state(collapsed)'), 'a measurement restores the collapsed state').to.equal(true);
      header.style.inlineSize = `${Math.ceil(needed) + 3 + CHROME}px`;
      await waitUntil(() => !menu.collapsed, `the ${needed}px words-only row fits ${Math.ceil(needed) + 3}px`);
      expect(menu.matches(':state(collapsed)'), 'the expanded menu drops the collapsed state').to.equal(false);
    } finally {
      Object.defineProperty(proto, 'has', has);
    }
  });
});

for (const mode of ['icons', 'labels'] as const) {
  it(`measures the ${mode} compact row before collapsing and restores it with hysteresis`, async () => {
    const { header, menu } = await headerFixture(1800);
    menu.setAttribute('auto-compact', mode);
    menu.style.setProperty('--lr-navigation-menu-auto-collapse-margin', '12px');
    const item = menu.querySelector('lr-navigation-menu-item')!;
    const root = item.shadowRoot!;
    const label = root.querySelector<HTMLElement>('[part="label"]')!;
    const icon = root.querySelector<HTMLElement>('[part="start"]')!;
    await settle();
    const full = layoutRow(menu);
    header.style.inlineSize = `${CHROME + full - 4}px`;
    await waitUntil(() => menu.matches(':state(compact)'), 'compact row should fit');
    expect(menu.collapsed).to.equal(false);
    expect(menu.shadowRoot!.querySelectorAll('[part~="list-compact"]').length).to.equal(1);
    if (mode === 'icons') {
      expect(label.offsetWidth).to.be.at.most(1);
      const base = root.querySelector<HTMLElement>('[part~="base"]')!;
      expect(base.title).to.equal('Home');
      expect(base.getAttribute('aria-label')).to.equal('Home');
      await expect(menu).to.be.accessible();
      item.lastChild!.textContent = 'Welcome home';
      await waitUntil(() => root.querySelector<HTMLElement>('[part~="base"]')!.title === 'Welcome home');
      item.lastChild!.textContent = 'Home';
      const decorative = document.createElement('span');
      decorative.setAttribute('aria-hidden', 'true');
      decorative.textContent = '★';
      item.append(decorative);
      await waitUntil(() => base.title !== 'Welcome home');
      expect(base.title).to.equal('Home');
      expect(base.getAttribute('aria-label')).to.equal('Home');
      decorative.remove();
    } else {
      expect(getComputedStyle(icon).display).to.equal('none');
      expect(label.offsetWidth).to.be.greaterThan(1);
    }
    const compact = layoutRow(menu);
    header.style.inlineSize = `${CHROME + compact - 3}px`;
    await waitUntil(() => menu.collapsed);
    expect(menu.matches(':state(compact)')).to.equal(false);
    header.style.inlineSize = `${CHROME + compact + 4}px`;
    await settle();
    expect(menu.collapsed).to.equal(true);
    header.style.inlineSize = `${CHROME + compact + 16}px`;
    await waitUntil(() => menu.matches(':state(compact)'));
    header.style.inlineSize = `${CHROME + full + 4}px`;
    await settle();
    expect(menu.matches(':state(compact)')).to.equal(true);
    header.style.inlineSize = `${CHROME + full + 16}px`;
    await waitUntil(() => !menu.matches(':state(compact)') && !menu.collapsed);
    expect(root.querySelector<HTMLElement>('[part~="base"]')!.title).to.equal('');
  });
}

it('names an icon-only item added while the compact icons row is showing', async () => {
  const { header, menu } = await headerFixture(1800);
  menu.setAttribute('auto-compact', 'icons');
  await settle();
  header.style.inlineSize = `${CHROME + layoutRow(menu) - 4}px`;
  await waitUntil(() => menu.matches(':state(compact)'), 'compact row should fit');
  const added = document.createElement('lr-navigation-menu-item') as LyraNavigationMenuItem;
  added.href = '#inbox';
  added.innerHTML = '<span slot="start" aria-hidden="true">*</span>Inbox';
  menu.append(added);
  await added.updateComplete;
  await settle();
  expect(menu.matches(':state(compact)')).to.equal(true);
  const addedBase = added.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  expect(addedBase.title).to.equal('Inbox');
  expect(addedBase.getAttribute('aria-label')).to.equal('Inbox');
});

it('retains the label for an item without an icon and ignores compact mode outside auto', async () => {
  const { header, menu } = await headerFixture(1800);
  const item = menu.querySelector('lr-navigation-menu-item')!;
  item.querySelector('[slot="start"]')!.remove();
  menu.autoCompact = 'icons';
  await settle();
  header.style.inlineSize = `${CHROME + layoutRow(menu) - 5}px`;
  await waitUntil(() => menu.matches(':state(compact)'));
  expect(item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!.offsetWidth).to.be.greaterThan(1);
  menu.mobileBreakpoint = '100';
  await waitUntil(() => !menu.matches(':state(compact)'));
  expect(menu.collapsed).to.equal(false);
});

it('reuses the measured bar width while a wide disclosure is open in the collapsed layout', async () => {
  const frame = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 800px">
      <lr-navigation-menu mobile-breakpoint="auto" style="--lr-navigation-menu-auto-collapse-margin: 0">
        <lr-navigation-menu-item id="catalog">
          Product catalog and documentation
          <div slot="panel" style="inline-size: 1200px">Catalog panel</div>
        </lr-navigation-menu-item>
        <lr-navigation-menu-item href="#support">Support and account settings</lr-navigation-menu-item>
      </lr-navigation-menu>
    </div>
  `);
  const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  const catalog = menu.querySelector<LyraNavigationMenuItem>('#catalog')!;
  await settle();
  frame.style.inlineSize = '140px';
  await waitUntil(() => menu.collapsed);
  menu.expanded = true;
  await menu.updateComplete;
  catalog.shadowRoot!.querySelector<HTMLButtonElement>('[part~="base"]')!.click();
  await waitUntil(() => catalog.open);

  frame.style.inlineSize = '800px';
  await waitUntil(() => !menu.collapsed && !catalog.open);
  expect(menu.expanded).to.equal(false);
  expect(menu.shadowRoot!.querySelector('[part="toggle"]') === null).to.equal(true);
});

for (const open of [false, true]) {
  it(`leaves the collapsed layout when a narrower font arrives while its list is ${open ? 'open' : 'closed'}`, async () => {
    // Without the late font every letter is 1.5em wide, with it 0.5em.
    const url = new URL('../../../../test/fixtures/arabic-widths.ttf', import.meta.url).href;
    const wide = document.createElement('style');
    wide.textContent = `@font-face { font-family: 'Lyra Wide Test'; src: url("${url}"); size-adjust: 300%; }`;
    document.head.append(wide);
    await document.fonts.load("16px 'Lyra Wide Test'", 'ب');
    let removeFont: (() => void) | undefined;
    try {
      const frame = await fixture<HTMLDivElement>(html`<div style="inline-size:560px;--lr-font:'${LATE_FAMILY}','Lyra Wide Test'">
        <lr-navigation-menu mobile-breakpoint="auto">
          ${['#a', '#b', '#c'].map(href => html`<lr-navigation-menu-item href=${href}>${'ب'.repeat(10)}</lr-navigation-menu-item>`)}
        </lr-navigation-menu></div>`);
      const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
      await waitUntil(() => menu.collapsed, 'the wide letters do not fit');
      if (open) menu.shadowRoot!.querySelector<HTMLElement>('[part~="toggle"]')!.click();
      await settle();
      expect(menu.expanded).to.equal(open);
      expect(menu.collapsed).to.equal(true);
      removeFont = await addLateFont(false);
      await waitUntil(() => !menu.collapsed, 'the narrow letters fit');
    } finally {
      removeFont?.();
      wide.remove();
    }
  });
}

it('listens for fonts only with an automatic breakpoint and while connected', async () => {
  const { frame, menu } = await autoFixture(400);
  menu.remove();
  expect(await fontListenersLeft(document, async () => { frame.append(menu); await settle(); }), 'connected').to.equal(1);
  menu.remove();
  expect(await fontListenersLeft(document, async () => { frame.append(menu); await settle(); menu.remove(); }), 'removed').to.equal(0);
  menu.mobileBreakpoint = '300px';
  expect(await fontListenersLeft(document, async () => { frame.append(menu); await settle(); }), 'fixed breakpoint').to.equal(0);
});
