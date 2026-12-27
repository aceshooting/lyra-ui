import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse, sendWheel } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf } from '../../../../test/geometry.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

const PAGES = 30;
const TARGET = 25;
const pageHeight = (page: number): number => 90 + (page * 67) % 260;

class EmptyLayer {
  async render(): Promise<void> {}
  cancel(): void {}
}

const list = (el: LyraPdfViewer) => el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList | null;
const scroller = (el: LyraPdfViewer): HTMLElement => list(el)!.scrollContainer!;
const canvas = (el: LyraPdfViewer, page: number) =>
  (el as unknown as { pageCanvases: Map<number, HTMLCanvasElement> }).pageCanvases.get(page);
const drawn = (el: LyraPdfViewer, page: number): boolean =>
  Math.abs((canvas(el, page)?.getBoundingClientRect().height ?? 0) - pageHeight(page)) < 1;
/** Distance from the top of the viewport to the top of a page's row. */
const rowTop = (el: LyraPdfViewer, page: number): number =>
  canvas(el, page)!.closest('[part~="row"]')!.getBoundingClientRect().top - scroller(el).getBoundingClientRect().top;
/** The page at the top of the viewport. */
const topPage = (el: LyraPdfViewer): number => list(el)!.indexAtOffset(scroller(el).scrollTop) + 1;

/** Resolves once the list has kept one scroll position for longer than its smooth-scroll wait. */
async function still(el: LyraPdfViewer): Promise<void> {
  let last = -1;
  let since = performance.now();
  while (performance.now() - since < 300) {
    await nextFrame();
    const top = scroller(el).scrollTop;
    if (top !== last) since = performance.now();
    last = top;
  }
}

