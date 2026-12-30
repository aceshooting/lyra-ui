import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import { adaptPptxViewer, type PptxRendererModule, type PptxTextSearchResult, type PptxViewerApi } from './pptx-loader.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function zip(): ArrayBuffer {
  const source = new ArrayBuffer(101);
  const view = new DataView(source);
  view.setUint32(0, 0x04034b50, true);
  view.setUint32(18, 1, true);
  view.setUint32(22, 1, true);
  view.setUint16(26, 1, true);
  view.setUint8(30, 0x61);
  view.setUint32(32, 0x02014b50, true);
  view.setUint32(52, 1, true);
  view.setUint32(56, 1, true);
  view.setUint16(60, 1, true);
  view.setUint8(78, 0x61);
  view.setUint32(79, 0x06054b50, true);
  view.setUint16(87, 1, true);
  view.setUint16(89, 1, true);
  view.setUint32(91, 47, true);
  view.setUint32(95, 32, true);
  return source;
}

function stubFetch(): () => void {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve({ ok: true, status: 200, statusText: 'OK',
    arrayBuffer: () => Promise.resolve(zip()) } as unknown as Response)) as typeof window.fetch;
  return () => { window.fetch = original; };
}

function fakeViewer(slideCount = 2, results: PptxTextSearchResult[] = []): PptxViewerApi {
  const viewer = new EventTarget() as PptxViewerApi;
  viewer.slideCount = slideCount;
  viewer.currentSlideIndex = 0;
  viewer.goToSlide = async (index: number) => {
    viewer.currentSlideIndex = index;
    viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
  };
  viewer.searchText = () => results;
  viewer.highlightSearchResult = async () => ({ dispose() {} });
  viewer.renderThumbnailToContainer = () => ({ ready: Promise.resolve(), dispose() {} });
  viewer.clearSearchHighlights = () => {};
  viewer.destroy = () => {};
  return viewer;
}

function moduleFor(open: (container: HTMLElement) => Promise<unknown>): PptxRendererModule {
  return { PptxViewer: { open: (_input: ArrayBuffer, container: HTMLElement) => open(container) },
    RECOMMENDED_ZIP_LIMITS: {} } as unknown as PptxRendererModule;
}

async function loaded(viewer: PptxViewerApi, attributes: { maxHeight?: string } = {}): Promise<LyraPptxViewer> {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer max-height=${attributes.maxHeight ?? ''}></lr-pptx-viewer>`);
  el.loadRenderer = async () => moduleFor(async () => viewer);
  const done = oneEvent(el, 'lr-load');
  el.src = '/deck.pptx';
  await done;
  await el.updateComplete;
  return el;
}

const match = (slideIndex: number): PptxTextSearchResult => ({ slideIndex, nodeId: 'n', text: 'needle', matchStart: 0, matchEnd: 6 });

let restore: () => void;
beforeEach(() => { restore = stubFetch(); });
afterEach(() => restore());

describe('lr-pptx-viewer loading remediation', () => {
  it('stays busy with its spinner until the renderer has opened the deck', async () => {
    let finish!: (value: unknown) => void;
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => moduleFor(() => new Promise(resolve => { finish = resolve; }));
    el.src = '/deck.pptx';
    await waitUntil(() => finish !== undefined);
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('aria-busy')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="spinner"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="container"]') !== null).to.equal(true);
    const done = oneEvent(el, 'lr-load');
    finish(fakeViewer());
    await done;
    await el.updateComplete;
    expect(base.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelector('[part="spinner"]') === null).to.equal(true);
  });

  it('does not let a stale open clear the busy opening state of a replacement deck', async () => {
    let finishSecondOpen!: (value: unknown) => void;
    let openCalls = 0;
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => moduleFor(() => {
      openCalls++;
      return new Promise(resolve => { finishSecondOpen = resolve; });
    });
    const original = el.updateComplete;
    let releaseFirstUpdate!: () => void;
    let intercept = true;
    Object.defineProperty(el, 'updateComplete', {
      configurable: true,
      get() {
        if (!intercept) return original;
        intercept = false;
        return new Promise<boolean>((resolve) => {
          releaseFirstUpdate = () => resolve(true);
        });
      },
    });
    el.src = '/first.pptx';
    await waitUntil(() => releaseFirstUpdate !== undefined);
    el.src = '/second.pptx';
    await waitUntil(() => openCalls === 1);
    releaseFirstUpdate();
    await Promise.resolve();
    await original;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="spinner"]') !== null).to.equal(true);
    const done = oneEvent(el, 'lr-load');
    finishSecondOpen(fakeViewer());
    await done;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('false');
  });

  it('reports a malformed renderer instance without throwing on its missing destroy()', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => moduleFor(async () => ({ slideCount: 1 }));
    const failed = oneEvent(el, 'lr-render-error');
    el.src = '/deck.pptx';
    expect(String((await failed).detail.error)).to.include('capabilities');
  });

  it('makes renderer-mounted overflowing slides a keyboard scroll region', async () => {
    const viewer = fakeViewer();
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer max-height="60px"></lr-pptx-viewer>`);
    el.loadRenderer = async () => moduleFor(async (container) => {
      const slide = document.createElement('div');
      slide.style.blockSize = '400px';
      container.append(slide);
      return viewer;
    });
    const done = oneEvent(el, 'lr-load');
    el.src = '/deck.pptx';
    await done;
    const container = () => el.shadowRoot!.querySelector<HTMLElement>('[part="container"]')!;
    await waitUntil(() => container().getAttribute('tabindex') === '0', 'overflowing slides were not made focusable');
    await focusByKeyboard(container());
    expect(getComputedStyle(container()).outlineStyle).to.not.equal('none');
  });
});

