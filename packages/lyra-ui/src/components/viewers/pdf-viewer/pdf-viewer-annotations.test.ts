import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-pdf-viewer.js';
import type { LyraPdfAnnotation, LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { announcementTexts } from '../../../../test/graph-test-support.js';
import { roundedCenterOf } from '../../../../test/geometry.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';

const PAGE_TEXT = 'Quarterly revenue grew strongly';

class FakeTextLayer {
  constructor(private readonly options: { container: HTMLElement }) {}
  async render(): Promise<void> {
    const doc = this.options.container.ownerDocument;
    for (const word of PAGE_TEXT.split(' ')) {
      const span = doc.createElement('span');
      span.textContent = word;
      this.options.container.append(span, doc.createTextNode(' '));
    }
  }
  cancel(): void {}
}

interface FakePageOptions {
  readonly rotated?: boolean;
  readonly widgets?: () => Promise<unknown>;
  readonly renders?: Record<string, unknown>[];
}

function fakePage(options: FakePageOptions = {}) {
  return {
    // A 200 x 300 point page; the rotated variant is a quarter turn whose transform swaps axes.
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => options.rotated
      ? { width: 300 * scale, height: 200 * scale, scale, transform: [0, scale, scale, 0, 0, 0] }
      : { width: 200 * scale, height: 300 * scale, scale, transform: [scale, 0, 0, -scale, 0, 300 * scale] },
    render: (renderOptions: Record<string, unknown>) => {
      options.renders?.push(renderOptions);
      return { promise: Promise.resolve(), cancel: () => {} };
    },
    streamTextContent: () => new ReadableStream({ start(controller) { controller.close(); } }),
    getTextContent: () => Promise.resolve({ items: [] }),
    getAnnotations: options.widgets ?? (() => Promise.resolve([])),
  };
}

function fakeDocument(pages: number, options: FakePageOptions = {}) {
  return { numPages: pages, getPage: () => Promise.resolve(fakePage(options)) };
}

function install(el: LyraPdfViewer, doc: unknown): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    getDocument: () => ({ promise: Promise.resolve(doc) }),
    GlobalWorkerOptions: { workerSrc: '' },
    TextLayer: FakeTextLayer,
  });
}

let restoreFetch: (() => void) | undefined;
function stubFetch(): void {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve({
    ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  } as Response)) as typeof window.fetch;
  restoreFetch = () => { window.fetch = original; };
}

function rows(el: LyraPdfViewer): ShadowRoot {
  return el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
}

async function open(el: LyraPdfViewer, doc: unknown = fakeDocument(2)): Promise<void> {
  install(el, doc);
  stubFetch();
  el.src = 'https://example.test/annotations.pdf';
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="text-layer"] span'), 'page text layer');
}

const sample: LyraPdfAnnotation[] = [
  { id: 'h1', kind: 'highlight', page: 1, rects: [[10, 250, 60, 270]], text: 'Quarterly' },
  { id: 'r1', kind: 'rect', page: 1, rect: [100, 100, 150, 140] },
  { id: 'n1', kind: 'note', page: 1, point: [40, 60], text: 'Check this' },
];

function toolbarButton(el: LyraPdfViewer, label: string): HTMLButtonElement {
  const button = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="annotation-tool"]')]
    .find((candidate) => candidate.textContent?.trim() === label);
  if (!button) throw new Error(`No annotation tool named ${label}`);
  return button;
}

function pointer(target: Element, type: string, x: number, y: number, init: PointerEventInit = {}): void {
  const box = target.getBoundingClientRect();
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, button: 0, isPrimary: true, pointerId: 7,
    clientX: box.left + x, clientY: box.top + y, ...init,
  }));
}

async function surface(el: LyraPdfViewer): Promise<HTMLElement> {
  await waitUntil(() => rows(el).querySelector('[part="annotation-surface"]'), 'drawing surface');
  // The annotation toolbar row renders in the same settle and moves the pages; measure after it.
  await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-toolbar"]'), 'annotation toolbar');
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return rows(el).querySelector<HTMLElement>('[part="annotation-surface"]')!;
}

