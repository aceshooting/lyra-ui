import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-pdf-viewer.js';
import type { LyraPdfAnnotation, LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { nextFrame, twoFrames } from '../../../../test/frames.js';

const PAGE_TEXTS = ['alpha beta alpha', 'gamma alpha delta'];

class FakeTextLayer {
  constructor(private readonly options: { container: HTMLElement; textContentSource?: unknown }) {}
  async render(): Promise<void> {
    const source = this.options.textContentSource as ReadableStream<{ items: { str: string }[] }> | undefined;
    const words: string[] = [];
    if (source && typeof source.getReader === 'function') {
      const reader = source.getReader();
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        for (const item of result.value.items) words.push(item.str);
      }
    }
    const doc = this.options.container.ownerDocument;
    for (const word of words) {
      const span = doc.createElement('span');
      span.textContent = word;
      this.options.container.append(span, doc.createTextNode(' '));
    }
  }
  cancel(): void {}
}

function stream(text: string): ReadableStream<unknown> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue({ items: text.split(' ').map((str) => ({ str, hasEOL: false })), styles: {} });
      controller.close();
    },
  });
}

interface DocOptions {
  readonly pages?: readonly string[];
  readonly widgets?: () => Promise<unknown>;
  readonly getOutline?: () => Promise<unknown>;
  readonly getPage?: (page: number) => Promise<unknown> | undefined;
}

function fakeDocument(options: DocOptions = {}) {
  const pages = options.pages ?? PAGE_TEXTS;
  const page = (pageNumber: number) => ({
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 300 * scale, scale, transform: [scale, 0, 0, -scale, 0, 300 * scale] }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    streamTextContent: () => stream(pages[pageNumber - 1] ?? ''),
    getTextContent: () => Promise.resolve({ items: [] }),
    getAnnotations: options.widgets ?? (() => Promise.resolve([])),
  });
  return {
    numPages: pages.length,
    getPage: (pageNumber: number) => options.getPage?.(pageNumber) ?? Promise.resolve(page(pageNumber)),
    getOutline: options.getOutline ?? (() => Promise.resolve(null)),
    getDestination: () => Promise.resolve([0]),
    getPageIndex: () => Promise.resolve(0),
    page,
  };
}

function install(el: LyraPdfViewer, docs: unknown[]): void {
  let next = 0;
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    getDocument: () => ({ promise: Promise.resolve(docs[Math.min(next++, docs.length - 1)]) }),
    GlobalWorkerOptions: { workerSrc: '' },
    TextLayer: FakeTextLayer,
  });
}

function rows(el: LyraPdfViewer): ShadowRoot {
  return el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
}

async function open(el: LyraPdfViewer, ...docs: unknown[]): Promise<void> {
  install(el, docs.length ? docs : [fakeDocument()]);
  el.data = new ArrayBuffer(8);
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="text-layer"] span'), 'page text layer');
  await el.updateComplete;
}

interface Internals {
  loadState: { kind: string };
  signatureRequest?: { open: boolean; opener: HTMLElement | null };
  signatureDrawn: boolean;
  commentEditor?: unknown;
  commentOpener: HTMLElement | null;
  lastTextSelection?: Range;
  drawingController?: { drawing: boolean };
  textLayerContainers: Map<number, HTMLElement>;
  pageCanvases: Map<number, HTMLCanvasElement>;
  openSignatureDialog(page: number, rect: readonly number[], field: string | undefined, opener?: HTMLElement | null): void;
  openCommentEditor(target: { page: number; point: readonly number[] } | { id: string }): void;
  cancelSignature(): void;
  computeSelectionAnchor(range: Range): { kind: string; quote?: string } | null;
  applyAnchor(anchor: unknown): Promise<boolean>;
}

const internals = (el: LyraPdfViewer): Internals => el as unknown as Internals;

const sample: LyraPdfAnnotation[] = [
  { id: 'h1', kind: 'highlight', page: 1, rects: [[10, 250, 60, 270]], text: 'Quarterly' },
  { id: 'r1', kind: 'rect', page: 1, rect: [100, 100, 150, 140] },
  { id: 'n1', kind: 'note', page: 1, point: [40, 60], text: 'Check this' },
];

function outside(): HTMLInputElement {
  const input = document.createElement('input');
  input.setAttribute('aria-label', 'Outside');
  document.body.append(input);
  return input;
}

