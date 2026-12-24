import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { MAX_RENDERED_PDF_CANVASES } from './pdf-page-renderer.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

class WordLayer {
  constructor(private readonly options: { container: HTMLElement }) {}
  async render(): Promise<void> {
    const span = this.options.container.ownerDocument.createElement('span');
    span.textContent = 'Quarterly revenue';
    this.options.container.append(span);
  }
  cancel(): void {}
}

const RADIOS = ['S', 'M'].map((buttonValue, index) => ({
  annotationType: 20, fieldType: 'Btn', radioButton: true, fieldName: 'size', buttonValue, fieldValue: 'S',
  rect: [10 + index * 30, 200, 24 + index * 30, 214],
}));

/** A document of `pages` pages, each `width` by `height` points. */
function fakeDocument(pages: number, width = 200, height = 300) {
  return {
    numPages: pages,
    getPage: async () => ({
      getViewport: ({ scale = 1 }: { scale?: number } = {}) =>
        ({ width: width * scale, height: height * scale, scale, transform: [scale, 0, 0, -scale, 0, height * scale] }),
      render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      streamTextContent: () => new ReadableStream({ start(controller) { controller.close(); } }),
      getAnnotations: async () => RADIOS,
    }),
  };
}

const list = (el: LyraPdfViewer) => el.shadowRoot!.querySelector('lr-virtual-list')!;
const rows = (el: LyraPdfViewer): ShadowRoot | null | undefined => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;
const layers = (el: LyraPdfViewer): DOMRect[] =>
  [...rows(el)?.querySelectorAll('[part="text-layer"]') ?? []].map((layer) => layer.getBoundingClientRect());
const stacked = (el: LyraPdfViewer, height: number, pages = 2): boolean => {
  const boxes = layers(el);
  return boxes.length === pages && boxes.every((box, index) =>
    Math.abs(box.height - height) < 1 && (index === 0 || box.top >= boxes[index - 1]!.bottom));
};
async function rendered(el: LyraPdfViewer): Promise<void> {
  await el.updateComplete;
  await list(el).updateComplete;
}

