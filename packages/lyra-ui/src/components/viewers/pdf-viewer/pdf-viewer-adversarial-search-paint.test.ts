import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { stubFetch, fakeTextContentStream, fakeDocument, installFakeLoader, waitFor, deferred } from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

describe('adversarial PDF text extraction boundaries', () => {
  function mountTextLayer(el: LyraPdfViewer, container: HTMLElement) {
    const target = el as unknown as {
      loadState: unknown;
      textLayerContainers: Map<number, HTMLElement>;
      loadLibrary(): Promise<unknown>;
      renderer: {
        versions: Map<number, number>;
        renderTextLayer(page: number, api: unknown, viewport: unknown, version: number): Promise<void>;
      };
    };
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };
    target.textLayerContainers.set(1, container);
    target.renderer.versions.set(1, 1);
    return target;
  }

  function viewerWithTextSource(source: unknown): LyraPdfViewer {
    const el = document.createElement('lr-pdf-viewer') as LyraPdfViewer;
    const doc = {
      numPages: 1,
      getPage: () => Promise.resolve({ streamTextContent: () => source }),
    };
    (el as unknown as { loadState: unknown }).loadState = {
      kind: 'ready', doc, pageCount: 1,
    };
    return el;
  }

  it('bounds malformed, EOL, oversized, and excessive peer text items', async () => {
    const mixed = viewerWithTextSource(fakeTextContentStream([
      {} as { str?: string },
      { str: 'line', hasEOL: true },
      { str: 'tail' },
    ]));
    expect(await mixed.getPageText(1)).to.equal(' line\ntail ');

    const oversized = viewerWithTextSource(fakeTextContentStream([
      { str: 'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits + 1) },
    ]));
    expect((await oversized.getPageText(1)).length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);

    const exact = viewerWithTextSource(fakeTextContentStream([
      { str: 'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits) },
    ]));
    expect((await exact.getPageText(1)).length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);

    const excessive = viewerWithTextSource(fakeTextContentStream(
      Array.from({ length: TEXT_QUOTE_LIMITS.maxNodes + 1 }, () => ({ str: '' })),
    ));
    expect((await excessive.getPageText(1)).length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodes);
  });

  it('cancels a stream that exceeds the chunk ceiling', async () => {
    let reads = 0;
    let cancels = 0;
    const source = {
      getReader: () => ({
        read: () => {
          reads++;
          return Promise.resolve({ done: false, value: { items: [] } });
        },
        cancel: () => { cancels++; return Promise.resolve(); },
        releaseLock: () => {},
      }),
    };
    const el = viewerWithTextSource(source);
    expect(await el.getPageText(1)).to.equal('');
    expect(reads).to.equal(TEXT_QUOTE_LIMITS.maxNodes);
    expect(cancels).to.equal(1);
  });

  it('accepts a callable stream peer and ignores a non-array item collection', async () => {
    const callable = Object.assign(() => {}, {
      getReader: () => ({
        read: () => Promise.resolve({ done: true, value: undefined }),
        cancel: () => Promise.resolve(),
        releaseLock: () => {},
      }),
    });
    expect(await viewerWithTextSource(callable).getPageText(1)).to.equal('');
    expect(await viewerWithTextSource(new ReadableStream({
      start(controller) {
        controller.enqueue({ items: { hostile: true } });
        controller.close();
      },
    })).getPageText(1)).to.equal('');
  });

  it('checks document identity again after releasing the page-text reader', async () => {
    const source = {
      getReader: () => ({
        read: () => Promise.resolve({ done: true, value: undefined }),
        cancel: () => Promise.resolve(),
        releaseLock: () => {
          (el as unknown as { loadState: unknown }).loadState = { kind: 'idle' };
        },
      }),
    };
    const el = viewerWithTextSource(source);
    let error: unknown;
    try {
      await el.getPageText(1);
    } catch (caught) {
      error = caught;
    }
    expect((error as DOMException).name).to.equal('AbortError');
  });

  it('continues a text-quote anchor scan after one page text stream rejects', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = { numPages: 2 };
    const target = el as unknown as {
      loadState: unknown;
      getPageText(page: number): Promise<string>;
      finder: {
        prepareTextRuntime(): Promise<void>;
        searchController: {
          anchorGeneration: number;
          applyTextQuoteAnchor(anchor: unknown, operation: number, doc: unknown, pageCount?: number): Promise<boolean>;
        };
      };
    };
    await target.finder.prepareTextRuntime();
    target.loadState = { kind: 'ready', doc, pageCount: 2 };
    target.getPageText = (page) => page === 1
      ? Promise.reject(new Error('page text failed'))
      : Promise.resolve('unrelated page');

    expect(await target.finder.searchController.applyTextQuoteAnchor(
      { kind: 'text-quote', quote: 'absent' },
      target.finder.searchController.anchorGeneration,
      doc,
      2,
    )).to.be.false;
  });

  it('clips a legacy text-layer chunk before handing it to the PDF peer', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const received: unknown[] = [];
    class InspectingTextLayer {
      constructor(private readonly options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        const reader = this.options.textContentSource.getReader();
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          received.push(result.value);
        }
      }
      cancel(): void {}
    }
    const page = {
      streamTextContent: () => ({
        items: [null, { str: 'x'.repeat(TEXT_QUOTE_LIMITS.maxNodeCodeUnits + 1) }],
        styles: { retained: null, omitted: undefined },
        lang: 'en',
      }),
    };
    const target = mountTextLayer(el, container);
    target.loadLibrary = () => Promise.resolve({ TextLayer: InspectingTextLayer });

    await target.renderer.renderTextLayer(1, page, {}, 1);
    const chunk = received[0] as { items: unknown[]; styles: Record<string, unknown> };
    expect(chunk.items.length).to.equal(2);
    expect((chunk.items[1] as { str: string }).str.length)
      .to.equal(TEXT_QUOTE_LIMITS.maxNodeCodeUnits);
    expect(chunk.styles).to.deep.equal({ retained: null });
  });

  it('contains a rejecting text-layer stream and forwards consumer cancellation', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const target = mountTextLayer(el, container);

    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors++; });
    const rejectingSource = {
      getReader: () => ({
        read: () => Promise.reject(new Error('stream failed')),
        cancel: () => Promise.resolve(),
      }),
    };
    class ReadingTextLayer {
      constructor(private readonly options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        await this.options.textContentSource.getReader().read();
      }
      cancel(): void {}
    }
    target.loadLibrary = () => Promise.resolve({ TextLayer: ReadingTextLayer });
    await target.renderer.renderTextLayer(1, { streamTextContent: () => rejectingSource }, {}, 1);
    expect(errors).to.equal(1);

    let cancelReason: unknown;
    const cancellableSource = {
      getReader: () => ({
        read: () => Promise.resolve({ done: false, value: { items: [] } }),
        cancel: (reason: unknown) => { cancelReason = reason; return Promise.resolve(); },
      }),
    };
    class CancellingTextLayer {
      constructor(private readonly options: { textContentSource: ReadableStream<unknown> }) {}
      async render(): Promise<void> {
        await this.options.textContentSource.getReader().cancel('consumer stop');
      }
      cancel(): void {}
    }
    target.loadLibrary = () => Promise.resolve({ TextLayer: CancellingTextLayer });
    await target.renderer.renderTextLayer(1, { streamTextContent: () => cancellableSource }, {}, 1);
    expect(cancelReason).to.equal('consumer stop');
  });

  it('fails closed when the owner realm has no ReadableStream constructor', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    let received: unknown = 'unset';
    class NullTextLayer {
      constructor(options: { textContentSource: unknown }) {
        received = options.textContentSource;
      }
      render(): Promise<void> { return Promise.resolve(); }
      cancel(): void {}
    }
    const target = mountTextLayer(el, container);
    target.loadLibrary = () => Promise.resolve({ TextLayer: NullTextLayer });
    const descriptor = Object.getOwnPropertyDescriptor(window, 'ReadableStream');
    Object.defineProperty(window, 'ReadableStream', {
      configurable: true,
      value: undefined,
    });
    try {
      await target.renderer.renderTextLayer(1, { streamTextContent: () => ({ items: [] }) }, {}, 1);
      expect(received).to.be.undefined;
    } finally {
      if (descriptor) Object.defineProperty(window, 'ReadableStream', descriptor);
      else delete (window as unknown as { ReadableStream?: unknown }).ReadableStream;
    }
  });
});

