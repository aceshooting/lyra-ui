import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { tag } from '../../../internal/prefix.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraMarkdown } from '../../conversation/markdown/markdown.class.js';
import { LyraMarkdownEditor as MarkdownEditorClass, type LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown.js';
import '../../lr-markdown-editor.js';

const button = (el: LyraMarkdownEditor, selector: string): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(selector)!;

describe('<lr-markdown-editor> boundaries', () => {
  it('answers neutrally before the first render and applies a focus requested then', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(tag('markdown-editor')) as LyraMarkdownEditor;
    el.value = 'draft';
    expect(el.input === null).to.equal(true);
    expect(el.applyFormat('bold')).to.equal(false);
    el.setRangeText('x', 0, 1);
    expect(el.value).to.equal('draft');
    host.append(el);
    el.focus();
    await waitUntil(() => el.input !== null && el.shadowRoot!.activeElement === el.input);
  });

  it('hides the toolbar for malformed mode and action lists and keeps an explicit empty name', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor actions="" modes="" aria-label="" placeholder="Write"></lr-markdown-editor>`);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null).to.equal(true);
    expect(el.input!.getAttribute('aria-label')).to.equal('');
    (el as unknown as { modes: unknown }).modes = null;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="mode-switch"]') === null).to.equal(true);
    el.modes = 'write preview write bogus';
    await el.updateComplete;
    const offered = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="mode-switch"] button')];
    expect(offered.map((node) => node.dataset['mode'])).to.deep.equal(['write', 'preview']);
  });

  it('focuses the current mode button and refuses formatting while only the preview shows', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor mode="preview" resize="auto" value="word"></lr-markdown-editor>`);
    el.focus();
    expect(el.shadowRoot!.activeElement === button(el, '[part~="mode-button-current"]')).to.equal(true);
    expect(el.applyFormat('bold')).to.equal(false);
    el.value = 'word\nword\nword';
    await el.updateComplete;
    expect(el.input!.hidden).to.equal(true);
    expect(el.value).to.equal('word\nword\nword');
  });

  it('reports no selection geometry while the editor is not rendered', async () => {
    const host = await fixture<HTMLElement>(html`<div hidden><lr-markdown-editor value="word"></lr-markdown-editor></div>`);
    const el = host.querySelector<LyraMarkdownEditor>(tag('markdown-editor'))!;
    await el.updateComplete;
    expect(el.selectionRect()).to.equal(null);
    host.hidden = false;
    expect(el.selectionRect()!.height).to.be.greaterThan(0);
  });

  it('removes an empty marker pair and recovers when the editing command throws or does nothing', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="****"></lr-markdown-editor>`);
    el.focus();
    el.setSelectionRange(2, 2);
    expect(el.applyFormat('bold')).to.equal(true);
    expect(el.value).to.equal('');
    const original = Document.prototype.execCommand;
    const commands: Array<() => boolean> = [
      () => { throw new DOMException('not an HTML document', 'InvalidStateError'); },
      () => true,
    ];
    try {
      for (const command of commands) {
        el.value = 'word';
        el.setSelectionRange(0, 4);
        let inputs = 0;
        el.addEventListener('input', () => { inputs++; }, { once: true });
        Document.prototype.execCommand = command;
        expect(el.applyFormat('bold')).to.equal(true);
        expect(el.value).to.equal('**word**');
        expect(inputs).to.equal(1);
      }
    } finally {
      Document.prototype.execCommand = original;
    }
  });

  for (const [when, listen] of [
    ['before the edit', (el: LyraMarkdownEditor, write: () => void) => el.addEventListener('beforeinput', write, { once: true })],
    ['when the source takes focus', (el: LyraMarkdownEditor, write: () => void) => el.addEventListener('focus', write, { once: true })],
  ] as const) {
    it(`leaves a value that a listener writes ${when} alone`, async () => {
      const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
      el.setSelectionRange(0, 4);
      const original = Document.prototype.execCommand;
      let commands = 0;
      Document.prototype.execCommand = () => { commands++; return false; };
      try {
        listen(el, () => { el.value = 'NEXT'; });
        expect(el.applyFormat('bold')).to.equal(false);
      } finally {
        Document.prototype.execCommand = original;
      }
      expect(el.value).to.equal('NEXT');
      expect(commands).to.equal(0);
    });
  }

  it('edits its own source when a focus listener moves focus to another field', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-markdown-editor value="word"></lr-markdown-editor><input value="other"></div>`);
    const el = wrapper.querySelector<LyraMarkdownEditor>(tag('markdown-editor'))!;
    const other = wrapper.querySelector('input')!;
    el.setSelectionRange(0, 4);
    el.addEventListener('focus', () => { other.focus(); other.select(); }, { once: true });
    expect(el.applyFormat('bold')).to.equal(true);
    expect(other.value).to.equal('other');
    expect(el.value).to.equal('**word**');
  });

  it('reports a selection whose text changed at the same offsets', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="hello world"></lr-markdown-editor>`);
    const texts: string[] = [];
    el.addEventListener('lr-selection-change', (event) => { texts.push(event.detail.text); });
    for (const value of ['hello world', 'hello world!', 'other world!']) {
      el.value = value;
      el.setSelectionRange(0, 5);
      el.input!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    }
    await waitUntil(() => texts.length > 1);
    expect(texts).to.deep.equal(['hello', 'other']);
  });

  it('shows the plain text while its own registry lacks the renderer that the page has', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const report = console.error;
    console.error = () => {};
    const scope = createScopedRegistry({ [tag('markdown-editor')]: MarkdownEditorClass });
    const el = scope.createElement(tag('markdown-editor')) as unknown as LyraMarkdownEditor;
    let errors = 0;
    el.addEventListener('lr-preview-error', () => { errors++; });
    el.value = 'plain';
    el.mode = 'preview';
    const part = (name: string): Element | null => el.shadowRoot!.querySelector(`[part="${name}"]`);
    try {
      document.body.append(el);
      await waitUntil(() => el.hasUpdated && part('preview-error'));
      expect(part('preview-fallback')!.textContent).to.equal('plain');
      expect(errors).to.equal(1);
      scope.define(tag('markdown'), LyraMarkdown);
      await waitUntil(() => part('preview-fallback') === null && part('preview-error') === null, 'the renderer took over');
    } finally {
      console.error = report;
      el.remove();
    }
  });

  for (const place of ['source', 'host', 'ancestor'] as const) {
    it(`makes no edit when a listener on the ${place} cancels the browser edit itself`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><lr-markdown-editor value="word"></lr-markdown-editor></div>`);
      const el = wrapper.querySelector<LyraMarkdownEditor>(tag('markdown-editor'))!;
      const target = { source: el.input!, host: el, ancestor: wrapper }[place];
      let canceled = false;
      let inputs = 0;
      // Only some engines announce a scripted editing command; the first request is always announced.
      target.addEventListener('beforeinput', (event) => {
        if ((event as InputEvent).inputType !== 'insertText') return;
        canceled = true;
        event.preventDefault();
      });
      el.addEventListener('input', () => { inputs++; });
      el.focus();
      el.setSelectionRange(0, 4);
      expect(el.applyFormat('bold')).to.equal(!canceled);
      expect(el.value).to.equal(canceled ? 'word' : '**word**');
      expect(inputs).to.equal(canceled ? 0 : 1);
    });
  }

  it('applies an uncancelled edit once, with native undo, while a host listener watches it', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
    let inputs = 0;
    el.addEventListener('beforeinput', () => {});
    el.addEventListener('input', () => { inputs++; });
    el.focus();
    el.setSelectionRange(0, 4);
    expect(el.applyFormat('bold')).to.equal(true);
    expect(el.value).to.equal('**word**');
    expect(inputs).to.equal(1);
    await sendKeys({ press: `${/Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control'}+z` });
    await waitUntil(() => el.value === 'word');
  });

  it('grows while typing in auto resize mode', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor resize="auto" rows="1"></lr-markdown-editor>`);
    const before = el.input!.offsetHeight;
    el.focus();
    for (const key of ['a', 'Enter', 'Enter', 'Enter', 'b']) await sendKeys({ press: key });
    expect(el.value).to.equal('a\n\n\nb');
    expect(el.input!.offsetHeight).to.be.greaterThan(before);
  });

  it('reports nothing for a focus or selection that a listener or fieldset disabled meanwhile', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-markdown-editor value="word"></lr-markdown-editor></fieldset>`);
    const el = fieldset.querySelector<LyraMarkdownEditor>(tag('markdown-editor'))!;
    await el.updateComplete;
    const events: string[] = [];
    for (const type of ['focus', 'lr-selection-change', 'lr-mode-change']) el.addEventListener(type, () => { events.push(type); });
    fieldset.disabled = true;
    el.input!.focus();
    button(el, '[data-mode="preview"]').click();
    expect(events).to.deep.equal([]);
    expect(el.mode).to.equal('write');
    el.input!.blur();
    fieldset.disabled = false;
    await el.updateComplete;
    el.focus();
    el.setSelectionRange(0, 4);
    el.addEventListener('input', () => { fieldset.disabled = true; }, { once: true });
    events.length = 0;
    expect(el.applyFormat('bold')).to.equal(true);
    expect(el.value).to.equal('**word**');
    expect(events).to.deep.equal([]);
  });

  it('ignores the current mode, a key handled earlier, and a switch whose editor is removed', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word" actions="bold italic"></lr-markdown-editor>`);
    const modes: string[] = [];
    el.addEventListener('lr-mode-change', (event) => { modes.push((event as CustomEvent<{ mode: string }>).detail.mode); });
    button(el, '[data-mode="write"]').click();
    expect(modes).to.deep.equal([]);

    const bold = button(el, '[data-action="bold"]');
    bold.focus();
    el.addEventListener('keydown', (event) => event.preventDefault(), { capture: true, once: true });
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === bold).to.equal(true);
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === button(el, '[data-action="italic"]')).to.equal(true);

    button(el, '[data-mode="split"]').click();
    el.remove();
    await el.updateComplete;
    expect(modes).to.deep.equal(['split']);
    expect(document.activeElement === document.body).to.equal(true);
  });
});
