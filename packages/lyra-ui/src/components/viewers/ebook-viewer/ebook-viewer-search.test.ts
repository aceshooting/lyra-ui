import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { VIEWER_SEARCH_QUERY_LIMIT } from '../viewer-search-limits.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { fakeBook, stubFetch, deferred, fakeBookWithFeatures, fakeBookWithLoadBinding } from '../../../../test/ebook-viewer-fixtures.js';

afterEach(() => __setEpubJsForTesting(undefined));

describe("lr-ebook-viewer search", () => {
  it("lets a newer search win when the older one's section find settles late", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const item = fake.book.spine.spineItems[0]!;
    const originalFind = item.find;
    let releaseFind: ((value: unknown) => void) | undefined;
    item.find = ((query: string) => {
      if (query !== "map" || releaseFind) return originalFind(query);
      return new Promise((resolve) => { releaseFind = resolve; });
    }) as typeof item.find;
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const details: Array<{ query: string; matchCount: number }> = [];
      el.addEventListener("lr-search-change", (event) => details.push(event.detail));
      const stale = el.search("map");
      await waitUntil(() => releaseFind !== undefined, "the first search never reached find()");
      expect(await el.search("treasure")).to.equal(1);
      releaseFind!([{ cfi: "epubcfi(/6/2!/4/stale)", excerpt: "stale" }]);
      expect(await stale).to.equal(1);
      expect(details.map((detail) => detail.query)).to.deep.equal(["treasure"]);
    } finally {
      restore();
    }
  });

  it("lets a newer search win when the older one's last section load fails late", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const item = fake.book.spine.spineItems[0]!;
    const originalLoad = item.load;
    let failLoad: ((error: unknown) => void) | undefined;
    item.load = (() => {
      if (failLoad) return originalLoad();
      return new Promise<void>((_resolve, reject) => { failLoad = reject; });
    }) as typeof item.load;
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const details: Array<{ query: string; matchCountExact: boolean }> = [];
      el.addEventListener("lr-search-change", (event) => details.push(event.detail));
      const stale = el.search("map");
      await waitUntil(() => failLoad !== undefined, "the first search never loaded its section");
      expect(await el.search("treasure")).to.equal(1);
      failLoad!(new Error("section unavailable"));
      expect(await stale).to.equal(1);
      expect(details).to.have.lengthOf(1);
      expect(details[0]).to.include({ query: "treasure", matchCountExact: true });
    } finally {
      restore();
    }
  });

  it('ignores steps while a new query replaces the previous results', async () => {
    const fake = fakeBookWithFeatures({ 'one.xhtml': 'map', 'two.xhtml': 'map' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`);
      await twoFrames();
      expect(await el.search('map')).to.equal(2);
      const repeated = el.search('map');
      expect(await el.searchNext()).to.equal(true);
      await repeated;
      const changes: unknown[] = [];
      el.addEventListener('lr-search-change', event => changes.push(event.detail));
      const replacement = el.search('absent');
      expect(await Promise.all([el.searchNext(), el.searchPrevious()])).to.deep.equal([false, false]);
      expect(await replacement).to.equal(0);
      expect(changes).to.deep.equal([{ query: 'absent', matchCount: 0, matchCountExact: true, activeIndex: -1 }]);
      expect(fake.displayedCfis).to.have.lengthOf(2);
    } finally { restore(); }
  });

  it("finds matches across spine sections in order and navigates", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "no match",
      "ch2.xhtml": "the treasure map",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const count = await el.search("treasure");
      expect(count).to.equal(1);
      expect(await el.searchNext()).to.be.true;
      expect(fake.highlightCalls.length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("caps peer-produced search results at 10,000 matches", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "needle" });
    fake.book.spine.spineItems[0]!.find = () =>
      Array.from({ length: 25_000 }, (_unused, index) => ({
        cfi: `epubcfi(/6/2!/4/${index})`,
        excerpt: `match ${index}`,
      }));
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener("lr-search-change", (event) => {
        detail = event.detail;
      });
      expect(await el.search("needle")).to.equal(10_000);
      const state = el as unknown as { searchMatches: unknown[] };
      expect(state.searchMatches.length).to.equal(10_000);
      expect(detail).to.deep.include({
        matchCount: 10_000,
        matchCountExact: false,
      });
    } finally {
      restore();
    }
  });

  it('retains descriptor-safe find siblings and marks malformed or capped positions inexact', async () => {
    const resultTarget: unknown[] = new Array(10_001);
    Object.defineProperty(resultTarget, '0', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('accessor-backed find results are malformed');
      },
    });
    Object.defineProperty(resultTarget, '1', {
      configurable: true,
      enumerable: true,
      value: { cfi: 'epubcfi(/6/valid-one)', excerpt: 'first valid sibling' },
      writable: true,
    });
    Object.defineProperty(resultTarget, '9999', {
      configurable: true,
      enumerable: true,
      value: { cfi: 'epubcfi(/6/valid-last)', excerpt: 'last admitted sibling' },
      writable: true,
    });
    let tailReads = 0;
    const results = new Proxy(resultTarget, {
      get() {
        throw new Error('find results must not be iterated or value-read');
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === '10000') {
          tailReads += 1;
          throw new Error('find projection must stop before position 10000');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const rendition = {
      display: () => Promise.resolve(),
      next: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const book = {
      spine: {
        spineItems: [{
          load: () => Promise.resolve(),
          find: () => ({
            then(resolve: (value: unknown) => void): void {
              resolve(results);
            },
          }),
          unload: () => {},
        }],
      },
    };
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer></lr-ebook-viewer>`);
    const target = el as unknown as { book: typeof book; rendition: typeof rendition };
    target.book = book;
    target.rendition = rendition;
    const changed = oneEvent(el, 'lr-search-change');

    expect(await el.search('needle')).to.equal(2);
    expect((await changed).detail).to.deep.include({ matchCount: 2, matchCountExact: false });
    expect(tailReads).to.equal(0);
  });

  it("rejects an oversized query before loading or searching a spine section", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "needle" });
    let findCalls = 0;
    fake.book.spine.spineItems[0]!.find = () => {
      findCalls++;
      return [];
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const changed = oneEvent(el, "lr-search-change");
      const query = "x".repeat(VIEWER_SEARCH_QUERY_LIMIT + 1);

      expect(await el.search(query)).to.equal(0);
      expect(findCalls).to.equal(0);
      expect((await changed).detail).to.deep.equal({
        query,
        matchCount: 0,
        matchCountExact: false,
        activeIndex: -1,
      });
    } finally {
      restore();
    }
  });

  it("always unloads a spine section when find rejects", async () => {
    let unloads = 0;
    const rendition = {
      display: () => Promise.resolve(),
      next: () => Promise.resolve(),
      prev: () => Promise.resolve(),
      on: () => {},
      annotations: { highlight: () => {}, remove: () => {} },
    };
    const book = {
      ready: Promise.resolve(),
      spine: {
        spineItems: [
          {
            load: () => Promise.resolve(),
            find: () => Promise.reject(new Error("broken chapter")),
            unload: () => {
              unloads++;
            },
          },
        ],
      },
      renderTo: () => rendition,
      destroy: () => {},
    };
    __setEpubJsForTesting((() => book) as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("anything")).to.equal(0);
      expect(unloads).to.equal(1);
    } finally {
      restore();
    }
  });

  it("aborts a stale scan when a newer search() call supersedes it", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple",
      "ch2.xhtml": "banana",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.search("apple");
      const fresh = await el.search("banana");
      await stale;
      expect(fresh).to.equal(1);
    } finally {
      restore();
    }
  });

  it("emits lr-search-change with the query, match count, and active index", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "no match",
      "ch2.xhtml": "the treasure map",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const listener = oneEvent(el, "lr-search-change");
      await el.search("treasure");
      const event = (await listener) as CustomEvent<{
        query: string;
        matchCount: number;
        matchCountExact: boolean;
        activeIndex: number;
      }>;
      expect(event.detail).to.deep.equal({
        query: "treasure",
        matchCount: 1,
        matchCountExact: true,
        activeIndex: 0,
      });
      expect(
        fake.highlightCalls.some((call) => call.className === "lr-ebook-search")
      ).to.be.true;
    } finally {
      restore();
    }
  });

  it("clearSearch() resets to a 0-match state and emits lr-search-change", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "no match",
      "ch2.xhtml": "the treasure map",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.search("treasure");
      const listener = oneEvent(el, "lr-search-change");
      el.clearSearch();
      const event = (await listener) as CustomEvent<{
        query: string;
        matchCount: number;
        matchCountExact: boolean;
        activeIndex: number;
      }>;
      expect(event.detail).to.deep.equal({
        query: "",
        matchCount: 0,
        matchCountExact: true,
        activeIndex: -1,
      });
    } finally {
      restore();
    }
  });

  it('contains one failing saved search-annotation removal and permits a replacement search', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'needle' });
    let throwOnRemove = false;
    let removeAttempts = 0;
    fake.rendition.annotations.remove = () => {
      removeAttempts += 1;
      if (throwOnRemove) throw new Error('saved annotation removal failed');
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: 'Localized annotation removal failure.' }}
        ></lr-ebook-viewer>
      `);
      await twoFrames();
      expect(await el.search('needle')).to.equal(1);

      throwOnRemove = true;
      let errorCount = 0;
      el.addEventListener('lr-render-error', () => { errorCount += 1; });
      const failure = oneEvent(el, 'lr-render-error');

      expect(() => el.clearSearch()).not.to.throw();
      await failure;
      await el.updateComplete;
      expect(removeAttempts).to.equal(1);
      expect(errorCount).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent)
        .to.equal('Localized annotation removal failure.');

      expect(await el.search('needle')).to.equal(1);
      expect(removeAttempts).to.equal(1);
      expect(errorCount).to.equal(1);
    } finally {
      restore();
    }
  });

  it("resolves 0 and resets to a no-match state for an empty query, or before a book has loaded", async () => {
    const fresh = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(await fresh.search("anything")).to.equal(0); // no book loaded yet

    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search('treasure')).to.equal(1);
      const queries: string[] = [];
      el.addEventListener('lr-search-change', ({ detail }) => queries.push(detail.query));
      expect(await el.search('   ')).to.equal(0);
      el.locale = 'fr';
      await el.updateComplete;
      expect(queries).to.deep.equal(['']);
      expect(await el.searchNext()).to.equal(false);
    } finally {
      restore();
    }
  });

  it("resolves 0 matches when the query is not found anywhere in the spine", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "nothing relevant here" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("zzzznotfound")).to.equal(0);
    } finally {
      restore();
    }
  });

  it("resolves 0 matches (instead of throwing) against a loaded book with no spine", async () => {
    const fake = fakeBook(); // no `spine` field at all
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("anything")).to.equal(0);
    } finally {
      restore();
    }
  });

  it("binds book.load into item.load() and tolerates a nullish item.find() result", async () => {
    const fake = fakeBookWithLoadBinding();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("anything")).to.equal(0);
      expect(fake.loadArgs).to.have.lengthOf(1);
      expect(typeof fake.loadArgs[0]).to.equal("function"); // book.load was bound and forwarded
    } finally {
      restore();
    }
  });

  it("skips a spine section that throws instead of aborting the whole scan", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple",
      "ch2.xhtml": "banana",
    });
    fake.book.spine.spineItems[0]!.find = () => {
      throw new Error("boom");
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("banana")).to.equal(1);
    } finally {
      restore();
    }
  });

  it("applies the stale-scan guard after finishing its last spine item too, not just mid-loop", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "apple pie" }); // single spine item
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.search("apple");
      el.clearSearch(); // bumps the search generation synchronously while `stale` is suspended mid-scan
      expect(await stale).to.equal(0); // the post-loop generation guard discards the stale scan's own result
    } finally {
      restore();
    }
  });

  it("does not annotate a stale match after a newer search supersedes its delayed display", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple pie",
      "ch2.xhtml": "banana bread",
    });
    const delayedDisplay = deferred<void>();
    const originalDisplay = fake.rendition.display;
    fake.rendition.display = (target?: string) => {
      const immediate = originalDisplay(target);
      return target?.includes("ch1.xhtml") ? delayedDisplay.promise : immediate;
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.search("apple");
      await waitUntil(() =>
        fake.displayedCfis.some((cfi) => cfi.includes("ch1.xhtml"))
      );
      expect(await el.search("banana")).to.equal(1);
      delayedDisplay.resolve();
      await stale;
      const painted = fake.highlightCalls.filter(
        (call) => call.className === "lr-ebook-search"
      );
      expect(painted[painted.length - 1]?.cfi).to.include("ch2.xhtml");
    } finally {
      restore();
    }
  });

  it("searchNext() and searchPrevious() resolve false and no-op when there are no matches", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.searchNext()).to.be.false;
      expect(await el.searchPrevious()).to.be.false;
    } finally {
      restore();
    }
  });

  it("searchPrevious() wraps to the last match and paints it", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "apple pie",
      "ch2.xhtml": "apple tart",
    });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const count = await el.search("apple");
      expect(count).to.equal(2);
      fake.highlightCalls.length = 0;
      expect(await el.searchPrevious()).to.be.true; // wraps from index 0 to the last match
      expect(fake.displayedCfis[fake.displayedCfis.length - 1]).to.equal(
        "epubcfi(/6/2!/4/ch2.xhtml)"
      );
      expect(
        fake.highlightCalls.some((call) => call.className === "lr-ebook-search")
      ).to.be.true;
    } finally {
      restore();
    }
  });

  it("showSearchMatch() is a defensive no-op for an out-of-range index", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "apple" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.search("apple");
      await (
        el as unknown as { showSearchMatch: (i: number) => Promise<void> }
      ).showSearchMatch(99); // must not throw
    } finally {
      restore();
    }
  });

  it('announces the chapter reached by a toolbar navigation', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'one', 'ch2.xhtml': 'two' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`)) as LyraEbookViewer;
      await waitUntil(() => !el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.disabled);
      const spoken = (): string => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '';
      fake.relocate({ start: { cfi: 'epubcfi(/6/2!)', href: 'ch2.xhtml' } });
      await aTimeout(50);
      expect(spoken()).not.to.include('Showing Chapter 2');
      const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
      next.click();
      fake.relocate({ start: { cfi: 'epubcfi(/6/4!)', href: 'ch2.xhtml' } });
      await waitUntil(() => spoken().includes('Showing Chapter 2'), 'exact chapter not announced');
      next.click();
      fake.relocate({ start: { cfi: 'epubcfi(/6/6!)', href: 'ch1.xhtml#later' } });
      await waitUntil(() => spoken().includes('Showing Chapter 1'), 'chapter by path not announced');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!.click();
      fake.relocate({ start: { cfi: 'epubcfi(/6/8!)', href: 'appendix.xhtml' } });
      await waitUntil(() => spoken().includes('Moved to a new location'), 'generic location not announced');
    } finally {
      restore();
    }
  });

  it('does not announce a later relocation after a toolbar navigation that did not move', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'one', 'ch2.xhtml': 'two' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`)) as LyraEbookViewer;
      await waitUntil(() => !el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.disabled);
      const spoken = (): string => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '';
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!.click();
      // The navigation settles without a relocation (already at the edge); a later relocation of
      // another origin must not be announced as if the toolbar caused it.
      await twoFrames();
      fake.relocate({ start: { cfi: 'epubcfi(/6/4!)', href: 'ch2.xhtml' } });
      // wait-reason: negative assertion, margined past the announcer throttle so an armed flag would flush and fail
      await aTimeout(700);
      expect(spoken()).not.to.include('Showing Chapter 2');
    } finally {
      restore();
    }
  });

  it("leaves search-result speech to an event-driven find bar", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const sink = document.querySelector(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
      );
      const priorMessages = sink?.childElementCount ?? 0;
      const changed = oneEvent(el, 'lr-search-change');
      await el.search('treasure');
      expect((await changed as CustomEvent).detail).to.include({
        query: 'treasure',
        matchCount: 1,
        activeIndex: 0,
      });
      // wait-reason: Observe the full delayed announcement window for unwanted match speech.
      await aTimeout(600);
      const searchMessages = [...(sink?.children ?? [])].slice(priorMessages)
        .map((message) => message.textContent).join(' ');
      expect(searchMessages).not.to.include('Match 1 of 1');
    } finally {
      restore();
    }
  });

  it("re-runs the active search after an effective locale change", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    let findCalls = 0;
    const originalFind = fake.book.spine.spineItems[0]!.find;
    fake.book.spine.spineItems[0]!.find = (query: string) => {
      findCalls++;
      return originalFind(query);
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.search("treasure")).to.equal(1);
      const callsBefore = findCalls;

      el.locale = "fr";
      await waitUntil(() => findCalls > callsBefore);
      expect(findCalls).to.equal(callsBefore + 1);
    } finally {
      restore();
    }
  });

  it("handles a rejected search-match display as a localized render failure instead of throwing", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const boom = new Error("display rejected");
    fake.rendition.display = (target?: string) =>
      target === "epubcfi(/6/2!/4/ch1.xhtml)"
        ? Promise.reject(boom)
        : Promise.resolve();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized search-display failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const errorPromise = oneEvent(el, "lr-render-error");
      expect(await el.search("treasure")).to.equal(1);
      await errorPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized search-display failure.");
    } finally {
      restore();
    }
  });

  it("handles a throwing search-match annotation as a localized render failure instead of throwing", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
    const boom = new Error("highlight failed");
    fake.rendition.annotations.highlight = () => {
      throw boom;
    };
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized annotation failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const errorPromise = oneEvent(el, "lr-render-error");
      expect(await el.search("treasure")).to.equal(1);
      await errorPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized annotation failure.");
    } finally {
      restore();
    }
  });
});
