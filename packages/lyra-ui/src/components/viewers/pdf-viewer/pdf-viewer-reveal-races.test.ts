import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { fakeDocument, installFakeLoader, listShadowRoot, stubFetch } from '../../../../test/pdf-viewer-fixtures.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => resolve()));
const settle = async (): Promise<void> => { for (let index = 0; index < 5; index += 1) await frame(); };

describe('PDF viewer that is hidden again while its page is being restored', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });

  async function open(page: number): Promise<{ el: LyraPdfViewer; scroller: () => HTMLElement; range: (start: number) => void }> {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="320px"></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(8));
    el.src = 'https://example.test/reveal.pdf';
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="page-canvas"]'), 'page mounted');
    expect(await el.goToPage(page)).to.equal(true);
    await settle();
    expect(el.page).to.equal(page);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    return {
      el,
      scroller: () => listShadowRoot(el).querySelector<HTMLElement>('[part="base"]')!,
      range: start => { list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start, end: start } })); },
    };
  }
  /** Hides the viewer, reports a stale range, shows it and starts restoring its page, in one task. */
  const reveal = ({ el, range }: Awaited<ReturnType<typeof open>>): void => {
    el.style.display = 'none';
    range(0);
    el.style.display = '';
    range(0);
  };
  const shown = async ({ el, scroller }: Awaited<ReturnType<typeof open>>, page: number): Promise<void> => {
    el.style.display = '';
    await waitUntil(() => scroller().clientHeight > 0 && scroller().scrollTop > 0, 'page restored');
    await settle();
    expect(el.page).to.equal(page);
  };

  it('restores the page after being hidden before the first scroll settled', async () => {
    const viewer = await open(4);
    reveal(viewer);
    viewer.el.style.display = 'none';
    await viewer.el.updateComplete;
    await settle();
    expect(viewer.el.page).to.equal(4);
    await shown(viewer, 4);
  });

  it('restores the page after being hidden one frame before the restore ends', async () => {
    const viewer = await open(4);
    reveal(viewer);
    await frame();
    await frame();
    viewer.el.style.display = 'none';
    await settle();
    expect(viewer.el.page).to.equal(4);
    await shown(viewer, 4);
  });

  it('goes to a page chosen while the previous one is being restored', async () => {
    const viewer = await open(4);
    reveal(viewer);
    viewer.el.page = 6;
    await viewer.el.updateComplete;
    await shown(viewer, 6);
  });

  it('keeps the current page when it is asked for again while hidden', async () => {
    const viewer = await open(3);
    viewer.el.style.display = 'none';
    expect(await viewer.el.goToPage(3)).to.equal(true);
    viewer.range(0);
    await settle();
    expect(viewer.el.page).to.equal(3);
    await shown(viewer, 3);
  });
});
