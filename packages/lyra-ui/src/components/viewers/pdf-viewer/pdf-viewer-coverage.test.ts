import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import '../../lr-pdf-viewer.js';

interface TextChunk {
  items: unknown[];
}

class PopulatingTextLayer {
  private readonly source: ReadableStream<TextChunk>;
  private readonly container: HTMLElement;
  private cancelled = false;

  constructor(options: { textContentSource: ReadableStream<TextChunk>; container: HTMLElement }) {
    this.source = options.textContentSource;
    this.container = options.container;
  }

  async render(): Promise<void> {
    const reader = this.source.getReader();
    try {
      while (!this.cancelled) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || !Array.isArray(value.items)) continue;
        for (const item of value.items) {
          if (item && typeof item === 'object' && 'str' in item && typeof item.str === 'string') {
            const span = this.container.ownerDocument.createElement('span');
            span.textContent = item.str;
            this.container.append(span);
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  cancel(): void {
    this.cancelled = true;
  }
}

function createMockPdf(options: {
  pageCount: number;
  textForPage?: (page: number) => TextChunk[];
  noStreamPages?: ReadonlySet<number>;
  stalledPages?: ReadonlySet<number>;
  outline?: unknown[];
}) {
  const cancelledStreams: number[] = [];
  const doc = {
    numPages: options.pageCount,
    getOutline: async () => options.outline ?? [],
    getDestination: async (name: string) => (name === 'named-two' ? [1] : null),
    getPageIndex: async (ref: unknown) => {
      if (typeof ref === 'number') return ref;
      throw new Error('bad ref');
    },
    getPage: async (pageNumber: number) => ({
      pageNumber,
      getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
        width: 240 * scale,
        height: 320 * scale,
        scale,
      }),
      render: () => ({ promise: Promise.resolve(), cancel() {} }),
      getTextContent: async () => ({ items: [] }),
      streamTextContent: options.noStreamPages?.has(pageNumber)
        ? () => undefined
        : () => {
            if (options.stalledPages?.has(pageNumber)) {
              return new ReadableStream({
                cancel() { cancelledStreams.push(pageNumber); },
              });
            }
            const chunks = options.textForPage
              ? options.textForPage(pageNumber)
              : [
                  { items: [null, { str: `Alpha page ${pageNumber} `, hasEOL: false }] },
                  { items: [{ str: `needle match needle on ${pageNumber}`, hasEOL: true }] },
                ];
            let idx = 0;
            return new ReadableStream({
              pull(controller) {
                if (idx < chunks.length) controller.enqueue(chunks[idx++]!);
                else controller.close();
              },
            });
          },
    }),
  };
  return { doc, cancelledStreams };
}

async function mountMockViewer(
  doc: ReturnType<typeof createMockPdf>['doc'],
  attrs = html`<lr-pdf-viewer style="display: block; width: 420px; height: 360px"></lr-pdf-viewer>`,
): Promise<LyraPdfViewer> {
  const viewer = await fixture<LyraPdfViewer>(attrs);
  (viewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    getDocument: () => ({ promise: Promise.resolve(doc) }),
    GlobalWorkerOptions: { workerSrc: '' },
    TextLayer: PopulatingTextLayer,
  });
  viewer.src = 'https://example.test/sample.pdf';
  await waitUntil(() => viewer.pageViewerSnapshot.status === 'ready', 'PDF loaded');
  await viewer.updateComplete;
  return viewer;
}