describe('lr-pdf-viewer annotations', () => {
  afterEach(async () => {
    restoreFetch?.();
    restoreFetch = undefined;
    await resetMouse();
  });

  it('admits a validated frozen copy, paints each kind in viewport pixels and ignores same-array rebinds', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    const input = [...sample, { id: 'h1', kind: 'ink', page: 1, strokes: [[[0, 0]]] }, { id: 'bad', kind: 'rect', page: 1 }];
    el.annotations = input as LyraPdfAnnotation[];
    const admitted = el.annotations;
    expect(admitted.map((annotation) => annotation.id)).to.deep.equal(['h1', 'r1', 'n1']);
    expect(Object.isFrozen(admitted) && Object.isFrozen(admitted[0]!.rects![0])).to.equal(true);
    el.annotations = input as LyraPdfAnnotation[];
    expect(el.annotations).to.equal(admitted);
    await open(el);
    await waitUntil(() => rows(el).querySelector('[part="annotation-layer"]'), 'annotation paint');
    const highlight = rows(el).querySelector('[part~="annotation-highlight"]')!;
    // User space (10, 250)-(60, 270) on a 300pt-tall page at zoom 1 maps to x 10, y 30.
    expect([highlight.getAttribute('x'), highlight.getAttribute('y'), highlight.getAttribute('width')]).to.deep.equal(['10', '30', '50']);
    expect(rows(el).querySelectorAll('[part~="annotation"]').length).to.equal(3);
    expect(rows(el).querySelector('[part~="annotation-note"]')).to.exist;
  });

  it('keeps annotations in user space across zoom and maps them through a rotated page transform', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer .annotations=${sample}></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => rows(el).querySelector('[part~="annotation-rect"]'));
    el.zoom = 2;
    await waitUntil(() => rows(el).querySelector('[part~="annotation-rect"]')?.getAttribute('x') === '200', 'rect follows zoom');
    const rect = rows(el).querySelector('[part~="annotation-rect"]')!;
    expect([rect.getAttribute('y'), rect.getAttribute('width'), rect.getAttribute('height')]).to.deep.equal(['320', '100', '80']);
    expect(el.annotations[1]!.rect).to.deep.equal([100, 100, 150, 140]);

    const rotated = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer .annotations=${sample}></lr-pdf-viewer>`);
    await open(rotated, fakeDocument(1, { rotated: true }));
    await waitUntil(() => rows(rotated).querySelector('[part~="annotation-rect"]'));
    const turned = rows(rotated).querySelector('[part~="annotation-rect"]')!;
    // [0, s, s, 0] maps (x, y) to (y, x): the rect's axes swap.
    expect([turned.getAttribute('x'), turned.getAttribute('y'), turned.getAttribute('width'), turned.getAttribute('height')])
      .to.deep.equal(['100', '100', '40', '50']);
  });

  it('draws ink with a pointer through a cancelable request and never mutates the host array', async () => {
    const host: LyraPdfAnnotation[] = [];
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink" .annotations=${host}></lr-pdf-viewer>`);
    await open(el);
    const target = await surface(el);
    const created = oneEvent(el, 'lr-annotation-create-request');
    const changed = oneEvent(el, 'lr-annotation-change');
    pointer(target, 'pointerdown', 20, 30);
    pointer(target, 'pointermove', 60, 30);
    pointer(target, 'pointermove', 60, 90);
    pointer(target, 'pointerup', 60, 90);
    const request = (await created).detail;
    expect(request.source).to.equal('user');
    expect(request.annotation.kind).to.equal('ink');
    // Some engines truncate a synthetic event's clientX/Y to integers; allow that pixel.
    const expected = [[20, 270], [60, 270], [60, 210]];
    const stroke = (request.annotation as LyraPdfAnnotation).strokes![0]!;
    expect(stroke.length).to.equal(3);
    expect(stroke.every(([x, y], index) => Math.abs(x - expected[index]![0]!) <= 1 && Math.abs(y - expected[index]![1]!) <= 1), JSON.stringify(stroke)).to.equal(true);
    const change = (await changed).detail;
    expect(change.action).to.equal('create');
    expect(change.annotations).to.equal(el.annotations);
    expect(el.annotations.length).to.equal(1);
    expect(host.length).to.equal(0);
    await waitUntil(() => rows(el).querySelector('[part~="annotation-ink"]'), 'committed ink paints');
  });

  it('commits nothing when the request is prevented, or when a listener assigns annotations itself', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect"></lr-pdf-viewer>`);
    await open(el);
    const target = await surface(el);
    let changes = 0;
    el.addEventListener('lr-annotation-change', () => changes++);
    el.addEventListener('lr-annotation-create-request', (event) => event.preventDefault(), { once: true });
    pointer(target, 'pointerdown', 10, 10);
    pointer(target, 'pointerup', 80, 60);
    await el.updateComplete;
    expect(el.annotations.length).to.equal(0);
    const owned: LyraPdfAnnotation[] = [{ id: 'mine', kind: 'rect', page: 1, rect: [0, 0, 5, 5] }];
    el.addEventListener('lr-annotation-create-request', () => { el.annotations = owned; }, { once: true });
    pointer(target, 'pointerdown', 10, 10);
    pointer(target, 'pointerup', 80, 60);
    await el.updateComplete;
    expect(el.annotations.map((annotation) => annotation.id)).to.deep.equal(['mine']);
    expect(changes).to.equal(0);
  });

  it('abandons a stroke on pointercancel and on a lost capture', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink"></lr-pdf-viewer>`);
    await open(el);
    const target = await surface(el);
    let requests = 0;
    el.addEventListener('lr-annotation-create-request', () => requests++);
    for (const end of ['pointercancel', 'lostpointercapture']) {
      pointer(target, 'pointerdown', 20, 20);
      pointer(target, 'pointermove', 50, 50);
      expect(target.querySelector('[part~="annotation-draft"]')!.getAttribute('d')).to.not.equal('');
      pointer(target, end, 50, 50);
      expect(target.querySelector('[part~="annotation-draft"]')!.getAttribute('d')).to.equal('');
      pointer(target, 'pointerup', 50, 50);
    }
    expect(requests).to.equal(0);
  });

  it('drags a rectangle with a real mouse', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect"></lr-pdf-viewer>`);
    await open(el);
    const target = await surface(el);
    const box = target.getBoundingClientRect();
    let annotation: LyraPdfAnnotation | undefined;
    el.addEventListener('lr-annotation-create-request', (event) => { annotation = event.detail.annotation; }, { once: true });
    await sendMouse({ type: 'move', position: [Math.round(box.left + 20), Math.round(box.top + 40)] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round(box.left + 45), Math.round(box.top + 65)] });
    await sendMouse({ type: 'move', position: [Math.round(box.left + 70), Math.round(box.top + 90)] });
    await sendMouse({ type: 'up' });
    await waitUntil(() => annotation, 'rect created');
    expect(annotation!.kind).to.equal('rect');
    const [x1, y1, x2, y2] = annotation!.rect!;
    expect(Math.abs(x1 - 20) < 2 && Math.abs(x2 - 70) < 2 && Math.abs(y1 - 210) < 2 && Math.abs(y2 - 260) < 2, String(annotation!.rect)).to.equal(true);
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`draws a rectangle from the keyboard with physical arrows (${direction})`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div dir=${direction}><lr-pdf-viewer annotate annotation-tool="rect"></lr-pdf-viewer></div>`);
      const el = wrapper.querySelector('lr-pdf-viewer')!;
      await open(el);
      const target = await surface(el);
      await focusByKeyboard(target);
      const created = oneEvent(el, 'lr-annotation-create-request');
      await sendKeys({ press: 'Enter' });
      for (let index = 0; index < 10; index++) await sendKeys({ press: 'ArrowRight' });
      for (let index = 0; index < 10; index++) await sendKeys({ press: 'ArrowDown' });
      await sendKeys({ press: 'Enter' });
      expect((await created).detail.annotation.rect).to.deep.equal([100, 120, 120, 150]);
    });
  }

  for (const key of ['Enter', 'Escape']) {
    it(`leaves a keyboard rectangle active when a legacy IME owns ${key}`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect"></lr-pdf-viewer>`);
      await open(el);
      const target = await surface(el);
      await focusByKeyboard(target);
      await sendKeys({ press: 'Enter' });
      await sendKeys({ press: 'Shift+ArrowRight' });
      await sendKeys({ press: 'Shift+ArrowDown' });

      const composing = new KeyboardEvent('keydown', { key, keyCode: 229, bubbles: true, cancelable: true });
      expect(composing.isComposing).to.equal(false);
      expect(composing.keyCode).to.equal(229);
      target.dispatchEvent(composing);
      expect(composing.defaultPrevented).to.equal(false);
      expect(el.annotations.length).to.equal(0);

      await sendKeys({ press: 'Enter' });
      expect(el.annotations.map(({ kind }) => kind)).to.deep.equal(['rect']);
    });
  }

  it('places a note from the keyboard, collects its comment and supports undo and redo', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="note"></lr-pdf-viewer>`);
    await open(el);
    const target = await surface(el);
    await focusByKeyboard(target);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => deepActiveElementIn(document)?.localName === 'textarea', 'comment editor focused');
    await sendKeys({ type: 'Follow up' });
    const created = oneEvent(el, 'lr-annotation-create-request');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="comment-editor"] button')!.click();
    const { annotation } = (await created).detail;
    expect([annotation.kind, annotation.point, annotation.text]).to.deep.equal(['note', [100, 150], 'Follow up']);
    await el.updateComplete;

    const undone = oneEvent(el, 'lr-annotation-delete-request');
    expect(el.undo()).to.equal(true);
    expect((await undone).detail.source).to.equal('undo');
    expect(el.annotations.length).to.equal(0);
    expect(el.undo()).to.equal(false);
    const redone = oneEvent(el, 'lr-annotation-create-request');
    expect(el.redo()).to.equal(true);
    expect((await redone).detail.source).to.equal('redo');
    expect(el.annotations[0]!.text).to.equal('Follow up');
    await waitUntil(() => announcementTexts().some((text) => text.includes('Redone')), 'redo announced');

    // Ctrl+Z from the drawing surface undoes too; inside the comment field it stays the textarea's.
    await focusByKeyboard(await surface(el));
    await sendKeys({ press: 'Control+z' });
    await el.updateComplete;
    expect(el.annotations.length).to.equal(0);
  });

  it('roves annotation targets with arrows (mirrored under RTL), deletes with focus repair and clears with Escape', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl"><lr-pdf-viewer annotate></lr-pdf-viewer></div>`);
    const el = wrapper.querySelector('lr-pdf-viewer')!;
    el.annotations = sample;
    await open(el);
    await waitUntil(() => rows(el).querySelectorAll('[part~="annotation"]').length === 3);
    const targets = () => [...rows(el).querySelectorAll<HTMLButtonElement>('[part~="annotation"]')];
    expect(targets().map((target) => target.tabIndex)).to.deep.equal([0, -1, -1]);
    expect(targets()[0]!.getAttribute('aria-label')).to.equal('Highlight 1, page 1');
    expect(targets()[2]!.getAttribute('aria-description')).to.equal('Check this');
    await focusByKeyboard(targets()[0]!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(deepActiveElementIn(document) === targets()[1]).to.equal(true);
    const activated = oneEvent(el, 'lr-annotation-activate');
    await sendKeys({ press: 'Enter' });
    expect((await activated).detail.annotationId).to.equal('r1');
    await el.updateComplete;
    expect(targets()[1]!.getAttribute('aria-pressed')).to.equal('true');
    const deleted = oneEvent(el, 'lr-annotation-delete-request');
    await sendKeys({ press: 'Delete' });
    expect((await deleted).detail.annotation.id).to.equal('r1');
    await waitUntil(() => (deepActiveElementIn(document) as HTMLElement | null)?.dataset['annotationId'] === 'n1', 'focus moves to the next annotation');
    expect(el.activeAnnotationId).to.equal(null);
    el.activeAnnotationId = 'n1';
    await el.updateComplete;
    await sendKeys({ press: 'Escape' });
    expect(el.activeAnnotationId).to.equal(null);
  });

  it('activates an annotation by clicking where it is painted, and ignores a double click', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer .annotations=${sample}></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => rows(el).querySelector('[part~="annotation-rect"]'));
    const page = rows(el).querySelector<HTMLElement>('[part="page"]')!;
    const canvas = rows(el).querySelector('[part="page-canvas"]')!.getBoundingClientRect();
    const ids: (string | null)[] = [];
    el.addEventListener('lr-annotation-activate', (event) => ids.push(event.detail.annotationId));
    // The rect spans viewport x 100-150, y 160-200; the second click of a double click is ignored.
    for (const detail of [1, 2]) {
      page.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail, clientX: canvas.left + 125, clientY: canvas.top + 180 }));
    }
    page.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1, clientX: canvas.left + 5, clientY: canvas.top + 5 }));
    expect(ids).to.deep.equal(['r1']);
    expect(el.activeAnnotationId).to.equal('r1');
  });

  it('deletes, undoes and redoes synchronously before the first render', () => {
    const el = document.createElement('lr-pdf-viewer');
    el.annotations = sample;
    const actions: string[] = [];
    el.addEventListener('lr-annotation-change', event => { actions.push(event.detail.action); });
    const snapshot = el.annotations;
    el.addEventListener('lr-annotation-delete-request', () => { el.annotations = snapshot; }, { once: true });
    expect(el.deleteAnnotation('r1')).to.equal(false);
    expect(el.deleteAnnotation('r1')).to.equal(true);
    expect(el.undo()).to.equal(true);
    expect(el.redo()).to.equal(true);
    expect(el.annotations.map(entry => entry.id)).to.deep.equal(['h1', 'n1']);
    expect(el.undo()).to.equal(true);
    expect(el.annotations).to.deep.equal(sample);
    expect(actions).to.deep.equal(['delete', 'create', 'delete', 'create']);
  });

  it('does not announce a cleared selection after a listener picks another annotation', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer .annotations=${sample}></lr-pdf-viewer>`);
    el.activeAnnotationId = 'h1';
    const activated: (string | null)[] = [];
    el.addEventListener('lr-annotation-activate', event => { activated.push(event.detail.annotationId); });
    el.addEventListener('lr-annotation-change', () => { el.activeAnnotationId = 'r1'; }, { once: true });
    expect(el.deleteAnnotation('h1')).to.equal(true);
    expect(el.activeAnnotationId).to.equal('r1');
    expect(activated).to.deep.equal([]);
    expect(el.deleteAnnotation('r1')).to.equal(true);
    expect(activated).to.deep.equal([null]);
    el.activeAnnotationId = 'n1';
    el.addEventListener('lr-annotation-change', () => { el.workerSrc = '/worker.js'; }, { once: true });
    expect(el.deleteAnnotation('n1')).to.equal(true);
    expect(activated).to.deep.equal([null]);
  });

  it('highlights every page while a listener assigns the annotations, and stops when it replaces the document', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="highlight"></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => (el as unknown as { annotationRuntimeState: string }).annotationRuntimeState === 'ready');
    el.maxHeight = '900px';
    const layers = () => [...rows(el).querySelectorAll('[part="text-layer"]')];
    await waitUntil(() => {
      const [upper, lower] = layers();
      return upper?.querySelector('span') && lower?.querySelector('span')
        && lower.getBoundingClientRect().top >= upper.getBoundingClientRect().bottom;
    }, 'measured page rows');
    const range = document.createRange();
    range.setStart(layers()[0]!.querySelector('span')!.firstChild!, 0);
    range.setEnd(layers()[1]!.querySelector('span')!.firstChild!, 9);
    const viewer = el as unknown as { computeSelectionAnchor(range: Range): unknown };
    const pages: number[] = [];
    el.addEventListener('lr-annotation-create-request', event => { pages.push(event.detail.annotation.page); });
    viewer.computeSelectionAnchor(range);
    expect(pages).to.deep.equal([1, 2]);
    const own = (event: CustomEvent<{ annotation: LyraPdfAnnotation }>): void => {
      el.annotations = [...el.annotations, event.detail.annotation];
    };
    const mirror = (event: CustomEvent<{ annotations: readonly LyraPdfAnnotation[] }>): void => {
      el.annotations = event.detail.annotations;
    };
    for (const assign of [
      () => { el.addEventListener('lr-annotation-create-request', own); },
      () => {
        el.removeEventListener('lr-annotation-create-request', own);
        el.addEventListener('lr-annotation-change', mirror);
      },
    ]) {
      assign();
      el.annotations = [];
      pages.length = 0;
      viewer.computeSelectionAnchor(range);
      expect([pages, el.annotations.map(({ page }) => page)]).to.deep.equal([[1, 2], [1, 2]]);
    }
    el.annotations = sample;
    pages.length = 0;
    el.addEventListener('lr-annotation-create-request', () => { el.data = new ArrayBuffer(8); }, { once: true });
    viewer.computeSelectionAnchor(range);
    expect(pages).to.deep.equal([1]);
    expect(el.annotations).to.deep.equal(sample);
  });

  it('commits a change whose request listener changes other annotations, also from undo and redo', () => {
    const el = document.createElement('lr-pdf-viewer');
    el.annotations = sample;
    const ids = (): string => el.annotations.map(({ id }) => id).join();
    const during = (type: 'create' | 'delete', change: () => unknown): void =>
      el.addEventListener(`lr-annotation-${type}-request`, change, { once: true });
    during('delete', () => el.deleteAnnotation('n1'));
    expect([el.deleteAnnotation('h1'), ids()]).to.deep.equal([true, 'r1']);
    during('create', () => el.deleteAnnotation('r1'));
    expect([el.undo(), ids()], 'undo adds h1 while its listener deletes r1').to.deep.equal([true, 'h1']);
    expect([el.undo(), ids()], 'the listener change is the next step').to.deep.equal([true, 'r1,h1']);
    expect([el.undo(), ids()]).to.deep.equal([true, 'r1,h1,n1']);
    expect(el.undo(), 'nothing is left').to.equal(false);
    expect([el.redo(), ids()]).to.deep.equal([true, 'r1,h1']);
    during('delete', () => el.deleteAnnotation('h1'));
    expect([el.redo(), ids()], 'redo deletes r1 while its listener deletes h1').to.deep.equal([true, '']);
    expect([el.undo(), ids()]).to.deep.equal([true, 'r1']);
    expect(el.undo()).to.equal(true);
    expect(el.annotations.length).to.equal(2);
  });

  it('highlights a text selection with the highlight tool', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="highlight"></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-toolbar"]'));
    await waitUntil(() => (el as unknown as { annotationRuntimeState: string }).annotationRuntimeState === 'ready');
    const span = rows(el).querySelector('[part="text-layer"] span')!;
    const range = document.createRange();
    range.selectNodeContents(span);
    const originalGetSelection = window.getSelection;
    window.getSelection = (() => ({
      getComposedRanges: () => [{ startContainer: range.startContainer, startOffset: range.startOffset, endContainer: range.endContainer, endOffset: range.endOffset }],
      getRangeAt: () => range,
      isCollapsed: false,
      rangeCount: 1,
    })) as unknown as typeof window.getSelection;
    try {
      const created = oneEvent(el, 'lr-annotation-create-request');
      el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      const { annotation } = (await created).detail;
      expect([annotation.kind, annotation.page, annotation.text]).to.deep.equal(['highlight', 1, 'Quarterly']);
      expect(annotation.rects!.length).to.be.greaterThan(0);
    } finally {
      window.getSelection = originalGetSelection;
    }
  });

  it('fails closed with a localized notice when the annotation runtime cannot load', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    (el as unknown as { loadAnnotationRuntime: () => Promise<unknown> }).loadAnnotationRuntime = () => Promise.reject(new Error('chunk missing'));
    await open(el);
    el.annotate = true;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-error"]'), 'error notice');
    expect(el.shadowRoot!.querySelector('[part="annotation-error"]')!.textContent).to.equal('Annotation and form tools could not be loaded.');
    expect(el.shadowRoot!.querySelector('[part="annotation-toolbar"]') === null).to.equal(true);
    expect(rows(el).querySelector('[part="annotation-surface"]') === null).to.equal(true);
  });

  it('shows no annotation tools while the pdfjs-dist peer is missing', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(null);
    stubFetch();
    el.src = 'https://example.test/missing.pdf';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]'), 'peer failure');
    expect(el.shadowRoot!.querySelector('[part="annotation-toolbar"]') === null).to.equal(true);
  });

  it('localizes the toolbar in English without a registered locale and through .strings', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-toolbar"]'));
    expect(el.shadowRoot!.querySelector('[part="annotation-toolbar"]')!.getAttribute('aria-label')).to.equal('Annotation tools');
    expect(toolbarButton(el, 'Select').getAttribute('aria-pressed')).to.equal('true');
    el.strings = { pdfViewerToolSelect: 'Choisir', pdfViewerAnnotationTools: 'Outils' };
    await el.updateComplete;
    expect(toolbarButton(el, 'Choisir')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="annotation-toolbar"]')!.getAttribute('aria-label')).to.equal('Outils');
  });

  it('roves the tool toolbar, selects tools and keeps disabled actions focusable', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-toolbar"]'));
    const select = toolbarButton(el, 'Select');
    await focusByKeyboard(select);
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === toolbarButton(el, 'Drawing')).to.equal(true);
    await sendKeys({ press: 'Enter' });
    expect(el.annotationTool).to.equal('ink');
    await el.updateComplete;
    expect(toolbarButton(el, 'Drawing').getAttribute('part')).to.equal('annotation-tool annotation-tool-pressed');
    const undo = toolbarButton(el, 'Undo');
    expect(undo.getAttribute('aria-disabled')).to.equal('true');
    undo.click();
    expect(el.annotations.length).to.equal(0);
  });

  it('is accessible populated and while drawing, fits 320px and stops transitions under reduced motion', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px"><lr-pdf-viewer annotate annotation-tool="ink" .annotations=${sample}></lr-pdf-viewer></div>`);
    const el = wrapper.querySelector('lr-pdf-viewer')!;
    await open(el);
    await surface(el);
    await waitUntil(() => rows(el).querySelectorAll('[part~="annotation"]').length === 3);
    await expect(el).to.be.accessible();
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="annotation-toolbar"]')!;
    expect(toolbar.scrollWidth <= toolbar.clientWidth + 1, 'toolbar wraps at 320px').to.equal(true);
    expect(el.getBoundingClientRect().width).to.be.at.most(320);
    try {
      await setReducedMotion('reduce');
      await aTimeout(0);
      const duration = getComputedStyle(toolbarButton(el, 'Select')).transitionDuration.split(',').map(parseFloat);
      expect(Math.max(...duration)).to.be.lessThan(0.01);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('drops undo history and drafts when another document loads, but keeps host annotations', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect"></lr-pdf-viewer>`);
    await open(el);
    const target = await surface(el);
    pointer(target, 'pointerdown', 10, 10);
    pointer(target, 'pointerup', 80, 60);
    await el.updateComplete;
    expect(el.annotations.length).to.equal(1);
    pointer(await surface(el), 'pointerdown', 10, 10);
    el.src = 'https://example.test/other.pdf';
    await waitUntil(() => rows(el)?.querySelector('[part="annotation-surface"]'), 'second document');
    expect(el.undo()).to.equal(false);
    expect(el.annotations.length).to.equal(1);
  });

  it('applies one undo or redo when a listener starts the same one again', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    await open(el);
    el.annotations = [{ id: 'n', kind: 'note', page: 1, point: [100, 150], text: 'Check' }];
    expect(el.deleteAnnotation('n')).to.equal(true);
    const again = (event: string, step: () => boolean): void =>
      el.addEventListener(event, () => { expect(step(), event).to.equal(true); }, { once: true });
    again('lr-annotation-create-request', () => el.undo());
    expect(el.undo()).to.equal(false);
    expect(el.annotations.map(({ id }) => id)).to.deep.equal(['n']);
    again('lr-annotation-delete-request', () => el.redo());
    expect(el.redo()).to.equal(false);
    expect(el.annotations.length).to.equal(0);
  });

  it('aligns the drawing surface and its canvas in RTL', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer dir="rtl" annotate annotation-tool="rect" style="width:450px"></lr-pdf-viewer>`);
    await open(el);
    const overlay = await surface(el);
    const canvas = rows(el).querySelector('canvas')!;
    const drawn = overlay.getBoundingClientRect();
    const shown = canvas.getBoundingClientRect();
    expect(Math.abs(drawn.left - shown.left)).to.be.lessThan(1);
    expect(Math.abs(drawn.right - shown.right)).to.be.lessThan(1);
  });

  it('a release outside following failed capture leaves the next stroke usable', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink"></lr-pdf-viewer>`);
    await open(el);
    const overlay = await surface(el);
    overlay.setPointerCapture = () => { throw new DOMException('Pointer unavailable', 'NotFoundError'); };
    pointer(overlay, 'pointerdown', 10, 10);
    pointer(document.body, 'pointerup', 10, 10);
    pointer(overlay, 'pointerdown', 50, 50, { pointerId: 8 });
    pointer(overlay, 'pointerup', 55, 55, { pointerId: 8 });
    expect(el.annotations.some((annotation) => annotation.strokes?.[0]?.length === 2)).to.equal(true);
  });

  it('abandons a draft when the tool is turned off in the same task as the pointer release', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink"></lr-pdf-viewer>`);
    await open(el);
    const overlay = await surface(el);
    pointer(overlay, 'pointerdown', 10, 10);
    el.annotate = false;
    pointer(overlay, 'pointerup', 50, 50);
    expect(el.annotations.length).to.equal(0);
  });

  it('declines a pending change if its request listener replaces the document', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="ink"></lr-pdf-viewer>`);
    await open(el);
    const overlay = await surface(el);
    el.addEventListener('lr-annotation-create-request', () => { el.src = 'https://example.test/another.pdf'; });
    pointer(overlay, 'pointerdown', 10, 10);
    pointer(overlay, 'pointerup', 20, 20);
    expect(el.annotations.length).to.equal(0);
  });

  it('does not silently hide saved annotations if their runtime fails to load', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    (el as unknown as { loadAnnotationRuntime: () => Promise<unknown> }).loadAnnotationRuntime = async () => { throw new Error('test'); };
    el.annotations = sample;
    await open(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="annotation-error"]').length).to.equal(1);
  });

  it('restores stacking order when undoing deletion', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate></lr-pdf-viewer>`);
    el.annotations = [
      { id: 'a', kind: 'rect', page: 1, rect: [10, 10, 100, 100] },
      { id: 'b', kind: 'rect', page: 1, rect: [10, 10, 100, 100] },
    ];
    expect(el.deleteAnnotation('a')).to.equal(true);
    expect(el.undo()).to.equal(true);
    expect(el.annotations.map((annotation) => annotation.id)).to.deep.equal(['a', 'b']);
  });
  it('projects a saved signature through the rotated page transform', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    el.annotations = [{
      id: 'signature', kind: 'signature', page: 1, rect: [10, 100, 190, 140],
      strokes: [[[0, 0.5], [1, 0.5]]],
    }];
    await open(el, fakeDocument(1, { rotated: true }));
    await waitUntil(() => rows(el).querySelector('[part~="annotation-signature"]'));
    expect(rows(el).querySelector('[part~="annotation-signature"]')?.getAttribute('d')).to.equal('M120.00 10.00L120.00 190.00');
  });

  for (const change of ['disable', 'replace'] as const) {
    it(`discards a pending note when ${change} retires its editor`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="note"></lr-pdf-viewer>`);
      await open(el);
      const target = await surface(el);
      await focusByKeyboard(target);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => deepActiveElementIn(document)?.localName === 'textarea');
      const save = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="comment-editor"] button')!;
      if (change === 'disable') {
        el.annotate = false;
        await el.updateComplete;
      } else {
        save.addEventListener('click', () => { el.src = 'https://example.test/next.pdf'; }, { capture: true });
      }
      save.click();
      expect(el.annotations.length).to.equal(0);
    });
  }

  it('places a note and opens the signature dialog from a pointer click on the drawing surface', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="note"></lr-pdf-viewer>`);
    await open(el);
    let target = await surface(el);
    pointer(target, 'pointerdown', 40, 60);
    expect(target.querySelector('[part~="annotation-draft"]')!.getAttribute('d')).to.equal('');
    pointer(target, 'pointerup', 40, 60);
    await el.updateComplete;
    const editor = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea');
    expect(editor !== null).to.equal(true);
    editor!.value = 'Pinned';
    const created = oneEvent(el, 'lr-annotation-create-request');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="comment-editor"] button')!.click();
    const { annotation } = (await created).detail;
    expect([annotation.kind, annotation.text]).to.deep.equal(['note', 'Pinned']);
    // Some engines truncate a synthetic event's clientX/Y to integers; allow that pixel.
    const [x, y] = annotation.point!;
    expect(Math.abs(x - 40) <= 1 && Math.abs(y - 240) <= 1, String(annotation.point)).to.equal(true);

    el.annotationTool = 'signature';
    target = await surface(el);
    pointer(target, 'pointerdown', 100, 150);
    pointer(target, 'pointerup', 100, 150);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-dialog[open]'), 'signature dialog opens');
  });

  it('changes the fill of the chosen tool under the pointer', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect" style="--lr-transition-interactive: none"></lr-pdf-viewer>`);
    await open(el);
    const pressed = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="annotation-tool-pressed"]');
    await waitUntil(() => pressed() !== null, 'the chosen tool');
    const resting = getComputedStyle(pressed()!).backgroundColor;
    try {
      await hoverUntilMatched(pressed()!, 'the pointer is on the tool');
      await waitUntil(() => getComputedStyle(pressed()!).backgroundColor !== resting, 'the hover fill');
    } finally {
      await resetMouse();
    }
  });

  it('shows pointer states and undimmed disabled buttons in forced colors', async function () {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate annotation-tool="rect"></lr-pdf-viewer>`);
    await open(el);
    const find = (selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);
    await waitUntil(() => find('[part~="annotation-tool"][aria-disabled="true"]') !== null, 'annotation tools');
    if (!(await enterForcedColors())) this.skip();
    try {
      const probe = await fixture<HTMLElement>(html`<span style="forced-color-adjust: none; color: GrayText"></span>`);
      for (const selector of ['[part="toolbar"] button:disabled', '[part~="annotation-tool"][aria-disabled="true"]']) {
        const { color, opacity } = getComputedStyle(find(selector)!);
        expect([color, opacity], selector).to.deep.equal([getComputedStyle(probe).color, '1']);
      }
      for (const selector of ['[part="toolbar"] button:not(:disabled)', '[part~="annotation-tool"]:not([part~="annotation-tool-pressed"], [aria-disabled="true"])']) {
        await hoverUntilMatched(find(selector)!, selector);
        await waitUntil(() => getComputedStyle(find(selector)!).outlineStyle === 'solid', selector);
      }
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('runs the toolbar highlight, comment and delete actions on the selection and active annotation', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate .annotations=${sample}></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-toolbar"]'), 'annotation toolbar');
    await waitUntil(() => toolbarButton(el, 'Highlight selection').getAttribute('aria-disabled') === 'false', 'runtime ready');
    // Without a text selection the action explains itself and creates nothing.
    toolbarButton(el, 'Highlight selection').click();
    await waitUntil(() => announcementTexts().includes('Select text on a page first.'), 'no-selection notice');
    expect(el.annotations.length).to.equal(3);

    el.activeAnnotationId = 'n1';
    await el.updateComplete;
    toolbarButton(el, 'Edit comment').click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea')!.value).to.equal('Check this');
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="comment-editor"] button')[1]!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="comment-editor"]') === null).to.equal(true);

    const deleted = oneEvent(el, 'lr-annotation-delete-request');
    toolbarButton(el, 'Delete annotation').click();
    expect((await deleted).detail.annotation.id).to.equal('n1');
    expect(el.annotations.map((annotation) => annotation.id)).to.deep.equal(['h1', 'r1']);
    // An unknown id and an empty redo stack commit nothing.
    expect(el.deleteAnnotation('missing')).to.equal(false);
    expect(el.redo()).to.equal(false);
    expect(el.annotations.length).to.equal(2);
  });

  describe('deletes only the annotation that was shown and pressed', () => {
    const other: LyraPdfAnnotation = { id: 'n1', kind: 'note', page: 1, point: [40, 60], text: 'Of the next document' };
    const second: LyraPdfAnnotation = { id: 'n2', kind: 'note', page: 1, point: [90, 60], text: 'Second' };

    async function ready() {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate .annotations=${[sample[2]!, second]}></lr-pdf-viewer>`);
      await open(el);
      el.activeAnnotationId = 'n1';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="annotation-toolbar"]') && rows(el).querySelector('[data-annotation-id="n1"]'), 'annotation controls');
      await el.updateComplete;
      const events: string[] = [];
      for (const name of ['lr-annotation-delete-request', 'lr-annotation-change'] as const) el.addEventListener(name, () => events.push(name));
      return { el, events, button: toolbarButton(el, 'Delete annotation'), texts: () => el.annotations.map(({ text }) => text) };
    }

    for (const way of ['click', 'keydown'] as const) {
      for (const shown of ['next', 'same'] as const) {
        it(`${way} whose listener shows other annotations of the ${shown} document`, async () => {
          const { el, events, button, texts } = await ready();
          el.addEventListener(way, () => {
            if (shown === 'next') {
              el.src = 'https://example.test/next.pdf';
              el.activeAnnotationId = null;
            }
            el.annotations = [other];
          }, { capture: true, once: true });
          if (way === 'click') button.click();
          else {
            rows(el).querySelector('[data-annotation-id="n1"]')!
              .dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, composed: true, cancelable: true }));
          }
          expect([events, texts()]).to.deep.equal([[], ['Of the next document']]);
        });
      }
    }

    const changes: Record<string, (el: LyraPdfViewer) => void> = {
      'the same id gets another annotation': (el) => { el.annotations = [other, second]; },
      'another annotation becomes active': (el) => { el.activeAnnotationId = 'n2'; },
    };
    for (const [name, change] of Object.entries(changes)) {
      it(`a pointer or Space press during which ${name}`, async () => {
        for (const press of ['mouse', 'Space'] as const) {
          const { el, events, button } = await ready();
          if (press === 'mouse') {
            await sendMouse({ type: 'move', position: roundedCenterOf(button) });
            await sendMouse({ type: 'down' });
          } else {
            await focusByKeyboard(button);
            await sendKeys({ down: 'Space' });
          }
          change(el);
          await el.updateComplete;
          if (press === 'Space') {
            // The key is still down, so the browser reports it again as a repeat.
            const repeated = oneEvent(button, 'keydown');
            await sendKeys({ down: 'Space' });
            const event = await repeated as unknown as KeyboardEvent;
            expect([event.repeat, event.defaultPrevented]).to.deep.equal([true, true]);
          }
          const clicked = oneEvent(button, 'click');
          if (press === 'mouse') await sendMouse({ type: 'up' });
          else await sendKeys({ up: 'Space' });
          await clicked;
          await resetMouse();
          expect([events, el.annotations.length], press).to.deep.equal([[], 2]);
          button.click();
          expect(el.annotations.length, `${press}: the next click deletes`).to.equal(1);
        }
      });
    }

    it('also after the same annotations were assigned again during the press', async () => {
      const { el, button, texts } = await ready();
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      el.annotations = [{ ...sample[2]! }, { ...second }];
      button.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, composed: true }));
      expect(texts()).to.deep.equal(['Second']);
    });

    it('a held Enter key asks once', async () => {
      const { el, events, button } = await ready();
      el.addEventListener('lr-annotation-delete-request', (event) => event.preventDefault());
      await focusByKeyboard(button);
      await sendKeys({ down: 'Enter' });
      el.activeAnnotationId = 'n2';
      await el.updateComplete;
      await sendKeys({ down: 'Enter' });
      await sendKeys({ up: 'Enter' });
      expect(events).to.deep.equal(['lr-annotation-delete-request']);
    });

    it('a held Delete key', async () => {
      const { el, texts } = await ready();
      const target = rows(el).querySelector<HTMLElement>('[data-annotation-id="n1"]')!;
      const press = (repeat: boolean) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', repeat, bubbles: true, composed: true, cancelable: true }));
      press(true);
      expect(texts().length).to.equal(2);
      press(false);
      expect(texts()).to.deep.equal(['Second']);
    });
  });
});
