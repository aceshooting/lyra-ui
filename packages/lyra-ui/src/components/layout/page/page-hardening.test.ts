import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { twoFrames } from '../../../../test/frames.js';
import { trackRenderedStateWatches } from '../../../../test/rendered-state-watches.js';
import '../../lr-page.js';
import '../../lr-icon-button.js';
import type { LyraPage } from '../../lr-page.js';

const part = (el: LyraPage, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

async function mobilePage(template = html`<lr-page mobile-breakpoint="99999px"><a slot="navigation" href="#a">A</a>Main</lr-page>`): Promise<LyraPage> {
  const page = await fixture<LyraPage>(template);
  await waitUntil(() => page.view === 'mobile');
  return page;
}

describe('lr-page reconnect while the mobile drawer is open', () => {
  it('re-resolves the native modal carrier when moved out of an open modal dialog', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><lr-page mobile-breakpoint="99999px"><a slot="navigation" href="#a">A</a>Main</lr-page></dialog>
    </div>`);
    const dialog = wrapper.querySelector('dialog')!;
    const page = wrapper.querySelector<LyraPage>('lr-page')!;
    dialog.showModal();
    try {
      await waitUntil(() => page.view === 'mobile');
      page.navOpen = true;
      await page.updateComplete;
      const carrier = (): HTMLDialogElement | null =>
        page.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
      expect(carrier() !== null).to.equal(false);
      wrapper.append(page);
      await waitUntil(() => carrier()?.matches(':modal') === true, 'the moved page presents through a native carrier');
      expect(page.navOpen).to.equal(true);
    } finally {
      page.navOpen = false;
      await page.updateComplete;
      dialog.close();
    }
  });

  it('forgets openers from the previous document on adoption', async () => {
    const page = await mobilePage();
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.append(opener);
    try {
      opener.focus();
      page.showNavigation();
      await page.updateComplete;
      const state = page as unknown as { navigationOpener: HTMLElement | null; navigationTriggerOwner?: HTMLElement };
      expect(state.navigationOpener?.textContent).to.equal('Open');
      const other = document.implementation.createHTMLDocument('other');
      other.body.append(page);
      expect([state.navigationOpener === null, state.navigationTriggerOwner === undefined]).to.deep.equal([true, true]);
    } finally {
      opener.remove();
    }
  });
});

it('drops a toggle left in the previous document when the open page is adopted', async () => {
  const page = await mobilePage(html`<lr-page mobile-breakpoint="99999px"><a slot="navigation" href="#a">A</a>
    <button data-toggle-nav>Menu</button></lr-page>`);
  const toggle = page.querySelector('button')!;
  toggle.click();
  await page.updateComplete;
  expect(page.navOpen).to.equal(true);
  document.body.append(toggle);
  try {
    document.implementation.createHTMLDocument('other').body.append(page);
    page.hideNavigation();
    await page.updateComplete;
    expect([page.navOpen, document.activeElement === toggle]).to.deep.equal([false, false]);
  } finally { toggle.remove(); }
});

describe('lr-page reflected attribute repair', () => {
  it('repairs invalid view and navigation-placement attributes even when they normalize to the current value', async () => {
    const page = await fixture<LyraPage>(html`<lr-page mobile-breakpoint="0px">Main</lr-page>`);
    await waitUntil(() => page.view === 'desktop');
    page.setAttribute('navigation-placement', 'sideways');
    await page.updateComplete;
    expect(page.navigationPlacement).to.equal('start');
    expect(page.getAttribute('navigation-placement')).to.equal('start');
    page.setAttribute('view', 'tablet');
    await page.updateComplete;
    expect(page.getAttribute('view')).to.equal('desktop');
    (page as unknown as { navigationPlacement: unknown }).navigationPlacement = 'diagonal';
    expect(page.navigationPlacement).to.equal('start');
  });
});

describe('lr-page navigation names', () => {
  it('names the navigation landmark and drawer with the localized fallback for a blank aria-label', async () => {
    const page = await mobilePage(html`<lr-page mobile-breakpoint="99999px" aria-label="   "><a slot="navigation" href="#a">A</a>Main</lr-page>`);
    expect(part(page, 'navigation').getAttribute('aria-label')).to.equal('Navigation');
    page.navOpen = true;
    await page.updateComplete;
    const owner = page.shadowRoot!.querySelector('[data-native-modal-carrier]') ?? part(page, 'drawer');
    expect(owner.getAttribute('aria-label')).to.equal('Navigation');
    page.navOpen = false;
    await page.updateComplete;
  });

  it('gives a custom toggle with a whitespace-only aria-label the localized toggle name', async () => {
    const page = await mobilePage(html`<lr-page mobile-breakpoint="99999px"
      ><button slot="navigation-toggle" aria-label="   ">≡</button><a slot="navigation" href="#a">A</a>Main</lr-page
    >`);
    const toggle = page.querySelector('button')!;
    await waitUntil(() => toggle.getAttribute('aria-expanded') === 'false');
    expect(toggle.getAttribute('aria-label')).to.equal('Toggle navigation');
  });
});

describe('lr-page custom toggle availability', () => {
  afterEach(async () => { await resetMouse(); });

  it('ignores a disabled non-form-associated toggle and a toggle inside an inert ancestor', async () => {
    const page = await mobilePage(html`<lr-page mobile-breakpoint="99999px"
      ><lr-icon-button slot="navigation-toggle" label="Menu" disabled></lr-icon-button
      ><div slot="main-header" inert><button data-toggle-nav>Nav</button></div
      ><a slot="navigation" href="#a">A</a>Main</lr-page
    >`);
    page.querySelector('lr-icon-button')!.click();
    page.querySelector<HTMLButtonElement>('[data-toggle-nav]')!.click();
    await page.updateComplete;
    expect(page.navOpen).to.equal(false);
  });

  it('toggles through a custom toggle forwarded from another shadow slot', async () => {
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML =
      '<lr-page mobile-breakpoint="99999px"><slot name="toggle" slot="navigation-toggle"></slot><a slot="navigation" href="#a">A</a>Main</lr-page>';
    const button = document.createElement('button');
    button.slot = 'toggle';
    button.textContent = 'Menu';
    host.append(button);
    document.body.append(host);
    try {
      const page = host.shadowRoot!.querySelector<LyraPage>('lr-page')!;
      await waitUntil(() => page.view === 'mobile' && button.getAttribute('aria-expanded') === 'false');
      button.click();
      await page.updateComplete;
      expect(page.navOpen).to.equal(true);
      page.navOpen = false;
      await page.updateComplete;
    } finally {
      host.remove();
    }
  });

  it('paints no hover feedback on a disabled custom toggle', async () => {
    const page = await mobilePage(html`<lr-page mobile-breakpoint="99999px"
      style="--lr-page-navigation-toggle-hover-bg: rgb(1, 2, 3)"
      ><lr-icon-button slot="navigation-toggle" label="Menu" disabled></lr-icon-button
      ><a slot="navigation" href="#a">A</a>Main</lr-page
    >`);
    const toggle = page.querySelector<HTMLElement>('lr-icon-button')!;
    await hoverUntilMatched(toggle, 'the pointer rests on the disabled toggle');
    // wait-reason: lets any background transition finish before the painted fill is read
    await aTimeout(400);
    expect(getComputedStyle(toggle).backgroundColor).not.to.equal('rgb(1, 2, 3)');
  });
});

describe('lr-page skip link motion', () => {
  it('scrolls the main landmark instantly under reduced motion', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div data-lr-motion="reduce"><lr-page>Main</lr-page></div>`);
    const page = wrapper.querySelector<LyraPage>('lr-page')!;
    await page.updateComplete;
    const main = part(page, 'main');
    const calls: Array<ScrollIntoViewOptions | boolean | undefined> = [];
    const original = main.scrollIntoView;
    main.scrollIntoView = (options?: ScrollIntoViewOptions | boolean) => { calls.push(options); };
    try {
      part(page, 'skip-to-content').click();
      expect(calls).to.deep.equal([{ block: 'start', behavior: 'instant' }]);
    } finally {
      main.scrollIntoView = original;
    }
  });
});

