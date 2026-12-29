import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { GlobalWorkerOptions } from 'pdfjs-dist';
import { announcementTexts } from '../../../../test/graph-test-support.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfAnnotation, LyraPdfViewer } from '../../lr-pdf-viewer.js';

const note: LyraPdfAnnotation = { id: 'reader-note', kind: 'note', page: 1, point: [40, 60], text: 'Original note' };
const strings = {
  pdfViewerEditComment: 'Edit reader note',
  pdfViewerSaveComment: 'Save reader note',
  pdfViewerAnnotationLimit: 'The reader annotation limit was reached',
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
});
