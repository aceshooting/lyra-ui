import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { detectPlatform } from '../../../internal/platform.js';
import { attachMentionTrigger, type LyraMentionPopover } from '../../lr-mention-popover.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';
import '../../lr-textarea.js';

const mod = detectPlatform() === 'mac' ? 'Meta' : 'Control';

function part<T extends HTMLElement = HTMLElement>(el: LyraMarkdownEditor, name: string): T | null {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
}

function textarea(el: LyraMarkdownEditor): HTMLTextAreaElement {
  return el.input!;
}

function toolButtons(el: LyraMarkdownEditor): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="toolbar"] button')];
}

async function settledPreview(el: LyraMarkdownEditor): Promise<HTMLElement> {
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector('[data-preview-renderer]:defined:not([hidden])'), 'preview renderer ready');
  const renderer = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[data-preview-renderer]')!;
  await renderer.updateComplete;
  await waitUntil(() => renderer.shadowRoot?.querySelector('[part="content"]:not([data-fallback])'), 'markdown parsed');
  return renderer;
}

describe('<lr-markdown-editor>', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
  });

  it('renders a labelled native textarea with hint, toolbar and modes, and is accessible when populated', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`
      <lr-markdown-editor label="Description" hint="Markdown is supported" value="# Title"></lr-markdown-editor>
    `);
    const ta = textarea(el);
    expect(ta.localName).to.equal('textarea');
    expect(ta.value).to.equal('# Title');
    expect(part(el, 'form-control-label')!.hidden).to.equal(false);
    expect(ta.getAttribute('aria-describedby')).to.equal('markdown-editor-hint');
    expect(part(el, 'toolbar')!.getAttribute('role')).to.equal('toolbar');
    expect(toolButtons(el).map(button => button.dataset['action'] ?? button.dataset['mode'])).to.deep.equal([
      'heading', 'bold', 'italic', 'code', 'link', 'quote', 'bulleted-list', 'numbered-list', 'write', 'preview', 'split',
    ]);
    expect(toolButtons(el).filter(button => button.tabIndex === 0).length).to.equal(1);
    expect(part(el, 'mode-button-write')!.getAttribute('aria-pressed')).to.equal('true');
    expect(part(el, 'mode-button-preview')!.getAttribute('aria-pressed')).to.equal('false');
    await expect(el).to.be.accessible();
  });

  it('uses the English fallback names and lets a .strings override reach the DOM', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    expect(textarea(el).getAttribute('aria-label')).to.equal('Markdown');
    expect(part(el, 'toolbar-button-bold')!.getAttribute('aria-label')).to.equal('Bold');
    expect(part(el, 'toolbar-button-bold')!.title).to.match(/^(Ctrl\+B|⌘B)$/);
    expect(part(el, 'toolbar')!.getAttribute('aria-label')).to.equal('Markdown toolbar');
    expect(part(el, 'mode-button-preview')!.textContent!.trim()).to.equal('Preview');
    el.strings = { markdownEditorBold: 'Gras', markdownEditorPreview: 'Aperçu', markdownEditorLabel: 'Texte' };
    await el.updateComplete;
    expect(part(el, 'toolbar-button-bold')!.getAttribute('aria-label')).to.equal('Gras');
    expect(part(el, 'mode-button-preview')!.textContent!.trim()).to.equal('Aperçu');
    expect(textarea(el).getAttribute('aria-label')).to.equal('Texte');
  });

  it('lets a host aria-label win over the label and placeholder fallback', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor aria-label="Release notes" placeholder="Write here"></lr-markdown-editor>`);
    expect(textarea(el).getAttribute('aria-label')).to.equal('Release notes');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(textarea(el).getAttribute('aria-label')).to.equal('Write here');
  });

  it('participates in forms: submission, required validity, reset to default and custom validity', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-markdown-editor name="body" required value="Draft"></lr-markdown-editor>
    </form>`);
    const el = form.querySelector('lr-markdown-editor')!;
    expect(new FormData(form).get('body')).to.equal('Draft');
    expect(el.checkValidity()).to.equal(true);
    el.value = '';
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.not.equal('');
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(true);
    el.setCustomValidity('Server rejected it');
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('Draft');
    expect(textarea(el).value).to.equal('Draft');
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.validationMessage).to.equal('Server rejected it');
    el.setCustomValidity('');
    expect(el.checkValidity()).to.equal(true);
  });

  it('reports min and max length and is barred from validation while readonly or in a disabled fieldset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset>
      <lr-markdown-editor required minlength="5"></lr-markdown-editor>
    </fieldset></form>`);
    const el = form.querySelector('lr-markdown-editor')!;
    el.value = 'abc';
    expect(el.validity.tooShort).to.equal(true);
    el.readonly = true;
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    el.readonly = false;
    await el.updateComplete;
    const fieldset = form.querySelector('fieldset')!;
    fieldset.disabled = true;
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    expect(toolButtons(el).every(button => button.disabled)).to.equal(true);
    expect(textarea(el).disabled).to.equal(true);
    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);
  });

  it('relays typing as input and lr-input and commits change on blur', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    const inputs: string[] = [];
    el.addEventListener('lr-input', (event) => inputs.push(event.detail.value));
    await focusByKeyboard(textarea(el));
    await sendKeys({ type: 'hi' });
    expect(el.value).to.equal('hi');
    expect(inputs).to.deep.equal(['h', 'hi']);
    const change = oneEvent(el, 'lr-change');
    textarea(el).blur();
    expect((await change).detail.value).to.equal('hi');
  });

  it('wraps the selection from a toolbar button, keeps focus in the source and supports native undo', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="make it bold"></lr-markdown-editor>`);
    const ta = textarea(el);
    await focusAfterPointer(ta);
    ta.setSelectionRange(8, 12);
    const input = oneEvent(el, 'lr-input');
    part(el, 'toolbar-button-bold')!.click();
    expect((await input).detail.value).to.equal('make it **bold**');
    expect(el.value).to.equal('make it **bold**');
    expect(el.shadowRoot!.activeElement === ta).to.equal(true);
    expect([ta.selectionStart, ta.selectionEnd]).to.deep.equal([10, 14]);
    expect(el.ownerDocument.execCommand('undo')).to.equal(true);
    await el.updateComplete;
    expect(el.value).to.equal('make it bold');
  });

  it('applies keyboard shortcuts, including shifted list chords, and ignores a key an earlier listener handled', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="item"></lr-markdown-editor>`);
    const ta = textarea(el);
    await focusByKeyboard(ta);
    ta.setSelectionRange(0, 4);
    await sendKeys({ press: `${mod}+b` });
    expect(el.value).to.equal('**item**');
    await sendKeys({ press: `${mod}+b` });
    expect(el.value).to.equal('item');
    await sendKeys({ press: `${mod}+Shift+Digit8` });
    expect(el.value).to.equal('- item');
    const veto = (event: KeyboardEvent): void => { if (event.key.toLowerCase() === 'i') event.preventDefault(); };
    el.addEventListener('keydown', veto, { capture: true });
    try {
      await sendKeys({ press: `${mod}+i` });
      expect(el.value).to.equal('- item');
    } finally {
      el.removeEventListener('keydown', veto, { capture: true });
    }
    el.readonly = true;
    await el.updateComplete;
    await sendKeys({ press: `${mod}+b` });
    expect(el.value).to.equal('- item');
  });

  it('roves the toolbar with arrows, mirrored under RTL, as one tab stop', async () => {
    const host = await fixture<HTMLDivElement>(html`<div dir="rtl"><lr-markdown-editor actions="bold italic"></lr-markdown-editor></div>`);
    const el = host.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
    const buttons = toolButtons(el);
    await focusByKeyboard(buttons[0]!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);
    await sendKeys({ press: 'End' });
    expect(el.shadowRoot!.activeElement === buttons.at(-1)).to.equal(true);
    expect(buttons.at(-1)!.tabIndex).to.equal(0);
    expect(buttons[0]!.tabIndex).to.equal(-1);
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement === textarea(el)).to.equal(true);
  });

  it('mirrors directional toolbar glyphs under RTL only', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <lr-markdown-editor dir="rtl" actions="bold quote bulleted-list"></lr-markdown-editor>
      <lr-markdown-editor actions="quote bulleted-list"></lr-markdown-editor>
    </div>`);
    const [rtl, ltr] = [...host.querySelectorAll<LyraMarkdownEditor>('lr-markdown-editor')];
    const glyph = (el: LyraMarkdownEditor, action: string): Element =>
      el.shadowRoot!.querySelector<HTMLElement>(`[part~="toolbar-button-${action}"] [part~="toolbar-icon"]`)!;
    for (const action of ['quote', 'bulleted-list']) {
      expect(getComputedStyle(glyph(rtl!, action)).transform, action).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
      expect(getComputedStyle(glyph(ltr!, action)).transform, `ltr ${action}`).to.equal('none');
    }
    expect(getComputedStyle(glyph(rtl!, 'bold')).transform).to.equal('none');
  });

  it('switches modes from the mode buttons and renders a sanitized preview', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`
      <lr-markdown-editor label="Body" .value=${'**bold** <img src="x" alt="" onerror="window.__mdEditorXss = 1"><script>window.__mdEditorXss = 2</script>'}></lr-markdown-editor>
    `);
    const settled: Event[] = [];
    const record = (event: Event): void => { settled.push(event); };
    document.addEventListener('lr-content-settled', record);
    try {
      const modeChange = oneEvent(el, 'lr-mode-change');
      part(el, 'mode-button-preview')!.click();
      expect((await modeChange).detail.mode).to.equal('preview');
      expect(el.mode).to.equal('preview');
      const renderer = await settledPreview(el);
      expect(textarea(el).hidden).to.equal(true);
      expect(part(el, 'formatting') === null).to.equal(true);
      const content = renderer.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.querySelector('strong')?.textContent).to.equal('bold');
      expect(content.querySelector('script') === null).to.equal(true);
      expect(content.querySelector('[onerror]') === null).to.equal(true);
      expect((window as Window & { __mdEditorXss?: number }).__mdEditorXss).to.equal(undefined);
      expect(settled.length, 'internal renderer events stay inside the editor').to.equal(0);
      expect(part(el, 'mode-button-preview')!.getAttribute('aria-pressed')).to.equal('true');
      await expect(el).to.be.accessible();
    } finally {
      document.removeEventListener('lr-content-settled', record);
    }
  });

  it('shows source and preview side by side in split mode, stacking them in a narrow allocation', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <lr-markdown-editor mode="split" value="# Heading"></lr-markdown-editor>
    </div>`);
    host.style.inlineSize = '960px';
    const el = host.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
    await settledPreview(el);
    const ta = textarea(el);
    const preview = part(el, 'preview')!;
    expect(ta.hidden).to.equal(false);
    expect(preview.getBoundingClientRect().left).to.not.equal(ta.getBoundingClientRect().left);
    await expect(el).to.be.accessible();
    host.style.inlineSize = '320px';
    await waitUntil(() => Math.abs(preview.getBoundingClientRect().left - ta.getBoundingClientRect().left) < 1, 'stacked');
    const base = part(el, 'base')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    const toolbar = part(el, 'toolbar')!;
    expect(toolbar.getBoundingClientRect().right).to.be.at.most(base.getBoundingClientRect().right + 1);
  });

  it('fails closed with a localized notice, one announcement and lr-preview-error when the renderer reports an error', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor mode="preview" value="text"></lr-markdown-editor>`);
    const renderer = await settledPreview(el);
    const failed = oneEvent(el, 'lr-preview-error');
    const announced: string[] = [];
    const original = AnnouncementSinkController.prototype.announceAssertive;
    AnnouncementSinkController.prototype.announceAssertive = function (this: AnnouncementSinkController, message: string): boolean {
      announced.push(message);
      return original.call(this, message);
    };
    let escaped = false;
    const watch = (): void => { escaped = true; };
    document.addEventListener('lr-render-error', watch);
    try {
      renderer.dispatchEvent(new CustomEvent('lr-render-error', { detail: { error: 'peer missing' }, bubbles: true, composed: true }));
      expect((await failed).detail.error).to.equal('peer missing');
      await el.updateComplete;
      const notice = part(el, 'preview-error')!;
      expect(notice.textContent!.trim()).to.equal('Preview unavailable. Showing plain text.');
      expect(notice.hasAttribute('role')).to.equal(false);
      expect(escaped).to.equal(false);
      await waitUntil(() => sinkTexts('assertive').includes('Preview unavailable. Showing plain text.'), 'announced');
      const again = oneEvent(el, 'lr-preview-error');
      renderer.dispatchEvent(new CustomEvent('lr-render-error', { detail: { error: 'again' }, bubbles: true, composed: true }));
      await again;
      await el.updateComplete;
      expect(announced).to.deep.equal(['Preview unavailable. Showing plain text.']);
    } finally {
      AnnouncementSinkController.prototype.announceAssertive = original;
      document.removeEventListener('lr-render-error', watch);
    }
  });

  it('does not fire lr-mode-change for programmatic mode writes and hides formatting while readonly', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    let fired = 0;
    el.addEventListener('lr-mode-change', () => fired++);
    el.mode = 'split';
    await el.updateComplete;
    expect(fired).to.equal(0);
    el.mode = 'write';
    el.readonly = true;
    await el.updateComplete;
    expect(part(el, 'formatting') === null).to.equal(true);
    expect(part(el, 'mode-switch') !== null).to.equal(true);
    expect(el.applyFormat('bold')).to.equal(false);
  });

  it('restores declared defaults when the actions, modes and mode attributes are removed', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor actions="bold" modes="write" mode="split"></lr-markdown-editor>`);
    expect(toolButtons(el).length).to.equal(1);
    expect(part(el, 'mode-switch') === null).to.equal(true);
    el.removeAttribute('actions');
    el.removeAttribute('modes');
    el.removeAttribute('mode');
    await el.updateComplete;
    expect(el.actions).to.equal('heading bold italic code link quote bulleted-list numbered-list');
    expect(el.mode).to.equal('write');
    expect(toolButtons(el).length).to.equal(11);
    el.actions = '';
    await el.updateComplete;
    expect(part(el, 'formatting') === null).to.equal(true);
    el.mode = 'bogus' as LyraMarkdownEditor['mode'];
    await el.updateComplete;
    expect(textarea(el).hidden).to.equal(false);
  });

  it('reports selection changes once per selection and measures a selection rect', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="hello world"></lr-markdown-editor>`);
    const ta = textarea(el);
    await focusByKeyboard(ta);
    const changes: string[] = [];
    el.addEventListener('lr-selection-change', (event) => changes.push(event.detail.text));
    ta.setSelectionRange(0, 5);
    ta.dispatchEvent(new Event('select'));
    ta.dispatchEvent(new Event('select'));
    expect(changes).to.deep.equal(['hello']);
    const rect = el.selectionRect()!;
    const box = ta.getBoundingClientRect();
    expect(rect.width).to.be.greaterThan(0);
    expect(rect.left).to.be.within(box.left, box.right);
    expect(rect.top).to.be.within(box.top, box.bottom);
  });

  it('composes with attachMentionTrigger through the input getter', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-markdown-editor></lr-markdown-editor><lr-mention-popover></lr-mention-popover></div>`);
    const el = host.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
    const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    const dispose = attachMentionTrigger(el, popover, { trigger: '@', items: [{ suggestionId: 'ada', label: 'Ada' }] });
    try {
      await focusByKeyboard(textarea(el));
      await sendKeys({ type: 'Hi @A' });
      await popover.updateComplete;
      expect(popover.open).to.equal(true);
      expect(popover.query).to.equal('A');
      expect(popover.anchor === textarea(el)).to.equal(true);
    } finally {
      dispose();
    }
  });

  it('completes a mention with its insert text, reuses the closing text and undoes it in one step', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-markdown-editor></lr-markdown-editor><lr-mention-popover></lr-mention-popover></div>`);
    const el = host.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
    const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    const dispose = attachMentionTrigger(el, popover, {
      trigger: '{{', closing: '}}', items: [{ suggestionId: 'input', label: 'Workflow input', insertText: 'input' }],
    });
    try {
      const ta = textarea(el);
      await focusByKeyboard(ta);
      await sendKeys({ type: '{{wor}}' });
      ta.setSelectionRange(5, 5);
      ta.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      await popover.updateComplete;
      expect(popover.open).to.equal(true);
      await sendKeys({ press: 'Enter' });
      expect([el.value, ta.selectionStart]).to.deep.equal(['{{input}}', 9]);
      expect(ta.ownerDocument.execCommand('undo')).to.equal(true);
      expect(el.value).to.equal('{{wor}}');
    } finally {
      dispose();
    }
  });

  it('grows with the value in auto resize mode without counting the placeholder', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor resize="auto" rows="2" placeholder=${'long placeholder '.repeat(40)}></lr-markdown-editor>`);
    const ta = textarea(el);
    const empty = ta.getBoundingClientRect().height;
    el.value = Array.from({ length: 12 }, (_, index) => `line ${index}`).join('\n');
    await el.updateComplete;
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(empty * 2);
  });

  it('shares the default padding, text size and radius of lr-textarea and keeps its padding tokens', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="font-size: 20px">
      <lr-textarea label="Plain"></lr-textarea>
      <lr-markdown-editor label="Source" mode="split" value="Text"></lr-markdown-editor>
    </div>`);
    const el = wrap.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
    await el.updateComplete;
    const plain = getComputedStyle(wrap.querySelector('lr-textarea')!.shadowRoot!.querySelector('textarea')!);
    const source = getComputedStyle(textarea(el));
    const preview = getComputedStyle(part(el, 'preview')!);
    expect(plain.paddingTop).to.equal('12px');
    for (const pane of [source, preview]) {
      for (const side of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontSize'] as const) {
        expect(pane[side], side).to.equal(plain[side]);
      }
    }
    expect(getComputedStyle(part(el, 'base')!).borderTopLeftRadius).to.equal(plain.borderTopLeftRadius);
    el.style.setProperty('--lr-markdown-editor-padding', '5px');
    expect([source.paddingLeft, preview.paddingLeft]).to.deep.equal(['5px', '5px']);
    el.style.setProperty('--lr-markdown-editor-preview-padding', '7px');
    expect([source.paddingLeft, preview.paddingLeft]).to.deep.equal(['5px', '7px']);
  });

  it('eases the frame border normally and drops the transition under reduced motion', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    const base = part(el, 'base')!;
    expect(getComputedStyle(base).transitionDuration).to.not.equal('0s');
    await setReducedMotion('reduce');
    await waitUntil(() => getComputedStyle(base).transitionDuration === '0s', 'transition removed');
  });

  it('reports specific localized messages for minlength and maxlength violations and normalizes reflected enums', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`
      <lr-markdown-editor minlength="5" maxlength="8" value="abc" mode="bogus" resize="invalid" label-display="nope"></lr-markdown-editor>
    `);
    expect(el.mode).to.equal('write');
    expect(el.resize).to.equal('vertical');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal('Minimum length: 5.');

    el.value = '123456789';
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.validationMessage).to.equal('Maximum length: 8.');
  });
});