describe('lr-page adoption while the mobile drawer is open', () => {
  for (const move of ['detached first', 'in one step']) it(`leaves nothing watching the old document and still closes in the new one, ${move}`, async () => {
    const frames = [...(await fixture<HTMLElement>(html`<div>
      <iframe style="inline-size:400px;block-size:300px" srcdoc="<!doctype html><body></body>"></iframe>
      <iframe style="inline-size:400px;block-size:300px" srcdoc="<!doctype html><body></body>"></iframe>
    </div>`)).querySelectorAll('iframe')];
    await waitUntil(() => frames.every((frame) =>
      frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc'));
    const [source, target] = frames.map((frame) => frame.contentDocument!) as [Document, Document];
    const left = trackRenderedStateWatches(source.defaultView!);
    const entered = trackRenderedStateWatches(target.defaultView!);
    const page = document.createElement('lr-page');
    page.mobileBreakpoint = '99999px';
    page.innerHTML = '<a slot="navigation" href="#a">A</a>Main';
    try {
      source.body.append(page);
      await waitUntil(() => page.view === 'mobile');
      page.navOpen = true;
      await page.updateComplete;
      await waitUntil(() => left.active() > 0, 'the open drawer watches whether it is rendered');
      if (move === 'detached first') {
        page.remove();
        target.adoptNode(page);
        await twoFrames();
        expect([left.active(), entered.active()], 'a detached drawer watches nothing').to.deep.equal([0, 0]);
      }
      target.body.append(page);
      await page.updateComplete;
      expect(page.navOpen).to.equal(true);
      await waitUntil(() => entered.active() > 0, 'the reconnected drawer watches again');
      expect(left.active()).to.equal(0);
      // The drawer answers once its panel has a layout box in the new document.
      await waitUntil(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return !page.navOpen;
      }, 'Escape closes the drawer in its new document');
    } finally {
      page.remove();
      left.restore();
      entered.restore();
    }
  });
});

describe('lr-page mobile drawer wrapper hiding, fallback resize, and blank navigation localization', () => {
  it('hides the closed mobile drawer wrapper both when connected and when closed while disconnected', async () => {
    const page = await mobilePage();
    page.navOpen = true;
    await page.updateComplete;
    expect(part(page, 'dialog-wrapper').hidden).to.equal(false);
    page.navOpen = false;
    await page.updateComplete;
    await waitUntil(() => part(page, 'dialog-wrapper').hidden, 'connected mobile close hides dialog-wrapper');

    page.remove();
    page.navOpen = true;
    await page.updateComplete;
    expect(part(page, 'dialog-wrapper').hidden).to.equal(false);
    await captureConsoleWarnings(async () => {
      page.navOpen = false;
      await page.updateComplete;
    });
    expect(part(page, 'dialog-wrapper').hidden).to.equal(true);
  });

  it('re-measures a viewport-relative breakpoint on resize when ResizeObserver is unavailable', async () => {
    const page = await fixture<LyraPage>(html`<lr-page
      mobile-breakpoint="50vw"
      style="display: block; inline-size: 200px"
    >Main</lr-page>`);
    await waitUntil(() => page.view === 'mobile', 'starts mobile below 50vw');
    const saved = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: undefined });
    try {
      page.style.inlineSize = '2000px';
      window.dispatchEvent(new Event('resize'));
      await page.updateComplete;
      expect(page.view).to.equal('desktop');
    } finally {
      if (saved) Object.defineProperty(window, 'ResizeObserver', saved);
    }
  });

  it('retains the raw localized fallback when the navigation string override is whitespace-only', async () => {
    const page = await mobilePage(html`<lr-page mobile-breakpoint="99999px" .strings=${{ navigation: '   ' }}>
      <a slot="navigation" href="#a">A</a>Main
    </lr-page>`);
    expect(part(page, 'navigation').getAttribute('aria-label')).to.equal('   ');
  });
});
