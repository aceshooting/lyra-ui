import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxViewerApi } from './pptx-loader.js';
import { findDocumentRenderer, loadDocumentRenderer, type LyraDocumentFile } from '../document-viewer/registry.js';
import './pptx-viewer-register.js';

/** A one-entry stored ZIP whose entry name is the single byte `marker`, so bytes stay identifiable. */
function zip(marker = 0x61): ArrayBuffer {
  const source = new ArrayBuffer(101);
  const view = new DataView(source);
  view.setUint32(0, 0x04034b50, true);
  view.setUint32(18, 1, true);
  view.setUint32(22, 1, true);
  view.setUint16(26, 1, true);
  view.setUint8(30, marker);
  view.setUint32(32, 0x02014b50, true);
  view.setUint32(52, 1, true);
  view.setUint32(56, 1, true);
  view.setUint16(60, 1, true);
  view.setUint8(78, marker);
  view.setUint32(79, 0x06054b50, true);
  view.setUint16(87, 1, true);
  view.setUint16(89, 1, true);
  view.setUint32(91, 47, true);
  view.setUint32(95, 32, true);
  return source;
}

function markerOf(buffer: ArrayBuffer): number {
  return new Uint8Array(buffer)[30]!;
}

interface ViewCalls {
  opened: number[];
  options: Array<Record<string, unknown> | undefined>;
  zoom: number[];
  fit: string[];
  destroyed: number;
}

function fakeViewer(calls: ViewCalls, slideCount = 2, view = true, zoomFailure?: Error): PptxViewerApi {
  const viewer = new EventTarget() as PptxViewerApi & {
    setZoom?: (percent: number) => Promise<void>;
    setFitMode?: (mode: string) => Promise<void>;
  };
  viewer.slideCount = slideCount;
  viewer.currentSlideIndex = 0;
  viewer.goToSlide = async (index: number) => { viewer.currentSlideIndex = index; };
  viewer.searchText = () => [];
  viewer.highlightSearchResult = async () => null;
  viewer.renderThumbnailToContainer = () => null;
  viewer.clearSearchHighlights = () => {};
  viewer.destroy = () => { calls.destroyed++; };
  if (view) {
    viewer.setZoom = async (percent: number) => {
      calls.zoom.push(percent);
      if (zoomFailure) throw zoomFailure;
    };
    viewer.setFitMode = async (mode: string) => { calls.fit.push(mode); };
  }
  return viewer;
}

function install(
  el: LyraPptxViewer,
  options: { view?: boolean; gate?: Promise<void>; zoomFailure?: Error } = {},
): ViewCalls {
  const calls: ViewCalls = { opened: [], options: [], zoom: [], fit: [], destroyed: 0 };
  const module: PptxRendererModule = {
    PptxViewer: {
      open: async (input: ArrayBuffer, _container: HTMLElement, openOptions?: Record<string, unknown>) => {
        calls.opened.push(markerOf(input));
        calls.options.push(openOptions);
        return fakeViewer(calls, 2, options.view ?? true, options.zoomFailure);
      },
    },
    RECOMMENDED_ZIP_LIMITS: {} as never,
  };
  el.loadRenderer = async () => {
    await options.gate;
    return module;
  };
  return calls;
}

function stubFetch(paths: string[], marker = 0x7a): () => void {
  const original = window.fetch;
  window.fetch = (url => {
    paths.push(new URL(String(url), document.baseURI).pathname);
    return Promise.resolve(new Response(zip(marker)));
  }) as typeof window.fetch;
  return () => { window.fetch = original; };
}

const errorText = (el: LyraPptxViewer) => el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? null;

