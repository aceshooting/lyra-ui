import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { fakeDocument, installFakeLoader, listShadowRoot, stubFetch } from '../../../../test/pdf-viewer-fixtures.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfAnnotation, LyraPdfViewer } from '../../lr-pdf-viewer.js';
import type { PdfCommentEditorState, PdfSignatureRequestState } from './pdf-annotations-controller.js';

/** The members a subclass may use, which are protected on the element. */
interface SubclassApi {
  commentEditor: PdfCommentEditorState | undefined;
  commentOpener: HTMLElement | null;
  signatureRequest: PdfSignatureRequestState | undefined;
  openCommentEditor(target: PdfCommentEditorState): void;
  openSignatureDialog(page: number, rect: readonly [number, number, number, number], field?: string, opener?: HTMLElement | null): void;
}

const notes: LyraPdfAnnotation[] = [
  { id: 'first', kind: 'note', page: 1, point: [40, 60], text: 'First note' },
  { id: 'second', kind: 'note', page: 1, point: [90, 160], text: 'Second note' },
];

describe('PDF viewer comment and signature editors', () => {
  let restore: () => void;
  beforeEach(() => { restore = stubFetch(); });
  afterEach(() => { restore(); });

  async function open(annotate = true) {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer ?annotate=${annotate} .annotations=${notes}></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(1));
    el.src = 'https://example.test/editors.pdf';
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="text-layer"] span'), 'page mounted');
    const root = el.shadowRoot!;
    const tools = () => [...root.querySelectorAll<HTMLButtonElement>('[part~="annotation-tool"]')];
    if (annotate) await waitUntil(() => tools()[1]?.getAttribute('aria-disabled') === 'false', 'annotation tools ready');
    return { el, root, tools, api: el as unknown as SubclassApi, editor: () => root.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea') };
  }

  it('lets a subclass open the editor on an existing note, a new point, or a note that is gone', async () => {
    const { el, api, editor } = await open();
    expect(api.commentEditor).to.equal(undefined);
    api.commentEditor = { id: 'second' };
    await el.updateComplete;
    expect(editor()!.value).to.equal('Second note');
    api.commentEditor = { id: 'missing' };
    await el.updateComplete;
    expect(editor()!.value).to.equal('');
    const point: PdfCommentEditorState = { page: 1, point: [10, 10] };
    api.commentEditor = point;
    api.commentEditor = point;
    expect(api.commentEditor).to.equal(point);
    api.commentEditor = undefined;
    await el.updateComplete;
    expect(editor() === null).to.equal(true);
  });

  it('opens no comment editor in a viewer that does not annotate', async () => {
    const { el, api, editor } = await open(false);
    api.openCommentEditor({ page: 1, point: [10, 10] });
    await el.updateComplete;
    expect(api.commentEditor).to.equal(undefined);
    expect(editor() === null).to.equal(true);
  });

  it('returns focus to the toolbar when the editor was opened from a control that cannot take it back', async () => {
    const { el, root, api, editor } = await open();
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('tabindex', '0');
    el.after(icon);
    icon.focus();
    expect(document.activeElement === icon).to.equal(true);
    api.openCommentEditor({ page: 1, point: [10, 10] });
    expect(api.commentOpener === null).to.equal(true);
    await waitUntil(() => root.activeElement !== null && root.activeElement === editor(), 'editor focused');
    editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await waitUntil(() => root.activeElement?.getAttribute('part')?.includes('annotation-tool'), 'toolbar focused');
    icon.remove();
  });

  it('moves the tab stop to a tool that is pressed again while it is already chosen', async () => {
    const { el, tools } = await open();
    const [select, , ink] = tools();
    ink!.click();
    await el.updateComplete;
    select!.click();
    await el.updateComplete;
    expect(el.annotationTool).to.equal('select');
    ink!.focus();
    ink!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(select!.tabIndex).to.equal(-1);
    select!.click();
    await el.updateComplete;
    expect(el.annotationTool).to.equal('select');
    expect(tools().map(button => button.tabIndex).filter(index => index === 0).length).to.equal(1);
    expect(select!.tabIndex).to.equal(0);
  });

  it('moves focus from a deleted note to its neighbour, then to the toolbar after the last one', async () => {
    const { el, root } = await open();
    const list = () => listShadowRoot(el);
    const marker = (id: string) => list().querySelector<HTMLElement>(`[data-annotation-id="${id}"]`);
    await waitUntil(() => marker('second'), 'notes shown');
    marker('first')!.focus();
    marker('first')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => list().activeElement?.getAttribute('data-annotation-id') === 'second', 'neighbour focused');
    marker('second')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => root.activeElement?.getAttribute('part')?.includes('annotation-tool'), 'toolbar focused');
    expect(el.annotations.length).to.equal(0);
  });

  it('offers the drawn signature as an image with the request, and returns focus after placing it', async () => {
    const { el, root, api, tools } = await open();
    const opener = tools()[0]!;
    opener.focus();
    api.openSignatureDialog(1, [10, 10, 100, 40]);
    const request = api.signatureRequest;
    expect(request?.opener === opener).to.equal(true);
    api.signatureRequest = request;
    await waitUntil(() => customElements.get('lr-signature-pad') && root.querySelector('lr-dialog[open] lr-signature-pad'), 'signature pad', { timeout: 5000 });
    const pad = root.querySelector('lr-signature-pad') as HTMLElement & { strokes: unknown };
    pad.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    Object.defineProperty(pad, 'value', { configurable: true, value: 'data:image/png;base64,AAAA' });
    await el.updateComplete;
    const created = oneEvent(el, 'lr-annotation-create-request');
    root.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!.click();
    expect((await created).detail.image).to.equal('data:image/png;base64,AAAA');
    await waitUntil(() => api.signatureRequest === undefined && root.activeElement === opener, 'focus returned', { timeout: 5000 });
  });
});
