import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { GlobalWorkerOptions } from 'pdfjs-dist';
import { announcementTexts } from '../../../../test/graph-test-support.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfAnnotation, LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { setPdfLazyBridgeLoadersForTest } from './pdf-lazy-bridges.js';

const note: LyraPdfAnnotation = { id: 'reader-note', kind: 'note', page: 1, point: [40, 60], text: 'Original note' };
const strings = {
  pdfViewerEditComment: 'Edit reader note',
  pdfViewerSaveComment: 'Save reader note',
  pdfViewerAnnotationLimit: 'The reader annotation limit was reached',
  pdfViewerHighlightSelection: 'Highlight selection',
  pdfViewerNoTextSelected: 'No text selected in reader',
};

function pageRoot(viewer: LyraPdfViewer): ShadowRoot | undefined | null {
  return viewer.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot;
}

function button(root: ShadowRoot, text: string): HTMLButtonElement {
  const match = [...root.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === text);
  if (!match) throw new Error(`The PDF viewer did not render the "${text}" button.`);
  return match;
}

async function mount(
  annotations: readonly LyraPdfAnnotation[] = [],
  forms = false,
): Promise<LyraPdfViewer> {
  const src = new URL(forms ? './fixtures/form.pdf' : './fixtures/sample.pdf', import.meta.url).href;
  const viewer = await fixture<LyraPdfViewer>(html`
    <lr-pdf-viewer annotate ?forms=${forms} .src=${src} .annotations=${annotations} .strings=${strings}></lr-pdf-viewer>
  `);
  await waitUntil(() => pageRoot(viewer)?.querySelector('[part="page-canvas"]'), 'render the real PDF page', { timeout: 5000 });
  return viewer;
}

async function focusDrawingSurface(viewer: LyraPdfViewer): Promise<HTMLElement> {
  const selector = '[part="annotation-surface"]';
  await waitUntil(() => pageRoot(viewer)?.querySelector(selector), 'mount the annotation drawing surface');
  const surface = pageRoot(viewer)!.querySelector<HTMLElement>(selector)!;
  await focusByKeyboard(surface);
  return surface;
}