describe('lr-pdf-viewer page jumps in a document of uneven pages', () => {
  const nativeFetch = window.fetch;
  beforeEach(() => { window.fetch = async () => new Response(new Uint8Array(8)); });
  afterEach(async () => {
    window.fetch = nativeFetch;
    await resetMouse();
  });

  /** Resolves in the task that reports the document as loaded. `gate` delays pages after the tenth. */
  async function load(motion: 'reduce' | 'full', gate?: Promise<void>): Promise<{ el: LyraPdfViewer; changes: number[] }> {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="300px" data-lr-motion=${motion}></lr-pdf-viewer>`);
    const changes: number[] = [];
    el.addEventListener('lr-page-change', (event) => changes.push(event.detail.page));
    const doc = {
      numPages: PAGES,
      getPage: async (page: number) => {
        if (page > 10) await gate;
        return {
          getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
            width: 200 * scale, height: pageHeight(page) * scale, scale, transform: [scale, 0, 0, -scale, 0, 0],
          }),
          render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
          streamTextContent: () => new ReadableStream({
            start(controller) {
              controller.enqueue({ items: [{ str: page === TARGET ? 'needle' : 'hay', hasEOL: false }], styles: {}, lang: null });
              controller.close();
            },
          }),
          getAnnotations: async () => [],
        };
      },
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(doc) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: EmptyLayer,
    });
    const loaded = new Promise((resolve) => el.addEventListener('lr-load', resolve, { once: true }));
    el.src = 'https://example.test/uneven.pdf';
    await loaded;
    return { el, changes };
  }

  /** The document with its first pages drawn and at rest. */
  async function ready(motion: 'reduce' | 'full', gate?: Promise<void>) {
    const opened = await load(motion, gate);
    await waitUntil(() => list(opened.el) !== null && drawn(opened.el, 1), 'first page drawn');
    await still(opened.el);
    return opened;
  }

  const jumps: Record<string, (el: LyraPdfViewer) => unknown> = {
    'goToPage()': (el) => el.goToPage(TARGET),
    page: (el) => { el.page = TARGET; },
    'a page anchor': (el) => el.scrollToAnchor({ kind: 'page', page: TARGET }),
    'search()': (el) => el.search('needle'),
  };
  for (const motion of ['full', 'reduce'] as const) {
    for (const [name, jump] of Object.entries(jumps)) {
      it(`lands on the requested page through ${name} right after loading (${motion} motion)`, async () => {
        const { el, changes } = await load(motion);
        void jump(el);
        await waitUntil(() => list(el) !== null && drawn(el, TARGET), 'target page drawn', { timeout: 8000 });
        await still(el);
        expect(el.page).to.equal(TARGET);
        expect(Math.abs(rowTop(el, TARGET))).to.be.lessThan(2);
        expect(changes).to.deep.equal([TARGET]);
      });
    }
  }

  it('steps to the next page right after loading', async () => {
    const { el, changes } = await load('full');
    el.nextPage();
    await waitUntil(() => list(el) !== null && drawn(el, 2), 'second page drawn');
    await still(el);
    expect(changes).to.deep.equal([2]);
    const top = rowTop(el, 2);
    expect(top).to.be.within(-2, 300 - pageHeight(2));
  });

  const reader: Record<string, (el: LyraPdfViewer) => Promise<void>> = {
    'the wheel': async (el) => {
      await sendMouse({ type: 'move', position: roundedCenterOf(scroller(el)) });
      await sendWheel({ deltaX: 0, deltaY: -900 });
    },
    'the keyboard': async (el) => {
      await focusByKeyboard(scroller(el));
      await sendKeys({ press: 'Home' });
    },
    'a scroll without input events': async (el) => { scroller(el).scrollTop -= 900; },
  };
  for (const [name, scroll] of Object.entries(reader)) {
    it(`lets ${name} take over from a jump whose pages are still loading`, async () => {
      let open!: () => void;
      const { el, changes } = await ready('reduce', new Promise((resolve) => { open = resolve; }));
      void el.goToPage(TARGET);
      await waitUntil(() => canvas(el, TARGET) !== undefined, 'target page mounted');
      await still(el);
      expect(el.page).to.equal(TARGET);
      const before = scroller(el).scrollTop;
      await scroll(el);
      await waitUntil(() => scroller(el).scrollTop < before - 300, 'the reader scrolled');
      await still(el);
      open();
      await waitUntil(() => drawn(el, topPage(el)), 'shown page drawn');
      await still(el);
      expect(el.page).to.equal(topPage(el));
      expect(el.page).to.be.lessThan(TARGET);
      expect(changes.filter((page) => page === TARGET).length, `no return to the jump: ${changes.join()}`).to.equal(1);
      expect(changes.at(-1)).to.equal(el.page);
      // The browser animates the Home key. Pages that mount above the reader meanwhile take their
      // real height, so a page can really come into view a second time on the way.
      if (name !== 'the keyboard') {
        expect(new Set(changes).size, `each page once: ${changes.join()}`).to.equal(changes.length);
      }
    });
  }

  for (const [name, scroll] of Object.entries({
    'the wheel': () => sendWheel({ deltaX: 0, deltaY: -5000 }),
    'a scroll without input events': async (el: LyraPdfViewer) => { scroller(el).scrollTop = 0; },
  })) {
    it(`lets ${name} end a running smooth jump`, async () => {
      const { el } = await ready('full');
      await sendMouse({ type: 'move', position: roundedCenterOf(scroller(el)) });
      void el.goToPage(TARGET);
      await waitUntil(() => scroller(el).scrollTop > 200, 'the jump is under way', { interval: 5 });
      await scroll(el);
      await still(el);
      expect(el.page).to.equal(topPage(el));
      expect(el.page).to.be.lessThan(TARGET);
    });
  }

  it('follows the reader after a finished jump', async () => {
    const { el } = await ready('reduce');
    void el.goToPage(TARGET);
    await waitUntil(() => drawn(el, TARGET), 'target page drawn');
    await still(el);
    await reader['the wheel']!(el);
    // Not the offset: it grows again when pages above the reader take their real height.
    await waitUntil(() => topPage(el) < TARGET, 'the reader scrolled');
    await still(el);
    expect(el.page).to.equal(topPage(el));
    expect(el.page).to.be.lessThan(TARGET);
  });

  it('leaves the reader where consecutive scrolls end', async () => {
    const { el, changes } = await ready('reduce');
    for (const page of [3, 4, 5]) {
      const target = list(el)!.offsetForIndex(page - 1) + 40;
      scroller(el).scrollTop = target;
      await waitUntil(() => el.page === page, `page ${page} shown`);
      await still(el);
      expect(topPage(el)).to.equal(page);
      expect(-rowTop(el, page), `offset into page ${page}`).to.be.closeTo(40, 2);
    }
    expect(changes).to.deep.equal([3, 4, 5]);
  });
});
