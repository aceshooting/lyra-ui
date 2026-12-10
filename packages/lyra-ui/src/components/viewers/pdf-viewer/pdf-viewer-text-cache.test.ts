import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import '../../lr-pdf-viewer.js';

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
