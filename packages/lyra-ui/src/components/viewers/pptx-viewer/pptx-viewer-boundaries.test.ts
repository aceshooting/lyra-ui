import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import JSZip from 'jszip';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxTextSearchResult, PptxViewerApi } from './pptx-loader.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const bytes = (): Promise<ArrayBuffer> => new JSZip().file('a', 'a').generateAsync({ type: 'arraybuffer' });
const match = (slideIndex: number): PptxTextSearchResult => ({ slideIndex, nodeId: 'n', text: 'needle', matchStart: 0, matchEnd: 6 });

function peer(overrides: Partial<PptxViewerApi> = {}): PptxViewerApi {
  const viewer = new EventTarget() as PptxViewerApi;
  return Object.assign(viewer, {
    slideCount: 3,
    currentSlideIndex: 0,
    goToSlide: async (index: number) => {
      viewer.currentSlideIndex = index;
      viewer.dispatchEvent(new CustomEvent('slidechange', { detail: { index } }));
    },
    searchText: () => [match(0), match(1)],
    highlightSearchResult: async () => ({ dispose() {} }),
    renderThumbnailToContainer: () => null,
    clearSearchHighlights: () => {},
    destroy: () => {},
    ...overrides,
  });
}

const rendererFor = (open: (container: HTMLElement) => Promise<unknown>): PptxRendererModule => ({
  PptxViewer: { open: (_bytes: ArrayBuffer, container: HTMLElement) => open(container) }, RECOMMENDED_ZIP_LIMITS: {},
}) as unknown as PptxRendererModule;

async function mounted(open: (container: HTMLElement) => Promise<unknown>): Promise<LyraPptxViewer> {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
  el.loadRenderer = async () => rendererFor(open);
  const loaded = oneEvent(el, 'lr-load');
  el.data = await bytes();
  await loaded;
  await el.updateComplete;
  return el;
}

function fullscreenStub(read: () => Element | null): () => void {
  const exit = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: read });
  return () => {
    Reflect.deleteProperty(document, 'fullscreenElement');
    if (exit) Object.defineProperty(document, 'exitFullscreen', exit);
    else Reflect.deleteProperty(document, 'exitFullscreen');
  };
}

describe('lr-pptx-viewer boundaries', () => {
  it('opens a replacement deck although the retired renderer throws from every cleanup call', async () => {
    const boom = (): never => { throw new Error('retired renderer'); };
    let armed = false;
    const first = peer({
      destroy: boom,
      clearSearchHighlights: () => { if (armed) boom(); },
      highlightSearchResult: async () => ({ dispose: boom }),
    });
    const decks = [first, peer({ slideCount: 1 })];
    const el = await mounted(async () => decks.shift());
    await el.search('needle');
    armed = true;
    const loaded = oneEvent(el, 'lr-load');
    el.data = await bytes();
    await loaded;
    await el.updateComplete;
    expect(el.page).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('false');
  });

  it('retires a renderer that finishes opening after its deck was replaced, even when it cannot be destroyed', async () => {
    const opened: Array<(viewer: unknown) => void> = [];
    let destroyed = 0;
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => rendererFor(() => new Promise((resolve) => { opened.push(resolve); }));
    el.data = await bytes();
    await waitUntil(() => opened.length === 1);
    el.data = await bytes();
    await waitUntil(() => opened.length === 2);
    const loaded = oneEvent(el, 'lr-load');
    opened[0]!(peer({ slideCount: 9, destroy: () => { destroyed++; throw new Error('late'); } }));
    opened[1]!(peer({ slideCount: 2 }));
    await loaded;
    expect(destroyed).to.equal(1);
    expect(await el.scrollToAnchor({ kind: 'page', page: 3 })).to.equal(false);
    expect(await el.scrollToAnchor({ kind: 'page', page: 2 })).to.equal(true);
    expect(el.page).to.equal(2);
    el.remove();
    expect(await el.searchPrevious()).to.equal(false);
    expect(await el.searchNext()).to.equal(false);
  });

  it('rejects leaving fullscreen on an engine without an exit, and treats an unreadable state as not presenting', async () => {
    const el = await mounted(async () => peer());
    let hostile = false;
    const restore = fullscreenStub(() => {
      if (hostile) throw new Error('unreadable');
      return el;
    });
    try {
      Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: undefined });
      const failure = await el.exitFullscreen().then(() => undefined, (error: Error) => error.name);
      expect(failure).to.equal('NotSupportedError');
      hostile = true;
      await el.exitFullscreen();
    } finally {
      restore();
    }
  });

  it('leaves keys to slide controls and ignores unrelated keys while presenting', async () => {
    const el = await mounted(async (container) => {
      const field = document.createElement('select');
      field.setAttribute('aria-label', 'Slide field');
      field.append(new Option('One'), new Option('Two'));
      container.append(field);
      return peer();
    });
    const restore = fullscreenStub(() => el);
    try {
      el.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      await waitUntil(() => el.shadowRoot!.activeElement === base);
      await sendKeys({ press: 'a' });
      await el.updateComplete;
      expect(el.page).to.equal(1);
      await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('select')!);
      await sendKeys({ press: 'End' });
      await el.updateComplete;
      expect(el.page).to.equal(1);
      await focusByKeyboard(base);
      await sendKeys({ press: 'End' });
      await waitUntil(() => el.page === 3);
    } finally {
      restore();
    }
  });

  it('drops a zoom change that settles after its deck was replaced', async () => {
    let finishZoom: (() => void) | undefined;
    const zooms: number[] = [];
    const first = Object.assign(peer(), { setZoom: () => new Promise<void>((resolve) => { finishZoom = resolve; }) });
    const second = Object.assign(peer(), { setZoom: async (value: number) => { zooms.push(value); } });
    const decks = [first, second];
    const el = await mounted(async () => decks.shift());
    el.zoom = 2;
    await waitUntil(() => finishZoom !== undefined);
    const loaded = oneEvent(el, 'lr-load');
    el.data = await bytes();
    await loaded;
    finishZoom!();
    el.zoom = 3;
    await waitUntil(() => zooms.length > 0);
    expect(zooms).to.deep.equal([300]);
  });
});
