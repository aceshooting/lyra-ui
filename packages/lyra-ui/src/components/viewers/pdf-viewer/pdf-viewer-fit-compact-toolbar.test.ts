import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import '../../lr-virtual-list.js';
import '../../lr-page-rail.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { announcementTexts } from '../../../../test/graph-test-support.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { stubFetch, fakePage, fakeDocument, installFakeLoader, waitFor, listShadowRoot, deferred } from '../../../../test/pdf-viewer-fixtures.js';

// These fixtures test locale-sensitive search, not missing translations. Supply their UI
// messages explicitly so strict-console checks do not interrupt an asynchronous render.
for (const locale of ['el', 'lt', 'zz', 'fr']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

describe('lr-pdf-viewer remediation', () => {
  function docWithRender(pages: number, render: (page: number) => unknown, counters?: { streams: number[] }) {
    return {
      numPages: pages,
      getPage: (pageNumber: number) => {
        const base = fakePage(pageNumber);
        return Promise.resolve({
          ...base,
          render: () => render(pageNumber),
          streamTextContent: () => {
            counters?.streams.push(pageNumber);
            return base.streamTextContent();
          },
        });
      },
    };
  }

  it('reuses extracted page text across repeated searches of a long document', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const counters = { streams: [] as number[] };
    installFakeLoader(el, docWithRender(80, () => ({ promise: Promise.resolve(), cancel: () => {} }), counters) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/long.pdf';
      await waitFor(el, '[part="toolbar"]');
      await el.search('revenue');
      const searchedOnce = counters.streams.filter((page) => page > 1).length;
      expect(searchedOnce).to.be.greaterThan(64);
      await el.search('costs');
      expect(counters.streams.filter((page) => page > 1).length).to.equal(searchedOnce);
      expect(el.pageViewerSnapshot.pageCount).to.equal(80);
    } finally {
      restore();
    }
  });

  for (const name of ['RenderingCancelledException', 'AbortException', 'AbortError']) {
    it(`resolves false for a superseded thumbnail render that rejects with ${name}`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const canvas = document.createElement('canvas');
      let renders = 0;
      let cancellations = 0;
      const doc = {
        numPages: 2,
        getPage: (pageNumber: number) => Promise.resolve({
          ...fakePage(pageNumber),
          render: (options?: { canvasContext: CanvasRenderingContext2D }) => {
            if (options?.canvasContext.canvas !== canvas || ++renders > 1) {
              return { promise: Promise.resolve(), cancel: () => {} };
            }
            let reject!: (reason: unknown) => void;
            const promise = new Promise<void>((_resolve, rej) => { reject = rej; });
            return { promise, cancel: () => { cancellations++; reject({ name, message: 'cancelled' }); } };
          },
        }),
      };
      installFakeLoader(el, doc);
      const restore = stubFetch();
      try {
        el.src = 'https://example.test/thumb.pdf';
        await waitFor(el, '[part="toolbar"]');
        const first = el.renderPageThumbnail(2, canvas, { width: 96 });
        await waitUntil(() => renders === 1, 'the first thumbnail task never started');
        const second = el.renderPageThumbnail(2, canvas, { width: 96 });
        expect(await first).to.equal(false);
        expect(await second).to.equal(true);
        expect(cancellations).to.equal(1);
      } finally {
        restore();
      }
    });
  }

  it('does not draw a superseded thumbnail whose page arrives after its replacement', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const canvas = document.createElement('canvas');
    const pending = deferred<ReturnType<typeof fakePage>>();
    let holdPage = false;
    let lookupStarted = false;
    let retiredDraws = 0;
    const restore = stubFetch();
    try {
      installFakeLoader(el, {
        numPages: 2,
        getPage(page) {
          if (holdPage && page === 2) {
            lookupStarted = true;
            return pending.promise;
          }
          return Promise.resolve(fakePage(page));
        },
      });
      el.src = 'https://example.test/thumbnails.pdf';
      await waitFor(el, '[part="toolbar"]');
      holdPage = true;
      const retired = el.renderPageThumbnail(2, canvas, { width: 64 });
      expect(lookupStarted).to.equal(true);
      holdPage = false;
      expect(await el.renderPageThumbnail(1, canvas, { width: 120 })).to.equal(true);

      pending.resolve({
        ...fakePage(2),
        render: () => {
          retiredDraws++;
          return { promise: Promise.resolve(), cancel() {} };
        },
      });
      expect(await retired).to.equal(false);
      expect(retiredDraws).to.equal(0);
      expect(canvas.style.width).to.equal('120px');
    } finally {
      restore();
    }
  });

  it('renders thumbnails at CSS scale in a document without a browsing context', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/detached-thumbnail.pdf';
      await waitFor(el, '[part="toolbar"]');
      const canvas = document.implementation.createHTMLDocument().createElement('canvas');
      expect(canvas.ownerDocument.defaultView).to.equal(null);
      expect(await el.renderPageThumbnail(1, canvas, { width: 120 })).to.equal(true);
      expect([canvas.width, canvas.height]).to.deep.equal([120, 180]);
      expect([canvas.style.width, canvas.style.height]).to.deep.equal(['120px', '180px']);
    } finally {
      restore();
    }
  });

  it('returns false for a thumbnail whose caller-owned canvas cannot supply a 2D context', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const unavailable = document.createElement('canvas');
    unavailable.getContext = () => null;
    const working = document.createElement('canvas');
    installFakeLoader(el, fakeDocument(1));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/thumbnail.pdf';
      await waitFor(el, '[part="toolbar"]');
      expect(await el.renderPageThumbnail(1, unavailable)).to.equal(false);
      expect(await el.renderPageThumbnail(1, working)).to.equal(true);
      expect(el.pageViewerSnapshot.status).to.equal('ready');
    } finally {
      restore();
    }
  });

  it('shows a page fallback when a 2D context is unavailable and clears it after recovery', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const pending = deferred<ReturnType<typeof fakePage>>();
    const doc = { numPages: 1, getPage: () => pending.promise };
    installFakeLoader(el, doc);
    const restore = stubFetch();
    try {
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/page-context.pdf';
      await waitFor(el, '[part="toolbar"]');
      const canvas = () => listShadowRoot(el).querySelector('canvas');
      await waitUntil(() => canvas() !== null, 'the page canvas is mounted');
      const pageCanvas = canvas()!;
      const getContext = pageCanvas.getContext;
      pageCanvas.getContext = () => null;
      pending.resolve(fakePage(1));
      expect((await failure).detail.error.message).to.equal('Canvas 2D context is unavailable.');
      const fallback = () => listShadowRoot(el).querySelector<HTMLElement>('[part~="page-error"]');
      expect(fallback()?.hidden).to.equal(false);
      expect(fallback()?.textContent).to.equal('Page 1 failed to load.');

      pageCanvas.getContext = getContext;
      el.zoomIn();
      await waitUntil(() => fallback()?.hidden === true, 'zoom rerenders the page successfully');
      expect(el.pageViewerSnapshot.status).to.equal('ready');
    } finally {
      restore();
    }
  });

  it('reports a current page render that fails with an AbortError instead of staying blank', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, docWithRender(1, () => ({
      promise: Promise.reject(new DOMException('peer aborted', 'AbortError')),
      cancel: () => {},
    })) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/abort.pdf';
      await failed;
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]') !== null);
    } finally {
      restore();
    }
  });

  it('re-localizes a visible page error when the strings change', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, docWithRender(1, () => ({ promise: Promise.reject(new Error('bad page')), cancel: () => {} })) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/failing.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]') !== null);
      el.strings = { pdfViewerPageFailed: 'Seite {page} fehlgeschlagen' };
      await el.updateComplete;
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]')?.textContent === 'Seite 1 fehlgeschlagen');
    } finally {
      restore();
    }
  });

  it('releases failed page fallbacks when their pages leave the virtual list', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="120px"></lr-pdf-viewer>`);
    const restore = stubFetch();
    const registry = (el as unknown as { renderer: { fallbacks: { readonly size: number } } }).renderer.fallbacks;
    const doc = fakeDocument(40);
    const getPage = doc.getPage;
    doc.getPage = async page => {
      const current = await getPage(page);
      if (page !== 1) return current;
      return {
        ...current,
        render: () => ({ promise: Promise.reject<void>(new Error('bad page')), cancel() {} }),
      };
    };
    installFakeLoader(el, doc);
    try {
      el.src = 'https://example.test/virtualized-error.pdf';
      await waitFor(el, '[part="toolbar"]');
      const visibleFallback = () => listShadowRoot(el).querySelector('[part~="page-error-visible"]');
      await waitUntil(() => visibleFallback()?.textContent === 'Page 1 failed to load.');
      expect(registry.size).to.equal(1);

      const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
      list.overscan = 0;
      await twoFrames();
      const scroller = list.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
      scroller.scrollTop = scroller.scrollHeight;
      await waitUntil(() => visibleFallback() === null, 'the failed page leaves the virtual list');
      expect(registry.size).to.equal(0);

      scroller.scrollTop = 0;
      await waitUntil(() => visibleFallback()?.textContent === 'Page 1 failed to load.');
      el.strings = { pdfViewerPageFailed: 'Seite {page} fehlgeschlagen' };
      await el.updateComplete;
      expect(visibleFallback()?.textContent).to.equal('Seite 1 fehlgeschlagen');
    } finally {
      restore();
    }
  });

  it('centres the page error over the page under RTL', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer dir="rtl"></lr-pdf-viewer>`);
    installFakeLoader(el, docWithRender(1, () => ({ promise: Promise.reject(new Error('bad page')), cancel: () => {} })) as ReturnType<typeof fakeDocument>);
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/failing-rtl.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelector('[part~="page-error-visible"]') !== null);
      const error = listShadowRoot(el).querySelector('[part~="page-error-visible"]')!.getBoundingClientRect();
      const canvas = listShadowRoot(el).querySelector('[part="page-canvas"]')!.getBoundingClientRect();
      expect(Math.abs(error.left + error.width / 2 - (canvas.left + canvas.width / 2))).to.be.at.most(1.5);
    } finally {
      restore();
    }
  });

  it('gives each page highlight layer its own accessible name', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/names.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => listShadowRoot(el).querySelectorAll('lr-highlight-layer').length > 1);
      const names = [...listShadowRoot(el).querySelectorAll('lr-highlight-layer')].map((layer) => layer.getAttribute('aria-label'));
      expect(new Set(names).size).to.equal(names.length);
      expect(names[0]).to.equal('Page 1 highlights');
    } finally {
      restore();
    }
  });

  it('names the region with the default for a whitespace-only name', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer name="   "></lr-pdf-viewer>`);
    const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(label?.trim().length).to.be.greaterThan(0);
  });

  it('draws toolbar buttons in the host font and keeps a disabled one flat on hover', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="--lr-font: Georgia, serif"></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(2));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/toolbar.pdf';
      await waitFor(el, '[part="toolbar"]');
      const previous = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!;
      expect(previous.disabled).to.equal(true);
      expect(getComputedStyle(previous).fontFamily).to.equal(getComputedStyle(el).fontFamily);
      const resting = getComputedStyle(previous).backgroundColor;
      await hoverUntilMatched(previous, 'the disabled button never matched :hover');
      expect(getComputedStyle(previous).backgroundColor).to.equal(resting);
      await resetMouse();
    } finally {
      restore();
    }
  });

  it('announces a navigation page change through the polite sink', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = 'https://example.test/announce.pdf';
      await waitFor(el, '[part="toolbar"]');
      const sink = () => announcementTexts(document, 'polite');
      el.nextPage();
      await el.updateComplete;
      await waitUntil(() => sink().some((text) => text.includes('Page 2 of 3')), 'page change never announced');
    } finally {
      restore();
    }
  });
});

describe("fill", () => {
  it("defaults to false and reflects", async () => {
    const el = (await fixture(html`<lr-pdf-viewer></lr-pdf-viewer>`)) as LyraPdfViewer;
    expect(el.fill).to.equal(false);
    el.fill = true;
    await el.updateComplete;
    expect(el.hasAttribute("fill")).to.equal(true);
  });

  it("takes a definite parent's block size and makes the page list the single scroller", async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="block-size: 500px; display: flex; flex-direction: column"><div style="flex: 1 1 auto; min-block-size: 0; overflow: auto"><lr-pdf-viewer fill></lr-pdf-viewer></div></div>`
    );
    const body = wrapper.firstElementChild as HTMLElement;
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(12));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="pages"]');
      await twoFrames();
      const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
      const list = el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
      const scroller = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(Math.round(el.getBoundingClientRect().height)).to.equal(500);
      // The toolbar keeps its row and the page list takes the rest, down to the host's block end.
      expect(Math.round(list.getBoundingClientRect().top)).to.equal(Math.round(toolbar.getBoundingClientRect().bottom));
      // Within the base's own border.
      expect(list.getBoundingClientRect().bottom).to.be.closeTo(el.getBoundingClientRect().bottom, 2);
      expect(scroller.getBoundingClientRect().height).to.be.greaterThan(400);
      expect(body.scrollHeight).to.be.at.most(body.clientHeight);
      expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
    } finally {
      restore();
    }
  });

  it("keeps the fixed --lr-pdf-viewer-height page list while fill is unset", async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div style="block-size: 900px"><lr-pdf-viewer style="--lr-pdf-viewer-height: 120px"></lr-pdf-viewer></div>`
    );
    const el = wrapper.querySelector("lr-pdf-viewer") as LyraPdfViewer;
    installFakeLoader(el, fakeDocument(3));
    const restore = stubFetch();
    try {
      el.src = "https://example.test/report.pdf";
      await waitFor(el, '[part="pages"]');
      const list = el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
      const scroller = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(scroller.getBoundingClientRect().height).to.equal(120);
      expect(el.getBoundingClientRect().height).to.be.below(900);
    } finally {
      restore();
    }
  });
});

describe('fit and compact toolbar', () => {
  it('tracks the scroll viewport, respects the zoom bounds, and releases fit for manual zoom', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const restore = stubFetch();
    try {
      const events: number[] = [];
      el.addEventListener('lr-zoom-change', event => events.push(event.detail.zoom));
      installFakeLoader(el, fakeDocument(1));
      el.style.width = '400px';
      el.src = '/sample.pdf';
      await waitFor(el, '[part="toolbar"]');
      await waitUntil(() => !!listShadowRoot(el).querySelector<HTMLCanvasElement>('canvas')?.style.width);
      expect(el.fit).to.equal('none');
      expect(el.zoom).to.equal(1);
      el.fit = 'width';
      const viewport = listShadowRoot(el).querySelector<HTMLElement>('[part="base"]')!;
      const canvas = listShadowRoot(el).querySelector<HTMLCanvasElement>('canvas')!;
      await waitUntil(() => canvas.style.width === viewport.clientWidth + 'px');
      expect(events.at(-1)).to.equal(el.zoom);
      el.style.width = '300px';
      await waitUntil(() => canvas.style.width === viewport.clientWidth + 'px' && el.zoom < 2);
      el.maxHeight = '180px';
      el.fit = 'page';
      await waitUntil(() => el.zoom < 0.7);
      const padding = getComputedStyle(canvas.parentElement!);
      expect(parseFloat(canvas.style.height)).to.be.closeTo(viewport.clientHeight - parseFloat(padding.paddingBlockStart) - parseFloat(padding.paddingBlockEnd), 1);
      el.fit = 'width';
      el.style.width = '15px';
      await waitUntil(() => el.zoom === 0.25);
      el.style.display = 'none';
      await twoFrames();
      expect(el.zoom).to.equal(0.25);
      el.style.display = '';
      el.style.width = '1200px';
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      await waitUntil(() => el.zoom === 4);
      el.zoomOut();
      await el.updateComplete;
      expect(el.fit).to.equal('none');
      el.style.width = '300px';
      await twoFrames();
      expect(el.zoom).to.equal(3.75);
      el.fit = 'width';
      await waitUntil(() => el.zoom < 2);
      el.zoom = 2.25;
      await el.updateComplete;
      expect(el.fit).to.equal('none');
    } finally {
      restore();
    }
  });

  it('keeps localized compact controls in one row at 320px', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer toolbar="compact" dir="rtl"></lr-pdf-viewer>`);
    const restore = stubFetch();
    try {
      el.style.width = '320px';
      el.strings = { pdfViewerNextPage: 'Page suivante' };
      installFakeLoader(el, fakeDocument(2));
      el.src = '/sample.pdf';
      await waitFor(el, '[part="toolbar"]');
      const buttons = [...el.shadowRoot!.querySelectorAll('button')];
      expect(buttons.map(button => button.getAttribute('aria-label'))).to.include('Page suivante');
      for (const button of buttons) {
        expect(button.hasAttribute('title')).to.equal(false);
        expect(button.getAttribute('aria-label')).to.be.a('string').and.not.equal('');
        expect(button.querySelector('[aria-hidden="true"] svg') !== null).to.equal(true);
        expect(button.offsetTop).to.equal(buttons[0]!.offsetTop);
      }
      expect(buttons.find(button => button.dataset['action'] === 'zoom-in')?.getAttribute('aria-label')).to.equal('Zoom in');
    } finally {
      restore();
    }
  });
});
