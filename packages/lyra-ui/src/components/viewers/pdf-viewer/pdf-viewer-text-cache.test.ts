import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { NavigationIntent } from '../../../internal/navigation-intent.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import '../../lr-pdf-viewer.js';
import type { PdfDocumentApi, PdfPageApi } from './pdf-loader.js';
import type { PdfPages } from './pdf-page-renderer.js';
import { PdfPageText } from './pdf-page-text.js';
import { MAX_PDF_TEXT_CHUNKS } from './pdf-text-layer-source.js';

const PAGE_COUNT = 66;

class TextLayer {
  async render(): Promise<void> {}
  cancel(): void {}
}

/** The last page's first text stream never yields until it is cancelled; every other read is immediate. */
function documentWithStalledLastPage() {
  const state = { firstReadCancelled: false, firstReads: 0 };
  const doc = {
    numPages: PAGE_COUNT,
    getPage: async (pageNumber: number) => ({
      pageNumber,
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 300 * scale, scale }),
      render: () => ({ promise: Promise.resolve(), cancel() {} }),
      getTextContent: async () => ({ items: [] }),
      streamTextContent: () => {
        if (pageNumber === PAGE_COUNT && state.firstReads++ === 0) {
          return new ReadableStream({ cancel() { state.firstReadCancelled = true; } });
        }
        return new ReadableStream({
          start(controller) {
            controller.enqueue({ items: [{ str: `page ${pageNumber}`, hasEOL: false }] });
            controller.close();
          },
        });
      },
    }),
  };
  return { doc, state };
}

describe('lr-pdf-viewer page work lifecycle', () => {
  const originalFetch = window.fetch;
  afterEach(() => { window.fetch = originalFetch; });

  it('cancels an in-flight page read evicted from the LRU and re-reads it on the next request', async () => {
    const { doc, state } = documentWithStalledLastPage();
    window.fetch = async () => new Response(new Uint8Array([1]));
    const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    (viewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(doc) }), GlobalWorkerOptions: { workerSrc: '' }, TextLayer,
    });
    viewer.src = 'https://example.test/long.pdf';
    await waitUntil(() => viewer.pageViewerSnapshot.status === 'ready', 'the document loads');

    // The stalled page is far from the viewport, so only getPageText() reads it.
    const stalled = viewer.getPageText(PAGE_COUNT).then(() => 'resolved', (error: unknown) => (error as Error).name);
    await waitUntil(() => state.firstReads === 1, 'the first page read starts');
    // Filling the 64-page cache past its limit evicts the oldest entry: the stalled read.
    for (let page = 1; page < PAGE_COUNT; page++) {
      expect((await viewer.getPageText(page)).trim()).to.equal(`page ${page}`);
    }
    expect(await stalled, 'the evicted read settles as superseded').to.equal('AbortError');
    expect(state.firstReadCancelled, 'eviction cancels the peer text stream').to.equal(true);
    // A later request is not served from (or erased by) the evicted entry.
    expect((await viewer.getPageText(PAGE_COUNT)).trim()).to.equal(`page ${PAGE_COUNT}`);
    expect(state.firstReads).to.equal(2);
  });

  it('cancels an in-flight page render when the viewer is removed for good', async () => {
    let renders = 0;
    let cancelled = 0;
    const { doc } = documentWithStalledLastPage();
    const stalledRenders = {
      ...doc,
      getPage: async (pageNumber: number) => ({
        ...await doc.getPage(pageNumber),
        render: () => { renders++; return { promise: new Promise<void>(() => {}), cancel() { cancelled++; } }; },
      }),
    };
    window.fetch = async () => new Response(new Uint8Array([1]));
    const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    (viewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(stalledRenders) }), GlobalWorkerOptions: { workerSrc: '' }, TextLayer,
    });
    viewer.src = 'https://example.test/slow.pdf';
    await waitUntil(() => renders > cancelled, 'a page render is pending');
    // A re-layout can legitimately supersede (and so cancel) an earlier render before the detach;
    // what matters is that every render still pending at removal is cancelled after it.
    const cancelledBeforeRemoval = cancelled;
    const pendingAtRemoval = renders - cancelled;
    viewer.remove();
    await waitUntil(() => cancelled - cancelledBeforeRemoval >= pendingAtRemoval && cancelled >= renders,
      'every pending page render is cancelled after the detach');
  });
});

function createMockDocApi(pageCount: number, getPage: (pageNumber: number) => Promise<PdfPageApi>): PdfDocumentApi {
  return {
    numPages: pageCount,
    getPage,
    getDestination: async () => null,
    getPageIndex: async () => 0,
  };
}

