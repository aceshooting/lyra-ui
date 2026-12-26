import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type JSZipType from 'jszip';
import {
  deferred,
  describeViewerByteTransportOwnership,
} from '../../../../test/contracts/viewer-transport-ownership.js';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxViewerApi } from './pptx-loader.js';

const fixtureFetch = window.fetch;
let fixtureBytes: Promise<ArrayBuffer> | undefined;

async function bytes(fresh: boolean): Promise<ArrayBuffer> {
  const module = await import('jszip') as unknown as { default: typeof JSZipType };
  fixtureBytes ??= fixtureFetch(new URL('./fixtures/table-stale-frame.pptx', import.meta.url)).then(response => {
    if (!response.ok) throw new Error('Presentation fixture could not be read');
    return response.arrayBuffer();
  });
  const zip = await module.default.loadAsync(await fixtureBytes);
  // A stored package metadata part distinguishes old and current bytes without corrupting the ZIP.
  zip.file('docProps/transport.txt', fresh ? 'CURRENT_TRANSPORT' : 'RETIRED_TRANSPORT');
  return zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
}

function currentBytes(buffer: ArrayBuffer): boolean {
  return new TextDecoder().decode(buffer).includes('CURRENT_TRANSPORT');
}

function fakeViewer(slideCount: number, destroyed: () => void = () => undefined): PptxViewerApi {
  return Object.assign(new EventTarget(), {
    slideCount,
    currentSlideIndex: 0,
    async goToSlide(index: number) { this.currentSlideIndex = index; },
    searchText: () => [],
    highlightSearchResult: async () => null,
    renderThumbnailToContainer: () => null,
    clearSearchHighlights() {},
    destroy: destroyed,
  });
}

function installRenderer(
  element: LyraPptxViewer,
  open: PptxRendererModule['PptxViewer']['open'] = async buffer => fakeViewer(currentBytes(buffer) ? 2 : 1),
): void {
  element.loadRenderer = async () => ({
    PptxViewer: { open },
    RECOMMENDED_ZIP_LIMITS: {
      maxEntries: 4000,
      maxEntryUncompressedBytes: 32 * 1024 * 1024,
      maxTotalUncompressedBytes: 256 * 1024 * 1024,
      maxMediaBytes: 192 * 1024 * 1024,
      maxConcurrency: 1,
    },
  });
}

async function loaded(element: LyraPptxViewer): Promise<void> {
  await waitUntil(
    () => element.pageViewerSnapshot.status === 'ready' && element.pageViewerSnapshot.pageCount === 2,
    'the current presentation reaches readiness',
  );
}

function assertCurrent(element: LyraPptxViewer): void {
  expect(element.pageViewerSnapshot.status).to.equal('ready');
  expect(element.pageViewerSnapshot.pageCount).to.equal(2);
}

describeViewerByteTransportOwnership<LyraPptxViewer>({
  tag: 'lr-pptx-viewer',
  includeQueuedBeforeReplace: true,
  async mount() {
    const element = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer
      .strings=${{ documentPreviewFailedToLoad: 'Document transport unavailable' }}></lr-pptx-viewer>`);
    installRenderer(element);
    const errors: unknown[] = [];
    element.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });
    return { element, errors };
  },
  bytes,
  loaded,
  assertCurrent,
  leadingTests() {
    it('releases the unread response when the renderer fails to load', async () => {
      let cancelled = false;
      window.fetch = async () => new Response(new ReadableStream<Uint8Array>({
        cancel() { cancelled = true; },
      }));
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      const failure = new Error('Could not load the renderer');
      el.loadRenderer = () => Promise.reject(failure);
      const reported = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/deck.pptx';
      expect((await reported).detail.error === failure).to.equal(true);
      await waitUntil(() => cancelled, 'the renderer failure left a response stream open');
    });
  },
  extraTests(mount) {
    it('never navigates or previews the previous presentation after a same-task src change', async () => {
      const fresh = await bytes(true);
      window.fetch = async () => new Response(fresh.slice(0));
      const { element } = await mount();
      const opened: PptxViewerApi[] = [];
      installRenderer(element, async () => {
        const viewer = fakeViewer(2);
        opened.push(viewer);
        return viewer;
      });
      element.src = 'https://example.test/first';
      await loaded(element);
      const previous = opened[0]!;
      element.src = 'https://example.test/second';
      await element.goToSlide(1);
      expect(previous.currentSlideIndex).to.equal(0);
      expect(await element.renderPageThumbnailToContainer(1, document.createElement('div'))).to.equal(false);
      await waitUntil(() => opened.length === 2 && element.pageViewerSnapshot.status === 'ready', 'second source loads');
      await element.goToSlide(1);
      expect(opened[1]!.currentSlideIndex).to.equal(1);
    });

    it('preserves a pending renderer open across a same-task move and destroys the acquired viewer once on real retirement', async () => {
      const pending = deferred<PptxViewerApi>();
      const fresh = await bytes(true);
      let fetches = 0;
      let opens = 0;
      let destroys = 0;
      const viewer = fakeViewer(2, () => { destroys++; });
      window.fetch = async () => { fetches++; return new Response(fresh.slice(0)); };
      const { element, errors } = await mount();
      const loads: number[] = [];
      element.addEventListener('lr-load', event => { loads.push(event.detail.slideCount); });
      installRenderer(element, () => { opens++; return pending.promise; });
      try {
        element.src = 'https://example.test/opening.pptx';
        await waitUntil(() => opens === 1, 'the renderer owns the pending open operation');
        const parent = element.parentNode!;
        element.remove();
        parent.appendChild(element);
        await twoFrames();
        expect(fetches).to.equal(1);
        expect(opens).to.equal(1);
        expect(destroys).to.equal(0);
        pending.resolve(viewer);
        await loaded(element);
        expect(fetches).to.equal(1);
        expect(opens).to.equal(1);
        expect(destroys).to.equal(0);
        expect(loads).to.deep.equal([2]);
        expect(errors).to.deep.equal([]);
        element.remove();
        await twoFrames();
        expect(destroys).to.equal(1);
        element.remove();
        await twoFrames();
        expect(destroys).to.equal(1);
      } finally {
        element.remove();
        pending.resolve(viewer);
        await twoFrames();
      }
    });
  },
});