describe('lr-pptx-viewer navigation remediation', () => {
  it('resolves no text anchor against viewer chrome before a deck is mounted', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 50;
    const notice = el.shadowRoot!.querySelector('[part="notice"]')!.textContent!.trim();
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: notice.slice(0, 12) })).to.equal(false);
  });

  it('cancels a pending anchor when src is replaced', async () => {
    const el = await loaded(fakeViewer(2));
    el.loadRenderer = async () => moduleFor(async () => fakeViewer(6));
    const pending = el.scrollToAnchor({ kind: 'page', page: 5 });
    const next = oneEvent(el, 'lr-load');
    el.src = '/other.pptx';
    await next;
    expect(await pending).to.equal(false);
  });

  it('commits the slide a search navigated to even without a peer slidechange', async () => {
    const viewer = fakeViewer(3, [match(2)]);
    viewer.goToSlide = async (index: number) => { viewer.currentSlideIndex = index; };
    const el = await loaded(viewer);
    expect(await el.search('needle')).to.equal(1);
    await el.updateComplete;
    expect(el.page).to.equal(3);
  });

  it('resolves 0 when a search is superseded before or during active-match focus', async () => {
    let finishFocus!: () => void;
    const viewer = fakeViewer(3, [match(2)]);
    viewer.goToSlide = () => new Promise<void>((resolve) => { finishFocus = resolve; });
    const el = await loaded(viewer);
    const pending = el.search('needle');
    await waitUntil(() => finishFocus !== undefined);
    // Replace with a multi-match search so a live-array read would return 2 instead of 0.
    viewer.searchText = () => [match(0), match(1)];
    viewer.goToSlide = async () => {};
    expect(await el.search('newer')).to.equal(2);
    finishFocus();
    expect(await pending).to.equal(0);

    // A re-entrant clear inside searchText() supersedes the search before publishing.
    viewer.searchText = () => {
      el.clearSearch();
      return [match(0)];
    };
    expect(await el.search('reentrant')).to.equal(0);
  });

  for (const action of ['remove', 'reset src']) {
    for (const query of ['', 'needle']) {
      it(`stops a search for "${query}" when a highlight diagnostic causes ${action}`, async () => {
        const viewer = fakeViewer();
        const el = await loaded(viewer);
        let searches = 0;
        viewer.searchText = () => { searches++; return [match(0)]; };
        viewer.clearSearchHighlights = () => { throw new Error('clear failed'); };
        const changes: string[] = [];
        el.addEventListener('lr-search-change', event => changes.push(event.detail.query));
        el.addEventListener('lr-viewer-diagnostic', () => {
          if (action === 'remove') el.remove();
          else el.src = '';
        }, { once: true });
        const pending = el.search(query);
        // Later teardown may publish its own reset. The retired search must not publish one.
        expect(action === 'remove' ? !el.isConnected : el.src === '').to.equal(true);
        expect(changes).to.deep.equal([]);
        expect(await pending).to.equal(0);
        expect(searches).to.equal(0);
      });
    }
  }

  for (const action of ['empty query', 'clear', 'failed search']) {
    it(`keeps replacement matches when a diagnostic during ${action} starts a search`, async () => {
      const viewer = fakeViewer(2, [match(0), match(1)]);
      const el = await loaded(viewer);
      const counts: number[] = [];
      el.addEventListener('lr-search-change', event => counts.push(event.detail.matchCount));
      let replacement: Promise<number> | undefined;
      el.addEventListener('lr-viewer-diagnostic', () => { replacement = el.search('needle'); }, { once: true });
      if (action === 'failed search') {
        const search = viewer.searchText;
        viewer.searchText = () => {
          viewer.searchText = search;
          throw new Error('search failed');
        };
        expect(await el.search('old')).to.equal(0);
      } else {
        viewer.clearSearchHighlights = () => {
          viewer.clearSearchHighlights = () => {};
          throw new Error('clear failed');
        };
        if (action === 'clear') el.clearSearch();
        else expect(await el.search('')).to.equal(0);
      }
      expect(await replacement).to.equal(2);
      expect(counts).to.deep.equal([2]);
      expect(await el.searchNext()).to.equal(true);
      expect(viewer.currentSlideIndex).to.equal(1);
    });
  }

  it('reports a throwing highlight clear as a search error instead of rejecting', async () => {
    const viewer = fakeViewer(2, [match(0)]);
    const el = await loaded(viewer);
    viewer.clearSearchHighlights = () => { throw new Error('clear failed'); };
    const codes: string[] = [];
    el.addEventListener('lr-viewer-diagnostic', event => { codes.push(event.detail.diagnostic.code); });
    expect(await el.search('needle')).to.be.a('number');
    expect(() => el.clearSearch()).not.to.throw();
    expect(codes).to.include('pptx-search-error');
  });

  it('announces a page change only once the slide is committed', async () => {
    const viewer = fakeViewer(3);
    const el = await loaded(viewer);
    const pages: number[] = [];
    el.addEventListener('lr-page-change', event => { pages.push(event.detail.page); });
    el.page = 2;
    await waitUntil(() => viewer.currentSlideIndex === 1);
    await el.updateComplete;
    expect(pages).to.deep.equal([2]);
    viewer.goToSlide = () => Promise.reject(new Error('render failed'));
    const failed = oneEvent(el, 'lr-render-error');
    el.page = 3;
    await failed;
    expect(pages).to.deep.equal([2]);
  });

  it('resolves false when a failed thumbnail handle throws on dispose', async () => {
    const viewer = fakeViewer(2);
    viewer.renderThumbnailToContainer = () => ({ ready: Promise.reject(new Error('decode')), dispose() { throw new Error('dispose'); } });
    const el = await loaded(viewer);
    expect(await el.renderPageThumbnailToContainer(1, document.createElement('div'))).to.equal(false);
  });
});

describe('pptx loader highlight handles', () => {
  it('drops a highlight handle without dispose and makes dispose idempotent', async () => {
    const viewer = fakeViewer(1);
    let disposals = 0;
    viewer.highlightSearchResult = async () => ({} as never);
    const adapter = adaptPptxViewer(viewer)!;
    expect(await adapter.highlightSearchResult(match(0))).to.equal(null);
    viewer.highlightSearchResult = async () => ({ dispose() { disposals++; } });
    const handle = (await adapter.highlightSearchResult(match(0)))!;
    handle.dispose();
    handle.dispose();
    expect(disposals).to.equal(1);
  });
});

describe('lr-pptx-viewer layout remediation', () => {
  it('lets the host shrink and wraps a long deck name', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer name=${'x'.repeat(200)} style="inline-size: 320px"></lr-pptx-viewer>`);
    expect(getComputedStyle(el).minInlineSize).to.equal('0px');
    const name = el.shadowRoot!.querySelector<HTMLElement>('[part="name"]')!;
    expect(getComputedStyle(name).overflowWrap).to.equal('anywhere');
  });
});
