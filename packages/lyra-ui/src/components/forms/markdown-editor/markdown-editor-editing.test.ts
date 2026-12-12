import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { detectPlatform } from '../../../internal/platform.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';

const isMac = detectPlatform() === 'mac';
const mod = isMac ? 'Meta' : 'Control';

function part<T extends HTMLElement = HTMLElement>(el: LyraMarkdownEditor, name: string): T | null {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
}

describe('<lr-markdown-editor> editing', () => {
  it('keeps an input listener rewrite and fires input once', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
    const ta = el.input!;
    await focusAfterPointer(ta);
    ta.setSelectionRange(0, 4);
    let inputs = 0;
    const rewrite = (): void => {
      inputs++;
      if (el.value === '**word**') el.value = 'rewritten';
    };
    el.addEventListener('input', rewrite);
    try {
      el.applyFormat('bold');
      await el.updateComplete;
      expect(inputs).to.equal(1);
      expect(el.value).to.equal('rewritten');
      expect(ta.value).to.equal('rewritten');
    } finally {
      el.removeEventListener('input', rewrite);
    }
  });

  it('respects a canceled beforeinput and makes no edit', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
    const ta = el.input!;
    await focusAfterPointer(ta);
    ta.setSelectionRange(0, 4);
    let inputs = 0;
    const veto = (event: Event): void => { event.preventDefault(); };
    const count = (): void => { inputs++; };
    ta.addEventListener('beforeinput', veto);
    el.addEventListener('input', count);
    try {
      expect(el.applyFormat('bold')).to.equal(false);
      await el.updateComplete;
      expect(el.value).to.equal('word');
      expect(inputs).to.equal(0);
    } finally {
      ta.removeEventListener('beforeinput', veto);
      el.removeEventListener('input', count);
    }
  });

  it('falls back to setRangeText with one input event when the editing command is unavailable', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
    const ta = el.input!;
    await focusAfterPointer(ta);
    ta.setSelectionRange(0, 4);
    const original = Document.prototype.execCommand;
    let inputs = 0;
    const count = (): void => { inputs++; };
    el.addEventListener('input', count);
    Document.prototype.execCommand = () => false;
    try {
      expect(el.applyFormat('italic')).to.equal(true);
    } finally {
      Document.prototype.execCommand = original;
      el.removeEventListener('input', count);
    }
    expect(el.value).to.equal('_word_');
    expect(inputs).to.equal(1);
    expect([ta.selectionStart, ta.selectionEnd]).to.deep.equal([1, 5]);
  });

  it('formats and replaces against a value written earlier in the same task', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    await focusAfterPointer(el.input!);
    el.value = 'hello';
    el.setRangeText('J', 0, 1);
    expect(el.value).to.equal('Jello');
    await el.updateComplete;
    el.value = 'fresh';
    el.input!.setSelectionRange(0, 0);
    el.applyFormat('bold');
    await el.updateComplete;
    expect(el.value.replaceAll('*', '')).to.equal('fresh');
  });

  it('replaces against a same-task value write while readonly', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor readonly></lr-markdown-editor>`);
    el.value = 'hello';
    el.setRangeText('J', 0, 1);
    expect(el.value).to.equal('Jello');
  });

  it('refuses an edit that would exceed maxlength', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="abc" maxlength="5"></lr-markdown-editor>`);
    el.input!.setSelectionRange(0, 3);
    expect(el.applyFormat('bold')).to.equal(false);
    expect(el.value).to.equal('abc');
  });

  it('applies the link, code, numbered list and quote shortcuts and ignores composing keys', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="x"></lr-markdown-editor>`);
    const ta = el.input!;
    await focusByKeyboard(ta);
    ta.setSelectionRange(0, 1);
    await sendKeys({ press: `${mod}+e` });
    expect(el.value).to.equal('`x`');
    el.value = 'x';
    await el.updateComplete;
    ta.setSelectionRange(0, 1);
    await sendKeys({ press: `${mod}+k` });
    expect(el.value).to.equal('[x](https://)');
    el.value = 'x';
    await el.updateComplete;
    ta.setSelectionRange(0, 0);
    await sendKeys({ press: `${mod}+Shift+Digit7` });
    expect(el.value).to.equal('1. x');
    el.value = 'x';
    await el.updateComplete;
    ta.setSelectionRange(0, 0);
    await sendKeys({ press: `${mod}+Shift+Period` });
    expect(el.value).to.equal('> x');
    const composing = new KeyboardEvent('keydown', {
      key: 'b', code: 'KeyB', ctrlKey: !isMac, metaKey: isMac, isComposing: true, bubbles: true, composed: true, cancelable: true,
    });
    ta.dispatchEvent(composing);
    expect(composing.defaultPrevented).to.equal(false);
    expect(el.value).to.equal('> x');
  });

  it('disables every control from the host disabled attribute and refuses formatting', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor disabled value="x"></lr-markdown-editor>`);
    const buttons = [...el.shadowRoot!.querySelectorAll('button')];
    expect(buttons.length).to.be.greaterThan(0);
    expect(buttons.every(button => button.disabled)).to.equal(true);
    expect(el.input!.disabled).to.equal(true);
    expect(el.matches(':disabled')).to.equal(true);
    expect(el.applyFormat('bold')).to.equal(false);
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('relays no input, change or shortcut from the source while disabled', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor disabled value="word"></lr-markdown-editor>`);
    const seen: string[] = [];
    for (const type of ['input', 'change', 'keydown', 'lr-input', 'lr-change']) {
      el.addEventListener(type, () => seen.push(type));
    }
    const ta = el.input!;
    ta.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, metaKey: true, bubbles: true, composed: true }));
    expect(seen).to.deep.equal([]);
    expect(el.value).to.equal('word');
  });

  it('forwards focus, blur and click to the source and relays focus events', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    const focused = oneEvent(el, 'focus');
    el.focus();
    await focused;
    expect(el.shadowRoot!.activeElement === el.input).to.equal(true);
    const blurred = oneEvent(el, 'blur');
    el.blur();
    await blurred;
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    let clicks = 0;
    el.input!.addEventListener('click', () => clicks++);
    el.click();
    expect(clicks).to.equal(1);
  });

  it('passes spellcheck, autocapitalize, autocorrect and wrap through to the textarea', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`
      <lr-markdown-editor spellcheck="false" autocapitalize="sentences" autocorrect="off" wrap="hard"></lr-markdown-editor>
    `);
    const ta = el.input!;
    expect(ta.getAttribute('spellcheck')).to.equal('false');
    expect(ta.getAttribute('autocapitalize')).to.equal('sentences');
    expect(ta.getAttribute('autocorrect')).to.equal('off');
    expect(ta.getAttribute('wrap')).to.equal('hard');
  });

  it('titles buttons with the platform shortcut alone, never repeating the accessible name', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor></lr-markdown-editor>`);
    const bold = part(el, 'toolbar-button-bold')!;
    expect(bold.getAttribute('aria-label')).to.equal('Bold');
    expect(bold.title).to.equal(isMac ? '⌘B' : 'Ctrl+B');
    expect(part(el, 'toolbar-button-bulleted-list')!.title).to.equal(isMac ? '⇧⌘8' : 'Ctrl+Shift+8');
    expect(part(el, 'toolbar-button-heading')!.hasAttribute('title')).to.equal(false);
    el.strings = { kbdControlVisual: 'Strg', kbdShiftWord: 'Umschalt' };
    await el.updateComplete;
    if (!isMac) expect(part(el, 'toolbar-button-bulleted-list')!.title).to.equal('Strg+Umschalt+8');
  });

  it('names and matches Command chords on Apple platforms', async () => {
    const own = Object.getOwnPropertyDescriptor(navigator, 'userAgentData');
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform: 'macOS' } });
    try {
      const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="word"></lr-markdown-editor>`);
      const bold = part(el, 'toolbar-button-bold')!;
      const quote = part(el, 'toolbar-button-quote')!;
      expect([bold.getAttribute('aria-keyshortcuts'), bold.title]).to.deep.equal(['Meta+B', '⌘B']);
      expect([quote.getAttribute('aria-keyshortcuts'), quote.title]).to.deep.equal(['Meta+Shift+.', '⇧⌘.']);
      const ta = el.input!;
      await focusAfterPointer(ta);
      ta.setSelectionRange(0, 4);
      const press = (init: KeyboardEventInit): boolean =>
        ta.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init }));
      expect(press({ key: 'b', code: 'KeyB', ctrlKey: true })).to.equal(true);
      expect(el.value).to.equal('word');
      expect(press({ key: 'b', code: 'KeyB', metaKey: true })).to.equal(false);
      expect(el.value).to.equal('**word**');
      expect(press({ key: '>', code: 'Period', metaKey: true, shiftKey: true })).to.equal(false);
      expect(el.value).to.equal('> **word**');
    } finally {
      if (own) Object.defineProperty(navigator, 'userAgentData', own);
      else Reflect.deleteProperty(navigator, 'userAgentData');
    }
  });

  it('makes an overflowing preview a keyboard-reachable named region', async () => {
    const el = await fixture<LyraMarkdownEditor>(html`
      <lr-markdown-editor mode="preview" .value=${Array.from({ length: 40 }, (_, index) => `Paragraph ${index}`).join('\n\n')}></lr-markdown-editor>
    `);
    el.style.setProperty('--lr-markdown-editor-max-block-size', '6rem');
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[data-preview-renderer]:defined:not([hidden])'), 'renderer ready');
    const preview = part(el, 'preview')!;
    await waitUntil(() => preview.scrollHeight > preview.clientHeight + 1, 'preview overflows');
    expect(preview.tabIndex).to.equal(0);
    expect(preview.getAttribute('role')).to.equal('region');
    await focusByKeyboard(preview);
    expect(getComputedStyle(preview).outlineStyle).to.not.equal('none');
    await expect(el).to.be.accessible();
  });
});
