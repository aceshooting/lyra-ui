import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import {
  response,
  stubFetch,
  FakeTextLayer,
  fakeTextContentStream,
  fakePage,
  fakeDocument,
  installFakeLoader,
  waitFor,
  listShadowRoot,
  fakeDocumentWithText,
  deferred,
} from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

describe("anchor-target adoption", () => {
  it("exposes anchorKinds and defaults highlights/activeHighlightId/anchor", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    expect(el.anchorKinds).to.deep.equal(["page", "text-quote", "region"]);
    expect(el.highlights).to.deep.equal([]);
    expect(el.activeHighlightId).to.be.null;
    expect(el.anchor).to.be.null;
  });

  it("emits lr-load { pageCount } when the document becomes ready", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail).to.deep.equal({ pageCount: 3 });
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with a page anchor sets page and resolves true once the row materializes", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(5));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({ kind: "page", page: 3 });
      expect(ok).to.be.true;
      expect(el.page).to.equal(3);
    } finally {
      restore();
    }
  });

  it("prevents a delayed stale text-quote anchor from changing page after a newer anchor", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const delayedText = deferred<string>();
      (
        el as unknown as { getPageText: (page: number) => Promise<string> }
      ).getPageText = (page: number) =>
        page === 1 ? delayedText.promise : Promise.resolve("");
      const stale = el.scrollToAnchor({
        kind: "text-quote",
        quote: "stale quote",
        page: 1,
      });
      await aTimeout(0);
      expect(await el.scrollToAnchor({ kind: "page", page: 2 })).to.be.true;
      delayedText.resolve("stale quote");
      expect(await stale).to.be.false;
      await el.updateComplete;
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with an unhinted text-quote anchor full-scans and lands on the matching page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "text-quote",
        quote: "operating costs",
      });
      expect(ok).to.be.true;
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it('resolves a quote on a distant virtualized page after its text layer mounts', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px" data-lr-motion="reduce"></lr-pdf-viewer>`);
    const doc = fakeDocument(40);
    const getPage = doc.getPage;
    const quote = 'Distant exhibit reference';
    doc.getPage = async page => {
      const current = await getPage(page);
      return page === 30 ? { ...current, streamTextContent: () => fakeTextContentStream([{ str: quote }]) } : current;
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/distant-exhibit.pdf';
      await waitFor(el, 'lr-virtual-list');
      const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      list.overscan = 0;
      await waitUntil(() => list.shadowRoot!.querySelector('[part="text-span"]')?.textContent === 'Overall');
      const hasQuote = () => [...list.shadowRoot!.querySelectorAll('[part="text-layer"]')]
        .some(layer => layer.textContent?.includes(quote));
      expect(hasQuote()).to.equal(false);
      const result = await el.scrollToAnchor({ kind: 'text-quote', page: 30, quote });
      expect(result).to.equal(true);
      expect(el.page).to.equal(30);
      expect(hasQuote()).to.equal(true);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with a hinted text-quote anchor checks the hinted page first", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "text-quote",
        quote: "revenue grew 12%",
        page: 1,
      });
      expect(ok).to.be.true;
      expect(el.page).to.equal(1);
    } finally {
      restore();
    }
  });

  for (const field of ['quote', 'prefix', 'suffix'] as const) {
    it(`accepts the text-quote ${field} limit and rejects one extra code unit without moving page`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const context = 'x'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits);
      const anchor = { kind: 'text-quote' as const, quote: 'needle', [field]: context };
      const text = field === 'quote' ? context : field === 'prefix' ? `${context}needle` : `needle${context}`;
      installFakeLoader(el, fakeDocumentWithText(['An unrelated first page.', text]));
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/quote-limits.pdf';
        await waitFor(el, '[part="toolbar"]');
        expect(await el.scrollToAnchor(anchor)).to.equal(true);
        expect(el.page).to.equal(2);
        expect(await el.goToPage(1)).to.equal(true);
        // The first attempt rejects this input; avoid retrying the same oversized query.
        (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
        const result = oneEvent(el, 'lr-anchor-result');
        expect(await el.scrollToAnchor({ ...anchor, [field]: `${context}x` })).to.equal(false);
        expect((await result).detail).to.deep.equal({ found: false });
        expect(el.page).to.equal(1);
        expect(await el.scrollToAnchor(anchor)).to.equal(true);
        expect(el.page).to.equal(2);
      } finally { restore(); }
    });
  }

  it('rejects an all-whitespace text quote and preserves navigation to a later valid quote', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/empty-quote.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.goToPage(2)).to.equal(true);
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: ' \n\t\u00a0 ' })).to.equal(false);
      expect(el.page).to.equal(2);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'revenue grew 12%', page: 1 })).to.equal(true);
      expect(el.page).to.equal(1);
    } finally { restore(); }
  });

  it('prefers the preceding equidistant page when a hinted page lacks the quote', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocumentWithText(['Repeated citation.', 'Unrelated middle page.', 'Repeated citation.']));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/nearby-quotes.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.goToPage(2)).to.equal(true);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Repeated citation.', page: 2 })).to.equal(true);
      expect(el.page).to.equal(1);
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'Repeated citation.', page: 3 })).to.equal(true);
      expect(el.page).to.equal(3);
    } finally { restore(); }
  });

  /** A viewer that shows `texts`, with the text or the whole of page 2 held back until `gate` opens.
   *  With `firstStuck` the text of page 1 never arrives. */
  async function heldSecondPage(texts: string[], held: 'text' | 'page', times = {}, firstStuck = false) {
    const doc = fakeDocumentWithText(texts);
    const gate = deferred<void>();
    const { getPage } = doc;
    let gated = true;
    doc.getPage = async (pageNumber) => {
      const page = await getPage(pageNumber);
      if (pageNumber === 1 && firstStuck) return { ...page, streamTextContent: () => new ReadableStream() };
      if (pageNumber !== 2 || !gated) return page;
      if (held === 'page') await gate.promise;
      return { ...page, streamTextContent: () => new ReadableStream({
        async start(controller) {
          await gate.promise;
          controller.enqueue({ items: [{ str: texts[1], hasEOL: false }], styles: {}, lang: 'en' });
          controller.close();
        },
      }) };
    };
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, doc);
    Object.assign(el, times);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/late-text.pdf';
      await waitFor(el, '[part="toolbar"]');
      const layers = () => [...listShadowRoot(el).querySelectorAll('[part="text-layer"]')];
      await waitUntil(() => layers().length >= 2 && (firstStuck || layers()[0]!.textContent!.trim()), 'the first page is ready');
    } finally { restore(); }
    return { el, doc, gate, letNewRendersThrough: () => { gated = false; } };
  }
  const repeated = { kind: 'text-quote', quote: 'Repeated citation.', page: 2 } as const;

  for (const [held, never] of [['text', false], ['page', false], ['text', true]] as const) {
    it(`${never ? 'looks further when' : 'waits while'} the ${held} of the hinted page ${never ? 'never arrives' : 'is on its way'}`, async () => {
      const { el, gate } = await heldSecondPage(['Repeated citation.', 'Repeated citation.'], held,
        never ? { anchorTimeoutMs: 60, anchorRetryIntervalMs: 5 } : {});
      const jump = el.scrollToAnchor(repeated);
      await twoFrames();
      await twoFrames();
      if (!never) gate.resolve();
      expect(await jump).to.equal(true);
      expect(el.page).to.equal(never ? 1 : 2);
      gate.resolve();
    });
  }

  it('reaches a far page that is slow to render after the hinted page never gave its text', async () => {
    const texts = Array.from({ length: 30 }, (_, index) => index === 29 ? 'Repeated citation.' : 'Unrelated text.');
    const { el, doc, gate } = await heldSecondPage(texts, 'text', { anchorTimeoutMs: 1600 });
    const { getPage } = doc;
    doc.getPage = async (pageNumber) => {
      // wait-reason: the page itself is slow, longer than the 500 ms that a jump gives the row heights
      if (pageNumber === 30) await aTimeout(750);
      return getPage(pageNumber);
    };
    Object.assign(el, { getPageText: async (page: number) => texts[page - 1]! });
    expect(await el.scrollToAnchor(repeated)).to.equal(true);
    expect(el.page).to.equal(30);
    gate.resolve();
  });

  it('finds the only match when its text arrives after the wait for it, while another page never gives its text', async () => {
    const { el, gate } = await heldSecondPage(['Unrelated text.', 'Repeated citation.'], 'text', { anchorTimeoutMs: 1000 }, true);
    const jump = el.scrollToAnchor(repeated);
    // wait-reason: the text arrives in the second half of the time that the jump has
    await aTimeout(650);
    gate.resolve();
    expect(await jump).to.equal(true);
    expect(el.page).to.equal(2);
  });

  for (const [name, last] of [['the only match', 'Unrelated text.'], ['a match nearer than the one found', 'Repeated citation.']] as const) {
    it(`looks again at a page left without its text, which is ${name}, when a slow page ends the search`, async () => {
      const texts = Array.from({ length: 30 }, (_, index) => index === 1 ? 'Repeated citation.' : index === 29 ? last : 'Unrelated text.');
      const { el, gate } = await heldSecondPage(texts, 'text', { anchorTimeoutMs: 1000 }, true);
      Object.assign(el, { getPageText: async (page: number) => {
        // wait-reason: reading the last page goes on past the time that the jump has
        if (page === 30) await aTimeout(750);
        return texts[page - 1]!;
      } });
      const jump = el.scrollToAnchor({ ...repeated, page: 1 });
      // wait-reason: the text arrives after the shared wait, while the last page is being read
      await aTimeout(650);
      gate.resolve();
      expect(await jump).to.equal(true);
      expect(el.page).to.equal(2);
    });
  }

  it('stays where it is when the anchor is cleared while the text of its page is on its way', async () => {
    const { el, gate } = await heldSecondPage(['Unrelated text.', 'Repeated citation.'], 'text');
    el.anchor = repeated;
    await el.updateComplete;
    await twoFrames();
    el.anchor = null;
    await el.updateComplete;
    gate.resolve();
    await waitUntil(() => listShadowRoot(el).querySelectorAll('[part="text-layer"]')[1]!.textContent!.includes('citation'), 'the text arrives');
    // wait-reason: a jump that is not called off moves some frames after the text; no event tells that none follows
    await aTimeout(100);
    expect(el.page).to.equal(1);
  });

  it('goes on as soon as a page rendered again has its text, also when the first render never ends', async () => {
    const { el, letNewRendersThrough } = await heldSecondPage(['Unrelated text.', 'Repeated citation.'], 'page');
    const jump = el.scrollToAnchor(repeated);
    await twoFrames();
    letNewRendersThrough();
    el.zoom = 1.25;
    // wait-reason: only a jump that waits for the first render reaches this limit
    expect(await Promise.race([jump, aTimeout(1500)])).to.equal(true);
    expect(el.page).to.equal(2);
  });

  it('resolves a quote spanning search marks and keeps the marks and complete selectable text', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/marked-quote.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.search('revenue')).to.equal(1);
      await waitUntil(() => listShadowRoot(el).querySelectorAll('mark[part~="search-match"]').length === 1);
      const layer = listShadowRoot(el).querySelector<HTMLElement>('[part="text-layer"]')!;
      const text = layer.textContent;
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'revenue grew 12%', page: 1 })).to.equal(true);
      expect(el.page).to.equal(1);
      expect(layer.querySelectorAll('mark[part~="search-match"]').length).to.equal(1);
      expect(layer.textContent).to.equal(text);
      expect(layer.textContent).to.include('revenue grew 12%');
      expect(await el.getPageText(1)).to.include('revenue grew 12%');
    } finally { restore(); }
  });

  it("scrollToAnchor with a text-quote anchor that matches nothing resolves false", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "text-quote",
        quote: "nothing here matches anything",
      });
      expect(ok).to.be.false;
    } finally {
      restore();
    }
  });

  it("declarative anchor set before src finishes loading resolves after ready (retry path)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      const eventPromise = oneEvent(el, "lr-anchor-result");
      el.anchor = { kind: "page", page: 2 };
      el.src = "https://example.test/report.pdf";
      expect((await eventPromise).detail).to.deep.equal({ found: true });
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor with a region anchor navigates to the page and scrolls the rect into view", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "region",
        page: 2,
        rect: { x: 10, y: 20, width: 30, height: 15 },
      });
      expect(ok).to.be.true;
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("scrolls region and text-quote anchors instantly under an inherited reduced-motion preference", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer data-lr-motion="reduce"></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const scroller = listShadowRoot(el).querySelector<HTMLElement>('[part="base"]')!;
      const behaviors: Array<ScrollBehavior | undefined> = [];
      const originalScrollBy = scroller.scrollBy;
      scroller.scrollBy = ((options?: ScrollToOptions) => {
        behaviors.push(options?.behavior);
      }) as typeof scroller.scrollBy;
      try {
        expect(await el.scrollToAnchor({
          kind: "region",
          page: 2,
          rect: { x: 10, y: 20, width: 30, height: 15 },
        })).to.equal(true);
        expect(await el.scrollToAnchor({ kind: "text-quote", quote: "operating costs" })).to.equal(true);
      } finally {
        scroller.scrollBy = originalScrollBy;
      }
      expect(behaviors.length).to.be.at.least(2);
      expect(behaviors.every((behavior) => behavior === "instant")).to.equal(true);
    } finally {
      restore();
    }
  });

  it("resolves goToPage false while no document is loaded", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    expect(await el.goToPage(1)).to.equal(false);
    expect(el.page).to.equal(1);
  });

  for (const [label, anchor] of [
    ["region", { kind: "region", page: 2, rect: { x: 10, y: 20, width: 30, height: 15 } }],
    ["text-quote", { kind: "text-quote", quote: "operating costs" }],
  ] as const) {
    it(`abandons a ${label} anchor when a page-change listener redirects before its page settles`, async () => {
      const el = (await fixture(
        html`<lr-pdf-viewer></lr-pdf-viewer>`
      )) as LyraPdfViewer;
      installFakeLoader(el, fakeDocument(3));
      const restore = stubFetch();
      try {
        el.src = "https://example.test/report.pdf";
        await waitFor(el, '[part="toolbar"]');
        let redirect: Promise<boolean> | undefined;
        el.addEventListener("lr-page-change", (event) => {
          if ((event as CustomEvent<{ page: number }>).detail.page === 2 && !redirect) {
            redirect = el.scrollToAnchor({ kind: "page", page: 3 });
          }
        });
        expect(await el.scrollToAnchor(anchor)).to.equal(false);
        expect(redirect !== undefined).to.equal(true);
        expect(await redirect!).to.equal(true);
        expect(el.page).to.equal(3);
      } finally {
        restore();
      }
    });
  }

  it("abandons a text-quote scan whose unmounted page text settles after a newer anchor took over", async () => {
    const pages = Array.from({ length: 60 }, (_unused, index) => `Filler page ${index + 1}.`);
    pages[59] = "The closing appendix lists deferred liabilities.";
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocumentWithText(pages) as never);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const viewer = el as unknown as { getPageText: (page: number) => Promise<string> };
      const original = viewer.getPageText.bind(el);
      const gate = deferred<string>();
      let gated = false;
      viewer.getPageText = (page: number) => {
        if (page !== 60) return original(page);
        gated = true;
        return gate.promise;
      };
      const stale = el.scrollToAnchor({ kind: "text-quote", quote: "deferred liabilities", page: 60 });
      await waitUntil(() => gated, "the scan never requested the unmounted page text");
      expect(await el.scrollToAnchor({ kind: "page", page: 2 })).to.equal(true);
      gate.resolve(pages[59]!);
      expect(await stale).to.equal(false);
      expect(el.page).to.equal(2);
    } finally {
      restore();
    }
  });

  it("rejects out-of-range page and region anchors instead of clamping them", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const rect = { x: 10, y: 20, width: 30, height: 15 };
      expect(await el.scrollToAnchor({ kind: "page", page: 0 })).to.be.false;
      expect(await el.scrollToAnchor({ kind: "page", page: 999 })).to.be.false;
      expect(await el.scrollToAnchor({ kind: "region", page: 0, rect })).to.be
        .false;
      expect(await el.scrollToAnchor({ kind: "region", page: 999, rect })).to.be
        .false;
      expect(el.page).to.equal(1);
    } finally {
      restore();
    }
  });

  it("scrollToAnchor resolves false for an anchor kind pdf-viewer does not handle (applyAnchor default case)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (
      el as unknown as { anchorRetryIntervalMs: number }
    ).anchorRetryIntervalMs = 5;
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const ok = await el.scrollToAnchor({
        kind: "fragment",
        id: "introduction",
      });
      expect(ok).to.be.false;
    } finally {
      restore();
    }
  });

  it("a src change while awaiting the fetch itself supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const originalFetch = window.fetch;
    const firstFetch = deferred<Response>();
    let fetchCalls = 0;
    window.fetch = (() => {
      fetchCalls += 1;
      return fetchCalls === 1
        ? firstFetch.promise
        : Promise.resolve(response());
    }) as typeof window.fetch;
    installFakeLoader(el, fakeDocument(2));
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await fetchTarget.view.fetch(...)` and suspend there
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 2 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's own fetch now resolves late; it must bail silently instead of
      // clobbering the second (current) document.
      firstFetch.resolve(response());
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 2");
    } finally {
      window.fetch = originalFetch;
    }
  });

  it("a src change while awaiting the response body read supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const originalFetch = window.fetch;
    const firstBody = deferred<ArrayBuffer>();
    let fetchCalls = 0;
    window.fetch = (() => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          arrayBuffer: () => firstBody.promise,
        } as Response);
      }
      return Promise.resolve(response());
    }) as typeof window.fetch;
    installFakeLoader(el, fakeDocument(2));
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await readResponseArrayBuffer(response)` and suspend there
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 2 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's response body now finishes reading late; it must bail silently
      // instead of clobbering the second (current) document.
      firstBody.resolve(new ArrayBuffer(8));
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 2");
    } finally {
      window.fetch = originalFetch;
    }
  });

  it("a src change while awaiting the pdf.js library import supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const restore = stubFetch();
    const lib = deferred<unknown>();
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () => lib.promise;
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await this.loadLibrary()` and suspend there
      installFakeLoader(el, fakeDocument(2));
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 2 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's library import now resolves late; it must bail silently instead of
      // clobbering the second (current) document.
      lib.resolve({
        getDocument: () => ({ promise: Promise.resolve(fakeDocument(1)) }),
        GlobalWorkerOptions: { workerSrc: "" },
        TextLayer: FakeTextLayer,
      });
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 2");
    } finally {
      restore();
    }
  });

  it("a src change while awaiting the pdf document promise supersedes the earlier load (stale generation)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const restore = stubFetch();
    const docPromise = deferred<unknown>();
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: docPromise.promise }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: FakeTextLayer,
        });
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames(); // let load() reach `await pdfjsLib.getDocument({ data }).promise` and suspend there
      installFakeLoader(el, fakeDocument(3));
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf"; // bumps generation, superseding the first load
      expect((await loadPromise).detail).to.deep.equal({ pageCount: 3 });
      let extraLoadFired = false;
      el.addEventListener("lr-load", () => {
        extraLoadFired = true;
      });
      // The stale first load's document promise now resolves late; it must bail silently instead of
      // clobbering the second (current) document.
      let staleDestroyCalls = 0;
      docPromise.resolve({
        ...fakeDocument(1),
        destroy: () => {
          staleDestroyCalls++;
        },
      });
      await twoFrames();
      expect(extraLoadFired).to.be.false;
      expect(
        staleDestroyCalls,
        "the superseded PDF worker must be released"
      ).to.equal(1);
      expect(
        el.shadowRoot!.querySelector('[part="page-indicator"]')!.textContent
      ).to.equal("Page 1 of 3");
    } finally {
      restore();
    }
  });

  it("a superseded in-flight load that later rejects does not surface a stale render-error", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const restore = stubFetch();
    const docPromise = deferred<unknown>();
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () =>
        Promise.resolve({
          getDocument: () => ({ promise: docPromise.promise }),
          GlobalWorkerOptions: { workerSrc: "" },
          TextLayer: FakeTextLayer,
        });
    try {
      el.src = "https://example.test/first.pdf";
      await twoFrames();
      installFakeLoader(el, fakeDocument(1));
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/second.pdf";
      await loadPromise;
      let renderErrorFired = false;
      el.addEventListener("lr-render-error", () => {
        renderErrorFired = true;
      });
      docPromise.reject(new Error("stale boom"));
      await twoFrames();
      expect(renderErrorFired).to.be.false;
    } finally {
      restore();
    }
  });

  it("getPageText returns raw page text and rejects out-of-range pages", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const text = await el.getPageText(1);
      expect(text).to.contain("revenue grew 12%");
      let rejected = false;
      try {
        await el.getPageText(99);
      } catch {
        rejected = true;
      }
      expect(rejected).to.be.true;
    } finally {
      restore();
    }
  });

  it("getPageText does not return stale text from a previous document after src changes (regression)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/doc-a.pdf";
      await waitFor(el, '[part="toolbar"]');
      const textA = await el.getPageText(1);
      expect(textA).to.contain("revenue");

      const docB = {
        numPages: 1,
        getPage: (pageNumber: number) =>
          Promise.resolve({
            ...fakePage(pageNumber),
            streamTextContent: () => fakeTextContentStream([
              { str: 'Completely', hasEOL: false },
              { str: 'different', hasEOL: false },
              { str: 'content.', hasEOL: false },
            ]),
            getTextContent: () =>
              Promise.resolve({
                items: [
                  { str: "Completely", hasEOL: false },
                  { str: "different", hasEOL: false },
                  { str: "content.", hasEOL: false },
                ],
              }),
          }),
      };
      installFakeLoader(el, docB);
      const loadPromise = oneEvent(el, "lr-load");
      el.src = "https://example.test/doc-b.pdf";
      await loadPromise;

      const textB = await el.getPageText(1);
      expect(textB).to.contain("different");
      expect(textB).to.not.contain("revenue");
    } finally {
      restore();
    }
  });

  it("getPageText shares an in-flight promise for concurrent calls to the same page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const [a, b] = await Promise.all([el.getPageText(1), el.getPageText(1)]);
      expect(a).to.equal(b);
    } finally {
      restore();
    }
  });

  it("getPageText evicts the oldest cached page once the cache exceeds 64 pages (LRU)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const getPageCalls: number[] = [];
    const doc = {
      numPages: 70,
      getPage: (pageNumber: number) => {
        getPageCalls.push(pageNumber);
        return Promise.resolve(fakePage(pageNumber));
      },
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      getPageCalls.length = 0; // drop the initial page-1 canvas render's own (unrelated) getPage call
      for (let page = 1; page <= 65; page++) await el.getPageText(page);
      const callsForPage1BeforeRefetch = getPageCalls.filter(
        (n) => n === 1
      ).length;
      // Page 1 was the first of 65 distinct pages cached (limit 64) -- it must have been evicted, so
      // this re-fetch triggers a fresh doc.getPage(1) call instead of hitting the cache.
      await el.getPageText(1);
      expect(getPageCalls.filter((n) => n === 1).length).to.be.greaterThan(
        callsForPage1BeforeRefetch
      );
    } finally {
      restore();
    }
  });

  it("renderPageThumbnail renders into the caller-supplied canvas and resolves false out of range", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      const ok = await el.renderPageThumbnail(1, canvas, { width: 96 });
      expect(ok).to.be.true;
      expect(canvas.style.width).to.equal("96px");
      expect(await el.renderPageThumbnail(99, canvas)).to.be.false;
    } finally {
      restore();
    }
  });

  it("renderPageThumbnail rejects non-finite, non-positive, and excessive raster widths", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      for (const width of [NaN, Infinity, -1, 0, 4096]) {
        expect(
          await el.renderPageThumbnail(1, canvas, { width }),
          String(width)
        ).to.be.false;
      }
    } finally {
      restore();
    }
  });

  it("lets only the latest async page lookup start a render on a shared page canvas", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = listShadowRoot(el).querySelector(
        '[part="page-canvas"]'
      ) as HTMLCanvasElement;
      const firstPage = deferred<ReturnType<typeof fakePage>>();
      const secondPage = deferred<ReturnType<typeof fakePage>>();
      let calls = 0;
      doc.getPage = () =>
        ++calls === 1 ? firstPage.promise : secondPage.promise;
      const renders = { first: 0, second: 0 };
      const renderer = (
        el as unknown as {
          renderer: { renderPage(page: number, target: HTMLCanvasElement): Promise<void> };
        }
      ).renderer;
      const invoke = renderer.renderPage.bind(renderer);
      const first = invoke(1, canvas);
      const second = invoke(1, canvas);
      secondPage.resolve({
        ...fakePage(1),
        render: () => {
          renders.second++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await second;
      firstPage.resolve({
        ...fakePage(1),
        render: () => {
          renders.first++;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
      });
      await first;
      expect(renders).to.deep.equal({ first: 0, second: 1 });
    } finally {
      restore();
    }
  });

  it('cancels an already-started thumbnail render and leaves the newest page bitmap', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const canvas = document.createElement('canvas');
    const pending = deferred<void>();
    let started = false, cancels = 0;
    const doc = {
      numPages: 2,
      getPage: async (pageNumber: number) => ({
        ...fakePage(pageNumber),
        render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
          if (options?.canvasContext.canvas !== canvas) return fakePage(pageNumber).render();
          const context = options.canvasContext;
          context.fillStyle = pageNumber === 1 ? '#ff0000' : '#0000ff';
          context.fillRect(0, 0, 200, 300);
          if (pageNumber === 2) return { promise: Promise.resolve(), cancel() {} };
          started = true;
          return { promise: pending.promise, cancel() {
            cancels++;
            pending.reject(new DOMException('Replaced', 'AbortError'));
          } };
        },
      }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      const first = el.renderPageThumbnail(1, canvas);
      await waitUntil(() => started, 'the first thumbnail has an active render task');
      expect(cancels).to.equal(0);
      const second = el.renderPageThumbnail(2, canvas);
      expect(cancels).to.equal(1);
      expect(await Promise.all([first, second])).to.deep.equal([false, true]);
      expect([...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data]).to.deep.equal([0, 0, 255, 255]);
      expect(canvas.style.width).to.equal('96px');
    } finally { pending.resolve(); restore(); }
  });

  for (const width of [0, -1, Number.NaN, Infinity]) {
    it(`rejects an invalid peer thumbnail viewport width ${width} without rendering and recovers`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const doc = fakeDocument(1);
      installFakeLoader(el, doc);
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/report.pdf';
        await waitFor(el, '[part="toolbar"]');
        await waitUntil(() => listShadowRoot(el).querySelector('[part="text-layer"]')?.textContent?.includes('Overall') === true, 'the initial document page has rendered');
        const original = doc.getPage;
        const canvas = document.createElement('canvas');
        let renders = 0;
        doc.getPage = async pageNumber => {
          const page = await original(pageNumber);
          return { ...page, getViewport: options => ({ ...page.getViewport(options), width }),
            render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
              if (options?.canvasContext.canvas === canvas) renders++;
              return page.render();
            } };
        };
        canvas.width = 17; canvas.height = 19;
        expect(await el.renderPageThumbnail(1, canvas)).to.equal(false);
        expect(renders).to.equal(0);
        expect([canvas.width, canvas.height]).to.deep.equal([17, 19]);
        doc.getPage = original;
        expect(await el.renderPageThumbnail(1, canvas)).to.equal(true);
        expect(canvas.style.width).to.equal('96px');
      } finally { restore(); }
    });
  }

  it('does not start thumbnail rendering without a 2D context and allows later retry', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = fakeDocument(1);
    installFakeLoader(el, doc);
    const restore = stubFetch();
    const canvas = document.createElement('canvas');
    try {
      el.src = 'https://example.test/report.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelector('[part="text-layer"]')?.textContent?.includes('Overall') === true, 'the initial document page has rendered');
      let renders = 0;
      const original = doc.getPage;
      doc.getPage = async pageNumber => {
        const page = await original(pageNumber);
        return { ...page, render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
              if (options?.canvasContext.canvas === canvas) renders++;
              return page.render();
            } };
      };
      Object.defineProperty(canvas, 'getContext', { configurable: true, value: () => null });
      expect(await el.renderPageThumbnail(1, canvas)).to.equal(false);
      expect(renders).to.equal(0);
      Reflect.deleteProperty(canvas, 'getContext');
      expect(await el.renderPageThumbnail(1, canvas)).to.equal(true);
      expect(renders).to.equal(1);
    } finally { Reflect.deleteProperty(canvas, 'getContext'); restore(); }
  });

  it("renderPageThumbnail resolves false when the render task aborts", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          render: () => ({
            promise: Promise.reject(
              Object.assign(new Error("aborted"), { name: "AbortError" })
            ),
            cancel: () => {},
          }),
        }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      expect(await el.renderPageThumbnail(1, canvas)).to.be.false;
    } finally {
      restore();
    }
  });

  it("renderPageThumbnail rethrows a non-abort render error", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const boom = new Error("thumbnail render boom");
    const doc = {
      numPages: 1,
      getPage: (pageNumber: number) =>
        Promise.resolve({
          ...fakePage(pageNumber),
          render: () => ({ promise: Promise.reject(boom), cancel: () => {} }),
        }),
    };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.createElement("canvas");
      let caught: unknown;
      try {
        await el.renderPageThumbnail(1, canvas);
      } catch (error) {
        caught = error;
      }
      expect(caught === boom).to.equal(true);
    } finally {
      restore();
    }
  });

  it("paints per-page highlight rects and forwards activeHighlightId to each page layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        { id: "cite-1", anchor: { kind: "page", page: 1 }, tone: "warning" },
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layer = list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as {
        items: { id: string; tone?: string }[];
        activeHighlightId: string | null;
      };
      expect(
        layer.items.some(
          (item) => item.id === "cite-1" && item.tone === "warning"
        )
      ).to.be.true;
      el.activeHighlightId = "cite-1";
      await el.updateComplete;
      expect(layer.activeHighlightId).to.equal("cite-1");
    } finally {
      restore();
    }
  });

  it("bounds page highlight paint while reserving an active entry in the lookahead slot", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = Array.from({ length: 1_001 }, (_, index) => ({
        id: `h${index}`,
        anchor: { kind: "page" as const, page: 1 },
      }));
      el.activeHighlightId = "h1000";
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const layer = listShadowRoot(el).querySelector(
        "lr-highlight-layer"
      ) as unknown as {
        items: { id: string }[];
      };
      expect(layer.items.length).to.be.at.most(100);
      expect(layer.items.some((item) => item.id === "h1000")).to.be.true;
      const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
      await waitUntil(() => notice() !== undefined, "limit notice");
      expect(notice(), "more than it looks at").to.equal("Only the first 100 items are shown.");
      el.highlights = el.highlights.slice(0, 150);
      await waitUntil(() => notice() === "Showing 100 of 150 highlights.", "counted notice");
      const { finder } = el as unknown as { finder: { highlightsCut?: object } };
      el.src = "";
      await el.updateComplete;
      expect(finder.highlightsCut === undefined, "nothing left of the former document").to.equal(true);
      el.src = "https://example.test/report.pdf";
      await waitUntil(() => notice() !== undefined, "limit notice again");
      el.highlights = el.highlights.slice(0, 5);
      await waitUntil(() => notice() === undefined, "no limit notice");
    } finally {
      restore();
    }
  });

  it("a highlight anchored to a different page resolves to no rects for the current page", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        { id: "cite-1", anchor: { kind: "page", page: 1 } },
        { id: "cite-elsewhere", anchor: { kind: "page", page: 99 } }, // never matches page 1
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layer = list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as { items: { id: string }[] };
      expect(layer.items.some((item) => item.id === "cite-1")).to.be.true;
      expect(layer.items.some((item) => item.id === "cite-elsewhere")).to.be
        .false;
    } finally {
      restore();
    }
  });

  it("resolves highlight rects for a text-quote anchor against the rendered text layer", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [
        {
          id: "cite-1",
          anchor: { kind: "text-quote", quote: "revenue grew 12%" },
        },
      ];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const layerOf = () => list.shadowRoot!.querySelector(
        "lr-highlight-layer"
      ) as unknown as { items: { id: string; rects: unknown[] }[] } | null;
      // The text layer must render before resolveHighlightRectsForPage() has a scope.
      await waitUntil(
        () => (layerOf()?.items.find((i) => i.id === "cite-1")?.rects.length ?? 0) > 0,
        "the quote highlight never resolved a rect"
      );
      const layer = layerOf()!;
      const item = layer.items.find((i) => i.id === "cite-1");
      expect(item).to.exist;
      expect(item!.rects.length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it("reuses one mounted-page scope and one occurrence scan for repeated quote highlights", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = Array.from({ length: 100 }, (_, index) => ({
        id: `same-${index}`,
        anchor: { kind: "text-quote" as const, quote: "revenue grew 12%" },
      }));
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const internals = el as unknown as {
        pdfTextScopeBuildCount(): number;
        pdfTextQuoteScanCount(page: number): number;
      };
      await waitUntil(() => internals.pdfTextQuoteScanCount(1) >= 1, "the quote scan never ran");
      await twoFrames();
      const scopes = internals.pdfTextScopeBuildCount();
      const scans = internals.pdfTextQuoteScanCount(1);
      expect(scopes).to.be.at.most(1);
      expect(scans).to.equal(1);

      el.highlights = [...el.highlights];
      await el.updateComplete;
      await twoFrames();
      expect(internals.pdfTextScopeBuildCount()).to.equal(scopes);
      expect(internals.pdfTextQuoteScanCount(1)).to.equal(scans);
    } finally {
      restore();
    }
  });

  it("highlightLayerRef sizes a freshly-mounted layer from an already-sized canvas", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await twoFrames(); // let renderPage() actually set the real canvas's style.width/height
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const canvas = list.shadowRoot!.querySelector(
        '[part="page"] canvas'
      ) as HTMLCanvasElement;
      expect(canvas.style.width).to.not.equal("");
      // Simulates a fresh <lr-highlight-layer> mount for the same page number arriving after the
      // canvas is already sized (the ref callback is memoized per page number by
      // highlightLayerRef(), so invoking it directly here is the same function the real ref="..."
      // binding on the template would call).
      const refCallback = (
        el as unknown as {
          finder: {
            highlightLayerRef: (
              pageNumber: number
            ) => (element: Element | undefined) => void;
          };
        }
      ).finder.highlightLayerRef(1);
      const freshLayer = document.createElement(
        "lr-highlight-layer"
      ) as unknown as HTMLElement;
      refCallback(freshLayer);
      expect(freshLayer.style.width).to.equal(canvas.style.width);
      expect(freshLayer.style.height).to.equal(canvas.style.height);
    } finally {
      restore();
    }
  });

  it('reports the text but no single-page citation for a selection across pages', async function () {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="720px"></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    const selection = document.getSelection()!;
    try {
      el.src = 'https://example.test/two-page-selection.pdf';
      await waitFor(el, 'lr-virtual-list');
      const layers = () => [...listShadowRoot(el).querySelectorAll('[part="text-layer"]')];
      await waitUntil(() => layers().filter(layer => layer.querySelector('span')).length === 2);
      const first = layers()[0]!.querySelector('span:last-of-type')!.firstChild!;
      const last = layers()[1]!.querySelector('span')!.firstChild!;
      selection.setBaseAndExtent(first, 0, last, last.textContent!.length);
      // Some engines reject programmatic ranges across shadow-tree text nodes.
      if (selection.rangeCount === 0) this.skip();

      const selected = oneEvent(el, 'lr-text-select');
      last.parentElement!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      const { text, anchor } = (await selected).detail;
      expect(text).to.include('demand.');
      expect(text).to.include('This');
      expect(anchor).to.equal(null);
    } finally {
      selection.removeAllRanges();
      restore();
    }
  });

  it("lr-text-select fires a text-quote anchor with the page containing the selection", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    try {
      el.src = "https://example.test/report.pdf";
      // `[part="text-layer"]` renders inside `<lr-virtual-list>`'s own nested shadow root (it's part
      // of a virtualized page row), not directly in `el.shadowRoot` -- same pattern the pre-existing
      // "virtualizes pages" test above already uses.
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement;
      await waitUntil(
        () =>
          list.shadowRoot!.querySelector('[part="text-layer"] span') !== null
      );
      const span = list.shadowRoot!.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      window.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: range.startContainer,
            startOffset: range.startOffset,
            endContainer: range.endContainer,
            endOffset: range.endOffset,
          },
        ],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      const eventPromise = oneEvent(el, "lr-text-select");
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      const detail = (await eventPromise).detail;
      expect(detail.anchor).to.exist;
      expect(detail.anchor!.kind).to.equal("text-quote");
      if (detail.anchor!.kind === "text-quote")
        expect(detail.anchor!.page).to.equal(1);
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it("lr-text-select fires with a null anchor when the selection falls outside every page (e.g. the toolbar)", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="page-indicator"]');
      const label = el.shadowRoot!.querySelector(
        '[part="page-indicator"]'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(label);
      window.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: range.startContainer,
            startOffset: range.startOffset,
            endContainer: range.endContainer,
            endOffset: range.endOffset,
          },
        ],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      const eventPromise = oneEvent(el, "lr-text-select");
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      const detail = (await eventPromise).detail;
      expect(detail.anchor).to.be.null;
      expect(detail.text).to.equal("Page 1 of 1");
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it("emits lr-text-select once when a page-text drag ends, never while the button is held", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    let events = 0;
    el.addEventListener("lr-text-select", () => events++);
    const frames = async (count = 2): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector("lr-virtual-list") as HTMLElement;
      await waitUntil(() => list.shadowRoot!.querySelectorAll('[part="text-layer"] span').length > 3);
      const spans = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part="text-layer"] span')];
      const first = spans[0]!.getBoundingClientRect();
      const last = spans[3]!.getBoundingClientRect();
      const y = Math.round(first.top + first.height / 2);
      const startX = Math.round(first.left + 1);
      const endX = Math.round(last.right - 1);
      await sendMouse({ type: "move", position: [startX, y] });
      await sendMouse({ type: "down" });
      for (let step = 1; step <= 6; step += 1) {
        await sendMouse({ type: "move", position: [Math.round(startX + ((endX - startX) * step) / 6), y] });
        await frames();
      }
      expect(events, "no event while the selecting button is still held").to.equal(0);
      await sendMouse({ type: "up" });
      await frames(3);
      expect(events, "one event for the finished selection").to.equal(1);
      spans[0]!.dispatchEvent(new KeyboardEvent("keyup", { key: "Control", bubbles: true, composed: true }));
      await frames();
      expect(events, "a keystroke that leaves the selection unchanged does not re-fire").to.equal(1);
    } finally {
      await resetMouse();
      window.getSelection()?.removeAllRanges();
      restore();
    }
  });

  it("emits lr-text-select from a real selectionchange event once the debounced animation frame fires", async () => {
    // Every other selection test above dispatches `pointerup`/`keyup` directly, which call
    // `onSelectionEnd()` synchronously -- none of them let a real `selectionchange` event ride
    // through the rAF-debounced path all the way to its callback body. The "adopted document" test
    // further down deliberately stubs `requestAnimationFrame` to never invoke its callback (it's
    // testing frame *cancellation* on adopt, not the debounced callback itself), so this is the only
    // test that lets the browser's own rAF actually fire.
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement;
      await waitUntil(
        () =>
          list.shadowRoot!.querySelector('[part="text-layer"] span') !== null
      );
      const span = list.shadowRoot!.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      window.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: range.startContainer,
            startOffset: range.startOffset,
            endContainer: range.endContainer,
            endOffset: range.endOffset,
          },
        ],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      const eventPromise = oneEvent(el, "lr-text-select");
      document.dispatchEvent(new Event("selectionchange"));
      const detail = (await eventPromise).detail;
      expect(detail.text).to.equal(span.textContent);
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it("bindTextSelection rebinds to a content root whose owner document has no browsing context", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    const internals = el as unknown as {
      bindTextSelection(root: Element): void;
      textSelectionCleanup?: () => void;
    };
    // firstUpdated() already bound a real selection listener against this element's own document.
    expect(internals.textSelectionCleanup).to.exist;
    const ownerlessDocument = document.implementation.createHTMLDocument("ownerless PDF selection");
    const detachedRoot = ownerlessDocument.createElement("div");
    expect(ownerlessDocument.defaultView).to.equal(null);
    internals.bindTextSelection(detachedRoot);
    expect(internals.textSelectionCleanup).to.exist;
    internals.textSelectionCleanup?.();
  });

  it("resolveSelectionRange falls back to shadow-root/global Selection when getComposedRanges is unavailable", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const originalGetSelection = window.getSelection;
    let listShadowRoot: ShadowRoot | undefined;
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as HTMLElement;
      await waitUntil(
        () =>
          list.shadowRoot!.querySelector('[part="text-layer"] span') !== null
      );
      listShadowRoot = list.shadowRoot!;
      const span = listShadowRoot.querySelector(
        '[part="text-layer"] span'
      ) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(span);
      // Real Chromium normally supports Selection.getComposedRanges(), exercised by the primary
      // "lr-text-select fires..." test above. Stubbing window.getSelection to omit that method forces
      // resolveSelectionRange() down its shadow-root/global-Selection fallback path -- but Chromium's
      // non-standard ShadowRoot.getSelection() would otherwise still return a (real, but unrelated
      // and empty) Selection for the nested list shadow root, short-circuiting the `??` before it
      // ever reaches our fake global one, so that's stubbed out here too.
      window.getSelection = (() => ({
        rangeCount: 1,
        isCollapsed: false,
        getRangeAt: () => range,
      })) as unknown as typeof window.getSelection;
      (
        listShadowRoot as unknown as { getSelection: () => Selection | null }
      ).getSelection = () => null;
      const eventPromise = oneEvent(el, "lr-text-select");
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      const detail = (await eventPromise).detail;
      expect(detail.anchor).to.exist;
      expect(detail.anchor!.kind).to.equal("text-quote");
    } finally {
      window.getSelection = originalGetSelection;
      if (listShadowRoot)
        delete (listShadowRoot as unknown as { getSelection?: unknown })
          .getSelection;
      restore();
    }
  });

  it("bindTextSelection tears down a previous binding before installing a new one", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, "lr-virtual-list");
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      const removedTypes: string[] = [];
      const originalRemove = base.removeEventListener.bind(base);
      base.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions
      ) => {
        removedTypes.push(type);
        originalRemove(type, listener, options);
      }) as typeof base.removeEventListener;
      try {
        // firstUpdated() already bound once; re-invoking directly (the same escape-hatch cast
        // docx-viewer.class.ts / markdown-core.class.ts use internally for this same override) must
        // tear down that earlier binding's listeners (the `this.textSelectionCleanup?.()` non-null
        // branch) instead of stacking a second, duplicate set alongside it.
        (
          el as unknown as { bindTextSelection: (root: Element) => void }
        ).bindTextSelection(base);
      } finally {
        base.removeEventListener = originalRemove;
      }
      expect(removedTypes).to.include("pointerup");
      expect(removedTypes).to.include("keyup");
    } finally {
      restore();
    }
  });

  it("uses its adopted document for selection, search DOM, animation frames, and raster scale", async () => {
    const el = await fixture<LyraPdfViewer>(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    );
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalTopRequestFrame = window.requestAnimationFrame;
    const originalTopCancelFrame = window.cancelAnimationFrame;
    const originalDprDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow,
      "devicePixelRatio"
    );
    let frameHandle = 700;
    const scheduledFrames: number[] = [];
    const cancelledFrames: number[] = [];
    const originalFrameGetSelection = frameWindow.getSelection;
    const contentRoot = frameDocument.createElement("div");
    try {
      window.requestAnimationFrame = (() => {
        const handle = ++frameHandle;
        scheduledFrames.push(handle);
        return handle;
      }) as typeof window.requestAnimationFrame;
      window.cancelAnimationFrame = ((handle: number) => {
        cancelledFrames.push(handle);
      }) as typeof window.cancelAnimationFrame;
      try {
        // Rebind after installing the spies so the pending selectionchange frame is known to belong
        // to this viewer, then adopt before that old-window callback can fire.
        const base = el.shadowRoot!.querySelector(
          '[part="base"]'
        ) as HTMLElement;
        (
          el as unknown as { bindTextSelection(root: Element): void }
        ).bindTextSelection(base);
        document.dispatchEvent(new Event("selectionchange"));
        const oldOwnerFrame = scheduledFrames.at(-1);
        expect(oldOwnerFrame).to.be.a("number");

        Object.defineProperty(frameWindow, "devicePixelRatio", {
          configurable: true,
          value: 2,
        });
        frameDocument.adoptNode(el);
        expect(cancelledFrames).to.include(oldOwnerFrame);
      } finally {
        window.requestAnimationFrame = originalTopRequestFrame;
        window.cancelAnimationFrame = originalTopCancelFrame;
      }

      await el.updateComplete;
      expect(el.ownerDocument === frameDocument).to.equal(true);
      const doc = fakeDocument(1);
      const internals = el as unknown as {
        loadState: unknown;
        pageCanvases: Map<number, HTMLCanvasElement>;
        textLayerContainers: Map<number, HTMLElement>;
        bindTextSelection(root: Element): void;
        searchState: { matches: unknown; activeIndex: number };
        finder: {
          prepareTextRuntime(): Promise<void>;
          searchController: { paintSearchMatches(page: number): void };
        };
        renderer: { renderPage(page: number, canvas: HTMLCanvasElement): Promise<void> };
      };
      // Bypass the reactive setters while detached: this regression exercises the realm-sensitive
      // imperative paths directly, without asking Lit to instantiate nested custom elements in a
      // second registry (constructed stylesheets are registry/document scoped).
      Object.defineProperty(internals, "loadState", {
        configurable: true,
        writable: true,
        value: { kind: "ready", doc, pageCount: 1 },
      });
      const internalCanvas = frameDocument.createElement("canvas");
      internals.pageCanvases.set(1, internalCanvas);
      await internals.renderer.renderPage(1, internalCanvas);
      expect(internalCanvas.width).to.equal(400);

      const textContainer = frameDocument.createElement("div");
      const span = frameDocument.createElement("span");
      span.textContent = "revenue";
      textContainer.append(span);
      contentRoot.append(textContainer);
      frameDocument.body.append(contentRoot);
      internals.textLayerContainers.set(1, textContainer);
      internals.bindTextSelection(contentRoot);
      const selectedRange = frameDocument.createRange();
      selectedRange.selectNodeContents(span);
      frameWindow.getSelection = (() => ({
        getComposedRanges: () => [
          {
            startContainer: selectedRange.startContainer,
            startOffset: selectedRange.startOffset,
            endContainer: selectedRange.endContainer,
            endOffset: selectedRange.endOffset,
          },
        ],
        getRangeAt: () => selectedRange,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof frameWindow.getSelection;
      const selectionEvent = oneEvent(el, "lr-text-select");
      contentRoot.dispatchEvent(
        new frameWindow.MouseEvent("pointerup", {
          bubbles: true,
          composed: true,
        })
      );
      expect((await selectionEvent).detail.text).to.equal(span.textContent);

      const thumbnail = frameDocument.createElement("canvas");
      expect(
        await el.renderPageThumbnail(1, thumbnail, { width: 50 })
      ).to.equal(true);
      expect(thumbnail.width).to.equal(100);

      const originalCreateTreeWalker = frameDocument.createTreeWalker;
      const originalCreateRange = frameDocument.createRange;
      const originalCreateElement = frameDocument.createElement;
      let walkerCalls = 0;
      let rangeCalls = 0;
      let elementCalls = 0;
      frameDocument.createTreeWalker = ((
        root: Node,
        whatToShow?: number,
        filter?: NodeFilter | null
      ) => {
        walkerCalls++;
        return originalCreateTreeWalker.call(
          frameDocument,
          root,
          whatToShow,
          filter
        );
      }) as typeof frameDocument.createTreeWalker;
      frameDocument.createRange = (() => {
        rangeCalls++;
        return originalCreateRange.call(frameDocument);
      }) as typeof frameDocument.createRange;
      frameDocument.createElement = ((
        name: string,
        options?: ElementCreationOptions
      ) => {
        elementCalls++;
        return originalCreateElement.call(frameDocument, name, options);
      }) as typeof frameDocument.createElement;
      try {
        await internals.finder.prepareTextRuntime();
        internals.searchState.matches = [{ page: 1, start: 0, length: 7 }];
        internals.searchState.activeIndex = 0;
        internals.finder.searchController.paintSearchMatches(1);
        expect(walkerCalls).to.be.greaterThan(0);
        expect(rangeCalls).to.be.greaterThan(0);
        expect(elementCalls).to.be.greaterThan(0);
        const mark = textContainer.querySelector<HTMLElement>(
          'mark[part~="search-match"]'
        );
        expect(mark !== null).to.equal(true);
        expect(mark!.ownerDocument === frameDocument).to.equal(true);
      } finally {
        frameDocument.createTreeWalker = originalCreateTreeWalker;
        frameDocument.createRange = originalCreateRange;
        frameDocument.createElement = originalCreateElement;
      }
    } finally {
      window.requestAnimationFrame = originalTopRequestFrame;
      window.cancelAnimationFrame = originalTopCancelFrame;
      frameWindow.getSelection = originalFrameGetSelection;
      contentRoot.remove();
      if (originalDprDescriptor) {
        Object.defineProperty(
          frameWindow,
          "devicePixelRatio",
          originalDprDescriptor
        );
      } else {
        delete (frameWindow as unknown as { devicePixelRatio?: number })
          .devicePixelRatio;
      }
      iframe.remove();
    }
  });

  it("a selection outside the viewer entirely (crossing no shadow boundary back into it) does not emit lr-text-select", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    const outside = document.createElement("div");
    outside.textContent = "text entirely outside the pdf viewer";
    document.body.appendChild(outside);
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      const range = document.createRange();
      range.selectNodeContents(outside);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      let fired = false;
      el.addEventListener("lr-text-select", () => {
        fired = true;
      });
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true })
      );
      await twoFrames();
      expect(fired).to.be.false;
      selection.removeAllRanges();
    } finally {
      outside.remove();
      restore();
    }
  });

  it("is accessible with highlights present", async () => {
    const el = (await fixture(
      html`<lr-pdf-viewer></lr-pdf-viewer>`
    )) as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="toolbar"]');
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });
});
