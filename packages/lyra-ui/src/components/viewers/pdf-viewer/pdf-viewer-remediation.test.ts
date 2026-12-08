import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

class FakeTextLayer {
  constructor(private readonly options: { container: HTMLElement }) {}
  async render(): Promise<void> {
    const span = this.options.container.ownerDocument.createElement('span');
    span.textContent = 'Selectable page text';
    this.options.container.append(span);
  }
  cancel(): void {}
}

function page(pageNumber: number, render: () => unknown) {
  return {
    pageNumber,
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 300 * scale, scale }),
    render,
    streamTextContent: () => new ReadableStream({ start(controller) { controller.close(); } }),
    getTextContent: () => Promise.resolve({ items: [] }),
  };
}

function doc(numPages: number, render: () => unknown = () => ({ promise: Promise.resolve(), cancel() {} })) {
  return { numPages, getPage: (pageNumber: number) => Promise.resolve(page(pageNumber, render)) };
}

function install(el: LyraPdfViewer, next: () => unknown): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    getDocument: () => ({ promise: Promise.resolve(next()) }),
    GlobalWorkerOptions: { workerSrc: '' },
    TextLayer: FakeTextLayer,
  });
}

function listRoot(el: LyraPdfViewer): ShadowRoot {
  return el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
}

let restoreFetch: () => void;
beforeEach(() => {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve({ ok: true, status: 200, statusText: 'OK',
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } as Response)) as typeof window.fetch;
  restoreFetch = () => { window.fetch = original; };
});
afterEach(() => restoreFetch());

async function loaded(docs: unknown[], markup = html`<lr-pdf-viewer></lr-pdf-viewer>`): Promise<LyraPdfViewer> {
  const el = await fixture<LyraPdfViewer>(markup);
  let index = 0;
  install(el, () => docs[Math.min(index++, docs.length - 1)]);
  const done = oneEvent(el, 'lr-load');
  el.src = 'https://example.test/a.pdf';
  await done;
  await waitUntil(() => !!el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="page"]'));
  return el;
}

describe('lr-pdf-viewer remediation', () => {
  it('exposes the visible page-error state part to consumer stylesheets', async () => {
    const style = document.createElement('style');
    style.textContent = 'lr-pdf-viewer::part(page-error-visible) { outline: 3px solid rgb(1, 2, 3); }';
    document.head.append(style);
    try {
      const el = await loaded([doc(1, () => ({ promise: Promise.reject(new Error('bad page')), cancel() {} }))]);
      await waitUntil(() => listRoot(el).querySelector('[part~="page-error-visible"]') !== null);
      expect(getComputedStyle(listRoot(el).querySelector('[part~="page-error-visible"]')!).outlineColor).to.equal('rgb(1, 2, 3)');
    } finally { style.remove(); }
  });

  it('cancels pending anchors and page waits when the document is replaced', async () => {
    const el = await loaded([doc(2), doc(6), doc(6)]);
    const pending = el.scrollToAnchor({ kind: 'page', page: 5 });
    const navigating = el.goToPage(2);
    const next = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/b.pdf';
    await next;
    expect(await pending).to.equal(false);
    expect(await navigating).to.equal(false);

    // Assigning local bytes over an active src document must also cancel pending anchors.
    const pendingBeforeData = el.scrollToAnchor({ kind: 'page', page: 5 });
    const loadedData = oneEvent(el, 'lr-load');
    el.data = new Blob([new Uint8Array(8)], { type: 'application/pdf' });
    await loadedData;
    expect(await pendingBeforeData).to.equal(false);
  });

  it('repositions highlight layers when the direction changes at runtime after sizing settles', async () => {
    const host = await fixture<HTMLElement>(html`<div><lr-pdf-viewer></lr-pdf-viewer></div>`);
    const el = host.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
    install(el, () => doc(1));
    const done = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/a.pdf';
    await done;
    await waitUntil(() => {
      const layer = listRoot(el).querySelector<HTMLElement>('lr-highlight-layer');
      return layer !== null && layer.getBoundingClientRect().width > 0;
    });
    const layer = () => listRoot(el).querySelector<HTMLElement>('lr-highlight-layer')!;
    const canvas = () => listRoot(el).querySelector<HTMLElement>('canvas')!;
    await twoFrames();
    expect(layer().getBoundingClientRect().left).to.be.closeTo(canvas().getBoundingClientRect().left, 1);
    expect(getComputedStyle(layer()).transform).to.include('-100');
    host.dir = 'rtl';
    await waitUntil(() => getComputedStyle(layer()).transform.includes('100') && !getComputedStyle(layer()).transform.includes('-100'),
      'the highlight layer kept its left-to-right offset');
    expect(layer().getBoundingClientRect().left).to.be.closeTo(canvas().getBoundingClientRect().left, 1);
    el.strings = { pdfViewerPageHighlights: 'Marks {page}' };
    await waitUntil(() => layer().getAttribute('aria-label') === 'Marks 1', 'the highlight layer kept its old name');
  });

  it('ignores a highlight click while text inside the page list is selected', async () => {
    const el = await loaded([doc(1)]);
    el.highlights = [{ id: 'cite', anchor: { kind: 'page', page: 1 } }];
    await waitUntil(() => !!listRoot(el).querySelector('[part="text-layer"] span'));
    await twoFrames();
    const text = listRoot(el).querySelector('[part="text-layer"] span')!.firstChild!;
    getSelection()!.setBaseAndExtent(text, 0, text, 10);
    let activated = 0;
    el.addEventListener('lr-highlight-activate', () => { activated++; });
    try {
      const canvas = listRoot(el).querySelector('canvas')!;
      const rect = canvas.getBoundingClientRect();
      listRoot(el).querySelector('[part="page"]')!.dispatchEvent(new MouseEvent('click', {
        bubbles: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
      }));
      await twoFrames();
      expect(activated).to.equal(0);
    } finally { getSelection()!.removeAllRanges(); }
  });

  it('lets the host shrink and dims disabled toolbar buttons with the shared affordance', async () => {
    const el = await loaded([doc(1)]);
    expect(getComputedStyle(el).minInlineSize).to.equal('0px');
    const previous = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!;
    expect(previous.disabled).to.equal(true);
    expect(getComputedStyle(previous).cursor).to.equal('not-allowed');
  });

  it('paints one uniform canvas backdrop across the full viewport without a split active-row tint', async () => {
    const el = await loaded([doc(1)]);
    const root = listRoot(el);
    const viewport = root.querySelector<HTMLElement>('[part="base"]')!;
    const activeRow = root.querySelector<HTMLElement>('[part="row"][aria-current="true"]')!;
    expect(getComputedStyle(viewport).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(activeRow).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });
});
