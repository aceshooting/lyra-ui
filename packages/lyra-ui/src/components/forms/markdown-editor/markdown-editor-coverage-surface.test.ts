import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusAfterPointer } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';
import '../../lr-markdown.js';

type Validator = { observedAttributes?: string[]; checkValidity(element: LyraMarkdownEditor): { isValid: boolean; invalidKeys: string[] } };

function part<T extends HTMLElement = HTMLElement>(el: LyraMarkdownEditor, name: string): T {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
}

describe('<lr-markdown-editor> public surface', () => {
  afterEach(() => resetMouse());

  it('keeps the source focused and its selection formatted when a toolbar button is clicked', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
    const ta = el.input!;
    await focusAfterPointer(ta);
    ta.setSelectionRange(0, 4);
    const bold = part(el, 'toolbar-button-bold');
    const rect = bold.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    await waitUntil(() => el.value === '**word**');
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('textarea');
    expect([ta.selectionStart, ta.selectionEnd]).to.deep.equal([2, 6]);
  });

  it('selects all source text through select()', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="# Title"></lr-markdown-editor>`);
    el.select();
    expect([el.input!.selectionStart, el.input!.selectionEnd]).to.deep.equal([0, 7]);
  });

  it('publishes a static validators catalog that reads the current validity', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor required minlength="3"></lr-markdown-editor>`);
    const ctor = el.constructor as typeof el.constructor & { validators: Validator[] };
    expect(ctor.validators).to.have.length(1);
    const [validator] = ctor.validators;
    expect(validator!.observedAttributes).to.include.members(['required', 'minlength', 'maxlength', 'disabled', 'readonly']);
    expect(validator!.checkValidity(el).invalidKeys).to.deep.equal(['valueMissing']);
    el.value = 'long enough';
    await el.updateComplete;
    expect(validator!.checkValidity(el).isValid).to.equal(true);
  });

  it('renders the preview with an already registered renderer and keeps working after adoption into another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="**bold**" mode="preview"></lr-markdown-editor>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-preview-renderer]')?.shadowRoot?.querySelector('strong') != null);
    expect(el.shadowRoot!.querySelectorAll('[part="preview-fallback"]')).to.have.length(0);

    const other = frame.contentDocument!;
    other.body.append(other.adoptNode(el));
    await el.updateComplete;
    expect(el.ownerDocument === other).to.equal(true);
    el.value = '_next_';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="preview-fallback"], [data-preview-renderer]').length).to.be.greaterThan(0);
    el.remove();
  });
});
