import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { deferred, fakeDocumentWithText, installFakeLoader, stubFetch, waitFor } from '../../../../test/pdf-viewer-fixtures.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { setPdfLazyBridgeLoadersForTest } from './pdf-lazy-bridges.js';

const PAGES = [...Array.from({ length: 11 }, (_, index) => `text ${index + 1}`), 'needle twelve'];
/** Far from the pages the changes below move to. */
const HELD = 9;

/** A viewer whose scans wait at page `HELD` until `release()`. */
async function heldViewer() {
  const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="300px"></lr-pdf-viewer>`);
  installFakeLoader(el, fakeDocumentWithText(PAGES) as never);
  el.src = 'https://example.test/report.pdf';
  await waitFor(el, '[part="toolbar"]');
  // The list mounts more pages until it knows its height; a mounted page is read from its text layer.
  const layers = (el as unknown as { pageCanvases: Map<number, unknown> }).pageCanvases;
  await waitUntil(() => layers.size > 0 && !layers.has(HELD), 'only the pages near the viewport are mounted');
  await nextFrame();
  await nextFrame();
  const gate = deferred<string>();
  let waiting = false;
  const held = el as unknown as { getPageText(page: number): Promise<string> };
  const original = held.getPageText.bind(el);
  held.getPageText = (page) => {
    if (page !== HELD) return original(page);
    waiting = true;
    return gate.promise;
  };
  return { el, release: () => gate.resolve(PAGES[HELD - 1]!), reached: () => waitUntil(() => waiting, 'the scan waits for page text') };
}

const pageChanges: Record<string, (el: LyraPdfViewer) => unknown> = {
  page: (el) => { el.page = 3; },
  'goToPage()': (el) => el.goToPage(3),
  'nextPage()': (el) => { el.nextPage(); },
};

describe('lr-pdf-viewer page changes newer than a running scan', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => {
    restore();
    setPdfLazyBridgeLoadersForTest();
  });

  for (const [name, change] of Object.entries(pageChanges)) {
    it(`${name} wins over a pending text-quote jump`, async () => {
      const { el, release, reached } = await heldViewer();
      const jump = el.scrollToAnchor({ kind: 'text-quote', quote: 'needle twelve' });
      await reached();
      change(el);
      const page = el.page;
      release();
      expect(await jump).to.equal(false);
      await el.updateComplete;
      await nextFrame();
      expect(page).to.be.greaterThan(1);
      expect(el.page).to.equal(page);
    });

    it(`${name} wins over a running search, which still reports its matches`, async () => {
      const { el, release, reached } = await heldViewer();
      const search = el.search('needle');
      await reached();
      change(el);
      const page = el.page;
      release();
      expect(await search).to.equal(1);
      await el.updateComplete;
      await nextFrame();
      expect(el.page).to.equal(page);
      // A step is newer than the page change and moves again.
      expect(await el.searchNext()).to.equal(true);
      expect(el.page).to.equal(PAGES.length);
    });
  }

  for (const action of ['jump', 'search'] as const) {
    it(`a page change while the text code of a ${action} is still loading wins as well`, async () => {
      const gate = deferred<void>();
      let requested = false;
      setPdfLazyBridgeLoadersForTest({
        text: async () => { requested = true; await gate.promise; return import('./pdf-page-text.js'); },
      });
      const { el, release } = await heldViewer();
      release();
      const running = action === 'search'
        ? el.search('needle')
        : el.scrollToAnchor({ kind: 'text-quote', quote: 'needle twelve' });
      await waitUntil(() => requested, 'the text code is requested');
      el.page = 3;
      await el.updateComplete;
      await nextFrame();
      expect(el.page).to.equal(3);
      gate.resolve();
      expect(await running).to.equal(action === 'search' ? 1 : false);
      await el.updateComplete;
      await nextFrame();
      expect(el.page).to.equal(3);
    });
  }

  it('an anchor assigned together with a page still wins, and an undisturbed scan navigates', async () => {
    const { el, release } = await heldViewer();
    release();
    el.page = 3;
    el.anchor = { kind: 'text-quote', quote: 'needle twelve' };
    await waitUntil(() => el.page === PAGES.length, 'the anchor assigned with the page is applied');
    el.page = 1;
    await el.updateComplete;
    expect(await el.search('needle')).to.equal(1);
    expect(el.page).to.equal(PAGES.length);
    // `page` names the target at once; the list has to get there too.
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await waitUntil(() => {
      const row = list.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === String(PAGES.length - 1));
      const view = list.scrollContainer!.getBoundingClientRect();
      const place = row?.getBoundingClientRect();
      return !!place && place.top < view.bottom - 1 && place.bottom > view.top + 1;
    }, 'the last page is in view', { timeout: 3000 });
    expect(el.page).to.equal(PAGES.length);
  });
});
