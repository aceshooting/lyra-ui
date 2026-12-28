import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import type { LyraPdfAnnotation, LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

class WordLayer {
  constructor(private readonly options: { container: HTMLElement }) {}
  async render(): Promise<void> {
    const span = this.options.container.ownerDocument.createElement('span');
    span.textContent = 'Quarterly revenue';
    this.options.container.append(span);
  }
  cancel(): void {}
}

const notes: LyraPdfAnnotation[] = [
  { id: 'first', kind: 'note', page: 1, point: [40, 60] },
  { id: 'second', kind: 'note', page: 1, point: [90, 160], text: 'Keep' },
];
interface FakeOptions { pages?: number; widgets?: () => Promise<unknown>; text?: (page: number) => unknown[]; asked?: Set<number> }

function fakeDocument({ pages = 1, widgets, text = () => [], asked }: FakeOptions = {}) {
  return {
    numPages: pages,
    getPage: async (page: number) => {
      asked?.add(page);
      return {
        getViewport: ({ scale = 1 }: { scale?: number } = {}) =>
          ({ width: 200 * scale, height: 300 * scale, scale, transform: [scale, 0, 0, -scale, 0, 300 * scale] }),
        render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
        streamTextContent: () => new ReadableStream({
          start(controller) { for (const chunk of text(page)) controller.enqueue(chunk); controller.close(); },
        }),
        ...(widgets ? { getAnnotations: widgets } : {}),
      };
    },
  };
}

const rows = (el: LyraPdfViewer): ShadowRoot | null | undefined => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;
const part = <T extends HTMLElement = HTMLElement>(el: LyraPdfViewer, name: string): T | null => el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
const marker = (el: LyraPdfViewer, id: string): HTMLElement => rows(el)!.querySelector<HTMLElement>(`[data-annotation-id="${id}"]`)!;
const tool = (el: LyraPdfViewer, label: string): HTMLButtonElement =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="annotation-tool"]')].find((button) => button.textContent!.trim() === label)!;
const comment = (el: LyraPdfViewer): HTMLTextAreaElement | null => el.shadowRoot!.querySelector('[part="comment-editor"] textarea');
function key(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('lr-pdf-viewer interaction edges', () => {
  const nativeFetch = window.fetch;
  beforeEach(() => { window.fetch = async () => new Response(new Uint8Array(8)); });
  afterEach(() => { window.fetch = nativeFetch; });

  async function open(el: LyraPdfViewer, options?: FakeOptions): Promise<void> {
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      getDocument: () => ({ promise: Promise.resolve(fakeDocument(options)) }),
      GlobalWorkerOptions: { workerSrc: '' },
      TextLayer: WordLayer,
    });
    el.src = 'https://example.test/edges.pdf';
    await waitUntil(() => rows(el)?.querySelector('[part="text-layer"] span'), 'page text layer');
  }
  async function annotated(options?: FakeOptions): Promise<LyraPdfViewer> {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate .annotations=${notes}></lr-pdf-viewer>`);
    await open(el, options);
    await waitUntil(() => rows(el)!.querySelector('[data-annotation-id="second"]') && part(el, 'annotation-toolbar'), 'annotation tools');
    await waitUntil(() => tool(el, 'Highlight selection').getAttribute('aria-disabled') === 'false', 'annotation runtime');
    return el;
  }
  async function editComment(el: LyraPdfViewer, id: string): Promise<HTMLButtonElement> {
    el.activeAnnotationId = id;
    await el.updateComplete;
    const opener = tool(el, 'Edit comment');
    await focusByKeyboard(opener);
    opener.click();
    await waitUntil(() => comment(el) !== null && el.shadowRoot!.activeElement === comment(el), 'comment editor focus');
    return opener;
  }

  for (const [name, loader] of [
    ['throws', () => { throw new Error('blocked'); }],
    ['resolves to an incompatible module', async () => ({ renderAnnotationLayer: 'no' })],
  ] as const) {
    it(`reports annotation tools that fail because their loader ${name}, and retries when annotating again`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
      const seam = el as unknown as { loadAnnotationRuntime: () => unknown };
      const native = seam.loadAnnotationRuntime;
      seam.loadAnnotationRuntime = loader;
      await open(el);
      el.annotate = true;
      await waitUntil(() => part(el, 'annotation-error'), 'failure notice');
      seam.loadAnnotationRuntime = native;
      el.annotate = false;
      await el.updateComplete;
      expect(part(el, 'annotation-error') === null).to.equal(true);
      el.annotate = true;
      await waitUntil(() => part(el, 'annotation-toolbar') && tool(el, 'Highlight selection').getAttribute('aria-disabled') === 'false', 'recovered tools');
    });
  }

  it('clears a comment saved empty, starts an uncommented note blank and leaves the other note alone', async () => {
    const el = await annotated();
    await editComment(el, 'first');
    expect(comment(el)!.value).to.equal('');
    key(comment(el)!, { key: 'a' });
    key(comment(el)!, { key: 'Escape', isComposing: true });
    expect(comment(el) === null).to.equal(false);
    comment(el)!.value = 'Added';
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="comment-editor"] button')!.click();
    await el.updateComplete;
    expect(el.annotations.map((annotation) => annotation.text)).to.deep.equal(['Added', 'Keep']);
    await editComment(el, 'second');
    comment(el)!.value = '';
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="comment-editor"] button')!.click();
    await el.updateComplete;
    expect(el.annotations.map((annotation) => annotation.text)).to.deep.equal(['Added', undefined]);
  });

  for (const [changed, gone] of [['Changed elsewhere', 'Gone'], ['', '']] as const) it(`keeps the draft when the note changes or disappears and accepts an equal copy, notice "${changed}"`, async () => {
    const el = await annotated();
    el.strings = { pdfViewerAnnotationUpdated: changed, pdfViewerAnnotationRemoved: gone };
    await editComment(el, 'second');
    const editor = comment(el)!;
    editor.value = 'Draft';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const events: string[] = [];
    for (const name of ['lr-annotation-update-request', 'lr-annotation-change'] as const) {
      el.addEventListener(name, () => events.push(name));
    }
    const save = part(el, 'comment-editor')!.querySelector('button')!;
    const replacement: LyraPdfAnnotation = { id: 'second', kind: 'note', page: 1, point: [10, 30], text: 'New' };
    for (const [items, notice] of [[[replacement], changed], [[], gone]] as const) {
      el.annotations = items;
      if (items.length) await el.updateComplete;
      save.click();
      await el.updateComplete;
      expect([events, comment(el)?.value, save.getAttribute('aria-disabled')]).to.deep.equal([[], 'Draft', 'true']);
      expect(el.annotations.map(item => item.text)).to.deep.equal(items.map(item => item.text));
      expect(part(el, 'comment-editor')!.textContent).to.contain(notice);
    }
    el.annotations = notes.map(note => ({ ...note }));
    await el.updateComplete;
    save.click();
    await el.updateComplete;
    expect(events).to.deep.equal(['lr-annotation-update-request', 'lr-annotation-change']);
    expect([el.annotations[1]?.text, comment(el) === null]).to.deep.equal(['Draft', true]);
  });

  it('returns focus to the control that first opened the comment editor, unless focus left or the viewer did', async () => {
    const el = await annotated();
    const outside = document.createElement('button');
    el.after(outside);
    const opener = await editComment(el, 'second');
    comment(el)!.value = 'Correction';
    comment(el)!.dispatchEvent(new InputEvent('input', { bubbles: true }));
    // Activating the tool again from inside the open editor must not make the textarea its own opener.
    opener.click();
    await el.updateComplete;
    expect(comment(el)!.value).to.equal('Correction');
    key(comment(el)!, { key: 'Escape' });
    await waitUntil(() => el.shadowRoot!.activeElement === opener, 'focus back on the opener');

    await editComment(el, 'second');
    key(comment(el)!, { key: 'Escape' });
    outside.focus();
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    await editComment(el, 'second');
    key(comment(el)!, { key: 'Escape' });
    const parent = el.parentNode!;
    el.remove();
    await el.updateComplete;
    parent.append(el);
    await el.updateComplete;
    expect([comment(el) === null, el.shadowRoot!.activeElement === null]).to.deep.equal([true, true]);
    outside.remove();
  });

  it('leaves focus on the toolbar if it moved there during deletion', async () => {
    const el = await annotated();
    const first = marker(el, 'first');
    const select = tool(el, 'Select');
    await focusByKeyboard(first);
    key(first, { key: 'Delete' });
    select.focus();
    await el.updateComplete;
    await waitUntil(() => !first.isConnected, 'deleted note removed');
    expect(el.shadowRoot!.activeElement === select).to.equal(true);
  });

  it('stops a pending toolbar deletion when annotation mode ends', async () => {
    const el = await annotated();
    el.activeAnnotationId = 'second';
    await el.updateComplete;
    let requests = 0;
    el.addEventListener('lr-annotation-delete-request', () => { requests++; });
    el.addEventListener('click', () => { el.annotate = false; }, { capture: true, once: true });
    tool(el, 'Delete annotation').click();
    expect([requests, el.annotations.length]).to.deep.equal([0, 2]);
    expect(el.deleteAnnotation('second')).to.equal(true);
  });

  it('keeps a target focused after a vetoed delete and takes no focus once removed', async () => {
    const el = await annotated();
    const second = marker(el, 'second');
    await focusByKeyboard(second);
    expect(key(second, { key: 'Delete', ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(key(second, { key: 'Escape' }).defaultPrevented).to.equal(false);
    el.addEventListener('lr-annotation-delete-request', (event) => event.preventDefault(), { once: true });
    expect(key(second, { key: 'Delete' }).defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect([el.annotations.length, rows(el)!.activeElement === second]).to.deep.equal([2, true]);
    key(second, { key: 'Backspace' });
    el.remove();
    await el.updateComplete;
    expect(el.annotations.map((annotation) => annotation.id)).to.deep.equal(['first']);
    expect(document.activeElement === document.body).to.equal(true);
  });

  it('ignores history shortcuts during a stroke and arrow keys that no tool button received', async () => {
    const el = await annotated();
    expect(el.deleteAnnotation('first')).to.equal(true);
    el.annotationTool = 'ink';
    await waitUntil(() => rows(el)!.querySelector('[part="annotation-surface"]'), 'drawing surface');
    const surface = rows(el)!.querySelector<HTMLElement>('[part="annotation-surface"]')!;
    const box = surface.getBoundingClientRect();
    const pointer = (type: string, offset: number): void => {
      surface.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, isPrimary: true, button: 0, pointerId: 3, clientX: box.left + offset, clientY: box.top + offset }));
    };
    const base = part(el, 'base')!;
    pointer('pointerdown', 20);
    pointer('pointermove', 60);
    expect(key(base, { key: 'z', ctrlKey: true }).defaultPrevented).to.equal(true);
    expect(el.annotations.map((annotation) => annotation.id)).to.deep.equal(['second']);
    pointer('pointercancel', 60);
    key(base, { key: 'z', ctrlKey: true });
    expect(el.annotations.map((annotation) => annotation.id)).to.deep.equal(['first', 'second']);
    const toolbar = part(el, 'annotation-toolbar')!;
    expect(key(toolbar, { key: 'ArrowRight' }).defaultPrevented).to.equal(false);
  });

  it('highlights each page a text selection covers', async () => {
    const el = await annotated({ pages: 2 });
    el.maxHeight = '900px';
    await waitUntil(() => rows(el)!.querySelectorAll('[part="text-layer"] span').length === 2, 'both page text layers');
    // Rows stack correctly once the list has measured them.
    await waitUntil(() => {
      const [upper, lower] = [...rows(el)!.querySelectorAll('[part="text-layer"]')].map((layer) => layer.getBoundingClientRect());
      return upper!.height === 300 && lower!.height === 300 && lower!.top >= upper!.bottom;
    }, 'measured page rows');
    const [from, to] = [...rows(el)!.querySelectorAll('[part="text-layer"] span')];
    const range = document.createRange();
    range.setStart(from!.firstChild!, 0);
    range.setEnd(to!.firstChild!, 9);
    const native = window.getSelection;
    window.getSelection = (() => ({
      getComposedRanges: () => [range], getRangeAt: () => range, isCollapsed: false, rangeCount: 1,
    })) as unknown as typeof window.getSelection;
    try {
      el.annotationTool = 'highlight';
      await el.updateComplete;
      part(el, 'base')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      await waitUntil(() => el.annotations.length === 4, 'one highlight per page');
    } finally {
      window.getSelection = native;
    }
    const created = el.annotations.slice(2);
    expect(created.map((annotation) => [annotation.kind, annotation.page])).to.deep.equal([['highlight', 1], ['highlight', 2]]);
  });

  it('keeps the signature dialog open when a child reports its own hide, and signs a nameless field without one', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, { widgets: async () => [{ annotationType: 20, fieldType: 'Sig', fieldName: '', rect: [10, 100, 190, 140] }] });
    await waitUntil(() => rows(el)!.querySelector('[part~="form-field-signature"]'), 'signature field');
    rows(el)!.querySelector<HTMLElement>('[part~="form-field-signature"]')!.click();
    await waitUntil(() => customElements.get('lr-signature-pad') && el.shadowRoot!.querySelector('lr-signature-pad'), 'signature dialog', { timeout: 5000 });
    const pad = el.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { strokes: unknown; updateComplete: Promise<unknown> };
    await pad.updateComplete;
    for (const type of ['lr-hide', 'lr-after-hide']) pad.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-signature-pad') === pad).to.equal(true);
    pad.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    await el.updateComplete;
    const created = oneEvent(el, 'lr-annotation-create-request');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!.click();
    const { annotation } = (await created).detail;
    expect([annotation.kind, annotation.field]).to.deep.equal(['signature', undefined]);
  });

  it('explains fields it cannot read when the peer page offers no annotation data', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el);
    await waitUntil(() => rows(el)!.querySelector('[part="form-limit"]'), 'field notice');
    expect(rows(el)!.querySelector('[part="form-limit"]')!.textContent).to.equal('Annotation and form tools could not be loaded.');
    expect(rows(el)!.querySelectorAll('[part~="form-field"]')).to.have.length(0);
  });

  it('keeps the admitted form values when the same object is assigned again after a change to it', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    const values: Record<string, string> = { name: 'Ada' };
    el.formValues = values;
    const admitted = el.formValues;
    values['name'] = 'Grace';
    el.formValues = values;
    expect(el.formValues === admitted && el.formValues['name']).to.equal('Ada');
    el.formValues = { ...values };
    expect(el.formValues['name']).to.equal('Grace');
  });

  it('reads page text past malformed stream chunks and items', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    await open(el, { text: () => [null, 'noise', {}, { items: [{ type: 'beginMarkedContent' }, { str: 5 }, { str: 'Readable', hasEOL: false }] }] });
    expect((await el.getPageText(1)).trim()).to.equal('Readable');
  });

  it('keeps its zoom when the padding leaves a page no room to fit', async () => {
    const root = await fixture<HTMLElement>(html`<div><style>lr-pdf-viewer::part(page) { padding: 40px; }</style><lr-pdf-viewer style="display: block"></lr-pdf-viewer></div>`);
    const el = root.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
    await open(el);
    el.style.inlineSize = '60px';
    el.fit = 'width';
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(el.zoom).to.equal(1);
    el.style.inlineSize = '600px';
    await waitUntil(() => el.zoom > 1, 'the page fits once there is room');
  });

  it('resolves no anchor while detached and stops a quote search at the page ceiling', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    // The documented anchor retry loop would otherwise keep polling for seconds.
    Object.assign(el, { anchorRetryIntervalMs: 5, anchorTimeoutMs: 10 });
    const asked = new Set<number>();
    await open(el, { pages: 1_100, asked, text: (page) => [{ items: [{ str: page === 1_050 ? 'hidden treasure' : `page ${page}`, hasEOL: false }] }] });
    expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'hidden treasure' })).to.equal(false);
    expect([el.page, asked.has(1_000), asked.has(1_050)]).to.deep.equal([1, true, false]);
    el.remove();
    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.equal(false);
  });
});
