import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import {
  stubFetch,
  fakeTextContentStream,
  fakePage,
  fakeDocument,
  installFakeLoader,
  FakeTextLayer,
  waitFor,
  listShadowRoot,
  deferred,
} from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

async function mountSearchPage(el: LyraPdfViewer, container: HTMLElement) {
  const internals = el as unknown as {
    textLayerContainers: Map<number, HTMLElement>;
    searchState: { matches: Array<{ page: number; start: number; length: number }>; activeIndex: number };
    finder: {
      prepareTextRuntime(): Promise<void>;
      searchController: {
        paintSearchMatches(page: number): void;
        clearSearchPaint(container?: HTMLElement): void;
      };
    };
  };
  await internals.finder.prepareTextRuntime();
  internals.textLayerContainers.set(1, container);
  return internals;
}

describe("search", () => {
  for (const operation of ['search', 'next', 'previous'] as const) {
    it(`stops ${operation} when a search-change listener clears the results`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      installFakeLoader(el, fakeDocument(1));
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/report.pdf';
        await waitFor(el, '[part="toolbar"]');
        if (operation !== 'search') expect(await el.search('demand')).to.equal(1);
        el.addEventListener('lr-search-change', () => el.clearSearch(), { once: true });
        const result = operation === 'search' ? await el.search('demand')
          : operation === 'next' ? await el.searchNext() : await el.searchPrevious();
        expect(result).to.equal(operation === 'search' ? 0 : false);
        expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
        expect(await el.searchNext()).to.equal(false);
      } finally { restore(); }
    });
  }

  const openTallPage = async (first: number, step: number, motion: string, target = 1, holdText?: Promise<void>) => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="300px" data-lr-motion=${motion}></lr-pdf-viewer>`);
    const items = ['needle', 'hay', 'needle'].map((str) => ({ str, hasEOL: false }));
    const page = (pageNumber: number) => ({
      ...fakePage(pageNumber),
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 842 * scale, scale }),
      streamTextContent: () => fakeTextContentStream(pageNumber === target ? items : [{ str: 'hay' }]),
    });
    installFakeLoader(el, { numPages: target === 1 ? 1 : target + 2, getPage: (pageNumber) => Promise.resolve(page(pageNumber)) });
    const load = (el as unknown as { loadLibrary: () => Promise<Record<string, unknown>> }).loadLibrary;
    class PlacedLayer extends FakeTextLayer {
      readonly #container: HTMLElement;
      constructor(options: { container: HTMLElement }) { super(options); this.#container = options.container; }
      override async render(): Promise<void> {
        await super.render();
        this.#container.querySelectorAll('span').forEach((span, index) => {
          span.style.position = 'absolute';
          span.style.top = `${first + index * step}px`;
        });
      }
    }
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => {
      if (holdText && el.page === target) await holdText;
      return { ...await load(), TextLayer: PlacedLayer };
    };
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/tall.pdf';
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot
        ?.querySelectorAll('[data-row-index="0"] [part="text-layer"] span').length === (target === 1 ? 3 : 1), 'text layer');
      const scroller = (el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList).scrollContainer!;
      const visible = (): boolean => {
        const mark = listShadowRoot(el).querySelector('[part~="search-match-active"]')?.getBoundingClientRect();
        const box = scroller.getBoundingClientRect();
        return !!mark && mark.height > 0 && mark.top >= box.top && mark.bottom <= box.bottom;
      };
      return { el, scroller, visible };
    } finally { restore(); }
  };

  for (const move of [false, true]) {
    it(move ? 'keeps a newer page choice while the search target renders' : 'reveals a low match on a previously unmounted page', async () => {
      const gate = deferred<void>();
      const { el, scroller, visible } = await openTallPage(650, 50, 'reduce', 12, gate.promise);
      const target = () => listShadowRoot(el).querySelector('[data-row-index="11"] canvas');
      await waitUntil(() => !target(), 'page 12 is outside the mounted rows');
      const search = el.search('needle');
      try {
        await waitUntil(() => el.page === 12 && target(), 'the page mounts before the text layer');
        if (move) el.page = 1;
      } finally { gate.resolve(); }
      expect(await search).to.equal(2);
      if (move) await waitUntil(() => el.page === 1 && scroller.scrollTop < 300, 'the reader stays on page one');
      else await waitUntil(visible, 'the active mark is inside the viewer');
    });
  }

  it('scrolls to a match outside the viewport and leaves a visible one in place', async () => {
    const { el, scroller, visible } = await openTallPage(10, 390, 'reduce');
    expect(await el.search('needle')).to.equal(2);
    expect([scroller.scrollTop, visible()]).to.deep.equal([0, true]);
    expect(await el.searchNext()).to.equal(true);
    await waitUntil(visible, 'the lower match is shown');
    expect(scroller.scrollTop).to.be.greaterThan(300);
    expect(await el.searchNext()).to.equal(true);
    await waitUntil(visible, 'the upper match is shown again');
    expect(scroller.scrollTop).to.be.lessThan(20);
  });

  it('ends the scroll to one match when the next request goes back to a visible one', async () => {
    const { el, scroller, visible } = await openTallPage(210, 290, 'normal');
    expect(await el.search('needle')).to.equal(2);
    expect(await el.searchNext()).to.equal(true);
    expect(await el.searchPrevious()).to.equal(true);
    let top = -1;
    await waitUntil(() => { const still = scroller.scrollTop === top; top = scroller.scrollTop; return still; }, 'scrolling ends', { interval: 150 });
    expect(visible()).to.equal(true);
  });

  it("finds matches across pages, counts them, and navigates with wraparound", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        Promise.resolve(
          page === 1
            ? "the cat sat"
            : page === 2
            ? "no match here"
            : "the CAT ran"
        );
      const count = await el.search("cat");
      expect(count).to.equal(2);
      expect(el.page).to.equal(1); // search() focuses the first match
      let detail:
        | { query: string; matchCount: number; activeIndex: number }
        | undefined;
      el.addEventListener(
        "lr-search-change",
        (e) => (detail = (e as CustomEvent).detail)
      );
      expect(await el.searchNext()).to.be.true;
      expect(detail!.activeIndex).to.equal(1); // advances from match 0 (page 1) to match 1 (page 3)
      expect(el.page).to.equal(3);
      expect(await el.searchNext()).to.be.true;
      expect(el.page).to.equal(1); // wrapped back to the first match
    } finally {
      restore();
    }
  });

  it("finds a match against real (unoverridden) getPageText, whose raw text trails a normalized space", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      // Deliberately does NOT override getPageText -- loadPageText() appends a trailing ' ' after
      // every item (including the last), so normalizeForSearch()'s raw text here genuinely ends in
      // whitespace, exercising its trailing-space trim branch.
      const count = await el.search("demand");
      expect(count).to.equal(1);
      expect(el.page).to.equal(1);
    } finally {
      restore();
    }
  });

  it("normalizes query whitespace with the same rules as document text", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => Promise.resolve("alpha \n\t beta");
      expect(await el.search("alpha    beta")).to.equal(1);
    } finally {
      restore();
    }
  });

  it("preserves contextual Greek case folding and raw paint offsets", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="el"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class GreekTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "ΟΣ";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'ΟΣ', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "ΟΣ", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: GreekTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("ος")).to.equal(1);
      const mark = listShadowRoot(el).querySelector(
        'mark[part~="search-match"]'
      );
      expect(mark?.textContent).to.equal("ΟΣ");
    } finally {
      restore();
    }
  });

  it("maps locale-fold expansions back to the complete raw grapheme", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="en"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class ExpandedTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "İX";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'İX', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "İX", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: ExpandedTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("i\u0307x")).to.equal(1);
      const mark = listShadowRoot(el).querySelector(
        'mark[part~="search-match"]'
      );
      expect(mark?.textContent).to.equal("İX");
    } finally {
      restore();
    }
  });

  it("falls back to the default-locale segmenter when Intl.Segmenter throws RangeError for the query locale (defensive)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="zz"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const OriginalSegmenter = Intl.Segmenter;
    class ThrowingSegmenter extends OriginalSegmenter {
      constructor(
        locales?: string | string[],
        options?: Intl.SegmenterOptions
      ) {
        const list = Array.isArray(locales) ? locales : [locales];
        if (list.includes("zz"))
          throw new RangeError("unsupported locale (test double)");
        super(locales, options);
      }
    }
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: ThrowingSegmenter,
      });
      // 'İ' (U+0130) unconditionally case-folds to two UTF-16 units regardless of locale, forcing
      // normalizeForSearch() into its grapheme-segment path -- getSegmenter('zz', ...) throws (the
      // stub above), and searchCaseSegments() must retry with the default-locale segmenter instead
      // of letting the RangeError escape search().
      const count = await el.search("İ");
      expect(count).to.equal(0); // no literal 'İ' in this document -- the point is search() resolves
    } finally {
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: OriginalSegmenter,
      });
      restore();
    }
  });

  it("falls back to a whole-string refold when a segmenter cannot reconstruct the folded length from its own segments (defensive)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer locale="lt"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class SplitTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "Íz";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'Íz', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "Íz", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: SplitTextLayer,
        });
    const restore = stubFetch();
    const OriginalSegmenter = Intl.Segmenter;
    // A real grapheme segmenter keeps "I" and its combining acute accent as one segment, so
    // per-segment folding already reconstructs the whole-string Lithuanian-locale fold length
    // exactly (see "maps locale-fold expansions..." above) -- taking normalizeForSearch()'s cheap
    // running-offset path. This stub deliberately breaks that invariant, splitting every code point
    // into its own segment, to reach the whole-prefix-refold fallback (isolatedLength !== folded
    // .length), simulating a segmenter/case-folding boundary mismatch rather than any real input.
    class CodePointSegmenter {
      constructor(
        _locales?: string | string[],
        _options?: Intl.SegmenterOptions
      ) {}
      segment(input: string): Intl.Segments {
        const results: { segment: string; index: number }[] = [];
        let index = 0;
        for (const codePoint of input) {
          results.push({ segment: codePoint, index });
          index += codePoint.length;
        }
        return results as unknown as Intl.Segments;
      }
    }
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: CodePointSegmenter,
      });
      expect(await el.search("z")).to.equal(1);
      const mark = listShadowRoot(el).querySelector(
        'mark[part~="search-match"]'
      );
      expect(mark?.textContent).to.equal("z");
    } finally {
      Object.defineProperty(Intl, "Segmenter", {
        configurable: true,
        value: OriginalSegmenter,
      });
      restore();
    }
  });

  it("skips a page whose getPageText rejects and keeps scanning the rest", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        page === 2
          ? Promise.reject(new Error("boom"))
          : Promise.resolve(page === 1 ? "the cat sat" : "the CAT ran");
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });
      const count = await el.search("cat");
      expect(count).to.equal(2); // page 2 silently skipped, matches on pages 1 and 3 still found
      expect(detail).to.deep.include({ matchCount: 2, matchCountExact: false });
    } finally {
      restore();
    }
  });

  it("reports a retained lower bound when more than 10,000 matches exist", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => Promise.resolve("x ".repeat(10_001));
      const finderBridge = (
        el as unknown as {
          finder: {
            prepareTextRuntime(): Promise<void>;
            searchController: { focusSearchMatch: () => Promise<void> };
          };
        }
      ).finder;
      await finderBridge.prepareTextRuntime();
      finderBridge.searchController.focusSearchMatch = () => Promise.resolve();
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });

      expect(await el.search("x")).to.equal(10_000);
      expect(detail).to.deep.include({
        matchCount: 10_000,
        matchCountExact: false,
      });
    } finally {
      restore();
    }
  });

  it("rejects an oversized query before reading any page and reports a lower bound", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let reads = 0;
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => {
          reads++;
          return Promise.resolve("needle");
        };
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });

      expect(await el.search("x".repeat(4_097))).to.equal(0);
      expect(reads).to.equal(0);
      expect(detail).to.deep.include({ matchCount: 0, matchCountExact: false });
    } finally {
      restore();
    }
  });

  it("bounds an otherwise-empty whole-document scan by page count and reports truncation", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1_001));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let reads = 0;
      (el as unknown as { getPageText: () => Promise<string> }).getPageText =
        () => {
          reads++;
          return Promise.resolve("");
        };
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });

      expect(await el.search("absent")).to.equal(0);
      expect(reads).to.equal(1_000);
      expect(detail).to.deep.include({ matchCount: 0, matchCountExact: false });
    } finally {
      restore();
    }
  });

  it("NFC-normalizes search while painting the complete decomposed raw grapheme", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class DecomposedTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "cafe\u0301";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => fakeTextContentStream([{ str: 'café', hasEOL: false }]),
      getTextContent: () =>
        Promise.resolve({ items: [{ str: "cafe\u0301", hasEOL: false }] }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: DecomposedTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search("café")).to.equal(1);
      expect(
        listShadowRoot(el).querySelector('mark[part~="search-match"]')
          ?.textContent
      ).to.equal("cafe\u0301");
    } finally {
      restore();
    }
  });

  it("retains at most 200 live painted search ranges around the active result", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const container = document.createElement("div");
    const span = document.createElement("span");
    span.textContent = "x ".repeat(300);
    container.appendChild(span);
    const internals = await mountSearchPage(el, container);
    internals.searchState.matches = Array.from({ length: 300 }, (_, index) => ({
      page: 1,
      start: index * 2,
      length: 1,
    }));
    internals.searchState.activeIndex = 299;

    internals.finder.searchController.paintSearchMatches(1);

    expect(
      container.querySelectorAll('mark[part~="search-match"]').length
    ).to.be.at.most(200);
    expect(
      container.querySelector('mark[part~="search-match-active"]')?.textContent
    ).to.equal("x");
  });

  it("searchPrevious wraps backward across matches", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        Promise.resolve(
          page === 1
            ? "the cat sat"
            : page === 2
            ? "no match here"
            : "the CAT ran"
        );
      expect(await el.search("cat")).to.equal(2);
      expect(el.page).to.equal(1);
      expect(await el.searchPrevious()).to.be.true;
      expect(el.page).to.equal(3); // wraps backward from the first match to the last
    } finally {
      restore();
    }
  });

  it("an empty query resolves 0 matches and behaves like clearSearch", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      expect(await el.search("  ")).to.equal(0);
      expect(await el.searchNext()).to.be.false;
      expect(await el.searchPrevious()).to.be.false;
    } finally {
      restore();
    }
  });

  it("never adds a search match to highlights, and clearSearch removes painted marks", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("at");
      await el.updateComplete;
      expect(el.highlights).to.deep.equal([]);
      expect(
        listShadowRoot(el).querySelectorAll('[part~="search-match"]').length
      ).to.be.greaterThan(0);
      el.clearSearch();
      await el.updateComplete;
      expect(
        listShadowRoot(el).querySelectorAll('[part~="search-match"]').length
      ).to.equal(0);
    } finally {
      restore();
    }
  });

  it("announces one canonical empty search state when src replaces a searched document", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitUntil(() => el.pageViewerSnapshot.status === "ready");
      expect(await el.search("page")).to.equal(2);
      const details: unknown[] = [];
      el.addEventListener("lr-search-change", (event) => details.push(event.detail));
      el.src = "https://example.test/other.pdf";
      await el.updateComplete;
      expect(details).to.deep.equal([
        { query: "", matchCount: 0, matchCountExact: true, activeIndex: -1 },
      ]);
      // A second replacement with no search state left to clear stays silent.
      el.src = "https://example.test/third.pdf";
      await el.updateComplete;
      expect(details).to.have.lengthOf(1);
    } finally {
      restore();
    }
  });

  it("clearSearch resets lr-search-change to a 0/-1 state", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("cat");
      const eventPromise = oneEvent(el, "lr-search-change");
      el.clearSearch();
      expect((await eventPromise).detail).to.deep.equal({
        query: "",
        matchCount: 0,
        matchCountExact: true,
        activeIndex: -1,
      });
    } finally {
      restore();
    }
  });

  it("is accessible with an active search match painted", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = () => Promise.resolve("the cat sat on the mat");
      await el.search("cat");
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });

  it("back-compat: toolbar/page/zoom rendering is unchanged when search is never called", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 3");
      expect(
        listShadowRoot(el).querySelectorAll('[part~="search-match"]').length
      ).to.equal(0);
    } finally {
      restore();
    }
  });

  it("paints both matches when the term repeats within a single text-layer node (regression)", async () => {
    // A real PDF page renders one <span> per text item; when a search term occurs twice inside the
    // same item ("aab" at offsets 0 and 3 of "aabaab", non-overlapping since search() advances by the
    // query length), both matches land in one physical text-layer Text node. paintSearchMatches() used
    // to throw an uncaught IndexSizeError from setStart()/setEnd() painting the second match, because
    // wrapping the first one with surroundContents() splits/shrinks the node out from under the second
    // match's precomputed offset. This single-span, no-trailing-whitespace TextLayer stand-in (unlike
    // the shared FakeTextLayer, which inserts an extra whitespace Text node per word) keeps the DOM and
    // getPageText() coordinate spaces exactly aligned so the two matches are provably in one node.
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    class SingleSpanTextLayer {
      constructor(private options: { container: HTMLElement }) {}
      render(): Promise<void> {
        const span = document.createElement("span");
        span.textContent = "aabaab";
        this.options.container.appendChild(span);
        return Promise.resolve();
      }
      cancel(): void {}
    }
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          streamTextContent: () => fakeTextContentStream([{ str: 'aabaab', hasEOL: false }]),
          getTextContent: () =>
            Promise.resolve({ items: [{ str: "aabaab", hasEOL: false }] }),
        }),
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: Promise.resolve(doc) }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: SingleSpanTextLayer,
        });
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const count = await el.search("aab"); // used to reject with an uncaught IndexSizeError
      expect(count).to.equal(2);
      const marks = listShadowRoot(el).querySelectorAll(
        'mark[part~="search-match"]'
      );
      expect(marks.length).to.equal(2);
      expect(Array.from(marks).map((mark) => mark.textContent)).to.deep.equal([
        "aab",
        "aab",
      ]);
    } finally {
      restore();
    }
  });

  it("skips an injected overlapping match instead of throwing out of the rest of a page's paint pass (defensive)", async () => {
    // Inject an overlap that public searches never produce. The earlier mark may split the text
    // node and invalidate the later range, but the rest of the paint pass must still finish.
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      await waitUntil(
        () =>
          listShadowRoot(el).querySelector('[part="text-layer"] span') !== null
      );
      const internals = el as unknown as {
        searchState: { matches: unknown; activeIndex: number };
        finder: {
          prepareTextRuntime(): Promise<void>;
          searchController: { paintSearchMatches(page: number): void };
        };
      };
      await internals.finder.prepareTextRuntime();
      // The first rendered word is "Overall" (7 raw chars). [0,5) and [2,7) overlap within it.
      internals.searchState.matches = [
        { page: 1, start: 0, length: 5 },
        { page: 1, start: 2, length: 5 },
      ];
      internals.searchState.activeIndex = 0;
      expect(() => internals.finder.searchController.paintSearchMatches(1)).not.to.throw();
      const marks = listShadowRoot(el).querySelectorAll(
        'mark[part~="search-match"]'
      );
      expect(marks.length).to.equal(1); // only the first, valid match painted; the overlapping one was skipped
      expect(marks[0]?.textContent).to.equal("Overa");
    } finally {
      restore();
    }
  });

  it('bounds streamed peer text before both extraction and TextLayer rendering', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const oversizedItems = new Array(20_001).fill({
      str: 'x',
      hasEOL: false,
      fontName: 'f1',
    });
    let sourceCancels = 0;
    const stream = (): ReadableStream<unknown> => new ReadableStream({
      start(controller) {
        controller.enqueue({
          items: oversizedItems,
          styles: { f1: { fontFamily: 'sans-serif', ascent: 1 } },
          lang: 'en',
        });
        controller.enqueue({ items: [{ str: 'must-not-pass' }], styles: {} });
      },
      cancel() {
        sourceCancels++;
      },
    });
    class ConsumingTextLayer {
      static renderedItems = 0;
      constructor(private options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        const reader = this.options.textContentSource.getReader();
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          const value = result.value as { items?: unknown[] };
          ConsumingTextLayer.renderedItems += value.items?.length ?? 0;
        }
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: stream,
      getTextContent: () => Promise.reject(new Error('stream path should be used')),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: ConsumingTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/bounded.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => ConsumingTextLayer.renderedItems > 0);
      const text = await el.getPageText(1);
      expect(ConsumingTextLayer.renderedItems).to.equal(20_000);
      expect(text.length).to.equal(40_000);
      expect(sourceCancels).to.be.greaterThan(1);
      expect(
        (el as unknown as { pageText: { truncated: Set<number> } }).pageText.truncated.has(1)
      ).to.be.true;
    } finally {
      restore();
    }
  });

  // PDF.js merges every chunk's `styles` into one document-wide style cache with `Object.assign`, so
  // an own property whose value is `undefined` overwrites -- and destroys -- a good style an earlier
  // chunk already contributed. A font is introduced once and then referenced by later chunks that no
  // longer carry it, which is exactly this shape. `hasOwnProperty` rather than a `=== undefined`
  // comparison is the whole point: the latter cannot tell "absent" from "present but undefined".
  it('never copies a font absent from a later chunk as an own undefined style property', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const enqueued: Record<string, unknown>[] = [];
    class RecordingTextLayer {
      constructor(private options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        const reader = this.options.textContentSource.getReader();
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          const value = result.value as { styles?: Record<string, unknown> };
          enqueued.push(value.styles ?? {});
        }
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => new ReadableStream({
        start(controller) {
          controller.enqueue({
            items: [{ str: 'alpha', hasEOL: false, fontName: 'f1' }],
            styles: { f1: { fontFamily: 'sans-serif', ascent: 1 }, f2: null },
            lang: 'en',
          });
          // `f1` was introduced by the chunk above and is absent here; `f2` is present but falsy, so
          // a truthiness guard would wrongly drop it.
          controller.enqueue({
            items: [
              { str: 'beta', hasEOL: false, fontName: 'f1' },
              { str: 'gamma', hasEOL: false, fontName: 'f2' },
            ],
            styles: { f2: null },
            lang: 'en',
          });
          controller.close();
        },
      }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: RecordingTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/style-cache.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => enqueued.length >= 2);
      const [firstStyles, secondStyles] = enqueued as [Record<string, unknown>, Record<string, unknown>];
      expect(
        Object.prototype.hasOwnProperty.call(firstStyles, 'f1'),
        'introducing chunk keeps its own font style',
      ).to.be.true;
      expect(
        Object.prototype.hasOwnProperty.call(secondStyles, 'f1'),
        'later chunk must not republish an absent font as undefined',
      ).to.be.false;
      expect(
        Object.prototype.hasOwnProperty.call(secondStyles, 'f2'),
        'a present-but-falsy font style must still be copied',
      ).to.be.true;
      expect(secondStyles['f2']).to.equal(null);
    } finally {
      restore();
    }
  });

  it('fails closed instead of materializing the unbounded getTextContent fallback', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    let fallbackCalls = 0;
    try {
      el.src = 'https://example.test/no-stream.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const malformedDocument = doc as unknown as { getPage: () => Promise<unknown> };
      malformedDocument.getPage = () => Promise.resolve({
        ...fakePage(1),
        streamTextContent: () => ({ not: 'a stream' }),
        getTextContent: () => {
          fallbackCalls++;
          return Promise.resolve({ items: [{ str: 'unbounded' }] });
        },
      });
      let rejected = false;
      try {
        await el.getPageText(1);
      } catch {
        rejected = true;
      }
      expect(rejected).to.be.true;
      expect(fallbackCalls).to.equal(0);
    } finally {
      restore();
    }
  });

  it('converts an opaque non-stream TextLayer source into a bounded empty stream', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    let receivedReadableStream = false;
    let amplifiedOpaqueSource = false;
    class InspectingTextLayer {
      constructor(private options: { textContentSource: unknown; container: HTMLElement }) {}
      async render(): Promise<void> {
        const source = this.options.textContentSource;
        if (!source || typeof source !== 'object' || !('getReader' in source)) {
          amplifiedOpaqueSource = true;
          for (let index = 0; index < 20_001; index++) {
            this.options.container.append(document.createElement('span'));
          }
          return;
        }
        receivedReadableStream = true;
        const reader = (source as ReadableStream<unknown>).getReader();
        expect((await reader.read()).done).to.be.true;
      }
      cancel(): void {}
    }
    const page = {
      ...fakePage(1),
      streamTextContent: () => ({ opaque: true }),
    };
    const doc = { numPages: 1, getPage: () => Promise.resolve(page) };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: InspectingTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/opaque-text-layer.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => receivedReadableStream);
      expect(amplifiedOpaqueSource).to.be.false;
      expect(listShadowRoot(el).querySelectorAll('[part="text-layer"] span').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('admits at most 64 concurrent page-text streams and cancels them on disconnect', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(65);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    let activeStreams = 0;
    let peakStreams = 0;
    let cancelledStreams = 0;
    try {
      el.src = 'https://example.test/concurrent-text.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      doc.getPage = (pageNumber: number) => Promise.resolve({
        ...fakePage(pageNumber),
        streamTextContent: () => new ReadableStream({
          start() {
            activeStreams++;
            peakStreams = Math.max(peakStreams, activeStreams);
          },
          cancel() {
            activeStreams--;
            cancelledStreams++;
          },
        }),
      });
      const reads: Promise<unknown>[] = [];
      for (let page = 1; page <= 65; page++) reads.push(el.getPageText(page).catch((error) => error));
      await aTimeout(0);
      expect(peakStreams).to.be.at.most(64);
      expect(activeStreams).to.equal(64);
      expect((el as unknown as { pageText: { cache: Map<number, unknown> } }).pageText.cache.size).to.equal(64);
      el.remove();
      await Promise.all(reads);
      expect(activeStreams).to.equal(0);
      expect(cancelledStreams).to.equal(64);
    } finally {
      if (document.body.contains(el)) el.remove();
      restore();
    }
  });

  it('keeps a replacement page-text promise when an evicted predecessor rejects late', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const firstPage = deferred<ReturnType<typeof fakePage>>();
    const secondPage = deferred<ReturnType<typeof fakePage>>();
    let getPageCalls = 0;
    installFakeLoader(el, {
      numPages: 65,
      getPage(page) {
        if (page !== 65) return Promise.resolve(fakePage(page));
        return ++getPageCalls === 1 ? firstPage.promise : secondPage.promise;
      },
    });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/cache-aba.pdf';
      await waitFor(el, '[part="toolbar"]');
      const stale = el.getPageText(65).catch((error: unknown) => error);
      for (let page = 1; page <= 64; page++) await el.getPageText(page);

      const current = el.getPageText(65);
      expect(getPageCalls).to.equal(2);
      secondPage.resolve({
        ...fakePage(65),
        streamTextContent: () => fakeTextContentStream([{ str: 'current' }]),
      });
      expect(await current).to.equal('current ');

      const failure = new Error('retired page');
      firstPage.reject(failure);
      expect(await stale === failure).to.equal(true);
      expect(await el.getPageText(65)).to.equal('current ');
      expect(getPageCalls).to.equal(2);
    } finally {
      restore();
    }
  });

  it('does not open a stale page-text stream when an evicted page lookup resolves late', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const pending = deferred<ReturnType<typeof fakePage>>();
    let opens = 0;
    installFakeLoader(el, {
      numPages: 65,
      getPage(page) {
        return page === 65 ? pending.promise : Promise.resolve(fakePage(page));
      },
    });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/retired-text.pdf';
      await waitFor(el, '[part="toolbar"]');
      const retired = el.getPageText(65).catch((error: unknown) => error);
      for (let page = 1; page <= 64; page++) await el.getPageText(page);

      pending.resolve({
        ...fakePage(65),
        streamTextContent: () => {
          opens++;
          return fakeTextContentStream([{ str: 'Fresh text' }]);
        },
      });
      const failure = await retired;
      expect(failure).to.be.instanceOf(DOMException);
      expect((failure as DOMException).name).to.equal('AbortError');
      expect(opens).to.equal(0);
      expect(await el.getPageText(65)).to.equal('Fresh text ');
      expect(opens).to.equal(1);
    } finally {
      restore();
    }
  });

  it('evicts truncated-page metadata with the 64-page text cache', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const oversizedItems = new Array(20_001).fill({ str: 'x', hasEOL: false });
    const doc = {
      numPages: 65,
      getPage: (pageNumber: number) => Promise.resolve({
        ...fakePage(pageNumber),
        streamTextContent: () => fakeTextContentStream(oversizedItems),
        getTextContent: () => Promise.resolve({ items: oversizedItems }),
      }),
    };
    class NoopTextLayer {
      render(): Promise<void> { return Promise.resolve(); }
      cancel(): void {}
    }
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve(doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: NoopTextLayer,
      });
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/truncated-pages.pdf';
      await waitFor(el, '[part="toolbar"]');
      for (let page = 1; page <= 65; page++) await el.getPageText(page);
      const internals = el as unknown as {
        pageText: {
          cache: Map<number, unknown>;
          truncated: Set<number>;
        };
      };
      expect(internals.pageText.cache.size).to.equal(64);
      expect(internals.pageText.truncated.size).to.equal(64);
      expect(internals.pageText.truncated.has(1)).to.be.false;
      expect(internals.pageText.truncated.has(65)).to.be.true;
    } finally {
      restore();
    }
  });

  it('evicts completed caller-owned thumbnail canvases from render-version tracking', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/thumbnails.pdf';
      await waitFor(el, '[part="toolbar"]');
      for (let index = 0; index < 25; index++) {
        expect(await el.renderPageThumbnail(1, document.createElement('canvas'))).to.be.true;
      }
      const internals = el as unknown as {
        renderer: {
          thumbnailTasks: Map<HTMLCanvasElement, unknown>;
          thumbnailVersions: Map<HTMLCanvasElement, number>;
        };
      };
      expect(internals.renderer.thumbnailTasks.size).to.equal(0);
      expect(internals.renderer.thumbnailVersions.size).to.equal(0);
    } finally {
      restore();
    }
  });

  it('deletes unmounted page generations without allowing an old render to win after remount', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/remount.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const firstPage = deferred<ReturnType<typeof fakePage>>();
      const secondPage = deferred<ReturnType<typeof fakePage>>();
      let calls = 0;
      doc.getPage = () => ++calls === 1 ? firstPage.promise : secondPage.promise;
      const internals = el as unknown as {
        renderer: {
          pageCanvasRef(page: number): (element: Element | undefined) => void;
          versions: Map<number, number>;
        };
      };
      const firstCanvas = document.createElement('canvas');
      const firstRef = internals.renderer.pageCanvasRef(42);
      firstRef(firstCanvas);
      firstRef(undefined);
      expect(internals.renderer.versions.has(42)).to.be.false;

      let oldRenders = 0;
      let currentRenders = 0;
      const secondCanvas = document.createElement('canvas');
      const secondRef = internals.renderer.pageCanvasRef(42);
      secondRef(secondCanvas);
      secondPage.resolve({
        ...fakePage(42),
        render: () => {
          currentRenders++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await aTimeout(0);
      firstPage.resolve({
        ...fakePage(42),
        render: () => {
          oldRenders++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await aTimeout(0);
      expect({ oldRenders, currentRenders }).to.deep.equal({ oldRenders: 0, currentRenders: 1 });
      secondRef(undefined);
      expect(internals.renderer.versions.has(42)).to.be.false;
    } finally {
      restore();
    }
  });

  it('does not let a stale successful page render hide the latest page error', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/render-race.pdf';
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const canvas = listShadowRoot(el).querySelector('[part="page-canvas"]') as HTMLCanvasElement;
      const fallback = canvas.parentElement!.querySelector('[part~="page-error"]') as HTMLElement;
      const firstDone = deferred<void>();
      const secondDone = deferred<void>();
      let pageCalls = 0;
      const doc = (el as unknown as {
        loadState: { kind: 'ready'; doc: ReturnType<typeof fakeDocument> };
      }).loadState.doc;
      doc.getPage = () => Promise.resolve({
        ...fakePage(1),
        render: () => ({
          promise: ++pageCalls === 1 ? firstDone.promise : secondDone.promise,
          cancel: () => {},
        }),
      });
      const renderer = (el as unknown as {
        renderer: { renderPage(page: number, target: HTMLCanvasElement): Promise<void> };
      }).renderer;
      const renderPage = renderer.renderPage.bind(renderer);
      const stale = renderPage(1, canvas);
      await aTimeout(0);
      const current = renderPage(1, canvas);
      await aTimeout(0);
      secondDone.reject(new Error('latest failed'));
      await current;
      expect(fallback.hidden).to.be.false;
      firstDone.resolve();
      await stale;
      expect(fallback.hidden).to.be.false;
      expect(fallback.getAttribute('part')).to.contain('page-error-visible');
    } finally {
      restore();
    }
  });

  it('resets search coordinates on disconnect before reloading the same src', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/reconnect-search.pdf';
      await waitFor(el, '[part="toolbar"]');
      (el as unknown as { getPageText(page: number): Promise<string> }).getPageText = () =>
        Promise.resolve('cat');
      expect(await el.search('cat')).to.equal(1);
      el.remove();
      await aTimeout(0); // the search reset happens once the element has really left
      expect(await el.searchNext()).to.be.false;
      const detached = (el as unknown as {
        searchState: { query: string; matches: unknown[]; activeIndex: number };
      }).searchState;
      expect(detached.query).to.equal('');
      expect(detached.matches).to.deep.equal([]);
      expect(detached.activeIndex).to.equal(-1);
      document.body.appendChild(el);
      await waitUntil(() => el.pageViewerSnapshot.status === 'ready');
      expect(await el.searchNext()).to.be.false;
    } finally {
      if (document.body.contains(el)) el.remove();
      restore();
    }
  });

  it('builds one exact mounted-page scope from nested text nodes without textContent duplication', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const firstRun = document.createElement('span');
    firstRun.append('hel');
    const emphasis = document.createElement('em');
    emphasis.append('lo');
    firstRun.append(emphasis);
    const nestedRun = document.createElement('span');
    nestedRun.append('!');
    firstRun.append(nestedRun);
    const secondRun = document.createElement('span');
    secondRun.append('world');
    container.append(firstRun, secondRun);
    const runtimeEl = el as unknown as {
      finder: { prepareTextRuntime(): Promise<void> };
      pageText: { mountedScope(target: HTMLElement): { text: string; segments: unknown[]; truncated: boolean } };
    };
    await runtimeEl.finder.prepareTextRuntime();
    const scope = runtimeEl.pageText.mountedScope(container);
    expect(scope.text).to.equal('hello! world');
    expect(scope.segments.length).to.equal(4);
    expect(scope.truncated).to.be.false;
  });

  it('applies the candidate and 100-item budgets globally without page-one starvation', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const canvasOne = document.createElement('canvas');
    const canvasTwo = document.createElement('canvas');
    const internals = el as unknown as {
      loadState: unknown;
      pageCanvases: Map<number, HTMLCanvasElement>;
      textLayerContainers: Map<number, HTMLElement>;
      finder: {
        prepareTextRuntime(): Promise<void>;
        highlights: Map<number, Array<{ id: string }>>;
        resolveMountedPageHighlights(): void;
      };
    };
    await internals.finder.prepareTextRuntime();
    internals.loadState = { kind: 'ready', doc: fakeDocument(2), pageCount: 2 };
    internals.pageCanvases.set(1, canvasOne);
    internals.pageCanvases.set(2, canvasTwo);
    internals.textLayerContainers.set(1, document.createElement('div'));
    internals.textLayerContainers.set(2, document.createElement('div'));
    el.highlights = Array.from({ length: 1_000 }, (_, index) => ({
      id: `page-two-${index}`,
      anchor: { kind: 'page' as const, page: 2 },
    }));
    el.activeHighlightId = 'page-two-999';
    internals.finder.resolveMountedPageHighlights();
    expect(internals.finder.highlights.get(1)).to.deep.equal([]);
    expect(internals.finder.highlights.get(2)!.length).to.equal(100);
    expect(internals.finder.highlights.get(2)!.some(({ id }) => id === 'page-two-999')).to.be.true;
  });

  it('reserves the page mark budget for the active multi-node match', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const span = document.createElement('span');
    for (let index = 0; index < 101; index++) span.append('ca', 't');
    container.append(span);
    const internals = await mountSearchPage(el, container);
    internals.searchState.matches = Array.from({ length: 101 }, (_, index) => ({
      page: 1, start: index * 3, length: 3,
    }));
    internals.searchState.activeIndex = 0;
    internals.finder.searchController.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(200);
    const active = container.querySelectorAll('mark[part~="search-match-active"]');
    expect([...active].map(mark => mark.textContent)).to.deep.equal(['ca', 't']);
  });

  it('caps one cross-node search match at 200 marks and clears it without recursive normalize', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const span = document.createElement('span');
    for (let index = 0; index < 200; index++) span.appendChild(document.createTextNode('x'));
    container.append(span);
    let normalizeCalls = 0;
    span.normalize = () => { normalizeCalls++; };
    const internals = await mountSearchPage(el, container);
    internals.searchState.matches = [{ page: 1, start: 0, length: 200 }];
    internals.searchState.activeIndex = 0;
    internals.finder.searchController.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(200);
    internals.finder.searchController.clearSearchPaint(container);
    expect(normalizeCalls).to.equal(0);
    expect(span.textContent).to.equal('x'.repeat(200));
    expect(span.childNodes.length).to.equal(1);

    span.replaceChildren(...new Array(201).fill(undefined).map(() => document.createTextNode('x')));
    internals.searchState.matches = [{ page: 1, start: 0, length: 201 }];
    internals.finder.searchController.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(0);
  });

  it('refuses a tiny search match when splitting its full Text node exceeds the work budget', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const span = document.createElement('span');
    const source = document.createTextNode(`x${'y'.repeat(1_000_000)}`);
    span.append(source);
    container.append(span);
    const internals = await mountSearchPage(el, container);
    internals.searchState.matches = [{ page: 1, start: 0, length: 1 }];
    internals.searchState.activeIndex = 0;
    internals.finder.searchController.paintSearchMatches(1);
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(0);
    expect(span.childNodes.length).to.equal(1);
    expect(source.data.length).to.equal(1_000_001);
  });

  it("re-runs the active search and invalidates cached text indexes after an effective locale change", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let getPageTextCalls = 0;
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) => {
        getPageTextCalls++;
        return Promise.resolve(page === 1 ? "the cat sat" : "");
      };
      expect(await el.search("cat")).to.equal(1);
      const callsBefore = getPageTextCalls;

      el.locale = "fr";
      await waitUntil(() => getPageTextCalls > callsBefore);
      expect(getPageTextCalls).to.equal(callsBefore + 1);
      const state = el as unknown as { searchState: { matches: unknown[] } };
      expect(state.searchState.matches).to.have.lengthOf(1); // the re-run search still finds the match
    } finally {
      restore();
    }
  });

  it("does not re-run an empty search after a locale change", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      let getPageTextCalls = 0;
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) => {
        getPageTextCalls++;
        return Promise.resolve(page === 1 ? "the cat sat" : "");
      };
      el.locale = "fr";
      await el.updateComplete;
      await twoFrames();
      expect(getPageTextCalls, "no active query -> locale change must not trigger a scan").to.equal(0);
    } finally {
      restore();
    }
  });

  it('does not navigate the old results while a replacement query reads a missing page', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    const pending = deferred<string>();
    let reads = 0;
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      el.getPageText = async page => {
        if (page === 1) return 'apple apple';
        if (++reads === 1) throw new Error('page unavailable');
        return pending.promise;
      };
      expect(await el.search('apple')).to.equal(2);
      const changes: unknown[] = [];
      el.addEventListener('lr-search-change', event => changes.push(event.detail));
      const replacement = el.search('pear');
      await waitUntil(() => reads === 2);
      const step = el.searchNext();
      pending.resolve('pear');
      expect(await step).to.equal(false);
      expect(await replacement).to.equal(1);
      expect(changes).to.deep.equal([{ query: 'pear', matchCount: 1, matchCountExact: true, activeIndex: 0 }]);
    } finally {
      pending.resolve('');
      restore();
    }
  });

  it("aborts a stale search scan when a newer search() call supersedes it", async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        Promise.resolve(page === 1 ? "apple pie" : "banana bread");
      const stale = el.search("apple");
      const fresh = await el.search("banana");
      await stale;
      expect(fresh).to.equal(1);
    } finally {
      restore();
    }
  });
});
