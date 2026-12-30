import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { VIEWER_SEARCH_QUERY_LIMIT } from '../viewer-search-limits.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { fakeBook, stubFetch, deferred, fakeBookWithFeatures, fakeBookWithLoadBinding } from '../../../../test/ebook-viewer-fixtures.js';

afterEach(() => __setEpubJsForTesting(undefined));

describe("scrollToAnchor (ebook)", () => {
  for (const stage of ["load", "find"] as const) {
    it(`abandons a text-quote lookup when the book is unloaded during its section ${stage}`, async () => {
      const fake = fakeBookWithFeatures({ "ch1.xhtml": "the treasure map" });
      const item = fake.book.spine.spineItems[0]!;
      const originalLoad = item.load;
      const originalFind = item.find;
      let release: (() => void) | undefined;
      if (stage === "load") {
        item.load = (() => new Promise<void>((resolve) => { release = resolve; })) as typeof item.load;
      } else {
        item.find = ((query: string) => new Promise((resolve) => {
          release = () => resolve(originalFind(query));
        })) as unknown as typeof item.find;
      }
      __setEpubJsForTesting(fake.factory as never);
      const restore = stubFetch();
      try {
        const el = (await fixture(
          html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
        )) as LyraEbookViewer;
        await twoFrames();
        const seam = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
        seam.anchorTimeoutMs = 30;
        seam.anchorRetryIntervalMs = 5;
        const displayedBefore = fake.displayedCfis.length;
        const pending = el.scrollToAnchor({ kind: "text-quote", quote: "treasure" });
        await waitUntil(() => release !== undefined, `the lookup never reached ${stage}`);
        el.src = "";
        await el.updateComplete;
        release!();
        expect(await pending).to.equal(false);
        expect(fake.displayedCfis.length).to.equal(displayedBefore);
      } finally {
        item.load = originalLoad;
        item.find = originalFind;
        restore();
      }
    });
  }

  it("reports its supported anchor kinds", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.anchorKinds).to.deep.equal(["cfi", "text-quote"]);
  });

  it("declines any anchor before a book has loaded (no rendition yet)", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/2!)" })).to
      .be.false;
  });

  it("declines an anchor kind it does not support", async () => {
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
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(await el.scrollToAnchor({ kind: "page", page: 1 })).to.be.false;
    } finally {
      restore();
    }
  });

  it("displays an exact cfi anchor", async () => {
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
      expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" })).to
        .be.true;
      expect(fake.displayedCfis).to.include("epubcfi(/6/8!)");
    } finally {
      restore();
    }
  });

  it("prevents a delayed stale text-quote anchor from displaying after a newer anchor", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "old quote" });
    const delayedFind = deferred<Array<{ cfi: string; excerpt: string }>>();
    fake.book.spine.spineItems[0]!.find = () => delayedFind.promise as never;
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const stale = el.scrollToAnchor({
        kind: "text-quote",
        quote: "old quote",
      });
      await aTimeout(0);
      expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" })).to
        .be.true;
      delayedFind.resolve([
        { cfi: "epubcfi(/6/2!/4/stale)", excerpt: "old quote" },
      ]);
      expect(await stale).to.be.false;
      expect(fake.displayedCfis[fake.displayedCfis.length - 1]).to.equal(
        "epubcfi(/6/8!)"
      );
    } finally {
      restore();
    }
  });

  it('does not report a rejected anchor display from a book superseded by src replacement', async () => {
    const rejectedDisplay = deferred<void>();
    const books: object[] = [];
    let staleAnchorDisplays = 0;
    const createBook = () => {
      const ordinal = books.length + 1;
      const rendition = {
        display: (target?: string) => {
          if (ordinal === 1 && target === 'epubcfi(/6/stale-anchor!)') {
            staleAnchorDisplays += 1;
            return rejectedDisplay.promise;
          }
          return Promise.resolve();
        },
        next: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        on: () => {},
        annotations: { highlight: () => {}, remove: () => {} },
      };
      const book = {
        ready: Promise.resolve(),
        renderTo: () => rendition,
        destroy: () => {},
      };
      books.push(book);
      return book;
    };
    __setEpubJsForTesting((() => createBook()) as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer src="https://example.test/first.epub"></lr-ebook-viewer>
      `);
      await waitUntil(() => books.length === 1 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      const stale = el.scrollToAnchor({ kind: 'cfi', cfi: 'epubcfi(/6/stale-anchor!)' });
      await waitUntil(() => staleAnchorDisplays === 1);
      let renderErrors = 0;
      let anchorResults = 0;
      el.addEventListener('lr-render-error', () => { renderErrors += 1; });
      el.addEventListener('lr-anchor-result', () => { anchorResults += 1; });

      el.src = 'https://example.test/second.epub';
      await waitUntil(() => books.length === 2 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      rejectedDisplay.reject(new Error('superseded anchor display failed'));

      expect(await stale).to.be.false;
      await el.updateComplete;
      expect(renderErrors).to.equal(0);
      expect(anchorResults).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be.true;
    } finally {
      restore();
    }
  });

  it("turns a rejected anchor display into one localized false result", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    fake.rendition.display = (target?: string) =>
      target
        ? Promise.reject(new Error("display rejected"))
        : Promise.resolve();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized ebook failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      let resultCount = 0;
      let found: boolean | undefined;
      el.addEventListener("lr-anchor-result", (event) => {
        resultCount++;
        found = (event as CustomEvent<{ found: boolean }>).detail.found;
      });
      expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" })).to
        .be.false;
      await el.updateComplete;
      expect(resultCount).to.equal(1);
      expect(found).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent
      ).to.equal("Localized ebook failure.");
    } finally {
      restore();
    }
  });

  it("shows its localized alert when applyAnchor throws directly", async () => {
    // The anchor-target scrollToAnchor() degrades a throwing applyAnchor() to a resolved `false`
    // (see anchor-target-throw-safety.contract.test.ts). This proves that the `anchorThrew()` of
    // lr-ebook-viewer (the localized [part="error"] alert) also runs, exactly once, when its own
    // applyAnchor throws directly rather than by an awaited rejected rendition.display() call.
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(html`
        <lr-ebook-viewer
          src="https://example.test/book.epub"
          .strings=${{ ebookViewerLoadError: "Localized ebook failure." }}
        ></lr-ebook-viewer>
      `)) as LyraEbookViewer;
      await twoFrames();
      const proto = Object.getPrototypeOf(el) as {
        applyAnchor: (anchor: { kind: string }) => Promise<boolean>;
      };
      const originalApplyAnchor = proto.applyAnchor;
      proto.applyAnchor = async () => {
        throw new Error("applyAnchor boom");
      };
      let resultCount = 0;
      let found: boolean | undefined;
      el.addEventListener("lr-anchor-result", (event) => {
        resultCount++;
        found = (event as CustomEvent<{ found: boolean }>).detail.found;
      });
      try {
        expect(await el.scrollToAnchor({ kind: "cfi", cfi: "epubcfi(/6/8!)" }))
          .to.be.false;
        await el.updateComplete;
        expect(
          resultCount,
          "lr-anchor-result should fire exactly once"
        ).to.equal(1);
        expect(found).to.be.false;
        expect(
          el.shadowRoot!.querySelector('[part="error"]')?.textContent
        ).to.equal("Localized ebook failure.");
      } finally {
        proto.applyAnchor = originalApplyAnchor;
      }
    } finally {
      restore();
    }
  });

  it("resolves false for a text-quote absent from every section", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(
        await el.scrollToAnchor({
          kind: "text-quote",
          quote: "not present anywhere",
        })
      ).to.be.false;
    } finally {
      restore();
    }
  });

  it("displays a text-quote anchor found in a spine section", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "world" })).to
        .be.true;
      expect(fake.displayedCfis).to.include("epubcfi(/6/2!/4/ch1.xhtml)");
    } finally {
      restore();
    }
  });

  it("uses a text-quote anchor's prefix/suffix to pick the cited occurrence, with the quote trimmed", async () => {
    const fake = fakeBookWithFeatures({
      "ch1.xhtml": "The total was 42 last year.",
      "ch2.xhtml": "This year the total was 42 again.",
    });
    const queries: string[] = [];
    for (const item of fake.book.spine.spineItems) {
      const find = item.find;
      item.find = (query: string) => {
        queries.push(query);
        return find(query);
      };
    }
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer src="https://example.test/book.epub"></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      expect(await el.scrollToAnchor({
        kind: "text-quote",
        quote: " the total was 42 ",
        prefix: "This year",
        suffix: "again",
      })).to.be.true;
      expect(fake.displayedCfis.at(-1)).to.equal("epubcfi(/6/2!/4/ch2.xhtml)");
      expect(queries.every((query) => query === "the total was 42")).to.equal(true);
      // Without context the first occurrence still wins.
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "total was 42" })).to.be.true;
      expect(fake.displayedCfis.at(-1)).to.equal("epubcfi(/6/2!/4/ch1.xhtml)");
    } finally {
      restore();
    }
  });

  it("resolves a text-quote anchor past a spine section that throws, instead of aborting the scan", async () => {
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
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "banana" }))
        .to.be.true;
    } finally {
      restore();
    }
  });

  it("binds book.load into item.load() and tolerates a nullish item.find() result while scanning for a text-quote", async () => {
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
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "anything" }))
        .to.be.false;
      expect(fake.loadArgs.length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("resolves a text-quote anchor as not found (instead of throwing) against a loaded book with no spine", async () => {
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
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "anything" }))
        .to.be.false;
    } finally {
      restore();
    }
  });

  it("declines a text-quote anchor if internal state has no book, defensively (book/rendition normally move in lockstep)", async () => {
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
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (
        el as unknown as { anchorRetryIntervalMs: number }
      ).anchorRetryIntervalMs = 5;
      (el as unknown as { book: unknown }).book = undefined; // rendition stays set
      expect(await el.scrollToAnchor({ kind: "text-quote", quote: "hello" })).to
        .be.false;
    } finally {
      restore();
    }
  });

  it("repaintHighlights() is a no-op before a book has loaded (defensive guard)", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(() =>
      (el as unknown as { repaintHighlights: () => void }).repaintHighlights()
    ).to.not.throw();
  });

  it("skips a highlight whose anchor is not a cfi when painting", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "quote-hl", anchor: { kind: "text-quote", quote: "world" } },
        { id: "cfi-hl", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;
      expect(fake.highlightCalls).to.have.lengthOf(1);
      expect(fake.highlightCalls[0]!.cfi).to.equal("epubcfi(/6/6!)");
    } finally {
      restore();
    }
  });

  it("removes a previously-painted highlight before repainting, when highlights change without a reload", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/6!)"))
        .to.be.true;

      // Same live rendition (no reload/reconnect) -- repaintHighlights() must first remove the
      // highlight it painted last time before painting the new set.
      el.highlights = [
        { id: "h2", anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" } },
      ];
      await el.updateComplete;
      expect(fake.removeCalls).to.include("epubcfi(/6/6!)");
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/8!)"))
        .to.be.true;
    } finally {
      restore();
    }
  });

  it("paints a cfi highlight via rendition.annotations.highlight() and re-applies it after a reconnect remount", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/6!)"))
        .to.be.true;

      fake.highlightCalls.length = 0;
      const otherContainer = document.createElement("div");
      document.body.appendChild(otherContainer);
      otherContainer.appendChild(el); // disconnect + reconnect synchronously, same instance
      await twoFrames();
      expect(fake.highlightCalls.some((call) => call.cfi === "epubcfi(/6/6!)"))
        .to.be.true;
      otherContainer.remove();
    } finally {
      restore();
    }
  });

  it("emits the activated cfi business identity as { highlightId }", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: " citation-1 ", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      await el.updateComplete;

      const activation = oneEvent(el, "lr-highlight-activate");
      fake.highlightCallbacks.get("epubcfi(/6/6!)")?.();

      expect((await activation).detail).to.deep.equal({
        highlightId: "citation-1",
      });
    } finally {
      restore();
    }
  });

  it('ignores a retained highlight callback from a book superseded by src replacement', async () => {
    const callbacks: Array<() => void> = [];
    const books: object[] = [];
    const createBook = () => {
      const rendition = {
        display: () => Promise.resolve(),
        next: () => Promise.resolve(),
        prev: () => Promise.resolve(),
        on: () => {},
        annotations: {
          highlight: (_cfi: string, _data: unknown, callback?: () => void) => {
            if (callback) callbacks.push(callback);
          },
          remove: () => {},
        },
      };
      const book = {
        ready: Promise.resolve(),
        renderTo: () => rendition,
        destroy: () => {},
      };
      books.push(book);
      return book;
    };
    __setEpubJsForTesting((() => createBook()) as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(html`
        <lr-ebook-viewer src="https://example.test/first.epub"></lr-ebook-viewer>
      `);
      await waitUntil(() => books.length === 1 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      el.highlights = [{ id: 'saved-highlight', anchor: { kind: 'cfi', cfi: 'epubcfi(/6/6!)' } }];
      await waitUntil(() => callbacks.length === 1);
      const staleCallback = callbacks[0]!;

      el.src = 'https://example.test/second.epub';
      await waitUntil(() => books.length === 2 && (
        el as unknown as { ebookState: { kind: string } }
      ).ebookState.kind === 'ready');
      await waitUntil(() => callbacks.length === 2);
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => { activations += 1; });

      staleCallback();
      await el.updateComplete;
      expect(activations).to.equal(0);

      const activation = oneEvent(el, 'lr-highlight-activate');
      callbacks[1]!();
      expect((await activation).detail).to.deep.equal({ highlightId: 'saved-highlight' });
      expect(activations).to.equal(1);
    } finally {
      restore();
    }
  });

  it("passes a resolved fill color as the 5th styles arg so tone actually differentiates highlight color", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        {
          id: "h1",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" },
          tone: "success",
        },
        {
          id: "h2",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" },
          tone: "danger",
        },
      ];
      await el.updateComplete;
      const successCall = fake.highlightCalls.find(
        (call) => call.cfi === "epubcfi(/6/6!)"
      );
      const dangerCall = fake.highlightCalls.find(
        (call) => call.cfi === "epubcfi(/6/8!)"
      );
      expect(successCall?.styles?.['fill']).to.be.a("string").and.not.equal("");
      expect(dangerCall?.styles?.['fill']).to.be.a("string").and.not.equal("");
      expect(successCall?.styles?.['fill']).to.not.equal(dangerCall?.styles?.['fill']);
    } finally {
      restore();
    }
  });

  it("falls back to the light-theme tone fill when the tone token resolves to nothing", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
          style="--lr-color-success-quiet: initial"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" }, tone: "success" },
      ];
      await el.updateComplete;
      const call = fake.highlightCalls.find((entry) => entry.cfi === "epubcfi(/6/6!)");
      expect(call?.styles?.['fill']).to.equal("#dafbe1");
    } finally {
      restore();
    }
  });

  it("paints the active highlight with a non-color outline and clears it for an unknown id", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        {
          id: "h1",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" },
          tone: "success",
        },
        {
          id: "h2",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" },
          tone: "danger",
        },
      ];
      el.activeHighlightId = "h2";
      await el.updateComplete;
      const active = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/8!)")
        .at(-1)!;
      const inactive = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/6!)")
        .at(-1)!;
      expect(active.className).to.contain("lr-ebook-highlight-active");
      expect(active.styles["stroke-width"]).to.equal("3");
      expect(active.styles["stroke-dasharray"]).to.equal("2 1");
      expect(active.styles["stroke"]).to.be.a("string").and.not.equal("");
      expect(inactive.className).not.to.contain("lr-ebook-highlight-active");
      expect(inactive.styles).not.to.have.property("stroke-width");

      el.activeHighlightId = "unknown";
      await el.updateComplete;
      const repainted = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/8!)")
        .at(-1)!;
      expect(repainted.className).not.to.contain("lr-ebook-highlight-active");
      expect(repainted.styles).not.to.have.property("stroke-width");
    } finally {
      restore();
    }
  });

  it('counts usable CFIs after trimming and ignores blank and overlong entries', async () => {
    const fake = fakeBookWithFeatures({ 'ch1.xhtml': 'hello world' });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = await fixture<LyraEbookViewer>(
        html`<lr-ebook-viewer lang="en-US" src="https://example.test/book.epub"></lr-ebook-viewer>`
      );
      await twoFrames();
      const entry = (id: string, cfi: string) => ({ id, anchor: { kind: 'cfi' as const, cfi } });
      const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
      const padded = 'epubcfi(/6/2!)';
      const full = [
        entry('padded', `\t${padded}${' '.repeat(VIEWER_SEARCH_QUERY_LIMIT)}`),
        ...Array.from({ length: 99 }, (_, index) => entry(String(index), `epubcfi(/6/${4 + index * 2}!)`)),
        entry('blank', '  '),
        entry('long', 'x'.repeat(VIEWER_SEARCH_QUERY_LIMIT + 1)),
      ];
      el.highlights = [...full, entry('last', 'epubcfi(/6/202!)')];
      await el.updateComplete;
      await el.updateComplete;
      expect(fake.highlightCalls).to.have.lengthOf(100);
      expect(fake.highlightCalls[0]?.cfi).to.equal(padded);
      const above = notice();
      el.highlights = full;
      await el.updateComplete;
      await el.updateComplete;
      expect(fake.highlightCalls).to.have.lengthOf(200);
      expect([above, notice()]).to.deep.equal(['Showing 100 of 101 highlights.', undefined]);

      const blanks = Array.from({ length: 998 }, (_, index) => entry(`blank-${index}`, ' '));
      fake.highlightCalls.length = 0;
      el.highlights = [...full.slice(0, 2), ...blanks, full[2]!];
      await el.updateComplete;
      await el.updateComplete;
      expect(fake.highlightCalls).to.have.lengthOf(2);
      expect(notice()).to.equal('Only the first 2 items are shown.');
    } finally {
      restore();
    }
  });

  it("bounds cfi painting while retaining the active highlight in the candidate lookahead", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      fake.highlightCalls.length = 0;
      el.highlights = Array.from({ length: 1_001 }, (_unused, index) => ({
        id: `h${index}`,
        anchor: { kind: "cfi" as const, cfi: `epubcfi(/6/${index}!)` },
      }));
      el.activeHighlightId = "h1000";
      await el.updateComplete;

      expect(fake.highlightCalls).to.have.lengthOf(100);
      expect(fake.highlightCalls[0]?.cfi).to.equal("epubcfi(/6/1000!)");
      expect(fake.highlightCalls[0]?.className).to.contain(
        "lr-ebook-highlight-active"
      );
      const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
      await waitUntil(() => notice() !== undefined, "limit notice");
      expect(notice()).to.equal('Only the first 100 items are shown.');
      const many = el.highlights;
      el.highlights = many.slice(1);
      await el.updateComplete;
      await el.updateComplete;
      expect(notice()).to.equal('Showing 100 of 1,000 highlights.');
      el.highlights = many.slice(0, 5);
      await waitUntil(() => notice() === undefined, "no limit notice");
      el.highlights = many;
      await waitUntil(() => notice() !== undefined, "limit notice again");
      el.src = "";
      await waitUntil(() => notice() === undefined, "no notice without a book");
    } finally {
      restore();
    }
  });

  it("uses a forced-colors system stroke for the active highlight", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(forced-colors: active)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" } },
      ];
      el.activeHighlightId = "h1";
      await el.updateComplete;
      const active = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/6!)")
        .at(-1)!;
      expect(active.styles["stroke"]).to.equal("CanvasText");
      expect(active.styles["stroke-width"]).to.equal("3");
    } finally {
      window.matchMedia = originalMatchMedia;
      restore();
    }
  });

  it("resolves each distinct highlight fill token once per repaint, not once per painted highlight", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    const originalGetComputedStyle = window.getComputedStyle;
    let calls = 0;
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();

      window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
        if (target === el) calls++;
        return originalGetComputedStyle.call(window, target, pseudo ?? undefined);
      }) as typeof window.getComputedStyle;

      // Four paintable highlights sharing only two tones (three 'accent', default when omitted,
      // one 'success'), one of them active -- so the fill space this repaint actually needs is
      // just 3 distinct {token, fallback} pairs: the 'accent' tone, the 'success' tone, and the
      // active highlight's stroke token.
      el.highlights = [
        { id: "h1", anchor: { kind: "cfi", cfi: "epubcfi(/6/2!)" } },
        { id: "h2", anchor: { kind: "cfi", cfi: "epubcfi(/6/4!)" } },
        { id: "h3", anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" }, tone: "success" },
        { id: "h4", anchor: { kind: "cfi", cfi: "epubcfi(/6/8!)" } },
      ];
      el.activeHighlightId = "h4";
      await el.updateComplete;

      expect(
        calls,
        "one getComputedStyle call per distinct {token, fallback} pair this repaint needed, not per painted highlight"
      ).to.equal(3);
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
      restore();
    }
  });

  it("re-resolves highlight and search colors after a scoped theme-token change", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      el.highlights = [
        {
          id: "h1",
          anchor: { kind: "cfi", cfi: "epubcfi(/6/6!)" },
          tone: "success",
        },
      ];
      await el.search("world");
      await el.updateComplete;

      const removeCount = fake.removeCalls.length;
      el.style.setProperty("--lr-color-success-quiet", "rgb(1, 2, 3)");
      el.style.setProperty("--lr-color-warning", "rgb(4, 5, 6)");
      await twoFrames();
      const highlight = fake.highlightCalls
        .filter((call) => call.cfi === "epubcfi(/6/6!)")
        .at(-1)!;
      const search = fake.highlightCalls
        .filter((call) => call.className === "lr-ebook-search")
        .at(-1)!;
      expect(highlight.styles['fill']).to.equal("rgb(1, 2, 3)");
      expect(search.styles['fill']).to.equal("rgb(4, 5, 6)");
      expect(fake.removeCalls.length).to.be.greaterThan(removeCount);
    } finally {
      restore();
    }
  });

  it("paints the active search match with a resolved fill color via the 5th styles arg", async () => {
    const fake = fakeBookWithFeatures({ "ch1.xhtml": "hello world" });
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      await el.search("world");
      const searchCall = fake.highlightCalls.find(
        (call) => call.className === "lr-ebook-search"
      );
      expect(searchCall?.styles?.['fill']).to.be.a("string").and.not.equal("");
    } finally {
      restore();
    }
  });
});

describe("back-compat", () => {
  it("prev/next/teardown behavior is unchanged with every new prop left unset", async () => {
    const fake = fakeBook();
    __setEpubJsForTesting(fake.factory as never);
    const restore = stubFetch();
    try {
      const el = (await fixture(
        html`<lr-ebook-viewer
          src="https://example.test/book.epub"
        ></lr-ebook-viewer>`
      )) as LyraEbookViewer;
      await twoFrames();
      const next = el.shadowRoot!.querySelector(
        '[part="next-button"]'
      ) as HTMLButtonElement;
      next.click();
      expect(fake.calls.next).to.equal(1);
      el.remove();
      expect(fake.calls.destroy).to.equal(1);
    } finally {
      restore();
    }
  });
});

// Parity with <lr-docx-viewer>/<lr-notebook-viewer>/<lr-svg-viewer>/<lr-xml-viewer>/<lr-pdf-viewer>,
// which all expose a `max-height` attribute as a declarative alternative to setting their own sizing
// CSS custom property inline.
describe("maxHeight", () => {
  it("defaults to unset, leaving --lr-ebook-viewer-max-height at its stylesheet default", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.maxHeight).to.equal("");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height")
    ).to.equal("");
    const mount = el.shadowRoot!.querySelector('[part="mount"]') as HTMLElement;
    expect(getComputedStyle(mount).maxBlockSize).to.equal("none");
  });

  it("reflects the max-height attribute onto --lr-ebook-viewer-max-height, and it reaches the mount area", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer max-height="200px"></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    expect(el.maxHeight).to.equal("200px");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height").trim()
    ).to.equal("200px");
    const mount = el.shadowRoot!.querySelector('[part="mount"]') as HTMLElement;
    expect(getComputedStyle(mount).maxBlockSize).to.equal("200px");
  });

  it("updates --lr-ebook-viewer-max-height live when the maxHeight property changes after first render", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    el.maxHeight = "12rem";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height").trim()
    ).to.equal("12rem");
  });

  it("ignores an invalid maxHeight value, leaving the mount area uncapped", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    el.maxHeight = "not-a-length";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height")
    ).to.equal("");
    const mount = el.shadowRoot!.querySelector('[part="mount"]') as HTMLElement;
    expect(getComputedStyle(mount).maxBlockSize).to.equal("none");
  });

  it("validates maxHeight before assigning the base custom property", async () => {
    const el = (await fixture(
      html`<lr-ebook-viewer></lr-ebook-viewer>`
    )) as LyraEbookViewer;
    el.maxHeight = "10rem;position:fixed";
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.position).to.equal("");
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height")
    ).to.equal("");
    el.maxHeight = "calc(10rem + 2px)";
    await el.updateComplete;
    expect(
      base.style.getPropertyValue("--lr-ebook-viewer-max-height").trim()
    ).to.equal("calc(10rem + 2px)");
  });
});