describe('lr-pdf-viewer hardening', () => {
  afterEach(async () => {
    await resetMouse();
    document.querySelectorAll('body > input, body > button').forEach((node) => node.remove());
  });

  it('settles updateComplete after the lazily registered signature children and never strands a dialog dismissed before it opens', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect" .annotations=${sample}></lr-pdf-viewer>`);
    await open(el);
    internals(el).openSignatureDialog(1, [10, 10, 50, 40], undefined);
    await el.updateComplete;
    expect(customElements.get('lr-dialog') !== undefined && customElements.get('lr-signature-pad') !== undefined).to.equal(true);
    // Dismissed in the same task it was requested: the dialog never shows, so never hides.
    internals(el).signatureRequest = undefined;
    await el.updateComplete;
    internals(el).openSignatureDialog(1, [10, 10, 50, 40], undefined);
    internals(el).cancelSignature();
    await el.updateComplete;
    await twoFrames();
    expect(internals(el).signatureRequest === undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-dialog') === null).to.equal(true);
    expect(el.annotations.length).to.equal(3);
    expect(el.deleteAnnotation('r1')).to.equal(true);
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'z', code: 'KeyZ', ctrlKey: true, metaKey: navigator.platform.startsWith('Mac'), bubbles: true, composed: true, cancelable: true,
    }));
    expect(el.annotations.length).to.equal(3);
  });

  it('keeps internal dialog, signature pad and form control events inside the viewer', async () => {
    const widgets = () => Promise.resolve([
      { annotationType: 20, fieldType: 'Tx', fieldName: 'name', fieldValue: '', rect: [10, 260, 110, 280] },
      { annotationType: 20, fieldType: 'Sig', fieldName: 'signer', rect: [10, 100, 190, 140] },
    ]);
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    const leaked: string[] = [];
    const types = ['lr-show', 'lr-after-show', 'lr-initial-focus', 'lr-request-close', 'lr-close-request', 'lr-hide', 'lr-after-hide', 'lr-close', 'lr-change', 'lr-clear', 'input', 'change'];
    for (const type of types) el.addEventListener(type, () => leaked.push(type));
    await open(el, fakeDocument({ widgets }));
    await waitUntil(() => rows(el).querySelector('[part~="form-field-text"]'), 'form fields');
    const text = rows(el).querySelector<HTMLInputElement>('[part~="form-field-text"]')!;
    const fieldInput = oneEvent(el, 'lr-form-field-input');
    text.value = 'Ada';
    text.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    text.dispatchEvent(new Event('change', { bubbles: true }));
    expect((await fieldInput).detail.value).to.equal('Ada');
    rows(el).querySelector<HTMLButtonElement>('[part~="form-field-signature"]')!.click();
    await waitUntil(() => (el.shadowRoot!.querySelector('lr-dialog') as { open?: boolean } | null)?.open === true, 'dialog open');
    const pad = el.shadowRoot!.querySelector('lr-signature-pad')!;
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    el.shadowRoot!.querySelector<HTMLButtonElement>('.signature-actions button')!.click();
    await waitUntil(() => !el.shadowRoot!.querySelector('lr-dialog'), 'dialog closes');
    expect(leaked).to.deep.equal([]);
  });

  it('clears the signature session state on disconnect', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="signature"></lr-pdf-viewer>`);
    await open(el);
    internals(el).openSignatureDialog(1, [10, 10, 50, 40], undefined);
    internals(el).signatureDrawn = true;
    await el.updateComplete;
    el.remove();
    expect(internals(el).signatureDrawn).to.equal(false);
  });

  it('keeps the selection range and search marks intact while anchoring a selection', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el);
    expect(await el.search('alpha')).to.equal(3);
    const container = internals(el).textLayerContainers.get(1)!;
    await waitUntil(() => container.querySelectorAll('mark[part~="search-match"]').length === 2, 'page one marks');
    const spans = container.querySelectorAll('span');
    const range = document.createRange();
    range.setStart(spans[0]!.querySelector('mark')!.firstChild!, 0);
    range.setEnd(spans[1]!.firstChild!, 4);
    const anchor = internals(el).computeSelectionAnchor(range);
    expect(anchor?.quote).to.equal('alpha beta');
    expect(range.toString()).to.equal('alpha beta');
    expect(internals(el).lastTextSelection?.toString()).to.equal('alpha beta');
    expect(container.querySelectorAll('mark[part~="search-match"]').length).to.equal(2);
    expect(await internals(el).applyAnchor({ kind: 'text-quote', quote: 'alpha delta', page: 2 })).to.equal(true);
    expect(rows(el).querySelectorAll('mark[part~="search-match"]').length).to.equal(2 + (internals(el).textLayerContainers.has(2) ? 1 : 0));
  });

  it('answers search and anchors only for the current source after a same-task swap', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el, fakeDocument(), fakeDocument({ pages: ['zeta'] }));
    expect(await el.search('alpha')).to.equal(3);
    el.data = new ArrayBuffer(4);
    expect(await el.search('alpha')).to.equal(0);
    await el.updateComplete;
    await waitUntil(() => internals(el).loadState.kind === 'ready' && rows(el).querySelector('[part="text-layer"] span')?.textContent === 'zeta');

    el.data = new ArrayBuffer(2);
    expect(await internals(el).applyAnchor({ kind: 'page', page: 1 })).to.equal(false);
  });

  it('drops an outline and a thumbnail that settle after a same-task source swap', async () => {
    let releaseOutline!: (value: unknown) => void;
    let releasePage!: (value: unknown) => void;
    let holdPage = false;
    const first = fakeDocument({
      getOutline: () => new Promise((resolve) => { releaseOutline = resolve; }),
      getPage: () => holdPage ? new Promise((resolve) => { releasePage = resolve; }) : undefined,
    });
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el, first, fakeDocument());
    const outline = el.getOutline();
    holdPage = true;
    const thumbnail = el.renderPageThumbnail(1, document.createElement('canvas'));
    // Hold the replacement's load so the outgoing document stays in its ready state while the
    // newly assigned source is current, as it does until the replacement starts.
    (el as unknown as { load(): Promise<void> }).load = async () => {};
    el.data = new ArrayBuffer(4);
    await el.updateComplete;
    expect(internals(el).loadState.kind).to.equal('ready');
    releaseOutline([{ title: 'Stale', dest: null, items: [] }]);
    releasePage(first.page(1));
    expect(await outline).to.deep.equal([]);
    expect(await thumbnail).to.equal(false);
  });

  it('moves the active search mark across pages and keeps it painted first', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="height: 2000px; --lr-pdf-viewer-height: 2000px"></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => internals(el).textLayerContainers.size === 2 && rows(el).querySelectorAll('[part="text-layer"] span').length === 6, 'both pages mounted');
    expect(await el.search('alpha')).to.equal(3);
    await el.searchNext();
    await el.searchNext();
    await waitUntil(() => internals(el).textLayerContainers.get(2)!.querySelector('mark[part~="search-match-active"]'), 'page two active');
    expect(internals(el).textLayerContainers.get(1)!.querySelectorAll('mark[part~="search-match-active"]').length).to.equal(0);
    expect(rows(el).querySelectorAll('mark[part~="search-match-active"]').length).to.equal(1);
  });

  it('abandons a keyboard draft when its surface loses focus and ends an uncaptured stroke released outside', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink"></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => rows(el).querySelector('[part="annotation-surface"]'), 'surface');
    await el.updateComplete;
    const surface = rows(el).querySelector<HTMLElement>('[part="annotation-surface"]')!;
    await focusByKeyboard(surface);
    await sendKeys({ press: 'Enter' });
    expect(internals(el).drawingController!.drawing).to.equal(true);
    await focusByKeyboard(outside());
    expect(internals(el).drawingController!.drawing).to.equal(false);

    surface.setPointerCapture = () => { throw new DOMException('Pointer unavailable', 'NotFoundError'); };
    const box = surface.getBoundingClientRect();
    const pointer = (target: EventTarget, type: string, x: number, init: PointerEventInit = {}) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, composed: true, cancelable: true, button: 0, buttons: 1, isPrimary: true, pointerId: 7, pointerType: 'mouse',
      clientX: box.left + x, clientY: box.top + x, ...init,
    }));
    pointer(surface, 'pointerdown', 10);
    pointer(surface, 'pointermove', 40);
    // The release happened where no listener saw it; the next move reports no pressed button.
    pointer(document, 'pointermove', 60, { buttons: 0 });
    expect(internals(el).drawingController!.drawing).to.equal(false);
    expect(el.annotations.length).to.equal(1);
  });

  it('keeps an ink stroke where it was drawn when the zoom changes under the pen', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink"></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => rows(el).querySelector('[part="annotation-surface"]'), 'surface');
    const surface = rows(el).querySelector<HTMLElement>('[part="annotation-surface"]')!;
    surface.setPointerCapture = () => {};
    const pointer = (type: string, x: number, y: number) => {
      const box = surface.getBoundingClientRect();
      surface.dispatchEvent(new PointerEvent(type, {
        bubbles: true, composed: true, cancelable: true, button: 0, buttons: 1, isPrimary: true, pointerId: 7, pointerType: 'mouse',
        clientX: box.left + x, clientY: box.top + y,
      }));
    };
    const draft = () => surface.querySelector('[part="annotation-draft"]')!.getAttribute('d')!;
    pointer('pointerdown', 40, 60);
    pointer('pointermove', 80, 90);
    expect(draft()).to.equal('M40.00 60.00L80.00 90.00');
    el.zoom = 2;
    await waitUntil(() => surface.getBoundingClientRect().width === 400, 'the page takes the new zoom');
    expect(draft()).to.equal('M80.00 120.00L160.00 180.00');
    pointer('pointermove', 200, 240);
    pointer('pointerup', 200, 240);
    expect(el.annotations[0]!.strokes).to.deep.equal([[[40, 240], [80, 210], [100, 180]]]);
  });

  it('abandons a stroke and releases the canvas of a page that scrolls out of the mounted window', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect" max-height="120px" data-lr-motion="reduce"></lr-pdf-viewer>`);
    await open(el, fakeDocument({ pages: Array.from({ length: 40 }, (_, index) => `page ${index + 1}`) }));
    el.shadowRoot!.querySelector('lr-virtual-list')!.overscan = 0;
    await waitUntil(() => rows(el).querySelector('[part="annotation-surface"]'), 'surface');
    const surface = rows(el).querySelector<HTMLElement>('[part="annotation-surface"]')!;
    surface.setPointerCapture = () => { throw new DOMException('Pointer unavailable', 'NotFoundError'); };
    const box = surface.getBoundingClientRect();
    surface.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, cancelable: true, button: 0, buttons: 1, isPrimary: true, pointerId: 7, pointerType: 'mouse',
      clientX: box.left + 10, clientY: box.top + 10,
    }));
    expect(internals(el).drawingController!.drawing).to.equal(true);
    const canvas = internals(el).pageCanvases.get(1)!;
    expect(canvas.width).to.be.greaterThan(0);
    // A row holding focus stays mounted; focus taken elsewhere lets the page leave mid-stroke.
    await focusByKeyboard(outside());
    expect(internals(el).drawingController!.drawing).to.equal(true);
    expect(await el.goToPage(30)).to.equal(true);
    await waitUntil(() => !internals(el).pageCanvases.has(1), 'page one unmounted');
    expect(internals(el).drawingController!.drawing).to.equal(false);
    expect([canvas.width, canvas.height]).to.deep.equal([0, 0]);
  });

  it('records an opener from another realm after adoption into a frame', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="signature"></lr-pdf-viewer>`);
    try {
      await open(el);
      const frame = iframe.contentDocument!;
      frame.body.append(el);
      await waitUntil(() => internals(el).loadState.kind === 'ready', 'reloaded in the frame');
      const button = frame.createElement('button');
      button.textContent = 'Opener';
      frame.body.append(button);
      button.focus();
      internals(el).openSignatureDialog(1, [10, 10, 50, 40], undefined);
      expect(internals(el).signatureRequest?.opener === button).to.equal(true);
      internals(el).signatureRequest = undefined;
      internals(el).openCommentEditor({ page: 1, point: [10, 10] });
      expect(internals(el).commentOpener === button).to.equal(true);
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it('keeps the roving annotation stop on the last focused target', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate active-annotation-id="h1"></lr-pdf-viewer>`);
    el.annotations = sample;
    await open(el);
    await waitUntil(() => rows(el).querySelectorAll('[part~="annotation"]').length === 3);
    const targets = () => [...rows(el).querySelectorAll<HTMLButtonElement>('[part~="annotation"]')];
    await focusByKeyboard(targets()[0]!);
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    await waitUntil(() => targets()[1]!.tabIndex === 0, 'stop follows focus');
    expect(targets().map((target) => target.tabIndex)).to.deep.equal([-1, 0, -1]);
    el.activeAnnotationId = 'n1';
    await el.updateComplete;
    await waitUntil(() => targets()[2]!.tabIndex === 0, 'host activation moves the stop');
  });

  it('never takes focus back when the comment editor closes while focus is elsewhere', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="note"></lr-pdf-viewer>`);
    await open(el);
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    document.body.append(opener);
    await focusByKeyboard(opener);
    internals(el).openCommentEditor({ page: 1, point: [10, 10] });
    await waitUntil(() => deepActiveElementIn(document)?.localName === 'textarea', 'editor focused');
    const elsewhere = outside();
    await focusByKeyboard(elsewhere);
    el.annotate = false;
    await el.updateComplete;
    await twoFrames();
    expect(deepActiveElementIn(document) === elsewhere).to.equal(true);
  });

  it('does not repair deletion focus that has already moved elsewhere', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    el.annotations = sample;
    await open(el);
    await waitUntil(() => rows(el).querySelectorAll('[part~="annotation"]').length === 3);
    const target = rows(el).querySelector<HTMLButtonElement>('[part~="annotation"]')!;
    await focusByKeyboard(target);
    const elsewhere = outside();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, composed: true, cancelable: true }));
    elsewhere.focus();
    await el.updateComplete;
    await twoFrames();
    expect(el.annotations.length).to.equal(2);
    expect(deepActiveElementIn(document) === elsewhere).to.equal(true);
  });

  it('paints the comment field and AcroForm fields with control tokens and gates hover on editable fields', async () => {
    const widgets = () => Promise.resolve([
      { annotationType: 20, fieldType: 'Tx', fieldName: 'locked', fieldValue: 'x', readOnly: true, rect: [10, 260, 110, 280] },
      { annotationType: 20, fieldType: 'Btn', checkBox: true, fieldName: 'off', readOnly: true, rect: [10, 230, 24, 244] },
    ]);
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate forms></lr-pdf-viewer>`);
    await open(el, fakeDocument({ widgets }));
    const probe = document.createElement('div');
    probe.style.borderColor = 'var(--lr-color-border)';
    probe.style.backgroundColor = 'var(--lr-color-surface)';
    el.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe);
    internals(el).openCommentEditor({ page: 1, point: [10, 10] });
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector('[part="comment-editor"] textarea')!;
    expect(getComputedStyle(textarea).backgroundColor).to.equal(expected.backgroundColor);
    expect(getComputedStyle(textarea).borderTopColor).to.equal(expected.borderTopColor);
    await waitUntil(() => rows(el).querySelector('[part~="form-field-checkbox"]'), 'form fields');
    const text = rows(el).querySelector<HTMLElement>('[part~="form-field-text"]')!;
    const checkbox = rows(el).querySelector<HTMLElement>('[part~="form-field-checkbox"]')!;
    expect(getComputedStyle(text).borderTopColor).to.equal(expected.borderTopColor);
    const checkboxBorder = getComputedStyle(checkbox).borderTopColor;
    await hoverUntilMatched(checkbox, ':hover');
    expect(getComputedStyle(checkbox).borderTopColor).to.equal(checkboxBorder);
    await hoverUntilMatched(text, ':hover');
    expect(getComputedStyle(text).borderTopColor).to.equal(expected.borderTopColor);
  });

  it('forwards .strings to the signature dialog, pad and page highlight layers', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="signature"></lr-pdf-viewer>`);
    el.strings = { clear: 'Effacer', close: 'Fermer' };
    await open(el);
    await waitUntil(() => rows(el).querySelector('lr-highlight-layer'));
    expect((rows(el).querySelector('lr-highlight-layer') as unknown as { strings: Record<string, unknown> }).strings['close']).to.equal('Fermer');
    internals(el).openSignatureDialog(1, [10, 10, 50, 40], undefined);
    await el.updateComplete;
    const pad = el.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { updateComplete: Promise<unknown> };
    await pad.updateComplete;
    expect(pad.shadowRoot!.querySelector('[part="clear-button"]')!.textContent!.trim()).to.equal('Effacer');
    expect((el.shadowRoot!.querySelector('lr-dialog') as unknown as { strings: Record<string, unknown> }).strings['close']).to.equal('Fermer');
  });

  it('releases page canvas backing stores when the document is torn down', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el);
    const canvases = [...internals(el).pageCanvases.values()];
    expect(canvases.length).to.be.greaterThan(0);
    expect(canvases[0]!.width).to.be.greaterThan(0);
    el.remove();
    await waitUntil(() => internals(el).loadState.kind === 'idle', 'teardown');
    expect(canvases.map((canvas) => canvas.width + canvas.height)).to.deep.equal(canvases.map(() => 0));
  });
  it('keeps toolbar focus on the viewer region when a load replaces the toolbar', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
    expect(next.disabled).to.equal(false);
    await focusByKeyboard(next);
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
      getDocument: () => ({ promise: new Promise(() => {}), destroy: () => Promise.resolve() }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: FakeTextLayer,
    });
    el.data = new ArrayBuffer(16);
    await waitUntil(() => internals(el).loadState.kind === 'loading', 'second load starts');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="next-button"]') === null).to.equal(true);
    expect(el.shadowRoot!.activeElement === base).to.equal(true);
    await focusByKeyboard(outside());
    expect(base.hasAttribute('tabindex')).to.equal(false);
  });

  type DialogElement = HTMLElement & { open: boolean; updateComplete: Promise<unknown>; close(reason?: string): Promise<void> };
  const signatureWidgets = () => Promise.resolve([
    { annotationType: 20, fieldType: 'Sig', fieldName: 'signer', rect: [10, 100, 190, 140] },
  ]);
  async function openSignature(): Promise<{ el: LyraPdfViewer; sign: HTMLButtonElement; dialog: DialogElement }> {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument({ widgets: signatureWidgets }));
    await waitUntil(() => rows(el).querySelector('[part~="form-field-signature"]'), 'signature field');
    const sign = rows(el).querySelector<HTMLButtonElement>('[part~="form-field-signature"]')!;
    sign.focus();
    sign.click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-dialog') as DialogElement;
    await waitUntil(() => dialog.open === true, 'dialog open');
    await dialog.updateComplete;
    await waitUntil(() => {
      const active = deepActiveElementIn(document);
      return active !== null && active !== sign && active !== document.body;
    }, 'focus enters the dialog');
    return { el, sign, dialog };
  }
  async function drawSignature(el: LyraPdfViewer): Promise<void> {
    const pad = el.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { strokes: unknown };
    pad.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    await el.updateComplete;
  }

  it('closes the signature dialog through its own lifecycle and returns focus to the field', async () => {
    for (const action of ['cancel', 'place'] as const) {
      const { el, sign, dialog } = await openSignature();
      if (action === 'place') await drawSignature(el);
      let closedWhileMounted = false;
      dialog.addEventListener('lr-after-hide', () => { closedWhileMounted = dialog.isConnected; }, { once: true });
      const selector = action === 'place' ? '[data-action="place-signature"]' : '.signature-actions button';
      el.shadowRoot!.querySelector<HTMLButtonElement>(selector)!.click();
      await waitUntil(() => el.shadowRoot!.querySelector('lr-dialog') === null, 'dialog closes');
      await twoFrames();
      expect(closedWhileMounted, action).to.equal(true);
      expect(deepActiveElementIn(document) === sign, `${action}: focus is back on the field`).to.equal(true);
    }
  });

  it('places nothing from a dismissed dialog and gives the next request an empty pad', async () => {
    const { el, sign, dialog } = await openSignature();
    await drawSignature(el);
    let created = 0;
    el.addEventListener('lr-annotation-create-request', () => created++);
    const firstPad = el.shadowRoot!.querySelector('lr-signature-pad');
    const place = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!;
    void dialog.close('escape');
    // The dialog is still playing its exit: its button is there, its request is over.
    place.click();
    expect(created).to.equal(0);
    sign.click();
    await el.updateComplete;
    const pad = el.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { strokes: readonly unknown[] };
    expect(pad === firstPad, 'a new pad').to.equal(false);
    expect(pad.strokes.length).to.equal(0);
    expect(internals(el).signatureRequest?.open).to.equal(true);
    await twoFrames();
    expect((el.shadowRoot!.querySelector('lr-dialog') as DialogElement).open).to.equal(true);
  });

  it('stays silent for document queries made on a just-removed viewer', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el, fakeDocument({ getOutline: () => Promise.resolve([{ title: 'One', dest: null, items: [] }]) }));
    expect(await el.search('alpha')).to.equal(3);
    const events: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => events.push((event as CustomEvent).detail));
    el.remove();
    // Same task as the removal: the loaded document and its page text are still in memory.
    const results = await Promise.all([
      el.search('alpha'), el.searchNext(), el.searchPrevious(), el.getOutline(), el.renderPageThumbnail(1, document.createElement('canvas')),
    ]);
    expect(results).to.deep.equal([0, false, false, [], false]);
    expect(events).to.deep.equal([]);
  });

  it('drops an outline whose answer settles just before the viewer is removed', async () => {
    let release!: (value: unknown) => void;
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el, fakeDocument({ getOutline: () => new Promise((resolve) => { release = resolve; }) }));
    const outline = el.getOutline();
    release([{ title: 'Stale', dest: null, items: [] }]);
    el.remove();
    expect(await outline).to.deep.equal([]);
  });

  it('does not step through the outgoing document after a same-task source swap', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el, fakeDocument(), fakeDocument({ pages: ['zeta'] }));
    expect(await el.search('alpha')).to.equal(3);
    const steps: number[] = [];
    el.addEventListener('lr-search-change', (event) => steps.push((event as CustomEvent<{ activeIndex: number }>).detail.activeIndex));
    el.data = new ArrayBuffer(4);
    const stepped = [el.searchNext(), el.searchPrevious()];
    expect(steps).to.deep.equal([]);
    expect(await Promise.all(stepped)).to.deep.equal([false, false]);
  });

  it('reserves the search-mark budget for the page holding the active match', async () => {
    // Each match spans several text runs, so page one alone can spend the whole mark budget.
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="height: 2000px; --lr-pdf-viewer-height: 2000px"></lr-pdf-viewer>`);
    const first = Array.from({ length: 120 }, () => 'xx yy zz').join(' ');
    await open(el, fakeDocument({ pages: [first, 'xx yy zz tail'] }));
    const container = (page: number): HTMLElement | undefined => internals(el).textLayerContainers.get(page);
    const runs = (page: number): number => container(page)?.querySelectorAll('span').length ?? 0;
    await waitUntil(() => runs(1) === 360 && runs(2) === 4, 'both pages mounted');
    expect(await el.search('xx yy zz')).to.equal(121);
    expect(await el.searchPrevious()).to.equal(true);
    const activeMarks = (): number => container(2)?.querySelectorAll('mark[part~="search-match-active"]').length ?? 0;
    const total = (): number => rows(el).querySelectorAll('mark[part~="search-match"]').length;
    await waitUntil(() => activeMarks() > 0, 'active match painted');
    expect(total()).to.be.at.most(200);

    el.zoom = 0.9;
    await el.updateComplete;
    // wait-reason: lets the zoom tear the old pages down first, so the poll below sees the remount.
    await aTimeout(200);
    await waitUntil(() => runs(1) === 360 && runs(2) === 4, 'both pages remounted');
    await twoFrames();
    expect(activeMarks(), 'after a zoom').to.be.greaterThan(0);
    expect(total()).to.be.at.most(200);

    el.highlights = [
      { id: 'one', anchor: { kind: 'text-quote', quote: 'xx', page: 1 } },
      { id: 'two', anchor: { kind: 'text-quote', quote: 'tail', page: 2 } },
    ];
    await el.updateComplete;
    await twoFrames();
    expect(activeMarks(), 'after resolving highlights').to.be.greaterThan(0);
    expect(total()).to.be.at.most(200);
  });

  it('draws each page once more, not without end, when its rows outlive a release of the document', async () => {
    let drawn = 0;
    let limit = Infinity;
    const doc = fakeDocument();
    const getPage = (number: number) => {
      const page = doc.page(number);
      return Promise.resolve({ ...page, getViewport: (options?: { scale?: number }) => {
        // Ends the cycle that this test is about, which would never let the page go on.
        if (++drawn > limit) throw new Error('drawn too often');
        return page.getViewport(options);
      } });
    };
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate .annotations=${sample}></lr-pdf-viewer>`);
    await open(el, { ...doc, getPage });
    await waitUntil(() => rows(el).querySelector('[part~="annotation-layer"]'), 'annotation layer');
    await twoFrames();
    drawn = 0;
    limit = 200;
    // What a move into another document does while the list still shows the old rows.
    (el as unknown as { renderer: { releasePages(): void } }).renderer.releasePages();
    (el.shadowRoot!.querySelector('lr-virtual-list') as unknown as { requestUpdate(name: string): void }).requestUpdate('renderItem');
    await twoFrames();
    await twoFrames();
    expect(drawn).to.be.within(1, 20);
    expect(internals(el).pageCanvases.size).to.equal(2);
  });

  describe('moved within the document', () => {
    /** Pages and form fields arrive a frame late, as from a worker. */
    async function movable(template: ReturnType<typeof html>, options: DocOptions & { text?: boolean } = {}) {
      const from = await fixture<HTMLElement>(html`<div>${template}</div>`);
      const to = await fixture<HTMLElement>(html`<div></div>`);
      const el = from.firstElementChild as LyraPdfViewer;
      const calls = { page: 0, render: 0, cancel: 0 };
      const doc = fakeDocument(options);
      install(el, [{
        ...doc,
        getPage: async (number: number) => {
          calls.page++;
          await nextFrame();
          const { streamTextContent, ...page } = doc.page(number);
          return {
            ...page,
            ...(options.text === false ? {} : { streamTextContent }),
            render: () => { calls.render++; return { promise: Promise.resolve(), cancel: () => { calls.cancel++; } }; },
          };
        },
      }]);
      el.data = new ArrayBuffer(8);
      await waitUntil(() => internals(el).pageCanvases.size > 0 && calls.render >= internals(el).pageCanvases.size, 'pages drawn');
      return {
        el, calls,
        async move() {
          Object.assign(calls, { page: 0, render: 0, cancel: 0 });
          to.append(el);
          await waitUntil(() => calls.render >= internals(el).pageCanvases.size, 'pages drawn again');
          for (let frame = 0; frame < 6; frame++) await nextFrame();
        },
      };
    }

    it('draws each page once and keeps its form fields', async () => {
      const widgets = async () => {
        await nextFrame();
        return [{ annotationType: 20, fieldType: 'Tx', fieldName: 'name', fieldValue: '', rect: [10, 260, 110, 280] }];
      };
      const { el, calls, move } = await movable(html`<lr-pdf-viewer forms annotate .annotations=${sample}></lr-pdf-viewer>`, { widgets });
      const field = () => rows(el).querySelector('[part~="form-field-text"]');
      await waitUntil(field, 'form field');
      const before = field();
      await move();
      expect(calls).to.deep.equal({ page: 2, render: 2, cancel: 0 });
      expect(field() === before, 'the same field').to.equal(true);
      el.strings = { pdfViewerPageHighlights: 'Marks' };
      await el.updateComplete;
      await twoFrames();
      expect(calls.render, 'after an unrelated update').to.equal(2);
    });

    it('closes its signature dialog', async () => {
      const { el, move } = await movable(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
      internals(el).openSignatureDialog(1, [10, 10, 100, 50], undefined);
      await waitUntil(() => (el.shadowRoot!.querySelector('lr-dialog') as { open?: boolean } | null)?.open === true, 'dialog open');
      await move();
      expect(el.shadowRoot!.querySelector('lr-dialog') === null).to.equal(true);
    });

    it('keeps the highlights of a scanned page', async () => {
      const highlights = [
        { id: 'page', anchor: { kind: 'page', page: 1 } },
        { id: 'region', anchor: { kind: 'region', page: 1, rect: { x: 10, y: 10, width: 20, height: 20 } } },
      ];
      const { el, move } = await movable(html`<lr-pdf-viewer .highlights=${highlights}></lr-pdf-viewer>`, { text: false });
      const items = () => rows(el).querySelector('lr-highlight-layer')!.items.length;
      await waitUntil(() => items() === 2, 'highlights shown');
      await move();
      expect(items()).to.equal(2);
    });

    it('keeps its page and reports no page change', async () => {
      const { el, move } = await movable(html`<lr-pdf-viewer style="width: 500px; height: 350px"></lr-pdf-viewer>`, { pages: ['1', '2', '3', '4', '5'] });
      expect(await el.goToPage(3)).to.equal(true);
      for (let frame = 0; frame < 12; frame++) await nextFrame();
      const changes: number[] = [];
      el.addEventListener('lr-page-change', (event) => changes.push(event.detail.page));
      await move();
      expect(el.page).to.equal(3);
      expect(changes).to.deep.equal([]);
      const scroller = rows(el).querySelector('[part="base"]')!.getBoundingClientRect();
      const page = internals(el).pageCanvases.get(3)!.getBoundingClientRect();
      expect(page.top < scroller.bottom && page.bottom > scroller.top, 'page 3 is in view').to.equal(true);
    });
  });
});