describe('adversarial PDF search and paint boundaries', () => {
  it('reuses and evicts raw page indexes at the bounded cache limit', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const target = el as unknown as {
      finder: { prepareTextRuntime(): Promise<void> };
      pageText: {
        rawIndex(page: number, raw: string): unknown;
        truncated: Set<number>;
      };
    };
    await target.finder.prepareTextRuntime();
    const first = target.pageText.rawIndex(1, 'same text');
    expect(target.pageText.rawIndex(1, 'same text')).to.equal(first);
    target.pageText.truncated.add(2);
    for (let page = 2; page <= 66; page++) target.pageText.rawIndex(page, `page ${page}`);
    expect(target.pageText.rawIndex(1, 'same text')).not.to.equal(first);
  });

  it('stops before a second page once the aggregate search budget is exhausted', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = { numPages: 2 };
    let textReads = 0;
    const emptyMatches = Object.assign([], {
      matchCountExact: true,
      scanComplete: true,
    });
    const target = el as unknown as {
      loadState: unknown;
      getPageText(page: number): Promise<string>;
      finder: { prepareTextRuntime(): Promise<void> };
      pageText: { rawIndex(page: number, raw: string): unknown };
    };
    await target.finder.prepareTextRuntime();
    target.loadState = { kind: 'ready', doc, pageCount: 2 };
    target.getPageText = () => { textReads++; return Promise.resolve('page'); };
    target.pageText.rawIndex = () => ({
      scope: { text: 'x'.repeat(TEXT_QUOTE_LIMITS.maxCorpusCodeUnits), truncated: false },
      sourceWorkCodeUnits: TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits,
      index: { search: () => emptyMatches },
    });

    expect(await el.search('absent')).to.equal(0);
    expect(textReads).to.equal(1);
  });

  it('detects the global match ceiling before retaining a later page result', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const doc = { numPages: 2 };
    const target = el as unknown as {
      loadState: unknown;
      getPageText(page: number): Promise<string>;
      pageText: { rawIndex(page: number, raw: string): unknown };
      finder: {
        prepareTextRuntime(): Promise<void>;
        searchController: { focusSearchMatch(index: number): Promise<void> };
      };
    };
    await target.finder.prepareTextRuntime();
    target.loadState = { kind: 'ready', doc, pageCount: 2 };
    target.getPageText = (page) => Promise.resolve(`page ${page}`);
    target.finder.searchController.focusSearchMatch = () => Promise.resolve();
    target.pageText.rawIndex = (page) => {
      const count = page === 1 ? 10_000 : 1;
      const matches = Object.assign(
        Array.from({ length: count }, (_, index) => ({ start: index * 2, end: index * 2 + 1 })),
        { matchCountExact: true, scanComplete: true },
      );
      return {
        scope: { text: 'page', truncated: false },
        sourceWorkCodeUnits: 4,
        index: { search: () => matches },
      };
    };

    expect(await el.search('page')).to.equal(10_000);
  });

  it('unwraps an empty search mark without recursively normalizing its parent', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    container.append('before');
    const mark = document.createElement('mark');
    mark.setAttribute('part', 'search-match');
    container.append(mark, 'after');
    const target = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      finder: { prepareTextRuntime(): Promise<void>; clearSearchPaint(container?: HTMLElement): void };
    };
    await target.finder.prepareTextRuntime();
    target.textLayerContainers.set(1, container);
    target.finder.clearSearchPaint(container);
    expect(container.textContent).to.equal('beforeafter');
    expect(container.querySelector('mark') === null).to.be.true;
  });

  it('marks a mounted text traversal as truncated at its hard ceiling', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const repeated = document.createComment('bounded');
    container.append(repeated);
    const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'createTreeWalker');
    let visits = 0;
    Object.defineProperty(document, 'createTreeWalker', {
      configurable: true,
      value: () => ({
        nextNode: () => visits++ <= TEXT_QUOTE_LIMITS.maxTraversalNodes ? repeated : null,
      }),
    });
    try {
      const target = el as unknown as {
        finder: { prepareTextRuntime(): Promise<void> };
        pageText: { mountedScope(container: HTMLElement): { truncated: boolean } };
      };
      await target.finder.prepareTextRuntime();
      const scope = target.pageText.mountedScope(container);
      expect(scope.truncated).to.be.true;
    } finally {
      if (originalDescriptor) Object.defineProperty(document, 'createTreeWalker', originalDescriptor);
      else delete (document as unknown as { createTreeWalker?: unknown }).createTreeWalker;
    }
  });

  it('returns no mounted pages or rectangles for an unsupported anchor kind', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const budget = {
      work: { remainingCodeUnits: 10 },
      remainingResolutionAttempts: 1,
      remainingItems: 1,
      remainingRects: 1,
    };
    const target = el as unknown as {
      finder: {
        prepareTextRuntime(): Promise<void>;
        searchController: {
          mountedPagesForHighlight(anchor: unknown, pages: readonly number[]): Iterable<number>;
          resolveHighlightRectsForPage(
            anchor: unknown, page: number, rect: DOMRect, budget: unknown,
          ): unknown[];
        };
      };
    };
    await target.finder.prepareTextRuntime();
    const anchor = { kind: 'fragment', id: 'unsupported' };
    expect([...target.finder.searchController.mountedPagesForHighlight(anchor, [1, 2])]).to.deep.equal([]);
    expect(target.finder.searchController.resolveHighlightRectsForPage(
      anchor, 1, new DOMRect(0, 0, 100, 100), budget,
    )).to.deep.equal([]);
  });

  it('fails closed when a multi-node paint exceeds work or DOM intersection is unavailable', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'a'.repeat(600_000);
    second.textContent = 'b'.repeat(600_000);
    container.append(first, second);
    const target = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchState: { matches: Array<{ page: number; start: number; length: number }>; activeIndex: number };
      finder: {
        prepareTextRuntime(): Promise<void>;
        searchController: {
          paintSearchMatches(page: number): void;
          clearSearchPaint(container?: HTMLElement): void;
        };
      };
      pageText: { mountedIndexes: Map<number, unknown> };
    };
    await target.finder.prepareTextRuntime();
    target.textLayerContainers.set(1, container);
    target.searchState.matches = [{ page: 1, start: 0, length: TEXT_QUOTE_LIMITS.maxCorpusCodeUnits }];
    target.searchState.activeIndex = 0;
    target.finder.searchController.paintSearchMatches(1);
    expect(container.querySelector('mark') === null).to.be.true;

    container.replaceChildren();
    const left = document.createElement('span');
    const right = document.createElement('span');
    left.textContent = 'left';
    right.textContent = 'right';
    container.append(left, right);
    target.pageText.mountedIndexes.clear();
    target.searchState.matches = [{ page: 1, start: 1, length: 7 }];
    target.finder.searchController.paintSearchMatches(1);
    expect(container.querySelectorAll('mark').length).to.equal(2);
    target.finder.searchController.clearSearchPaint(container);
    target.pageText.mountedIndexes.clear();
    target.searchState.matches = [{ page: 1, start: 0, length: 10 }];
    const original = Range.prototype.intersectsNode;
    Range.prototype.intersectsNode = () => { throw new Error('intersection denied'); };
    try {
      target.finder.searchController.paintSearchMatches(1);
      expect(container.querySelector('mark') === null).to.be.true;
    } finally {
      Range.prototype.intersectsNode = original;
    }
  });

  it('refuses a search paint once other pages consume every mark slot', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const container = document.createElement('div');
    container.textContent = 'needle';
    const saturated = document.createElement('div');
    for (let index = 0; index < 200; index++) {
      const mark = document.createElement('mark');
      mark.setAttribute('part', 'search-match');
      saturated.append(mark);
    }
    const target = el as unknown as {
      textLayerContainers: Map<number, HTMLElement>;
      searchState: { matches: Array<{ page: number; start: number; length: number }>; activeIndex: number };
      finder: {
        prepareTextRuntime(): Promise<void>;
        searchController: { paintSearchMatches(page: number): void };
      };
    };
    await target.finder.prepareTextRuntime();
    target.textLayerContainers.set(1, container);
    target.textLayerContainers.set(2, saturated);
    target.searchState.matches = [{ page: 1, start: 0, length: 6 }];
    target.searchState.activeIndex = 0;
    target.finder.searchController.paintSearchMatches(1);
    expect(container.querySelector('mark') === null).to.be.true;
  });

  it('unwraps search marks owned by a document without a browsing context', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const foreign = document.implementation.createHTMLDocument('bounded');
    const container = foreign.createElement('div');
    container.append('before');
    const mark = foreign.createElement('mark');
    mark.setAttribute('part', 'search-match');
    mark.textContent = 'middle';
    container.append(mark, 'after');
    const finder = (el as unknown as {
      finder: { prepareTextRuntime(): Promise<void>; clearSearchPaint(container?: HTMLElement): void };
    }).finder;
    await finder.prepareTextRuntime();
    finder.clearSearchPaint(container);
    expect(container.textContent).to.equal('beforemiddleafter');
  });

  it('repaints search after resolving an active page-less region and a quote over an old mark', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    const container = document.createElement('div');
    const target = el as unknown as {
      loadState: unknown;
      pageCanvases: Map<number, HTMLCanvasElement>;
      textLayerContainers: Map<number, HTMLElement>;
      finder: { prepareTextRuntime(): Promise<void>; resolveMountedPageHighlights(): void };
      pageText: { mountedIndexes: Map<number, unknown> };
    };
    await target.finder.prepareTextRuntime();
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };
    target.pageCanvases.set(1, canvas);
    target.textLayerContainers.set(1, container);

    el.highlights = [{ id: 'page', anchor: { kind: 'page', page: 1 } }];
    target.textLayerContainers.delete(1);
    target.finder.resolveMountedPageHighlights();
    target.textLayerContainers.set(1, container);
    target.pageCanvases.delete(1);
    target.finder.resolveMountedPageHighlights();
    target.pageCanvases.set(1, canvas);
    target.loadState = { kind: 'idle' };
    target.finder.resolveMountedPageHighlights();
    target.loadState = { kind: 'ready', doc: {}, pageCount: 1 };

    el.highlights = [{
      id: 'active-region',
      anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } },
    }];
    el.activeHighlightId = 'active-region';
    target.finder.resolveMountedPageHighlights();

    const mark = document.createElement('mark');
    mark.setAttribute('part', 'search-match');
    mark.textContent = 'needle';
    container.replaceChildren(mark);
    target.pageText.mountedIndexes.clear();
    el.highlights = [{
      id: 'quote',
      anchor: { kind: 'text-quote', quote: 'needle', page: 1 },
    }];
    el.activeHighlightId = 'quote';
    target.finder.resolveMountedPageHighlights();
    expect(container.textContent).to.equal('needle');

    target.pageText.mountedIndexes.clear();
    el.highlights = [{
      id: 'absent-quote',
      anchor: { kind: 'text-quote', quote: 'absent', page: 1 },
    }];
    target.finder.resolveMountedPageHighlights();
  });
});