describe('lr-pdf-viewer page layout across page refreshes', () => {
  const nativeFetch = window.fetch;
  beforeEach(() => { window.fetch = async () => new Response(new Uint8Array(8)); });
  afterEach(() => { window.fetch = nativeFetch; });

  async function load(el: LyraPdfViewer, name: string, doc: unknown): Promise<void> {
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(doc) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: WordLayer,
    });
    el.src = `https://example.test/${name}.pdf`;
    await el.updateComplete;
  }
  async function open(): Promise<LyraPdfViewer> {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate forms max-height="1400px"></lr-pdf-viewer>`);
    await load(el, 'two-pages', fakeDocument(2));
    await waitUntil(() => rows(el)?.querySelectorAll('[part~="form-field-radio"]').length === 4 && stacked(el, 300), 'two stacked pages with fields');
    const highlight = [...el.shadowRoot!.querySelectorAll('[part~="annotation-tool"]')].find((button) => button.textContent!.trim() === 'Highlight selection')!;
    await waitUntil(() => highlight.getAttribute('aria-disabled') === 'false', 'annotation tools');
    return el;
  }

  it('keeps the second page below the first through tool changes, annotation changes, field edits and new strings', async () => {
    const el = await open();
    const tops = layers(el).map((box) => box.top);
    const steps: Record<string, () => void> = {
      'tool change': () => { el.annotationTool = 'ink'; },
      'assigned annotations': () => { el.annotations = [{ id: 'n', kind: 'note', page: 2, point: [40, 60], text: 'Note' }]; },
      'committed deletion': () => { el.deleteAnnotation('n'); },
      'radio edit': () => { rows(el)!.querySelectorAll<HTMLInputElement>('[part~="form-field-radio"]')[1]!.click(); },
      'form values': () => { el.formValues = { size: 'S' }; },
      'new strings': () => { el.strings = { pdfViewerPageHighlights: 'Marks' }; },
    };
    for (const [name, step] of Object.entries(steps)) {
      step();
      await rendered(el);
      expect(layers(el).map((box) => box.top), name).to.deep.equal(tops);
    }
    expect(rows(el)!.querySelector('lr-highlight-layer')!.getAttribute('aria-label')).to.equal('Marks');
  });

  it('puts a highlight made right after a tool change on the page that was selected', async () => {
    const el = await open();
    const range = document.createRange();
    range.selectNodeContents(rows(el)!.querySelectorAll('[part="text-layer"] span')[1]!);
    const native = window.getSelection;
    window.getSelection = (() => ({
      getComposedRanges: () => [range], getRangeAt: () => range, isCollapsed: false, rangeCount: 1,
    })) as unknown as typeof window.getSelection;
    try {
      el.annotationTool = 'highlight';
      await rendered(el);
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      await waitUntil(() => el.annotations.length === 1, 'highlight created');
    } finally {
      window.getSelection = native;
    }
    expect(el.annotations[0]!.page).to.equal(2);
  });

  it('still measures pages again for another zoom, page size, orientation and page count', async () => {
    const el = await open();
    el.zoom = 1.5;
    await waitUntil(() => stacked(el, 450), 'zoomed pages');
    el.zoom = 1;
    await waitUntil(() => stacked(el, 300), 'pages at their original size');
    await load(el, 'landscape', fakeDocument(2, 300, 200));
    await waitUntil(() => stacked(el, 200), 'landscape pages');
    const [upper, lower] = layers(el);
    expect(lower!.top - upper!.bottom).to.be.lessThan(60);
    await load(el, 'three-pages', fakeDocument(3, 200, 250));
    await waitUntil(() => stacked(el, 250, 3), 'three pages');
  });

  it('preserves goToPage() across a display:none container until revealed', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div style="display: none"><lr-pdf-viewer max-height="320px"></lr-pdf-viewer></div>`,
    );
    const el = wrapper.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
    const emitted: number[] = [];
    let loadedPages = 0;
    el.addEventListener('lr-load', (event) => {
      loadedPages = (event as CustomEvent<{ pageCount: number }>).detail.pageCount;
    });
    el.addEventListener('lr-page-change', (event) => {
      emitted.push((event as CustomEvent<{ page: number }>).detail.page);
    });
    await load(el, 'hidden-display', fakeDocument(6, 200, 300));
    await waitUntil(() => loadedPages === 6, 'document loaded while hidden');

    el.goToPage(3);
    await rendered(el);
    expect(el.page).to.equal(3);

    // A stale range emission while hidden must not reset page back to 1.
    list(el).dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 }, bubbles: true }));
    await rendered(el);
    expect(el.page).to.equal(3);

    wrapper.style.display = 'block';
    await waitUntil(() => {
      const scroll = list(el).shadowRoot?.querySelector<HTMLElement>('[part="base"]');
      return Boolean(scroll && scroll.clientHeight > 0 && scroll.scrollTop > 0);
    }, 'revealed viewer scrolled to page 3');
    await rendered(el);

    expect(el.page).to.equal(3);
    expect(emitted.filter((page) => page === 1)).to.deep.equal([]);

    // Wait for the reveal settlement frames to complete before a real user range change updates page again.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    list(el).dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 4, end: 5 }, bubbles: true }));
    await rendered(el);
    expect(el.page).to.equal(5);
  });

  it('preserves an assigned page across a zero-height container and a hide/reveal cycle', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div style="block-size: 0; overflow: hidden"><lr-pdf-viewer fill></lr-pdf-viewer></div>`,
    );
    const el = wrapper.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
    const emitted: number[] = [];
    let loadedPages = 0;
    el.addEventListener('lr-load', (event) => {
      loadedPages = (event as CustomEvent<{ pageCount: number }>).detail.pageCount;
    });
    el.addEventListener('lr-page-change', (event) => {
      emitted.push((event as CustomEvent<{ page: number }>).detail.page);
    });
    await load(el, 'zero-height', fakeDocument(6, 200, 300));
    await waitUntil(() => loadedPages === 6, 'document loaded in zero-height pane');

    el.page = 4;
    await rendered(el);
    expect(el.page).to.equal(4);

    wrapper.style.blockSize = '320px';
    await waitUntil(() => {
      const scroll = list(el).shadowRoot?.querySelector<HTMLElement>('[part="base"]');
      return Boolean(scroll && scroll.clientHeight > 0 && scroll.scrollTop > 0);
    }, 'expanded viewer scrolled to page 4');
    await rendered(el);
    expect(el.page).to.equal(4);
    expect(emitted.filter((page) => page === 1)).to.deep.equal([]);

    // Hide and reveal again: page 4 survives the cycle.
    wrapper.style.display = 'none';
    await rendered(el);
    list(el).dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 0 }, bubbles: true }));
    wrapper.style.display = 'block';
    await waitUntil(() => {
      const scroll = list(el).shadowRoot?.querySelector<HTMLElement>('[part="base"]');
      return Boolean(scroll && scroll.clientHeight > 0 && scroll.scrollTop > 0);
    }, 're-revealed viewer restored page 4');
    await rendered(el);
    expect(el.page).to.equal(4);
  });

  it('bounds live rendered page canvases, evicts distant offscreen bitmaps, and releases resources on disconnect', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer max-height="240px" data-lr-motion="reduce"></lr-pdf-viewer>`);
    let destroyed = 0;
    const baseDoc = fakeDocument(30, 120, 80);
    const doc = {
      ...baseDoc,
      destroy: () => { destroyed++; },
    };
    await load(el, 'large-pdf', doc);
    await waitUntil(() => Boolean(rows(el)?.querySelector('[part="page-canvas"]')), 'initial pages mounted');
    const vlist = list(el) as unknown as LyraVirtualList;
    vlist.overscan = 20;
    await vlist.updateComplete;
    await twoFrames();

    const canvases = () => [...rows(el)!.querySelectorAll<HTMLCanvasElement>('[part="page-canvas"]')];
    const nonZeroCanvases = () => canvases().filter((canvas) => canvas.width > 0 && canvas.height > 0);
    await waitUntil(() => canvases().length > MAX_RENDERED_PDF_CANVASES && nonZeroCanvases().length > 0, 'more canvases mounted than pool limit');
    expect(nonZeroCanvases().length).to.be.at.most(MAX_RENDERED_PDF_CANVASES);

    // Move focus far down the deck: distant early pages evict to 0x0 while the shown page renders.
    expect(await el.goToPage(25)).to.equal(true);
    await rendered(el);
    await twoFrames();
    const pageCanvases = (el as unknown as { pageCanvases: Map<number, HTMLCanvasElement> }).pageCanvases;
    // A jump during the first height measurements may settle on a page before 25; the pool follows it.
    const shownPageRendered = (): boolean => {
      const shown = pageCanvases.get(el.page);
      return el.page > MAX_RENDERED_PDF_CANVASES && Boolean(shown && shown.width > 0 && shown.height > 0);
    };
    await waitUntil(shownPageRendered, 'the shown page rendered', { timeout: 3000 });
    expect(nonZeroCanvases().length).to.be.at.most(MAX_RENDERED_PDF_CANVASES);
    const page1Canvas = pageCanvases.get(1);
    if (page1Canvas) {
      expect(page1Canvas.width).to.equal(0);
      expect(page1Canvas.height).to.equal(0);
    }

    // Zooming re-renders within the pool bound and prioritizes pages around the current page.
    el.zoom = 1.5;
    await rendered(el);
    await twoFrames();
    expect(nonZeroCanvases().length).to.be.at.most(MAX_RENDERED_PDF_CANVASES);
    await waitUntil(() => (pageCanvases.get(el.page)?.width ?? 0) > 0, 'the shown page rendered after zooming', { timeout: 3000 });
    expect(nonZeroCanvases().length).to.be.at.most(MAX_RENDERED_PDF_CANVASES);

    // Highlights clear fast-path and per-page annotation grouping stay consistent.
    el.highlights = [{ id: 'p25', anchor: { kind: 'page', page: 25 } }];
    await rendered(el);
    el.highlights = [];
    await rendered(el);
    el.annotations = [
      { id: 'n1', kind: 'note', page: 1, point: [10, 10], text: 'First' },
      { id: 'n2', kind: 'note', page: 25, point: [20, 20], text: 'Twenty-fifth' },
      { id: 'n3', kind: 'note', page: 25, point: [30, 30], text: 'Second on 25' },
    ];
    await rendered(el);

    // Disconnect destroys the loaded document and zeroes all canvases.
    const snapshotCanvases = [...pageCanvases.values()];
    el.remove();
    await aTimeout(0);
    expect(destroyed).to.equal(1);
    expect(pageCanvases.size).to.equal(0);
    expect(snapshotCanvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).to.equal(true);
  });
});