function createDirectPages(
  getPage: (pageNumber: number) => Promise<PdfPageApi>,
  pageCount: number,
  currentDocumentOverride?: () => { kind: 'ready'; doc: PdfDocumentApi; pageCount: number } | undefined,
) {
  const doc = createMockDocApi(pageCount, getPage);
  let active: { kind: 'ready'; doc: PdfDocumentApi; pageCount: number } | undefined = {
    kind: 'ready',
    doc,
    pageCount,
  };
  const layers = new Map<number, HTMLElement>();
  const pages: PdfPages = {
    canvases: new Map(),
    layers,
    ready: new Map(),
    textPending: () => false,
    jumpTimeout: () => 0,
    heightsSettled: async () => {},
    get loadState() { return active ?? { kind: 'idle' }; },
    currentDocument: currentDocumentOverride ?? (() => active),
    locale: () => 'en',
    navigation: new NavigationIntent(() => active),
    showPage: async () => true,
  };
  return {
    pages,
    doc,
    layers,
    replaceDoc(nextDoc?: PdfDocumentApi): void {
      active = nextDoc ? { kind: 'ready', doc: nextDoc, pageCount } : undefined;
    },
  };
}

function pageWithStream(streamTextContent: () => unknown): PdfPageApi {
  return {
    getViewport: () => ({ width: 200, height: 300, scale: 1 }),
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    getTextContent: async () => ({ items: [] }),
    streamTextContent: streamTextContent as PdfPageApi['streamTextContent'],
  };
}