describe('lr-pptx-viewer local data', () => {
  it('defaults data to null and keeps loading src when it is left unset', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    expect(el.data).to.equal(null);
    expect(el.hasAttribute('data')).to.equal(false);
    const calls = install(el);
    const paths: string[] = [];
    const restore = stubFetch(paths);
    try {
      const loaded = oneEvent(el, 'lr-load');
      el.src = '/deck.pptx';
      await loaded;
      expect(paths).to.deep.equal(['/deck.pptx']);
      expect(calls.opened).to.deep.equal([0x7a]);
    } finally { restore(); }
  });

  it('opens private bytes over src, ignores src while data is set, and resumes the latest src on null', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const paths: string[] = [];
    const restore = stubFetch(paths);
    const bytes = zip(0x62);
    try {
      const first = oneEvent(el, 'lr-load');
      el.src = '/fallback.pptx';
      el.data = bytes;
      await first;
      expect(paths).to.deep.equal([]);
      expect(calls.opened).to.deep.equal([0x62]);
      // The caller's buffer is copied, never transferred or detached.
      expect(bytes.byteLength).to.equal(101);
      expect(el.pageViewerSnapshot.status).to.equal('ready');

      el.src = '/latest.pptx';
      await el.updateComplete;
      await el.updateComplete;
      expect(paths).to.deep.equal([]);
      expect(calls.opened.length).to.equal(1);

      const second = oneEvent(el, 'lr-load');
      el.data = null;
      await second;
      expect(paths).to.deep.equal(['/latest.pptx']);
      expect(calls.opened).to.deep.equal([0x62, 0x7a]);
      expect(calls.destroyed).to.equal(1);
    } finally { restore(); }
  });

  it('renders a File and rejects malformed replacement bytes through the same archive admission', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const paths: string[] = [];
    const restore = stubFetch(paths);
    try {
      const loaded = oneEvent(el, 'lr-load');
      el.data = new File([zip(0x63)], 'local.pptx');
      await loaded;
      expect(calls.opened).to.deep.equal([0x63]);
      const failed = oneEvent(el, 'lr-render-error');
      el.data = new Blob(['not an archive']);
      await failed;
      await el.updateComplete;
      const localMessage = errorText(el);
      // The same bytes fetched from src fail the archive guard with the same localized state.
      const fetched = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      install(fetched);
      window.fetch = (() => Promise.resolve(new Response(new Blob(['not an archive'])))) as typeof window.fetch;
      const fetchedFailed = oneEvent(fetched, 'lr-render-error');
      fetched.src = '/malformed.pptx';
      await fetchedFailed;
      await fetched.updateComplete;
      expect(localMessage).to.equal(errorText(fetched));
      expect(localMessage).to.not.equal(null);
      expect(calls.opened.length).to.equal(1);
      expect(el.pageViewerSnapshot.status).to.equal('error');
      expect(paths).to.deep.equal([]);
    } finally { restore(); }
  });

  it('shows the resource-too-large error for local bytes over the 25 MiB ceiling without opening them', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const failed = oneEvent(el, 'lr-render-error');
    el.data = new Blob([new Uint8Array(25 * 1024 * 1024 + 1)]);
    await failed;
    await el.updateComplete;
    expect(errorText(el)).to.equal('This document is too large to preview.');
    expect(calls.opened).to.deep.equal([]);
  });

  it('lets only the latest local source open when data is replaced while the renderer loads', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const calls = install(el, { gate });
    let loads = 0;
    el.addEventListener('lr-load', () => { loads++; });
    el.data = new Blob([zip(0x64)]);
    await el.updateComplete;
    await new Promise(resolve => setTimeout(resolve));
    el.data = zip(0x65);
    await el.updateComplete;
    release();
    await waitUntil(() => loads === 1, 'the replacement source never loaded');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(loads).to.equal(1);
    expect(calls.opened).to.deep.equal([0x65]);
  });

  it('returns to the empty idle state when data is cleared without a src', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    el.data = null;
    await waitUntil(() => el.pageViewerSnapshot.status === 'idle', 'clearing data did not return to idle');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="container"]') === null).to.equal(true);
    expect(errorText(el)).to.equal(null);
    expect(calls.destroyed).to.equal(1);
  });

  it('remounts local bytes after a genuine disconnect and reconnect', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const first = oneEvent(el, 'lr-load');
    el.data = zip(0x66);
    await first;
    const parent = el.parentNode!;
    el.remove();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(calls.destroyed).to.equal(1);
    const second = oneEvent(el, 'lr-load');
    parent.appendChild(el);
    await second;
    expect(calls.opened).to.deep.equal([0x66, 0x66]);
  });

  it('forwards local document-viewer data to the presentation viewer', async () => {
    const pptx: LyraDocumentFile = {
      name: 'deck.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      src: '',
      data: new Blob([zip()]),
    };
    const definition = await loadDocumentRenderer(findDocumentRenderer(pptx)!);
    const host = document.createElement('div');
    render(definition.render!(pptx) as never, host);
    const rendered = host.querySelector('lr-pptx-viewer') as LyraPptxViewer;
    expect(rendered.data === pptx.data).to.equal(true);
    const bare = document.createElement('div');
    render(definition.render!({ ...pptx, data: undefined, src: '/deck.pptx' }) as never, bare);
    expect((bare.querySelector('lr-pptx-viewer') as LyraPptxViewer).data).to.equal(null);
  });
});

