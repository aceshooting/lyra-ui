import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxTextSearchResult, PptxViewerApi } from './pptx-loader.js';
import { findDocumentRenderer, loadDocumentRenderer, type LyraDocumentFile } from '../document-viewer/registry.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

/** A one-entry stored ZIP whose entry name is the single byte `marker`. */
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

interface Fake {
  viewer: PptxViewerApi & { setZoom?: (percent: number) => Promise<void>; setFitMode?: (mode: string) => Promise<void> };
  calls: { search: number; goTo: number[]; zoom: number[]; fit: string[] };
}

function fakeViewer(results: PptxTextSearchResult[] = []): Fake {
  const calls = { search: 0, goTo: [] as number[], zoom: [] as number[], fit: [] as string[] };
  const viewer = new EventTarget() as Fake['viewer'];
  viewer.slideCount = 3;
  viewer.currentSlideIndex = 0;
  viewer.goToSlide = async (index: number) => {
    calls.goTo.push(index);
    viewer.currentSlideIndex = index;
    viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
  };
  viewer.searchText = () => {
    calls.search++;
    return results;
  };
  viewer.highlightSearchResult = async () => null;
  viewer.renderThumbnailToContainer = () => null;
  viewer.clearSearchHighlights = () => {};
  viewer.destroy = () => {};
  viewer.setZoom = async (percent: number) => { calls.zoom.push(percent); };
  viewer.setFitMode = async (mode: string) => { calls.fit.push(mode); };
  return { viewer, calls };
}

function install(el: LyraPptxViewer, fakes: Fake[]): void {
  let next = 0;
  const module: PptxRendererModule = {
    PptxViewer: { open: async () => fakes[Math.min(next++, fakes.length - 1)]!.viewer },
    RECOMMENDED_ZIP_LIMITS: {} as never,
  };
  el.loadRenderer = async () => module;
}

async function open(el: LyraPptxViewer, ...fakes: Fake[]): Promise<void> {
  install(el, fakes);
  const loaded = oneEvent(el, 'lr-load');
  el.data = zip();
  await loaded;
  await el.updateComplete;
}

const match: PptxTextSearchResult = { slideIndex: 1, nodeId: 'n1', matchStart: 0, matchEnd: 3, text: 'Ada' };