describe('PdfPageText direct edge paths', () => {
  it('absorbs rejected reader.cancel() across eviction, clear, supersession, text truncation, and chunk limits', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    let cancelRejections = 0;
    const rejectingCancel = () => {
      cancelRejections++;
      return Promise.reject(new Error('stream cancel failed'));
    };

    // 1. Eviction (#evict) with a rejecting reader.cancel().
    const evictHarness = createDirectPages(async (pageNumber) => pageWithStream(() => {
      if (pageNumber === PAGE_COUNT) {
        return new ReadableStream({ cancel: rejectingCancel });
      }
      return new ReadableStream({
        start(controller) {
          controller.enqueue({ items: [{ str: `p${pageNumber}`, hasEOL: false }] });
          controller.close();
        },
      });
    }), PAGE_COUNT);
    const evictText = new PdfPageText(host, evictHarness.pages);
    const evicted = evictText.getPageText(PAGE_COUNT).then(() => 'ok', (error: Error) => error.name);
    for (let page = 1; page < PAGE_COUNT; page++) {
      expect((await evictText.getPageText(page)).trim()).to.equal(`p${page}`);
    }
    expect(await evicted).to.equal('AbortError');

    // 2. clear() with a rejecting reader.cancel().
    const clearHarness = createDirectPages(async () => pageWithStream(() =>
      new ReadableStream({ cancel: rejectingCancel }),
    ), 2);
    const clearText = new PdfPageText(host, clearHarness.pages);
    const cleared = clearText.getPageText(1).then(() => 'ok', (error: Error) => error.name);
    await Promise.resolve();
    await Promise.resolve();
    clearText.clear();
    expect(await cleared).to.equal('AbortError');

    // 3. Document superseded while reader.read() settles, followed by a rejecting reader.cancel().
    let resolveRead!: (value: { done: boolean; value?: unknown }) => void;
    const supersededHarness = createDirectPages(async () => pageWithStream(() => ({
      getReader() {
        return {
          read: () => new Promise<{ done: boolean; value?: unknown }>((resolve) => { resolveRead = resolve; }),
          cancel: rejectingCancel,
          releaseLock() {},
        };
      },
    })), 2);
    const supersededText = new PdfPageText(host, supersededHarness.pages);
    const superseded = supersededText.getPageText(1).then(() => 'ok', (error: Error) => error.name);
    await waitUntil(() => resolveRead !== undefined);
    supersededHarness.replaceDoc(createMockDocApi(2, async () => pageWithStream(() => undefined)));
    resolveRead({ done: false, value: { items: [{ str: 'late', hasEOL: false }] } });
    expect(await superseded).to.equal('AbortError');

    // 4. Text-length truncation cancels stream with rejecting cancel() and records truncated page.
    const longString = 'a'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits + 8);
    const truncHarness = createDirectPages(async () => pageWithStream(() => ({
      getReader() {
        let sent = false;
        return {
          read: async () => {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: { items: [{ str: longString, hasEOL: false }] } };
          },
          cancel: rejectingCancel,
          releaseLock() {},
        };
      },
    })), 2);
    const truncText = new PdfPageText(host, truncHarness.pages);
    const truncatedResult = await truncText.getPageText(1);
    expect(truncatedResult.length).to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);
    expect(truncText.truncated.has(1)).to.equal(true);

    // 5. Exceeding MAX_PDF_TEXT_CHUNKS cancels stream with rejecting cancel() and marks truncated.
    let chunkReads = 0;
    const chunkHarness = createDirectPages(async () => pageWithStream(() => ({
      getReader() {
        return {
          read: async () => {
            chunkReads++;
            return { done: false, value: { items: [] } };
          },
          cancel: rejectingCancel,
          releaseLock() {},
        };
      },
    })), 2);
    const chunkText = new PdfPageText(host, chunkHarness.pages);
    expect(await chunkText.getPageText(1)).to.equal('');
    expect(chunkReads).to.equal(MAX_PDF_TEXT_CHUNKS);
    expect(chunkText.truncated.has(1)).to.equal(true);

    await Promise.resolve();
    expect(cancelRejections).to.be.at.least(5);
  });

  it('guards against evicted resolution, vanishing documents, windowless DOMException fallback, oversized rawIndex, and scanCount', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);

    // Late resolution after cache.clear() must not mutate truncated metadata for the page.
    let finishRead!: (value: { done: boolean; value?: unknown }) => void;
    let readPromise!: Promise<{ done: boolean; value?: unknown }>;
    const raceHarness = createDirectPages(async () => pageWithStream(() => ({
      getReader() {
        return {
          read() {
            readPromise = new Promise((resolve) => { finishRead = resolve; });
            return readPromise;
          },
          cancel: async () => undefined,
          releaseLock() {},
        };
      },
    })), 2);
    const raceText = new PdfPageText(host, raceHarness.pages);
    const pendingRace = raceText.getPageText(1);
    await waitUntil(() => finishRead !== undefined);
    // Attach clear() after #loadPageText's await so #loadPageText resolves before entry is evicted.
    const afterClear = readPromise.then(() => { raceText.clear(); });
    finishRead({ done: true, value: undefined });
    expect(await pendingRace).to.equal('');
    await afterClear;
    await Promise.resolve();
    expect(raceText.truncated.has(1)).to.equal(false);

    // Document disappearing between getPageText() check and #loadPageText() rejects cleanly.
    let calls = 0;
    const vanishingDoc = createMockDocApi(1, async () => pageWithStream(() => undefined));
    const vanishingHarness = createDirectPages(
      async () => pageWithStream(() => undefined),
      1,
      () => (++calls === 1 ? { kind: 'ready', doc: vanishingDoc, pageCount: 1 } : undefined),
    );
    const vanishingText = new PdfPageText(host, vanishingHarness.pages);
    const missingMessage = await vanishingText.getPageText(1).then(() => '', (error: Error) => error.message);
    expect(missingMessage).to.equal('No PDF document is loaded.');

    // Windowless ownerDocument uses global DOMException when throwing AbortError.
    const windowless = document.implementation.createHTMLDocument('pdf');
    const windowlessHost = windowless.createElement('div');
    let releasePage!: (page: PdfPageApi) => void;
    const windowlessHarness = createDirectPages(
      () => new Promise((resolve) => { releasePage = resolve; }),
      1,
    );
    const windowlessText = new PdfPageText(windowlessHost, windowlessHarness.pages);
    const aborted = windowlessText.getPageText(1).then(() => 'ok', (error: Error) => error.name);
    await waitUntil(() => releasePage !== undefined);
    windowlessText.clear();
    releasePage(pageWithStream(() => undefined));
    expect(await aborted).to.equal('AbortError');

    // rawIndex truncates inputs exceeding maxNodeCodeUnits and omits sourceText from the entry.
    const oversized = 'z'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits + 10);
    const indexed = raceText.rawIndex(1, oversized);
    expect(indexed.scope.truncated).to.equal(true);
    expect(indexed.sourceText).to.equal(undefined);

    // scanCount returns 0 for unmounted pages and reflects index scans for mounted pages.
    expect(raceText.scanCount(99)).to.equal(0);
    const layer = await fixture<HTMLElement>(html`<div><span>hello pdf</span></div>`);
    raceHarness.layers.set(1, layer);
    const mounted = raceText.mountedIndex(1)!;
    mounted.index.search('hello');
    expect(raceText.scanCount(1)).to.equal(1);
  });
});
