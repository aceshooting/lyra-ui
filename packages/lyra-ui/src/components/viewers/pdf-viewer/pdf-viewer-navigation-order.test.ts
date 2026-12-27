import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { deferred, fakeDocumentWithText, installFakeLoader, stubFetch, waitFor } from '../../../../test/pdf-viewer-fixtures.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

const START = 6;
/** Never mounted before a test holds it, so its text is still unread, and read before every match. */
const HELD = 13;
const TEXTS = Array.from({ length: 18 }, (_, index) => {
  if (index === 13 || index === 14) return `needle ${index + 1}`;
  return index === 16 ? 'quoted seventeen' : `text ${index + 1}`;
});

/** A viewer at page `START` in which every read of page `HELD` ends only when a test says so. */
async function heldViewer() {
  const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="300px" data-lr-motion="reduce"></lr-pdf-viewer>`);
  installFakeLoader(el, fakeDocumentWithText(TEXTS) as never);
  el.src = 'https://example.test/report.pdf';
  await waitFor(el, '[part="toolbar"]');
  const mounted = (el as unknown as { pageCanvases: Map<number, unknown> }).pageCanvases;
  await waitUntil(() => mounted.size > 0 && !mounted.has(HELD), 'only the pages near the viewport are mounted');
  await el.goToPage(START);
  await nextFrame();
  await nextFrame();
  Object.assign(el, { anchorRetryIntervalMs: 5, anchorTimeoutMs: 300 });
  el.highlights = [{ id: 'cited', anchor: { kind: 'region', page: 10, rect: { x: 0, y: 0, width: 10, height: 10 } } }];
  const reads: { resolve(): void; reject(): void }[] = [];
  let hold = false;
  const text = el as unknown as { getPageText(page: number): Promise<string> };
  const original = text.getPageText.bind(el);
  text.getPageText = (page) => {
    if (page !== HELD || !hold) return original(page);
    const gate = deferred<string>();
    reads.push({ resolve: () => gate.resolve(TEXTS[HELD - 1]!), reject: () => gate.reject(new Error('page text failed')) });
    return gate.promise;
  };
  return { el, reads, hold: (value: boolean) => { hold = value; } };
}
type Held = Awaited<ReturnType<typeof heldViewer>>;

interface Started { page: number | (() => number); done: Promise<unknown> }

/** Everything that moves the viewer. Each starts its request and returns the page it asks for. */
const ways: Record<string, (el: LyraPdfViewer) => Started> = {
  'the page property': (el) => { el.page = 3; return { page: 3, done: el.updateComplete }; },
  'goToPage()': (el) => ({ page: 4, done: el.goToPage(4) }),
  'nextPage()': (el) => { const page = el.page + 1; el.nextPage(); return { page, done: el.updateComplete }; },
  'a page jump': (el) => ({ page: 8, done: el.scrollToAnchor({ kind: 'page', page: 8 }) }),
  'a region jump': (el) => ({
    page: 9, done: el.scrollToAnchor({ kind: 'region', page: 9, rect: { x: 0, y: 0, width: 10, height: 10 } }),
  }),
  'a highlight jump': (el) => ({ page: 10, done: el.scrollToAnchor('cited') }),
  'a quote jump': (el) => ({ page: 17, done: el.scrollToAnchor({ kind: 'text-quote', quote: 'quoted seventeen' }) }),
  'a search': (el) => ({ page: 14, done: el.search('needle') }),
  'a search step': (el) => ({ page: 15, done: el.searchNext() }),
  'the reader scrolling': (el) => {
    const list = el.shadowRoot!.querySelector('[part="pages"]')!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    // No input event: a scrollbar and assistive technology send none.
    list.scrollTop = 0;
    return { page: 1, done: waitUntil(() => el.page === 1, 'the reader reaches the first page') };
  },
};
const scans = ['a quote jump', 'a search'];
const searches = ['a search', 'a search step'];

async function prepare(...names: string[]): Promise<Held> {
  const held = await heldViewer();
  if (names.includes('a search step')) {
    await held.el.search('needle');
    await held.el.goToPage(START);
    await nextFrame();
  }
  return held;
}

/** Starts a request and waits until it is held, or ended because it had nothing to wait for. */
async function start(held: Held, way: (el: LyraPdfViewer) => Started) {
  const before = held.reads.length;
  const started = way(held.el);
  let ended = false;
  void started.done.then(() => { ended = true; }, () => { ended = true; });
  await waitUntil(() => ended || held.reads.length > before, 'the request ends or waits for page text');
  return { ...started, read: held.reads[before] };
}

async function expectPage(el: LyraPdfViewer, page: Started['page'], label: string): Promise<void> {
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  expect(el.page, label).to.equal(typeof page === 'function' ? page() : page);
}

describe('lr-pdf-viewer: the newest request decides the page', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });

  for (const [older, startOlder] of Object.entries(ways)) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer) continue;
      it(`${newer} after ${older}`, async () => {
        const orders = scans.includes(older) || scans.includes(newer)
          ? (['resolve', 'reject'] as const).flatMap((end) => [{ end, olderFirst: true }, { end, olderFirst: false }])
          : [{ end: 'resolve' as const, olderFirst: true }];
        for (const { end, olderFirst } of orders) {
          const held = await prepare(older, newer);
          held.hold(true);
          const first = await start(held, startOlder);
          const second = await start(held, startNewer);
          held.hold(false);
          for (const request of olderFirst ? [first, second] : [second, first]) {
            request.read?.[end]();
            await request.done;
          }
          await expectPage(held.el, second.page, `${end}, ${olderFirst ? 'older' : 'newer'} first`);
        }
        if (older === 'the reader scrolling' || newer === 'the reader scrolling') return;
        const { el } = await prepare(older, newer);
        const first = startOlder(el);
        const second = startNewer(el);
        await Promise.all([first.done, second.done]);
        await expectPage(el, second.page, 'both in one task');
      });
    }
  }

  /** Both requests of a pair ask for this page, the first match. */
  const SAME = 14;
  const same: Record<string, (el: LyraPdfViewer) => Promise<unknown>> = {
    'the page property': (el) => { el.page = SAME; return el.updateComplete; },
    'goToPage()': (el) => el.goToPage(SAME),
    'a page jump': (el) => el.scrollToAnchor({ kind: 'page', page: SAME }),
    'a quote jump': (el) => el.scrollToAnchor({ kind: 'text-quote', quote: `needle ${SAME}` }),
    'a search': (el) => el.search('needle'),
  };
  for (const [older, startOlder] of Object.entries(same)) {
    for (const [newer, startNewer] of Object.entries(same)) {
      if (older === newer) continue;
      it(`${newer} for the page that ${older} asks for`, async () => {
        for (const end of ['resolve', 'reject'] as const) {
          const held = await prepare();
          held.hold(true);
          const first = await start(held, (el) => ({ page: SAME, done: startOlder(el) }));
          const second = await start(held, (el) => ({ page: SAME, done: startNewer(el) }));
          held.hold(false);
          for (const request of [first, second]) {
            request.read?.[end]();
            await request.done;
          }
          await expectPage(held.el, SAME, end);
        }
      });
    }
  }

  for (const older of searches) {
    for (const [newer, startNewer] of Object.entries(ways)) {
      if (older === newer || newer === 'the reader scrolling') continue;
      it(`${newer} from a listener of ${older}`, async () => {
        const { el } = await prepare(older);
        let chosen: Started | undefined;
        el.addEventListener('lr-search-change', () => { chosen = startNewer(el); }, { once: true });
        await ways[older]!(el).done;
        await chosen!.done;
        await expectPage(el, chosen!.page, 'listener');
      });
    }
  }

  for (const older of scans) {
    it(`a replaced document is not touched by ${older}`, async () => {
      for (const end of ['resolve', 'reject'] as const) {
        const held = await prepare();
        held.hold(true);
        const first = await start(held, ways[older]!);
        held.hold(false);
        installFakeLoader(held.el, fakeDocumentWithText(['beta', 'beta', 'beta']) as never);
        const loaded = oneEvent(held.el, 'lr-load');
        held.el.src = 'https://example.test/next.pdf';
        await loaded;
        expect(await held.el.search('beta')).to.equal(3);
        await held.el.searchNext();
        first.read![end]();
        // Neither the matches nor the count of the new document answer for the old one.
        expect(await first.done).to.equal(older === 'a search' ? 0 : false);
        await expectPage(held.el, 2, end);
      }
    });
  }

  it('a search or jump that finds nothing leaves the page requested before it', async () => {
    const { el } = await heldViewer();
    el.page = 3;
    expect(await el.search('absent')).to.equal(0);
    await expectPage(el, 3, 'search');
    el.page = 4;
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'absent' })).to.equal(false);
    await expectPage(el, 4, 'jump');
  });
});