describe('PDF loading-task ownership', () => {
  for (const action of ['failure', 'supersession', 'disconnect'] as const) {
    it(`destroys the loading task on ${action} before a document is available`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const restore = stubFetch();
      const pending = deferred<ReturnType<typeof fakeDocument>>();
      let started = false;
      let destroys = 0;
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        GlobalWorkerOptions: { workerSrc: '' },
        getDocument: () => {
          started = true;
          return { promise: pending.promise, destroy: async () => { destroys++; } };
        },
      });
      try {
        el.src = 'https://example.test/pending.pdf';
        await waitUntil(() => started);
        if (action === 'failure') pending.reject(new Error('Invalid PDF'));
        else if (action === 'supersession') el.src = '';
        else el.remove();
        await twoFrames();
        expect(destroys).to.equal(1);
        pending.reject(new Error('Canceled'));
        await twoFrames();
        expect(destroys).to.equal(1);
      } finally { restore(); }
    });
  }
});

describe('PDF document cleanup failures', () => {
  for (const failureMode of ['throw', 'reject'] as const) {
    for (const action of ['replace', 'disconnect'] as const) {
      it(`contains a loaded document destroy ${failureMode} during ${action}`, async () => {
        const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
        const restore = stubFetch();
        const failure = new Error('PDF document cleanup failed');
        let oldDestroys = 0, newDestroys = 0;
        const oldDocument = { ...fakeDocument(1), destroy: (): Promise<void> | void => {
          if (++oldDestroys !== 1) return;
          if (failureMode === 'throw') throw failure;
          return Promise.reject(failure);
        } };
        const nextDocument = { ...fakeDocument(2), destroy: (): void => { newDestroys++; } };
        installFakeLoader(el, oldDocument);
        const escaped: unknown[] = [];
        const onRejected = (event: PromiseRejectionEvent): void => {
          if (event.reason === failure) { escaped.push(event.reason); event.preventDefault(); }
        };
        const onError = (event: ErrorEvent): void => {
          if (event.error === failure) { escaped.push(event.error); event.preventDefault(); }
        };
        window.addEventListener('unhandledrejection', onRejected);
        window.addEventListener('error', onError);
        try {
          el.src = 'https://example.test/old-document.pdf';
          await waitFor(el, '[part="toolbar"]');
          expect(el.pageViewerSnapshot.pageCount).to.equal(1);
          if (action === 'replace') {
            installFakeLoader(el, nextDocument);
            el.src = 'https://example.test/new-document.pdf';
            await waitUntil(() => escaped.length > 0 || el.pageViewerSnapshot.pageCount === 2);
          } else el.remove();
          await twoFrames();
          expect(escaped.length, 'peer cleanup errors must not escape the viewer').to.equal(0);
          expect(oldDestroys).to.equal(1);
          expect(newDestroys).to.equal(0);
          expect(el.pageViewerSnapshot.status).to.equal(action === 'replace' ? 'ready' : 'idle');
          expect(el.pageViewerSnapshot.pageCount).to.equal(action === 'replace' ? 2 : 0);
        } finally {
          el.remove(); await twoFrames();
          window.removeEventListener('unhandledrejection', onRejected);
          window.removeEventListener('error', onError);
          restore();
        }
        expect(oldDestroys).to.equal(1);
        expect(newDestroys).to.equal(action === 'replace' ? 1 : 0);
      });
    }

    it(`contains a pending loading-task destroy ${failureMode} while replacing the document`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const restore = stubFetch();
      const pending = deferred<ReturnType<typeof fakeDocument>>();
      let started = false, destroys = 0;
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
        GlobalWorkerOptions: { workerSrc: '' },
        getDocument: () => {
          started = true;
          return { promise: pending.promise, destroy: (): Promise<void> => {
            destroys++;
            if (failureMode === 'throw') throw new Error('Pending PDF cleanup failed');
            return Promise.reject(new Error('Pending PDF cleanup failed'));
          } };
        },
      });
      try {
        el.src = 'https://example.test/pending-cleanup.pdf';
        await waitUntil(() => started);
        installFakeLoader(el, fakeDocument(2));
        const loaded = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/current-after-cleanup.pdf';
        await loaded;
        expect(el.pageViewerSnapshot.pageCount).to.equal(2);
        expect(destroys).to.equal(1);
        pending.reject(new Error('Canceled old PDF'));
        await twoFrames();
        expect(el.pageViewerSnapshot.status).to.equal('ready');
        expect(destroys).to.equal(1);
      } finally { pending.reject(new Error('Canceled old PDF')); restore(); }
    });
  }
});