describe('lr-pptx-viewer hardening', () => {
  it('forwards local data through the eagerly registered document renderer', async () => {
    const data = new Blob([zip(0x62)]);
    const file: LyraDocumentFile = {
      name: 'deck.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      src: '',
      data,
    };
    const definition = await loadDocumentRenderer(findDocumentRenderer(file)!);
    const host = document.createElement('div');
    render(definition.render!(file) as never, host);
    expect((host.querySelector('lr-pptx-viewer') as LyraPptxViewer).data === data).to.equal(true);
  });

  it('answers search, stepping and anchors only for the current deck', async () => {
    const first = fakeViewer([match]);
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await open(el, first, fakeViewer());
    expect(await el.search('Ada')).to.equal(1);
    const searches = first.calls.search;
    const goTo = first.calls.goTo.length;
    el.data = zip(0x63);
    expect(await el.search('Ada')).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);
    const apply = (el as unknown as { applyAnchor(anchor: unknown): Promise<boolean> }).applyAnchor.bind(el);
    expect(await apply({ kind: 'page', page: 2 })).to.equal(false);
    expect([first.calls.search, first.calls.goTo.length]).to.deep.equal([searches, goTo]);
  });

  it('stays silent for search calls on a detached viewer', async () => {
    const fake = fakeViewer([match]);
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await open(el, fake);
    expect(await el.search('Ada')).to.equal(1);
    const events: string[] = [];
    el.addEventListener('lr-search-change', () => events.push('change'));
    const searches = fake.calls.search;
    el.remove();
    // Both calls report synchronously up to their first await; nothing may be emitted by them.
    const results = Promise.all([el.search('Ada'), el.searchNext()]);
    expect(events).to.deep.equal([]);
    expect(await results).to.deep.equal([0, false]);
    expect(fake.calls.search).to.equal(searches);
  });

  it('retries a rejected zoom and never sends an unclamped zoom to the renderer', async () => {
    const fake = fakeViewer();
    let failures = 1;
    fake.viewer.setZoom = async (percent: number) => {
      fake.calls.zoom.push(percent);
      if (failures-- > 0) throw new Error('transient');
    };
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.addEventListener('lr-load', () => { el.zoom = 100; }, { once: true });
    await open(el, fake);
    await waitUntil(() => fake.calls.zoom.length >= 1, 'first zoom sent');
    expect(fake.calls.zoom.every((percent) => Number.isFinite(percent) && percent <= 400)).to.equal(true);
    await waitUntil(() => fake.calls.zoom.length >= 2 || el.zoom === 4, 'zoom clamped');
    el.fit = 'none';
    await waitUntil(() => fake.calls.fit.includes('none'), 'fit applied');
    await waitUntil(() => fake.calls.zoom.filter((percent) => percent === 400).length >= 2, 'rejected zoom retried');
    expect(fake.calls.zoom.every((percent) => Number.isFinite(percent) && percent <= 400)).to.equal(true);
  });

  it('keeps a newer thumbnail when an older render on the same container fails late', async () => {
    const fake = fakeViewer();
    let rejectFirst!: (error: unknown) => void;
    let renders = 0;
    fake.viewer.renderThumbnailToContainer = (_index, container) => {
      const call = renders++;
      const preview = document.createElement('div');
      preview.dataset['call'] = String(call);
      container.append(preview);
      return {
        ready: call === 0 ? new Promise<void>((_resolve, reject) => { rejectFirst = reject; }) : Promise.resolve(),
        dispose: () => preview.remove(),
      };
    };
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await open(el, fake);
    const container = document.createElement('div');
    document.body.append(container);
    try {
      const older = el.renderPageThumbnailToContainer(1, container);
      const newer = await el.renderPageThumbnailToContainer(2, container);
      expect(newer).to.not.equal(false);
      rejectFirst(new Error('late failure'));
      expect(await older).to.equal(false);
      expect([...container.children].map((child) => (child as HTMLElement).dataset['call'])).to.deep.equal(['1']);
    } finally {
      container.remove();
    }
  });

  it('goes back to the content before both when overlapping thumbnail renders fail', async () => {
    for (const lateContent of [false, true]) {
      const fake = fakeViewer();
      const settle: ((error: unknown) => void)[] = [];
      fake.viewer.renderThumbnailToContainer = (_index, container) => {
        const preview = document.createElement('div');
        container.append(preview);
        return { ready: new Promise<void>((_resolve, reject) => { settle.push(reject); }), dispose: () => preview.remove() };
      };
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      await open(el, fake);
      const container = await fixture<HTMLElement>(html`<div><span id="placeholder"></span></div>`);
      const results = [el.renderPageThumbnailToContainer(1, container)];
      // The application can change its own content between the calls.
      if (lateContent) container.append(Object.assign(document.createElement('span'), { id: 'late' }));
      results.push(el.renderPageThumbnailToContainer(2, container));
      for (const reject of settle) reject(new Error('failed'));
      expect(await Promise.all(results)).to.deep.equal([false, false]);
      expect([...container.children].map(({ id }) => id)).to.deep.equal(lateContent ? ['placeholder', 'late'] : ['placeholder']);
    }
  });

  it('does not keep the base focusable after re-entering fullscreen from the base', async () => {
    const fake = fakeViewer();
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await open(el, fake);
    const opener = document.createElement('button');
    opener.textContent = 'Present';
    document.body.append(opener);
    const notify = () => el.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    try {
      await focusByKeyboard(opener);
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
      notify();
      await waitUntil(() => el.shadowRoot!.activeElement === base, 'presenter focus');
      opener.remove();
      Reflect.deleteProperty(document, 'fullscreenElement');
      notify();
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === base).to.equal(true);
      // Re-enter while the base holds focus, then move focus inside before leaving again.
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
      notify();
      await el.updateComplete;
      const inner = [...el.shadowRoot!.querySelectorAll<HTMLElement>('button')].find((button) => !button.hasAttribute('disabled'))!;
      await focusByKeyboard(inner);
      Reflect.deleteProperty(document, 'fullscreenElement');
      notify();
      await el.updateComplete;
      expect(base.hasAttribute('tabindex')).to.equal(false);
    } finally {
      Reflect.deleteProperty(document, 'fullscreenElement');
      opener.remove();
    }
  });
  it('keeps pager focus on the viewer region when neither slide button can take it', async () => {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const single = fakeViewer();
    single.viewer.slideCount = 1;
    await open(el, fakeViewer(), single);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
    await focusByKeyboard(next);
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip(0x63);
    await loaded;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === base, 'focus kept on the region');
    const outside = document.createElement('button');
    document.body.append(outside);
    try {
      await focusByKeyboard(outside);
      expect(base.hasAttribute('tabindex')).to.equal(false);
    } finally {
      outside.remove();
    }
  });

  it('keeps applying views to a replacement deck after the outgoing renderer never settled one', async () => {
    const stuck = fakeViewer();
    stuck.viewer.setFitMode = (mode: string) => { stuck.calls.fit.push(mode); return new Promise<void>(() => {}); };
    const next = fakeViewer();
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await open(el, stuck, next);
    el.fit = 'none';
    await waitUntil(() => stuck.calls.fit.length === 1, 'the first deck was asked for the fit');
    const loaded = oneEvent(el, 'lr-load');
    el.data = zip(0x63);
    await loaded;
    el.zoom = 2;
    await waitUntil(() => next.calls.zoom.includes(200), 'the replacement deck never received its zoom');
  });

  it('sends overlapping view changes to one renderer one at a time', async () => {
    const fake = fakeViewer();
    const releases: (() => void)[] = [];
    fake.viewer.setZoom = (percent: number) => { fake.calls.zoom.push(percent); return new Promise<void>((resolve) => { releases.push(resolve); }); };
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    await open(el, fake);
    for (const zoom of [2, 3, 4]) {
      el.zoom = zoom;
      await el.updateComplete;
    }
    expect(fake.calls.zoom).to.deep.equal([200]);
    releases[0]!();
    await waitUntil(() => fake.calls.zoom.length === 2);
    expect(fake.calls.zoom).to.deep.equal([200, 400]);
    releases[1]!();
  });

  it('neither continues nor reports an outgoing deck view change after a same-task source swap', async () => {
    for (const outcome of ['resolve', 'reject'] as const) {
      const fake = fakeViewer();
      let settle!: () => void;
      fake.viewer.setFitMode = (mode: string) => {
        fake.calls.fit.push(mode);
        return new Promise<void>((resolve, reject) => { settle = outcome === 'resolve' ? resolve : () => reject(new Error('late')); });
      };
      const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      await open(el, fake, fakeViewer());
      const diagnostics: unknown[] = [];
      el.addEventListener('lr-viewer-diagnostic', (event) => diagnostics.push(event));
      el.fit = 'none';
      el.zoom = 2;
      await waitUntil(() => fake.calls.fit.length === 1, 'fit requested');
      const loaded = oneEvent(el, 'lr-load');
      settle();
      el.data = zip(0x63);
      await loaded;
      expect(fake.calls.zoom, outcome).to.deep.equal([]);
      expect(diagnostics.length, outcome).to.equal(0);
    }
  });
});