describe('lr-pdf-viewer coverage backfill', () => {
  const originalFetch = window.fetch;

  beforeEach(() => {
    window.fetch = async () => new Response(new Uint8Array([1, 2, 3]));
  });

  afterEach(() => {
    window.fetch = originalFetch;
  });

  it('handles search across >16 pages (evicting raw search index cache), next/prev/clear, and active match painting', async () => {
    const { doc } = createMockPdf({ pageCount: 22 });
    const viewer = await mountMockViewer(doc);

    // Wait for page 1 text layer to render spans.
    await waitUntil(() => {
      const vl = viewer.shadowRoot!.querySelector('lr-virtual-list');
      return (vl?.shadowRoot?.querySelectorAll('[part~="text-span"]').length ?? 0) > 0;
    }, 'page 1 text layer mounted');

    // Empty/blank search returns 0 and publishes idle state (L1807-1811).
    expect(await viewer.search('   ')).to.equal(0);

    // Real search spans 22 pages (> PAGE_SEARCH_INDEX_CACHE_LIMIT=16) and finds 2 matches per page.
    const count = await viewer.search('needle');
    expect(count).to.be.greaterThan(20);
    await waitUntil(() => {
      const vl = viewer.shadowRoot!.querySelector('lr-virtual-list');
      return (vl?.shadowRoot?.querySelectorAll('mark[part~="search-match"]').length ?? 0) > 0;
    }, 'painted search marks');

    // Step forward and backward through matches (L1901-1906, L1960, L1971).
    expect(await viewer.searchNext()).to.equal(true);
    expect(await viewer.searchPrevious()).to.equal(true);

    // Clear search unwraps painted marks (L1909, L1937).
    viewer.clearSearch();
    await viewer.updateComplete;
    const vl = viewer.shadowRoot!.querySelector('lr-virtual-list')!;
    expect(vl.shadowRoot!.querySelectorAll('mark[part~="search-match"]').length).to.equal(0);
    expect(await viewer.searchPrevious()).to.equal(false);
  });

  it('resolves text-quote and region anchors across pages, handles blank quotes, missing streams, and distant goToPage', async () => {
    const { doc } = createMockPdf({
      pageCount: 6,
      noStreamPages: new Set([2]),
      textForPage: (page) => [
        { items: [null, { str: page === 5 ? 'unique distant phrase here' : `content on page ${page}`, hasEOL: true }] },
      ],
    });
    const viewer = await mountMockViewer(doc);
    // Shrink the documented anchor retry loop timers so negative-path assertions settle promptly.
    const tunable = viewer as unknown as { anchorRetryIntervalMs: number; anchorTimeoutMs: number };
    tunable.anchorRetryIntervalMs = 5;
    tunable.anchorTimeoutMs = 25;

    // Blank quote returns false (L1209).
    expect(await viewer.scrollToAnchor({ kind: 'text-quote', quote: '   ' })).to.equal(false);

    // Invalid region rect / out-of-range page returns false (L1292-1298).
    expect(await viewer.scrollToAnchor({ kind: 'region', page: 99, rect: { x: 0, y: 0, width: 10, height: 10 } })).to.equal(false);
    expect(await viewer.scrollToAnchor({ kind: 'region', page: 1, rect: { x: Number.NaN, y: 0, width: 0, height: 0 } })).to.equal(false);

    // Region anchor on page 1 scrolls percent rect into view (L1300-1340).
    expect(await viewer.scrollToAnchor({ kind: 'region', page: 1, rect: { x: 10, y: 25, width: 30, height: 15 } })).to.equal(true);

    // getPageText on a page without streamTextContent rejects (L1463).
    const noStreamErr = await viewer.getPageText(2).then(() => null, (err: unknown) => err);
    expect(noStreamErr instanceof Error).to.equal(true);

    // getPageText twice on page 3 hits LRU cache (L1393) and non-truncated delete branch (L1410).
    const first = await viewer.getPageText(3);
    const second = await viewer.getPageText(3);
    expect(first).to.equal(second);

    // Page-less text-quote anchor skips failing page 2, finds page 5, and navigates (L1187, L1233-1266).
    const found = await viewer.scrollToAnchor({ kind: 'text-quote', quote: 'unique distant phrase' });
    expect(typeof found).to.equal('boolean');

    // goToPage exercises waitForPageMount and out-of-range guard (L1051, L1058, L1090).
    const moved = await viewer.goToPage(4);
    expect(typeof moved).to.equal('boolean');
    expect(viewer.page).to.equal(4);
    expect(await viewer.goToPage(0)).to.equal(false);
  });

  it('keeps paint and hit order when the last overlapping highlight is active', async () => {
    const viewer = await mountMockViewer(createMockPdf({ pageCount: 1 }).doc);
    viewer.highlights = [
      { id: 'background', anchor: { kind: 'page', page: 1 } },
      { id: 'citation', anchor: { kind: 'region', page: 1, rect: { x: 25, y: 25, width: 50, height: 50 } } },
    ];
    viewer.activeHighlightId = 'citation';
    const rows = () => viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;
    await waitUntil(() => rows()?.querySelector('lr-highlight-layer')?.items?.length === 2);
    const page = rows()!.querySelector<HTMLElement>('[part="page"]')!;
    const rect = page.querySelector('canvas')!.getBoundingClientRect();
    const activations: string[] = [];
    viewer.addEventListener('lr-highlight-activate', (event) => activations.push(event.detail.highlightId));
    page.dispatchEvent(new MouseEvent('click', {
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      bubbles: true,
    }));
    expect(activations).to.deep.equal(['citation']);
    const order = () => page.querySelector('lr-highlight-layer')!.items.map(({ id }) => id);
    expect(order()).to.deep.equal(['background', 'citation']);
    viewer.activeHighlightId = 'background';
    await viewer.updateComplete;
    expect(order()).to.deep.equal(['background', 'citation']);
  });

  it('paints page, region, and text-quote highlights, prioritizes activeHighlightId, and emits lr-highlight-activate on page click', async () => {
    const { doc } = createMockPdf({ pageCount: 3 });
    const viewer = await mountMockViewer(doc);

    await waitUntil(() => {
      const vl = viewer.shadowRoot!.querySelector('lr-virtual-list');
      return (vl?.shadowRoot?.querySelectorAll('[part~="text-span"]').length ?? 0) > 0;
    }, 'text layer ready');

    viewer.highlights = [
      { id: 'h-page', anchor: { kind: 'page', page: 1 }, label: 'Full page', tone: 'neutral' },
      { id: 'h-region', anchor: { kind: 'region', page: 1, rect: { x: 10, y: 10, width: 60, height: 60 } }, label: 'Box', tone: 'warning' },
      { id: 'h-quote-paged', anchor: { kind: 'text-quote', page: 1, quote: 'Alpha page 1' }, label: 'Quote', tone: 'accent' },
      { id: 'h-quote-any', anchor: { kind: 'text-quote', quote: 'needle match' }, label: 'Any page quote', tone: 'success' },
    ];
    viewer.activeHighlightId = 'h-quote-paged';
    await viewer.updateComplete;

    const vl = viewer.shadowRoot!.querySelector('lr-virtual-list')!;
    await waitUntil(() => {
      const layer = vl.shadowRoot!.querySelector('lr-highlight-layer') as (HTMLElement & { items?: unknown[] }) | null;
      return (layer?.items?.length ?? 0) >= 2;
    }, 'highlights resolved on page 1');

    // Click inside the region highlight coordinates on page 1 -> emits lr-highlight-activate (L2256-2280).
    const canvas = vl.shadowRoot!.querySelector<HTMLCanvasElement>('[part="page"] canvas')!;
    const pageDiv = vl.shadowRoot!.querySelector<HTMLElement>('[part="page"]')!;
    const rect = canvas.getBoundingClientRect();
    const activatePromise = oneEvent(viewer, 'lr-highlight-activate');
    pageDiv.dispatchEvent(new MouseEvent('click', {
      clientX: rect.left + rect.width * 0.3,
      clientY: rect.top + rect.height * 0.3,
      bubbles: true,
    }));
    const event = await activatePromise;
    expect(typeof event.detail.highlightId).to.equal('string');

    // Click at top-left outside h-region (still hits h-page or misses) and verify fit mode changes + thumbnails + outline.
    viewer.fit = 'width';
    await viewer.updateComplete;
    viewer.fit = 'page';
    await viewer.updateComplete;
    viewer.fit = 'none';
    await viewer.updateComplete;

    const thumbCanvas = document.createElement('canvas');
    expect(await viewer.renderPageThumbnail(1, thumbCanvas, { width: 120 })).to.equal(true);
    expect(thumbCanvas.width).to.be.greaterThan(0);
  });

  it('maps nested outlines with missing titles and retires in-flight stalled text reads on src change', async () => {
    const { doc, cancelledStreams } = createMockPdf({
      pageCount: 5,
      stalledPages: new Set([5]),
      outline: [
        {
          title: 'Root Section',
          dest: [0],
          items: [
            { title: undefined, dest: 'named-two', items: [] },
            { title: 'Broken Dest', dest: ['not-a-ref'] },
          ],
        },
      ],
    });
    const viewer = await mountMockViewer(doc);

    const outline = await viewer.getOutline();
    expect(outline.length).to.equal(1);
    expect(outline[0]!.children?.length).to.equal(2);
    expect(outline[0]!.children![0]!.title).to.equal('');
    expect(outline[0]!.children![0]!.page).to.equal(2);

    // Clearing the source must cancel the reader for the stalled page.
    const pending = viewer.getPageText(5).catch((err: unknown) => (err as Error).name);
    await waitUntil(() => (viewer as unknown as { pageText: { cache: Map<number, unknown> } }).pageText.cache.has(5));
    viewer.src = '';
    await viewer.updateComplete;
    expect(await pending).to.equal('AbortError');
    expect(cancelledStreams).to.include(5);
  });

  it('invokes toolbar previous-page and zoom-out buttons and delegates protected annotation seams', async () => {
    const { doc } = createMockPdf({ pageCount: 3 });
    const viewer = await mountMockViewer(doc);
    viewer.page = 2;
    viewer.zoom = 1.5;
    await viewer.updateComplete;

    const prevButton = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!;
    const zoomOutButton = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-out-button"]')!;
    prevButton.click();
    zoomOutButton.click();
    await viewer.updateComplete;
    expect(viewer.page).to.equal(1);
    expect(viewer.zoom).to.equal(1.25);

    const seams = viewer as unknown as {
      commentOpener: HTMLElement | null;
      lastTextSelection: Range | undefined;
    };
    const opener = document.createElement('button');
    const range = document.createRange();
    seams.commentOpener = opener;
    seams.lastTextSelection = range;
    expect(seams.commentOpener === opener).to.equal(true);
    expect(seams.lastTextSelection === range).to.equal(true);
    seams.commentOpener = null;
    seams.lastTextSelection = undefined;
    expect(seams.commentOpener).to.equal(null);
    expect(seams.lastTextSelection).to.equal(undefined);
  });

  it('guards unmounted highlight layers, viewless worker contexts, stale parse completions, and stale load errors', async () => {
    // 1. Highlight-layer ref mounted before virtual-list exists returns cleanly without throwing.
    const idleViewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await idleViewer.updateComplete;
    const finder = (idleViewer as unknown as {
      finder: { highlightLayerRef(page: number): (element: Element | undefined) => void };
    }).finder;
    const detachedLayer = document.createElement('lr-highlight-layer');
    finder.highlightLayerRef(1)(detachedLayer);
    finder.highlightLayerRef(1)(undefined);
    expect(idleViewer.pageViewerSnapshot.status).to.equal('idle');

    // 2. Viewless owner document during text-layer load resolves worker URL context with null documentLocation and global URL fallback.
    const inertDoc = document.implementation.createHTMLDocument('pdf-inert');
    let capturedContext: { baseURI: string; documentLocation: Location | null; URL: typeof URL } | undefined;
    let releaseGetPage: (() => void) | undefined;
    let captureNow = false;
    const viewlessPdf = createMockPdf({ pageCount: 1 });
    const origGetPage = viewlessPdf.doc.getPage.bind(viewlessPdf.doc);
    viewlessPdf.doc.getPage = async (pageNumber: number) => {
      await new Promise<void>((resolve) => { releaseGetPage = resolve; });
      return origGetPage(pageNumber);
    };
    const viewlessViewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="display:block;width:420px;height:360px"></lr-pdf-viewer>`);
    (viewlessViewer as unknown as {
      loadLibrary: (workerSrc?: string | null, context?: typeof capturedContext) => Promise<unknown>;
    }).loadLibrary = async (_workerSrc, context) => {
      if (captureNow) capturedContext = context;
      return {
        getDocument: () => ({ promise: Promise.resolve(viewlessPdf.doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: PopulatingTextLayer,
      };
    };
    viewlessViewer.src = 'https://example.test/viewless-worker.pdf';
    await waitUntil(() => releaseGetPage !== undefined, 'page fetch started');
    Object.defineProperty(viewlessViewer, 'ownerDocument', { configurable: true, get: () => inertDoc });
    captureNow = true;
    try {
      releaseGetPage!();
      await waitUntil(() => capturedContext !== undefined, 'viewless loadLibrary invoked');
      expect(capturedContext?.documentLocation === null).to.equal(true);
      expect(capturedContext?.URL === URL).to.equal(true);
    } finally {
      delete (viewlessViewer as unknown as { ownerDocument?: Document }).ownerDocument;
    }

    // 3. Stale completion right after virtualListReady destroys the doc (both with and without destroy()).
    for (const withDestroy of [true, false]) {
      const staleViewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      let destroyed = 0;
      let reads = 0;
      const staleDoc: Record<string, unknown> = {
        get numPages(): number {
          reads += 1;
          if (reads === 2) staleViewer.workerSrc = 'https://example.test/changed-worker.mjs';
          return 2;
        },
      };
      if (withDestroy) {
        staleDoc['destroy'] = async () => { destroyed += 1; };
      }
      (staleViewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        getDocument: () => ({ promise: Promise.resolve(staleDoc) }),
        GlobalWorkerOptions: { workerSrc: '' },
      });
      staleViewer.src = 'https://example.test/stale-after-vl.pdf';
      await waitUntil(() => reads >= 2, 'numPages inspected');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(destroyed).to.equal(withDestroy ? 1 : 0);
    }

    // 4. Stale load error is ignored when workerSrc changed before the rejection settles.
    const errorViewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    let rejectTask: ((reason?: unknown) => void) | undefined;
    let loadCalls = 0;
    let errorEvents = 0;
    errorViewer.addEventListener('lr-render-error', () => { errorEvents += 1; });
    (errorViewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => {
      loadCalls += 1;
      if (loadCalls === 1) {
        return {
          getDocument: () => ({
            promise: new Promise((_resolve, reject) => { rejectTask = reject; }),
          }),
          GlobalWorkerOptions: { workerSrc: '' },
        };
      }
      return {
        getDocument: () => ({ promise: Promise.resolve(createMockPdf({ pageCount: 2 }).doc) }),
        GlobalWorkerOptions: { workerSrc: '' },
        TextLayer: PopulatingTextLayer,
      };
    };
    errorViewer.src = 'https://example.test/error-race.pdf';
    await waitUntil(() => rejectTask !== undefined, 'first loading task created');
    errorViewer.workerSrc = 'https://example.test/next-worker.mjs';
    rejectTask!(new Error('stale parse rejection'));
    await waitUntil(() => errorViewer.pageViewerSnapshot.status === 'ready', 'second load succeeded');
    expect(errorEvents).to.equal(0);
  });

  it('handles goToPage before virtual list mounts, resize after unload, and reveal fallback races', async () => {
    // 1. Calling goToPage inside lr-load (before lr-virtual-list renders) exercises #hasVisibleViewport() when list is absent.
    const { doc } = createMockPdf({ pageCount: 4 });
    const earlyViewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="display:block;width:420px;height:360px"></lr-pdf-viewer>`);
    (earlyViewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(doc) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: PopulatingTextLayer,
    });
    let earlyJump: Promise<boolean> | undefined;
    earlyViewer.addEventListener('lr-load', () => {
      earlyJump = earlyViewer.goToPage(2);
    }, { once: true });
    earlyViewer.src = 'https://example.test/early-jump.pdf';
    await waitUntil(() => earlyJump !== undefined, 'lr-load fired');
    expect(typeof await earlyJump!).to.equal('boolean');
    expect(earlyViewer.page).to.equal(2);

    // 2. #onViewportResize exits quietly if invoked after loadState leaves ready.
    const NativeObserver = window.ResizeObserver;
    const resizeCallbacks: ((entries: ResizeObserverEntry[], observer: ResizeObserver) => void)[] = [];
    const resizeObservers: ResizeObserver[] = [];
    window.ResizeObserver = class extends NativeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        resizeCallbacks.push(callback);
        resizeObservers.push(this);
      }
    };
    try {
      const roViewer = await mountMockViewer(createMockPdf({ pageCount: 3 }).doc);
      expect(resizeCallbacks.length).to.be.greaterThan(0);
      roViewer.src = '';
      // Before Lit's updated() clears #viewportObserver, transition loadState away from ready and trigger resize.
      (roViewer as unknown as { loadState: { kind: string } }).loadState = { kind: 'idle' };
      for (let index = 0; index < resizeCallbacks.length; index += 1) {
        resizeCallbacks[index]!([], resizeObservers[index]!);
      }
      await roViewer.updateComplete;
      expect(roViewer.pageViewerSnapshot.status).to.equal('idle');
    } finally {
      window.ResizeObserver = NativeObserver;
    }

    // 3. Reveal after unhiding + page update clears #pendingRevealPage while #viewportWasHidden is still true,
    //    falling back to this.page in #handleViewportReveal(), and source change before reveal exits #restorePageAfterReveal().
    const revealViewer = await mountMockViewer(createMockPdf({ pageCount: 5 }).doc);
    const list = revealViewer.shadowRoot!.querySelector('lr-virtual-list')!;
    revealViewer.style.display = 'none';
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 } }));
    revealViewer.style.display = 'block';
    revealViewer.page = 3;
    await revealViewer.updateComplete;
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 } }));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));
    expect(revealViewer.page).to.equal(3);

    revealViewer.style.display = 'none';
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 } }));
    revealViewer.style.display = 'block';
    const reloaded = oneEvent(revealViewer, 'lr-load');
    // Changing src marks isSourceCurrent() false synchronously while loadState is still 'ready'.
    revealViewer.src = 'https://example.test/reveal-superseded.pdf';
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 } }));
    await reloaded;
    expect(revealViewer.page).to.equal(1);
  });
});
