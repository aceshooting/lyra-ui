import { nextFrame, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-page.js';
import type { LyraPage } from '../../lr-page.js';
import { loopErrors, access, byPart, composedPageToggleTag, populatedPage } from '../../../../test/page-fixtures.js';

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

  for (const moved of [true, false]) it(`after a refused toggle, a programmatic opening returns focus to ${moved ? 'the control focused since' : 'the toggle'}`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button id="outside">Open</button>
      <lr-page style="inline-size:320px"><button slot="navigation">Inside</button>Main</lr-page></div>`);
    const page = wrapper.querySelector<LyraPage>('lr-page')!;
    await waitUntil(() => page.view === 'mobile');
    page.addEventListener('lr-nav-toggle-request', (event) => event.preventDefault(), { once: true });
    byPart(page, 'navigation-toggle').click();
    expect(page.navOpen).to.equal(false);
    if (moved) wrapper.querySelector<HTMLElement>('#outside')!.focus();
    page.showNavigation();
    await page.updateComplete;
    expect(page.navOpen).to.equal(true);
    page.hideNavigation();
    await page.updateComplete;
    const expected = moved ? 'button#outside' : 'button[part=navigation-toggle]';
    await waitUntil(() => describeActive() === expected, `focus did not return to ${expected}`);
  });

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
      <lr-page style="inline-size:320px" without-navigation-toggle>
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
      name: 'the main landmark under without-navigation-toggle',
      disableToggle: true,
      part: 'main',
    },
  ]) {
    it(`returns focus to ${name} when a drawer opened from script while nothing held focus closes`, async () => {
      const page = (await fixture(html`
        <lr-page
          style="inline-size:320px"
          ?without-navigation-toggle=${disableToggle}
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
        `mobile-breakpoint="${breakpoint}" without-navigation-toggle`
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