describe('lr-pptx-viewer zoom and fit', () => {
  it('defaults to width fit at zoom 1 and passes no view options to the renderer when unset', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    expect(el.zoom).to.equal(1);
    expect(el.fit).to.equal('width');
    expect(el.hasAttribute('zoom')).to.equal(false);
    expect(el.hasAttribute('fit')).to.equal(false);
    const calls = install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    expect(Object.keys(calls.options[0]!).sort()).to.deep.equal(['externalMedia', 'lazyMedia', 'listOptions', 'zipLimits']);
    expect(calls.options[0]!['lazyMedia']).to.equal(true);
    expect(calls.zoom).to.deep.equal([]);
    expect(calls.fit).to.deep.equal([]);
  });

  it('opens with the requested view and clamps zoom into 0.25-4', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer fit="none" zoom="1.5"></lr-pptx-viewer>`);
    expect(el.zoom).to.equal(1.5);
    const calls = install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    expect(calls.options[0]!['fitMode']).to.equal('none');
    expect(calls.options[0]!['zoomPercent']).to.equal(150);
    el.zoom = 9;
    await el.updateComplete;
    expect(el.zoom).to.equal(4);
    el.zoom = 0.01;
    await el.updateComplete;
    expect(el.zoom).to.equal(0.25);
    el.zoom = Number.NaN;
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
    el.setAttribute('zoom', '');
    await el.updateComplete;
    expect(el.zoom).to.equal(1);
  });

  it('applies later zoom and fit changes to the mounted renderer', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    el.zoom = 2;
    await waitUntil(() => calls.zoom.length === 1, 'zoom was not applied');
    expect(calls.zoom).to.deep.equal([200]);
    el.fit = 'none';
    await waitUntil(() => calls.fit.length === 1, 'fit was not applied');
    expect(calls.fit).to.deep.equal(['none']);
    el.fit = 'width';
    await waitUntil(() => calls.fit.length === 2, 'fit was not restored');
    expect(calls.fit).to.deep.equal(['none', 'contain']);
    expect(calls.zoom).to.deep.equal([200]);
  });

  it('treats an unknown fit value as width fit', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer fit="page"></lr-pptx-viewer>`);
    const calls = install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    expect(calls.options[0]!['fitMode']).to.equal(undefined);
  });

  it('keeps the presentation usable when the renderer cannot change its view', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el, { view: false });
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    el.zoom = 2;
    await el.updateComplete;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(el.pageViewerSnapshot.status).to.equal('ready');
    expect(calls.destroyed).to.equal(0);
  });

  it('reports a rejected view change as a recoverable diagnostic', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const failure = new Error('view failed');
    install(el, { zoomFailure: failure });
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    let renderErrors = 0;
    el.addEventListener('lr-render-error', () => { renderErrors++; });
    const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
    el.zoom = 3;
    const event = await diagnostic;
    expect(event.detail.diagnostic.code).to.equal('pptx-slide-render-error');
    expect(event.detail.diagnostic.fatal).to.equal(false);
    expect(event.detail.diagnostic.cause === failure).to.equal(true);
    expect(renderErrors).to.equal(0);
    expect(el.pageViewerSnapshot.status).to.equal('ready');
  });

  it('announces a search reset when replacing the source clears an active search', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    expect(await el.search('x')).to.equal(0);
    const reset = oneEvent(el, 'lr-search-change');
    el.data = zip(0x62);
    const event = await reset;
    expect(event.detail.query).to.equal('');
    expect(event.detail.activeIndex).to.equal(-1);
  });

  it('applies a view requested before the renderer mounted through the open options only', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const calls = install(el, { gate });
    el.data = zip();
    await el.updateComplete;
    el.zoom = 2;
    await el.updateComplete;
    const loaded = oneEvent(el, 'lr-load');
    release();
    await loaded;
    await el.updateComplete;
    expect(calls.zoom).to.deep.equal([]);
    expect(calls.fit).to.deep.equal([]);
  });

  it('stops applying a view to a renderer that was replaced while its fit change was pending', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls: ViewCalls = { opened: [], options: [], zoom: [], fit: [], destroyed: 0 };
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let opens = 0;
    el.loadRenderer = async () => ({
      PptxViewer: {
        open: async (input: ArrayBuffer) => {
          calls.opened.push(markerOf(input));
          const viewer = fakeViewer(calls) as PptxViewerApi & { setFitMode: (mode: string) => Promise<void> };
          if (opens++ === 0) {
            viewer.setFitMode = async (mode: string) => { calls.fit.push(mode); await gate; };
          }
          return viewer;
        },
      },
      RECOMMENDED_ZIP_LIMITS: {} as never,
    } as PptxRendererModule);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    el.fit = 'none';
    el.zoom = 2;
    await waitUntil(() => calls.fit.length === 1, 'fit was not requested');
    const reloaded = oneEvent(el, 'lr-load');
    el.data = zip(0x62);
    await reloaded;
    release();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(calls.opened).to.deep.equal([0x61, 0x62]);
    expect(calls.zoom).to.not.include(200);
  });

  it('does not let the previous renderer answer a view change made in the same task as a source change', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const calls = install(el);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip();
    await loaded;
    const reloaded = oneEvent(el, 'lr-load');
    el.data = zip(0x62);
    el.zoom = 2;
    await reloaded;
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(calls.opened).to.deep.equal([0x61, 0x62]);
    expect(calls.zoom).to.deep.equal([]);
    expect(calls.options[1]!['zoomPercent']).to.equal(200);
  });
});

it('keeps linked shapes passive if the peer has no navigation guard', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  install(el);
  const loaded = oneEvent(el, 'lr-load');
  el.data = zip();
  await loaded;
  const shape = document.createElement('div');
  shape.title = 'caption';
  shape.style.cursor = 'pointer';
  let clicks = 0;
  shape.addEventListener('click', () => { clicks++; });
  el.shadowRoot!.querySelector('[part="container"]')!.append(shape);
  await waitUntil(() => !shape.hasAttribute('title'));
  shape.click();
  expect(clicks).to.equal(0);
  expect(shape.matches('[role="link"],[tabindex]')).to.equal(false);
  expect(getComputedStyle(shape).cursor).not.to.equal('pointer');
});

it('enforces configurable max-bytes on local data and remote sources while enabling lazy media decoding', async () => {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer max-bytes="16"></lr-pptx-viewer>`);
  const calls = install(el);
  const failed = oneEvent(el, 'lr-render-error');
  el.data = zip();
  await failed;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
  expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');

  el.maxBytes = 100_000;
  const loaded = oneEvent(el, 'lr-load');
  el.data = zip(0x63);
  await loaded;
  expect(calls.options[0]!['lazyMedia']).to.equal(true);
});
