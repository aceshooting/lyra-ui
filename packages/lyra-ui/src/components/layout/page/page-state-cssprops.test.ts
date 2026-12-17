import { nextFrame, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-page.js';
import type { LyraPage } from '../../lr-page.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { loopErrors, access, byPart, composedPageToggleTag } from '../../../../test/page-fixtures.js';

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
