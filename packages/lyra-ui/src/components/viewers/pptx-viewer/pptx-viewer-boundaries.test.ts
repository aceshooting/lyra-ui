import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { strToU8, zipSync } from 'fflate';
import JSZip from 'jszip';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import type { PptxRendererModule, PptxTextSearchResult, PptxViewerApi } from './pptx-loader.js';
import { buildEmf, buildPpt, emfRecord, longs, pictureEntry, pptShape } from '../../../../test/legacy-office-fixtures.js';
import { pptExample } from '../../../../test/fixtures/legacy-office-examples.js';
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

  it('handles text runtime failure, concurrent requests, deferred text-quote highlights, and adoption', async () => {
    let resolveRuntime: ((mod: typeof import('./pptx-text-runtime.js')) => void) | undefined;
    let rejectNext = true;
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => rendererFor(async (container) => {
      const p = document.createElement('p');
      p.textContent = 'Hello slide world';
      container.append(p);
      return peer({
        searchText: () => [{ slideIndex: 0, nodeId: 'n1', text: 'Hello slide world', matchStart: 0, matchEnd: 5 }],
      });
    });
    el.loadTextRuntime = () => {
      if (rejectNext) return Promise.reject(new Error('runtime unavailable'));
      return new Promise((resolve) => { resolveRuntime = resolve; });
    };

    const loaded = oneEvent(el, 'lr-load');
    el.data = await bytes();
    await loaded;
    await el.updateComplete;

    // Selection anchor without textRuntime returns null; applyAnchor returns false when textRuntime fails to load.
    const range = document.createRange();
    range.selectNodeContents(el.shadowRoot!.querySelector('[part="container"]')!);
    const selAnchor = (el as unknown as { computeSelectionAnchor(r: Range): unknown }).computeSelectionAnchor(range);
    expect(selAnchor).to.equal(null);
    const anchorResult = await el.scrollToAnchor({ kind: 'text-quote', quote: 'Hello' });
    expect(anchorResult).to.equal(false);

    // Setting a text-quote highlight while textRuntime is unset triggers lazy loading in updated(),
    // and a concurrent anchor request reuses the in-flight textRuntimePromise.
    rejectNext = false;
    el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Hello' } }];
    await el.updateComplete;
    await waitUntil(() => resolveRuntime !== undefined);
    const pendingAnchor = el.scrollToAnchor({ kind: 'text-quote', quote: 'Hello' });
    const actualMod = await import('./pptx-text-runtime.js');
    resolveRuntime!(actualMod);
    expect(await pendingAnchor).to.equal(true);

    // Adopting into a fresh document exercises adoptedCallback.
    const otherDoc = document.implementation.createHTMLDocument('pptx');
    otherDoc.adoptNode(el);
    expect(el.ownerDocument === otherDoc).to.equal(true);
    // Detached applyAnchor returns false immediately.
    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.equal(false);
  });

  it('draws embedded PPTX metafiles, detects CFBF binary decks without a .ppt hint, and handles pager focusout + unsubscribe throw', async () => {
    // 1) PPTX with an embedded EMF metafile hits drawPptxMetafiles path (lines 1360-1366).
    const emf = buildEmf([emfRecord(43, longs(0, 0, 40, 20))]);
    const metafilePptx = zipSync({
      'ppt/slides/slide1.xml': strToU8('<p:sld xmlns:p="p"/>'),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="r1" Target="../media/a.emf"/></Relationships>',
      ),
      'ppt/media/a.emf': emf,
    }).slice().buffer;
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    let receivedBytes: ArrayBuffer | undefined;
    el.loadRenderer = async () => ({
      PptxViewer: {
        open: async (source: ArrayBuffer) => {
          receivedBytes = source;
          const p = peer({ slideCount: 2 });
          const origRemove = p.removeEventListener.bind(p);
          p.removeEventListener = ((type: string, fn: EventListenerOrEventListenerObject | null) => {
            origRemove(type, fn);
            throw new Error('unsubscribe failed');
          }) as typeof p.removeEventListener;
          return p;
        },
      },
      RECOMMENDED_ZIP_LIMITS: {},
    }) as unknown as PptxRendererModule;
    const loaded1 = oneEvent(el, 'lr-load');
    el.data = metafilePptx;
    await loaded1;
    await el.updateComplete;
    expect(receivedBytes).to.be.instanceOf(ArrayBuffer);
    // Throwing unsubscribe callback is contained during teardown (line 1168).
    const origUnsub = (el as unknown as { viewerUnsubscribe?: () => void }).viewerUnsubscribe;
    (el as unknown as { viewerUnsubscribe?: () => void }).viewerUnsubscribe = () => {
      origUnsub?.();
      throw new Error('unsubscribe boom');
    };

    // Focus the Next pager button, then replace with a 1-slide deck so focus moves to [part="base"]
    // and blurring [part="base"] runs the once focusout cleanup in keepSlidePagerFocus.
    const nextBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
    nextBtn.focus();
    expect(el.shadowRoot!.activeElement === nextBtn).to.equal(true);
    el.loadRenderer = async () => rendererFor(async () => peer({ slideCount: 1 }));
    const loaded2 = oneEvent(el, 'lr-load');
    el.data = await bytes();
    await loaded2;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(base.hasAttribute('tabindex')).to.equal(false);

    // 2) Binary CFBF (.ppt) loaded via fetch URL with no .ppt hint hits the post-renderer CFBF branch (line 1353).
    const pptBytes = buildPpt({
      pictures: [pictureEntry()],
      slides: [{ outline: [{ type: 0, text: 'Binary Slide' }], shapes: [pptShape([0, 0, 5_760, 1_000], { outline: 0 })] }],
    });
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(pptBytes, {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    })) as typeof fetch;
    try {
      const el2 = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
      el2.loadRenderer = async () => rendererFor(async () => peer());
      const loadedBin = oneEvent(el2, 'lr-load');
      el2.src = '/opaque-deck.bin';
      await loadedBin;
      await el2.updateComplete;
      expect(el2.shadowRoot!.querySelector('[part="container"]')!.textContent).to.include('Binary Slide');
      // Binary decks have no notesSource -> getSlideNotes resolves null and marks unavailable.
      expect(await el2.getSlideNotes(0)).to.equal(null);
      el2.withNotes = true;
      await el2.updateComplete;
      expect(el2.shadowRoot!.querySelector('[part="notes-unavailable"]')).to.not.equal(null);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('handles speaker notes read failures, malformed notes entries, and stale/aborted notes loads', async () => {
    // 1) Corrupting the retained notesSource buffer after mount makes new ZipPartReader() throw inside loadNotes
    //    without abort -> exercises catch { notes = null } (lines 875-876) and unavailable transition.
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    el.loadRenderer = async () => rendererFor(async () => peer({ slideCount: 2 }));
    const loaded = oneEvent(el, 'lr-load');
    el.data = await bytes();
    await loaded;
    await el.updateComplete;
    const retained = (el as unknown as { notesSource?: ArrayBuffer }).notesSource;
    expect(retained).to.be.instanceOf(ArrayBuffer);
    new Uint8Array(retained!).fill(0);
    el.withNotes = true;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="notes-unavailable"]') !== null);
    expect(await el.getSlideNotes(0)).to.equal(null);

    // 2) Malformed slide rels XML on a 1-slide deck produces notesStatus='ready' with slideNotes=[null],
    //    hitting the `?? null` nullish branches in both getSlideNotes (848) and renderNotes (1479).
    const malformedNotesZip = zipSync({
      'ppt/presentation.xml': strToU8(
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
        + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + '<p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
      ),
      'ppt/_rels/presentation.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
      ),
      'ppt/slides/slide1.xml': strToU8('<p:sld/>'),
      'ppt/slides/_rels/slide1.xml.rels': strToU8('<<<broken-rels'),
    }).slice().buffer;
    const elNotes = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer with-notes></lr-pptx-viewer>`);
    elNotes.loadRenderer = async () => rendererFor(async () => peer({ slideCount: 1 }));
    const loadedNotes = oneEvent(elNotes, 'lr-load');
    elNotes.data = malformedNotesZip;
    await loadedNotes;
    await waitUntil(() => elNotes.shadowRoot!.querySelector('[part="notes-unavailable"]') !== null);
    expect(await elNotes.getSlideNotes(0)).to.equal(null);

    // 3) Superseding data while readPptxSpeakerNotes parses presentation.xml hits the post-try stale guard (line 878).
    const replacementZip = await bytes();
    const elAbortNotes = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    elAbortNotes.loadRenderer = async () => rendererFor(async () => peer({ slideCount: 1 }));
    const loadedAbort = oneEvent(elAbortNotes, 'lr-load');
    elAbortNotes.data = malformedNotesZip;
    await loadedAbort;
    await elAbortNotes.updateComplete;
    const origParse = DOMParser.prototype.parseFromString;
    let trippedNotesParse = false;
    DOMParser.prototype.parseFromString = function spyNotesParse(str: string, type: DOMParserSupportedType): Document {
      const doc = origParse.call(this, str, type);
      if (!trippedNotesParse) {
        trippedNotesParse = true;
        elAbortNotes.data = replacementZip;
      }
      return doc;
    };
    try {
      expect(await elAbortNotes.getSlideNotes(0)).to.equal(null);
      expect(trippedNotesParse).to.equal(true);
    } finally {
      DOMParser.prototype.parseFromString = origParse;
    }

    const elLateNotes = await mounted(async () => peer({ slideCount: 2 }));
    elLateNotes.withNotes = true;
    await elLateNotes.updateComplete;
    elLateNotes.data = await bytes();
    await elLateNotes.updateComplete;
    await (elLateNotes as unknown as { loadNotes(): Promise<void> }).loadNotes();
    expect(elLateNotes.page).to.equal(1);
  });

  it('handles presenter Escape rejection, prepared pager focus guard, and thumbnail link filtering', async () => {
    const elEsc = await mounted(async () => peer({ slideCount: 2 }));
    const restoreFs = fullscreenStub(() => elEsc);
    try {
      Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: undefined });
      elEsc.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
      await elEsc.updateComplete;
      const base = elEsc.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      base.focus();
      base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      const nextBtn = elEsc.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
      nextBtn.focus();
      elEsc.loadRenderer = async () => rendererFor(async () => peer({ slideCount: 1 }));
      const loadedSingle = oneEvent(elEsc, 'lr-load');
      elEsc.data = await bytes();
      await loadedSingle;
      await elEsc.updateComplete;
      expect(base.getAttribute('tabindex')).to.equal('-1');
    } finally {
      restoreFs();
    }

    const elThumb = await mounted(async () => peer({
      slideCount: 2,
      renderThumbnailToContainer: (_idx, container) => {
        const extra = document.createElement('span');
        const thumb = document.createElement('div');
        thumb.setAttribute('data-pptx-thumbnail', '');
        container.append(extra, thumb);
        return { ready: Promise.resolve(), dispose: () => { extra.remove(); thumb.remove(); } };
      },
    }));
    const thumbHost = document.createElement('div');
    const preexisting = document.createElement('div');
    preexisting.setAttribute('data-pptx-thumbnail', '');
    thumbHost.append(preexisting);
    document.body.append(thumbHost);
    try {
      const handle = await elThumb.renderPageThumbnailToContainer(1, thumbHost);
      expect(handle).to.not.equal(false);
      if (handle) handle.dispose();
    } finally {
      thumbHost.remove();
    }
  });

  it('handles stale anchor resolution, missing container root, and stale ZIP/metafile/binary loads', async () => {
    // 1) Superseding data right as line 527 evaluates `await this.updateComplete` hits line 528.
    const nextBuf = await bytes();
    let el2Ref: LyraPptxViewer | undefined;
    const el2 = await mounted(async () => {
      const p = peer({ slideCount: 2, searchText: () => [match(1)] });
      const realGo = p.goToSlide;
      p.goToSlide = async (index: number) => {
        await realGo(index);
        if (el2Ref) {
          const target = el2Ref;
          const proto = Object.getPrototypeOf(Object.getPrototypeOf(Object.getPrototypeOf(target))) as object;
          const desc = Object.getOwnPropertyDescriptor(proto, 'updateComplete');
          Object.defineProperty(target, 'updateComplete', {
            configurable: true,
            get() {
              Reflect.deleteProperty(target, 'updateComplete');
              target.data = nextBuf;
              return desc?.get ? desc.get.call(this) : Promise.resolve(true);
            },
          });
        }
      };
      return p;
    });
    el2Ref = el2;
    const anchorWork = el2.scrollToAnchor({ kind: 'text-quote', quote: 'needle' });
    expect(await anchorWork).to.equal(false);

    const elNoRoot = await mounted(async () => peer({ slideCount: 1 }));
    elNoRoot.shadowRoot!.querySelector('[part="container"]')!.remove();
    expect(await elNoRoot.scrollToAnchor({ kind: 'fragment', id: 'missing' })).to.equal(false);

    // 2) Stale exit after assertPptxArchiveWithinLimits (1358) via TextDecoder spy on XML part validation,
    //    and stale exit after drawPptxMetafiles (1366) via one-shot XMLSerializer spy.
    const emf = buildEmf([emfRecord(43, longs(0, 0, 40, 20))]);
    const metafilePptx = zipSync({
      'ppt/slides/slide1.xml': strToU8('<p:sld xmlns:p="p"/>'),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="r1" Target="../media/a.emf"/></Relationships>',
      ),
      'ppt/media/a.emf': emf,
    }).slice().buffer;
    const xmlZip = zipSync({
      'ppt/_rels/presentation.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="trigger-guard-stale"/></Relationships>',
      ),
    }).slice().buffer;

    const elStaleZip = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const origFetch = globalThis.fetch;
    const origSerialize = XMLSerializer.prototype.serializeToString;
    const origDecode = TextDecoder.prototype.decode;
    let trippedGuardDecode = false;
    let trippedMetaSerialize = false;
    elStaleZip.loadRenderer = async () => rendererFor(async () => peer({ slideCount: 1 }));
    TextDecoder.prototype.decode = function spyGuardDecode(input?: AllowSharedBufferSource, options?: TextDecodeOptions): string {
      const text = origDecode.call(this, input, options);
      if (!trippedGuardDecode && text.includes('trigger-guard-stale')) {
        trippedGuardDecode = true;
        elStaleZip.data = metafilePptx;
      }
      return text;
    };
    XMLSerializer.prototype.serializeToString = function serializeZipSpy(node: Node): string {
      const out = origSerialize.call(this, node);
      if (trippedGuardDecode && !trippedMetaSerialize) {
        trippedMetaSerialize = true;
        elStaleZip.data = nextBuf;
      }
      return out;
    };
    try {
      const loadedFinal = oneEvent(elStaleZip, 'lr-load');
      elStaleZip.data = xmlZip;
      await loadedFinal;
      expect(trippedGuardDecode).to.equal(true);
      expect(trippedMetaSerialize).to.equal(true);
    } finally {
      TextDecoder.prototype.decode = origDecode;
      XMLSerializer.prototype.serializeToString = origSerialize;
    }

    // 3) Stale exits in openBinaryPresentation after Promise.all (1400) and after drawStoredPictures (1405),
    //    plus mountPresentation stale viewer destroy (1431).
    const pptWithPics = pptExample();
    const elStaleBin = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    let resolveLateRuntime: ((mod: typeof import('./pptx-text-runtime.js')) => void) | undefined;
    let deferOnce = true;
    elStaleBin.loadTextRuntime = () => {
      if (!deferOnce) return import('./pptx-text-runtime.js');
      deferOnce = false;
      return new Promise((resolve) => { resolveLateRuntime = resolve; });
    };
    const hostSeam = elStaleBin as unknown as {
      sourceHost: { readArrayBuffer(r: Response): Promise<ArrayBuffer> };
    };
    const origReadBuf = hostSeam.sourceHost.readArrayBuffer.bind(hostSeam.sourceHost);
    let readStep = 0;
    let trippedBinSerialize = false;
    hostSeam.sourceHost.readArrayBuffer = async (response: Response) => {
      const buf = await origReadBuf(response);
      readStep += 1;
      if (readStep === 1) {
        // Supersede one microtask after readArrayBuffer resolves so openBinaryPresentation enters
        // Promise.all([...]) first and then hits its post-import stale exit (line 1400).
        void Promise.resolve().then(() => { elStaleBin.data = pptWithPics.slice(0); });
      }
      return buf;
    };
    XMLSerializer.prototype.serializeToString = function serializeBinSpy(node: Node): string {
      const out = origSerialize.call(this, node);
      if (readStep >= 2 && !trippedBinSerialize) {
        trippedBinSerialize = true;
        elStaleBin.data = pptWithPics.slice(0);
      }
      return out;
    };
    try {
      elStaleBin.data = pptWithPics;
      await waitUntil(() => resolveLateRuntime !== undefined);
      const loadedBinFinal = oneEvent(elStaleBin, 'lr-load');
      elStaleBin.data = pptWithPics.slice(0);
      resolveLateRuntime!(await import('./pptx-text-runtime.js'));
      await loadedBinFinal;
      expect(trippedBinSerialize).to.equal(true);
      expect(elStaleBin.page).to.equal(1);
    } finally {
      hostSeam.sourceHost.readArrayBuffer = origReadBuf;
      XMLSerializer.prototype.serializeToString = origSerialize;
      globalThis.fetch = origFetch;
    }
  });
});
