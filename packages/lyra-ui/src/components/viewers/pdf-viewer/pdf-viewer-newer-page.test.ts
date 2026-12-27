import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { deferred, fakeDocumentWithText, installFakeLoader, stubFetch, waitFor } from '../../../../test/pdf-viewer-fixtures.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

const PAGES = ['one', 'two', 'three', 'four', 'needle five'];

/** A viewer whose scans wait at page 1 until `release()`. */
async function heldViewer() {
  const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
  installFakeLoader(el, fakeDocumentWithText(PAGES) as never);
  el.src = 'https://example.test/report.pdf';
  await waitFor(el, '[part="toolbar"]');
  const gate = deferred<string>();
  let waiting = false;
  const held = el as unknown as { getPageText(page: number): Promise<string> };
  const original = held.getPageText.bind(el);
  held.getPageText = (page) => {
    if (page !== 2) return original(page);
    waiting = true;
    return gate.promise;
  };
  return { el, release: () => gate.resolve(PAGES[1]!), reached: () => waitUntil(() => waiting, 'the scan waits for page text') };
}

const pageChanges: Record<string, (el: LyraPdfViewer) => unknown> = {
  page: (el) => { el.page = 3; },
  'goToPage()': (el) => el.goToPage(3),
  'nextPage()': (el) => { el.nextPage(); },
};

describe('lr-pdf-viewer page changes newer than a running scan', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });

  for (const [name, change] of Object.entries(pageChanges)) {
    it(`${name} wins over a pending text-quote jump`, async () => {
      const { el, release, reached } = await heldViewer();
      const jump = el.scrollToAnchor({ kind: 'text-quote', quote: 'needle five' });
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
      expect(el.page).to.equal(5);
    });
  }

  it('a page change before the text code has loaded wins as well', async () => {
    const { el, release } = await heldViewer();
    const jump = el.scrollToAnchor({ kind: 'text-quote', quote: 'needle five' });
    el.page = 3;
    release();
    expect(await jump).to.equal(false);
    expect(el.page).to.equal(3);
  });

  it('an anchor assigned together with a page still wins, and an undisturbed scan navigates', async () => {
    const { el, release } = await heldViewer();
    release();
    el.page = 3;
    el.anchor = { kind: 'text-quote', quote: 'needle five' };
    await waitUntil(() => el.page === 5, 'the anchor assigned with the page is applied');
    el.page = 1;
    await el.updateComplete;
    expect(await el.search('needle')).to.equal(1);
    expect(el.page).to.equal(5);
  });
});