describe('PDF viewer public annotation workflows', () => {
  let worker: string;
  beforeEach(() => {
    worker = GlobalWorkerOptions.workerSrc;
    GlobalWorkerOptions.workerSrc = new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  });
  afterEach(() => { GlobalWorkerOptions.workerSrc = worker; });

  it('shows form fields when forms is enabled on a mounted annotated page with links off', async () => {
    setPdfLazyBridgeLoadersForTest();
    try {
      const src = new URL('./fixtures/form.pdf', import.meta.url).href;
      const viewer = await fixture<LyraPdfViewer>(html`
        <lr-pdf-viewer annotate links="off" .src=${src} .strings=${strings}></lr-pdf-viewer>
      `);
      await waitUntil(() => pageRoot(viewer)?.querySelector('[part="page-canvas"]'), 'page mounted', { timeout: 5000 });
      await waitUntil(() => button(viewer.shadowRoot!, 'Highlight selection').getAttribute('aria-disabled') === 'false');
      expect(pageRoot(viewer)!.querySelectorAll('[part~="form-field"]').length).to.equal(0);
      viewer.forms = true;
      await waitUntil(() => pageRoot(viewer)?.querySelector('[part~="form-field"]'), 'form fields appeared on the mounted page');
      expect(pageRoot(viewer)!.querySelectorAll('[part~="form-field"]').length).to.be.greaterThan(0);
    } finally {
      setPdfLazyBridgeLoadersForTest();
    }
  });

  it('cancels, vetoes and updates an existing note, then scopes real keyboard history to the viewer', async () => {
    const viewer = await mount([note], true);
    const root = viewer.shadowRoot!;
    const marker = () => pageRoot(viewer)?.querySelector<HTMLButtonElement>('[data-annotation-id="reader-note"]');
    await waitUntil(() => marker(), 'render the existing reader note');
    await focusByKeyboard(marker()!);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => button(root, 'Edit reader note').getAttribute('aria-disabled') === 'false');

    const sources: string[] = [];
    const changes: string[] = [];
    let veto = true;
    viewer.addEventListener('lr-annotation-update-request', (event) => {
      sources.push(event.detail.source);
      if (veto) event.preventDefault();
    });
    viewer.addEventListener('lr-annotation-change', (event) => { changes.push(event.detail.source); });
    const opener = button(root, 'Edit reader note');
    const editorSelector = '[part="comment-editor"] textarea';
    const openEditor = async () => {
      await focusByKeyboard(opener);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => root.activeElement?.matches(editorSelector), 'focus the existing note editor');
      const editor = root.querySelector<HTMLTextAreaElement>(editorSelector)!;
      expect(editor.value).to.equal('Original note');
      editor.value = 'Updated note';
    };

    await openEditor();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => root.activeElement === opener, 'restore focus after cancelling');
    expect(root.querySelector(editorSelector) === null).to.equal(true);
    expect(sources).to.deep.equal([]);

    await openEditor();
    button(root, 'Save reader note').click();
    await waitUntil(() => root.activeElement === opener, 'restore focus after the veto');
    expect(viewer.annotations[0]!.text).to.equal('Original note');
    expect(changes).to.deep.equal([]);

    veto = false;
    await openEditor();
    button(root, 'Save reader note').click();
    await waitUntil(() => marker()?.getAttribute('aria-description') === 'Updated note');
    expect(viewer.annotations[0]?.point).to.deep.equal(note.point);

    const shortcut = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
    const inputSelector = '[part~="form-field-text"]';
    await waitUntil(() => pageRoot(viewer)?.querySelector(inputSelector), 'native PDF text widget is ready');
    await focusByKeyboard(pageRoot(viewer)!.querySelector<HTMLInputElement>(inputSelector)!);
    await sendKeys({ press: `${shortcut}+z` });
    expect(viewer.annotations[0]?.text).to.equal('Updated note');
    expect(changes).to.deep.equal(['user']);

    await focusByKeyboard(opener);
    await sendKeys({ press: `${shortcut}+z` });
    await waitUntil(() => marker()?.getAttribute('aria-description') === 'Original note');
    await sendKeys({ press: `${shortcut}+Shift+z` });
    await waitUntil(() => marker()?.getAttribute('aria-description') === 'Updated note');
    expect(sources).to.deep.equal(['user', 'user', 'undo', 'redo']);
    expect(changes).to.deep.equal(['user', 'undo', 'redo']);
  });

  it('abandons a keyboard ink draft and commits only the next stroke', async () => {
    const viewer = await mount();
    viewer.annotationTool = 'ink';
    const surface = await focusDrawingSurface(viewer);
    const path = () => surface.querySelector('[part~="annotation-draft"]')?.getAttribute('d');
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Shift+ArrowUp' });
    expect(path()).to.match(/^M/);
    await sendKeys({ press: 'Escape' });
    expect(path()).to.equal('');
    expect(viewer.annotations).to.have.length(0);

    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'ArrowLeft' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => pageRoot(viewer)?.querySelector('[part~="annotation-ink"]'), 'show the new ink stroke');
    expect(viewer.annotations).to.have.length(1);
    expect(viewer.annotations[0]?.kind).to.equal('ink');
    expect(viewer.annotations[0]?.strokes?.[0]).to.have.length(3);
  });

  it('announces an exhausted annotation budget without committing the attempted mark', async () => {
    const annotations = Array.from({ length: 1_000 }, (_, index): LyraPdfAnnotation => ({
      ...note, id: `retained-${index}`, page: index === 0 ? 1 : 2,
    }));
    const viewer = await mount(annotations);
    let requests = 0;
    let changes = 0;
    viewer.addEventListener('lr-annotation-create-request', () => { requests++; });
    viewer.addEventListener('lr-annotation-change', () => { changes++; });
    viewer.annotationTool = 'rect';
    await focusDrawingSurface(viewer);
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Shift+ArrowRight' });
    await sendKeys({ press: 'Shift+ArrowDown' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => announcementTexts().includes(strings.pdfViewerAnnotationLimit), 'announce the localized annotation cap');
    expect(requests).to.equal(1);
    expect(changes).to.equal(0);
    expect(viewer.annotations).to.have.length(1_000);
    expect(pageRoot(viewer)!.querySelector('[part~="annotation-rect"]') === null).to.equal(true);
    const notice = (): string | null | undefined => viewer.shadowRoot!.querySelector('[part="limit"]')?.textContent;
    expect(notice()).to.equal(strings.pdfViewerAnnotationLimit);
    (viewer as unknown as { annotationsController: { resetDocumentState(): void } }).annotationsController.resetDocumentState();
    viewer.requestUpdate();
    await viewer.updateComplete;
    expect(notice(), 'nothing left of the former document').to.equal(undefined);
    viewer.annotations = [...annotations, { ...note, id: 'one-more' }];
    await viewer.updateComplete;
    expect(notice()).to.equal(strings.pdfViewerAnnotationLimit);
    viewer.annotations = [note];
    await viewer.updateComplete;
    expect(notice()).to.equal(undefined);
  });

  it('returns keyboard focus to the toolbar after removing the last annotation', async () => {
    const viewer = await mount([note]);
    const selector = '[data-annotation-id="reader-note"]';
    await waitUntil(() => pageRoot(viewer)?.querySelector(selector));
    await focusByKeyboard(pageRoot(viewer)!.querySelector<HTMLButtonElement>(selector)!);
    await sendKeys({ press: 'Backspace' });
    const root = viewer.shadowRoot!;
    await waitUntil(() => root.activeElement?.matches('[part~="annotation-tool"]'), 'return focus to the remaining toolbar');
    expect(viewer.annotations).to.have.length(0);
    expect(pageRoot(viewer)!.querySelector(selector) === null).to.equal(true);
  });

  it('announces missing selection on highlight click, repairs focus to a neighbour on delete, and uses activeAnnotationId as the roving tab stop', async () => {
    const note1: LyraPdfAnnotation = { id: 'n1', kind: 'note', page: 1, point: [30, 40], text: 'First' };
    const note2: LyraPdfAnnotation = { id: 'n2', kind: 'note', page: 1, point: [70, 60], text: 'Second' };
    const viewer = await mount([note1, note2]);
    const root = viewer.shadowRoot!;
    await waitUntil(() => pageRoot(viewer)?.querySelector('[data-annotation-id="n2"]'), 'both annotations rendered');

    // Programmatic activeAnnotationId becomes the page roving tab stop when no annotation has been focused yet (L786).
    viewer.activeAnnotationId = 'n2';
    await viewer.updateComplete;
    await waitUntil(() => pageRoot(viewer)!.querySelector('[data-annotation-id="n2"]')?.getAttribute('tabindex') === '0');
    expect(pageRoot(viewer)!.querySelector('[data-annotation-id="n1"]')?.getAttribute('tabindex')).to.equal('-1');

    // Clicking Highlight selection with no text selected announces pdfViewerNoTextSelected (L401).
    await waitUntil(() => button(root, 'Highlight selection').getAttribute('aria-disabled') === 'false');
    button(root, 'Highlight selection').click();
    await waitUntil(() => announcementTexts().includes(strings.pdfViewerNoTextSelected), 'no-text announcement');

    // Deleting the first of two annotations moves keyboard focus to the neighbour annotation (L726).
    const firstMarker = pageRoot(viewer)!.querySelector<HTMLButtonElement>('[data-annotation-id="n1"]')!;
    await focusByKeyboard(firstMarker);
    await sendKeys({ press: 'Delete' });
    await waitUntil(
      () => pageRoot(viewer)?.activeElement?.getAttribute('data-annotation-id') === 'n2',
      'focus repaired to neighbour annotation',
    );
    expect(viewer.annotations.map((entry) => entry.id)).to.deep.equal(['n2']);
  });

  it('emits a highlight create request for a live selection and ignores the same gesture once src clears before pointerup', async () => {
    const runHighlightGesture = async (clearBeforePointerUp: boolean): Promise<{ requests: number; annotations: number }> => {
      const textViewer = await mount();
      textViewer.annotationTool = 'highlight';
      await waitUntil(() => button(textViewer.shadowRoot!, 'Highlight selection').getAttribute('aria-disabled') === 'false');
      await waitUntil(
        () => [...(pageRoot(textViewer)?.querySelectorAll<HTMLElement>('[part="text-span"]') ?? [])]
          .some((candidate) => (candidate.textContent?.trim().length ?? 0) > 0),
        'non-empty text layer span mounted',
        { timeout: 5000 },
      );
      const span = [...pageRoot(textViewer)!.querySelectorAll<HTMLElement>('[part="text-span"]')]
        .find((candidate) => (candidate.textContent?.trim().length ?? 0) > 0)!;
      const range = document.createRange();
      range.selectNodeContents(span);
      expect(range.collapsed).to.equal(false);
      expect(range.toString().trim().length).to.be.greaterThan(0);

      let requests = 0;
      textViewer.addEventListener('lr-annotation-create-request', () => { requests += 1; });

      const nativeGetSelection = window.getSelection;
      window.getSelection = (() => ({
        getComposedRanges: () => [range],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
        toString: () => range.toString(),
      })) as unknown as typeof window.getSelection;
      try {
        if (clearBeforePointerUp) textViewer.src = '';
        textViewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
          .dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, button: 0, isPrimary: true, bubbles: true, composed: true }));
        await textViewer.updateComplete;
        return { requests, annotations: textViewer.annotations.length };
      } finally {
        window.getSelection = nativeGetSelection;
        textViewer.remove();
      }
    };

    const live = await runHighlightGesture(false);
    expect(live.requests).to.equal(1);
    expect(live.annotations).to.equal(1);

    const cleared = await runHighlightGesture(true);
    expect(cleared.requests).to.equal(0);
    expect(cleared.annotations).to.equal(0);
  });

  it('exercises signature dialog guards, PNG and non-PNG placement, invalid snapshot rejection, and stale PDF link clicks', async () => {
    const viewer = await mount([], true);
    const root = viewer.shadowRoot!;
    await waitUntil(() => pageRoot(viewer)?.querySelector('[part~="form-field-signature"]'), 'signature field mounted');

    const drawStrokeOnPad = async (): Promise<HTMLElement & { strokes?: unknown; value?: string }> => {
      await waitUntil(
        () => Boolean(customElements.get('lr-signature-pad') && root.querySelector('lr-dialog[open] lr-signature-pad')?.shadowRoot?.querySelector('[part="surface"]')),
        'signature pad ready',
        { timeout: 5000 },
      );
      const pad = root.querySelector<HTMLElement & { strokes?: unknown; value?: string }>('lr-dialog[open] lr-signature-pad')!;
      const padSurface = pad.shadowRoot!.querySelector<HTMLElement>('[part="surface"]')!;
      await waitUntil(() => padSurface.getBoundingClientRect().width > 0 && padSurface.getBoundingClientRect().height > 0, 'signature surface sized');
      const box = padSurface.getBoundingClientRect();
      const x1 = box.left + Math.max(8, box.width * 0.2);
      const y1 = box.top + Math.max(8, box.height * 0.4);
      const x2 = box.left + Math.max(24, box.width * 0.7);
      const y2 = box.top + Math.max(16, box.height * 0.6);
      padSurface.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, isPrimary: true, clientX: x1, clientY: y1, bubbles: true, composed: true }));
      padSurface.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, buttons: 1, isPrimary: true, clientX: x2, clientY: y2, bubbles: true, composed: true }));
      padSurface.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, button: 0, isPrimary: true, clientX: x2, clientY: y2, bubbles: true, composed: true }));
      await waitUntil(() => root.querySelector<HTMLButtonElement>('[data-action="place-signature"]')?.getAttribute('aria-disabled') === 'false', 'signature drawn');
      return pad;
    };

    const images: Array<string | undefined> = [];
    viewer.addEventListener('lr-annotation-create-request', (event) => {
      images.push(event.detail.image);
    });

    // 1. Open signature dialog from drawing surface after blurring it (L500 opener=null),
    //    then click form signature field while dialog is already open (L490 shown=true).
    viewer.annotationTool = 'signature';
    await waitUntil(() => {
      const el = pageRoot(viewer)?.querySelector<HTMLElement>('[part="annotation-surface"]');
      return Boolean(el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
    }, 'signature surface sized');
    const surface = pageRoot(viewer)!.querySelector<HTMLElement>('[part="annotation-surface"]')!;
    const sBox = surface.getBoundingClientRect();
    surface.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, isPrimary: true, clientX: sBox.left + 20, clientY: sBox.top + 20, bubbles: true, composed: true }));
    surface.blur();
    surface.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, button: 0, isPrimary: true, clientX: sBox.left + 20, clientY: sBox.top + 20, bubbles: true, composed: true }));
    await drawStrokeOnPad();
    // Clicking the form signature field while dialog is open is ignored (L490).
    pageRoot(viewer)!.querySelector<HTMLButtonElement>('[part~="form-field-signature"]')!.click();
    // Place signature with real PNG data URL (L520 true branch).
    root.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!.click();
    await waitUntil(() => images.length === 1);
    expect(images[0]).to.match(/^data:image\/png;base64,/);
    await waitUntil(() => root.querySelector('lr-dialog') === null, 'first signature dialog closed');

    // 2. Open via form signature button, override pad value to non-PNG string (L520 false branch).
    pageRoot(viewer)!.querySelector<HTMLButtonElement>('[part~="form-field-signature"]')!.click();
    const pad2 = await drawStrokeOnPad();
    Object.defineProperty(pad2, 'value', { configurable: true, value: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' });
    root.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!.click();
    await waitUntil(() => images.length === 2);
    expect(images[1]).to.equal(undefined);
    await waitUntil(() => root.querySelector('lr-dialog') === null, 'second signature dialog closed');

    // 3. Open again, supply malformed empty-point strokes so snapshotPdfAnnotation returns undefined (L368 false branch).
    pageRoot(viewer)!.querySelector<HTMLButtonElement>('[part~="form-field-signature"]')!.click();
    const pad3 = await drawStrokeOnPad();
    Object.defineProperty(pad3, 'strokes', { configurable: true, value: [[]] });
    root.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!.click();
    await waitUntil(() => root.querySelector('lr-dialog') === null, 'third signature dialog closed');
    expect(images.length).to.equal(2);

    // 4. Stale link click after clearing src before updateComplete hits #activateLink()'s !doc guard (pdf-forms-controller L306).
    const origFetch = window.fetch;
    window.fetch = () => Promise.resolve(new Response(new ArrayBuffer(8)));
    try {
      const linkViewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer links="event"></lr-pdf-viewer>`);
      const page = {
        getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 300 * scale, scale, transform: [scale, 0, 0, -scale, 0, 300 * scale] }),
        render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
        getTextContent: () => Promise.resolve({ items: [] }),
        getAnnotations: () => Promise.resolve([{ subtype: 'Link', url: 'https://example.test/stale', rect: [10, 10, 60, 30] }]),
      };
      (linkViewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: () => Promise.resolve(page) }) }),
        GlobalWorkerOptions: { workerSrc: '' },
      });
      linkViewer.src = 'https://example.test/with-link.pdf';
      await waitUntil(() => Boolean(pageRoot(linkViewer)?.querySelector('[part="pdf-link"]')), 'pdf link rendered');
      const activated: string[] = [];
      linkViewer.addEventListener('lr-link-activate', (event) => activated.push(event.detail.href));
      const linkEl = pageRoot(linkViewer)!.querySelector<HTMLElement>('[part="pdf-link"]')!;
      linkViewer.src = '';
      linkEl.click();
      expect(activated).to.deep.equal([]);
    } finally {
      window.fetch = origFetch;
    }
  });
});
