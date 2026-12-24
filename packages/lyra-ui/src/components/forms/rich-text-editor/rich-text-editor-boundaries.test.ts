import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { twoFrames } from '../../../../test/frames.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import type { LyraRichTextAction, LyraRichTextEditor } from './rich-text-editor.class.js';
import '../../lr-rich-text-editor.js';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control';

async function mounted(template: ReturnType<typeof html>): Promise<LyraRichTextEditor> {
  const el = await fixture<LyraRichTextEditor>(template);
  expect(await el.editorReady).to.equal(true);
  await el.updateComplete;
  return el;
}

const part = (el: LyraRichTextEditor, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
const content = (el: LyraRichTextEditor): HTMLElement => part(el, 'content')!;
const toolButton = (el: LyraRichTextEditor, action: string): HTMLElement => part(el, `toolbar-button-${action}`)!;
const activePart = (el: LyraRichTextEditor): string | null | undefined => el.shadowRoot!.activeElement?.getAttribute('part');

describe('<lr-rich-text-editor> public API boundaries', () => {
  it('answers neutrally for every query and edit before the editor is ready', () => {
    const el = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
    el.value = '<p>a</p>';
    expect(el.selectionRect()).to.equal(null);
    expect(el.caretRect()).to.equal(null);
    expect(el.textBeforeCaret(5)).to.equal('');
    expect(el.textAfterCaret(5)).to.equal('');
    expect(el.replaceBeforeCaret(1, 'x')).to.equal(false);
    expect(el.canApplyFormat('bold')).to.equal(false);
    expect(el.isFormatActive('bold')).to.equal(false);
    el.select();
    expect(el.value).to.equal('<p>a</p>');
  });

  it('reports which formats apply and rejects unknown, read-only and disabled requests', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"></lr-rich-text-editor>`);
    el.select();
    expect(el.canApplyFormat('bold')).to.equal(true);
    expect(el.canApplyFormat('undo')).to.equal(false);
    expect(el.canApplyFormat('blink' as LyraRichTextAction)).to.equal(false);
    expect(el.selectionRect()!.width).to.be.greaterThan(0);
    el.readonly = true;
    expect(el.canApplyFormat('bold')).to.equal(false);
    expect(el.replaceBeforeCaret(0, 'x')).to.equal(false);
    el.readonly = false;
    el.disabled = true;
    expect(el.canApplyFormat('bold')).to.equal(false);
    expect(el.value).to.equal('<p>text</p>');
  });

  it('bounds caret reads and replacements to finite, whole lengths', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>hello</p>"></lr-rich-text-editor>`);
    el.focus();
    await sendKeys({ press: 'End' });
    await waitUntil(() => el.textBeforeCaret(3) === 'llo');
    expect(el.textBeforeCaret(2.9)).to.equal('lo');
    expect(el.textBeforeCaret(Number.NaN)).to.equal('');
    expect(el.caretRect()!.height).to.be.greaterThan(0);
    expect(el.replaceBeforeCaret(1.5, 'x')).to.equal(false);
    expect(el.replaceBeforeCaret(99, 'x')).to.equal(false);
    expect(el.textAfterCaret(Number.NaN)).to.equal('');
    for (const after of [0.5, -1, 99]) expect(el.replaceBeforeCaret(1, 'x', after), String(after)).to.equal(false);
    expect(el.replaceBeforeCaret(2, 'p!')).to.equal(true);
    expect(el.value).to.equal('<p>help!</p>');
  });

  it('clears on a null value and stays silent about the selection while disabled', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>one</p>"></lr-rich-text-editor>`);
    el.value = null;
    expect(el.value).to.equal('');
    el.disabled = true;
    await el.updateComplete;
    let selections = 0;
    el.addEventListener('lr-selection-change', () => { selections++; });
    el.value = '<p>a longer value</p>';
    expect(el.value).to.equal('<p>a longer value</p>');
    expect(selections).to.equal(0);
  });

  it('applies a focus() requested before the first render and ignores it while disabled', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
    host.append(el);
    el.focus();
    await el.editorReady;
    await waitUntil(() => activePart(el) === 'content');
    el.blur();
    el.disabled = true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('settles as not ready when a startup filter report removes the editor', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
    el.value = '<p>Keep<script>x</script></p>';
    const reports: unknown[] = [];
    el.addEventListener('lr-content-filtered', (event) => {
      reports.push((event as CustomEvent<{ source: string }>).detail.source);
      el.remove();
    });
    host.append(el);
    expect(await el.editorReady).to.equal(false);
    expect(reports).to.deep.equal(['value']);
    expect(el.value).to.equal('<p>Keep</p>');
  });

  it('forwards native text hints, an empty accessible name and bounded layout options', async () => {
    const el = await mounted(html`<lr-rich-text-editor aria-label="" spellcheck="false" autocorrect="off"
      autocapitalize="words" resize="diagonal" rows="0"></lr-rich-text-editor>`);
    const textbox = content(el);
    expect(textbox.getAttribute('spellcheck')).to.equal('false');
    expect(textbox.getAttribute('autocorrect')).to.equal('off');
    expect(textbox.getAttribute('autocapitalize')).to.equal('words');
    expect(textbox.getAttribute('aria-label')).to.equal('');
    const base = part(el, 'base')!;
    expect(base.dataset['resize']).to.equal('auto');
    expect(base.style.getPropertyValue('--_lr-rich-text-editor-rows')).to.equal('6');
    el.rows = 4000;
    el.resize = 'vertical';
    await el.updateComplete;
    expect(base.dataset['resize']).to.equal('vertical');
    expect(base.style.getPropertyValue('--_lr-rich-text-editor-rows')).to.equal('1000');
  });

  it('re-canonicalizes the value under changed options without reporting a user change', async () => {
    const el = await mounted(html`<lr-rich-text-editor
      value='<h2>Title</h2><p><a href="https://x.test/">link</a></p>'></lr-rich-text-editor>`);
    let changes = 0;
    el.addEventListener('change', () => { changes++; });
    el.focus();
    el.linkTarget = '_blank';
    await el.updateComplete;
    expect(el.value).to.contain('target="_blank"').and.to.contain('noopener');
    el.headingLevels = '3';
    await el.updateComplete;
    expect(el.value).to.contain('Title').and.not.to.contain('<h2>');
    const unfocused = el.value;
    el.blur();
    expect(changes).to.equal(0);
    el.linkTarget = '';
    await el.updateComplete;
    expect(el.value).not.to.equal(unfocused);
    expect(el.value).not.to.contain('target=');
  });

  it('stops a focus that reaches the content after a fieldset disabled it, and a change handler that removes it', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-rich-text-editor value="<p>a</p>"></lr-rich-text-editor></fieldset>`);
    const el = fieldset.querySelector<LyraRichTextEditor>(tag('rich-text-editor'))!;
    expect(await el.editorReady).to.equal(true);
    let focuses = 0;
    el.addEventListener('focus', () => { focuses++; });
    fieldset.disabled = true;
    content(el).focus();
    expect(focuses).to.equal(0);
    content(el).blur();
    fieldset.disabled = false;
    await el.updateComplete;
    el.focus();
    expect(focuses).to.equal(1);
    await sendKeys({ type: '!' });
    const events: string[] = [];
    el.addEventListener('change', () => { events.push('change'); el.remove(); });
    el.addEventListener('lr-change', () => { events.push('lr-change'); });
    el.blur();
    expect(events).to.deep.equal(['change']);
  });

  it('reports a paste that carries no clipboard data with empty details', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>a</p>"></lr-rich-text-editor>`);
    const details: unknown[] = [];
    el.addEventListener('lr-paste', (event) => {
      details.push((event as CustomEvent).detail);
      event.preventDefault();
    });
    content(el).dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true }));
    expect(details).to.deep.equal([{ text: '', html: null, files: 0 }]);
    expect(el.value).to.equal('<p>a</p>');
  });

  it('leaves focus alone for a label click that was cancelled, hit a nested label, or reached a disabled editor', async () => {
    const el = await mounted(html`<lr-rich-text-editor>
      <span slot="label"><b>Notes</b> <label>Nested</label></span></lr-rich-text-editor>`);
    const bold = el.querySelector('b')!;
    el.querySelector('label')!.click();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    bold.addEventListener('click', (event) => event.preventDefault(), { once: true });
    bold.click();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.disabled = true;
    bold.click();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    bold.click();
    expect(activePart(el)).to.equal('content');
  });
});

describe('<lr-rich-text-editor> keyboard and link editor boundaries', () => {
  it('keeps focus when it turns read-only and back, and gives it up when disabled, without counting as visited', async () => {
    const el = await mounted(html`<lr-rich-text-editor required></lr-rich-text-editor>`);
    el.focus();
    expect(activePart(el)).to.equal('content');
    let blurs = 0;
    el.addEventListener('blur', () => { blurs++; });
    const updateWarnings = await captureReentrantUpdateWarning(el.localName, async () => {
      for (const readonly of [true, false]) {
        el.readonly = readonly;
        await el.updateComplete;
        await twoFrames();
        expect(activePart(el), `readonly=${readonly}`).to.equal('content');
      }
    });
    expect(updateWarnings).to.equal(0);
    expect(blurs).to.equal(0);
    expect(el.hasAttribute('data-invalid'), 'the required error waits for a real visit').to.equal(false);
    await sendKeys({ type: 'ok' });
    expect(el.value).to.equal('<p>ok</p>');

    el.value = '';
    el.disabled = true;
    await el.updateComplete;
    await twoFrames();
    expect(content(el).getAttribute('contenteditable')).to.equal('false');
    expect(content(el).hasAttribute('tabindex')).to.equal(false);
    el.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('announces both directions of a keyboard toggle', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"></lr-rich-text-editor>`);
    el.focus();
    el.select();
    await sendKeys({ press: `${MOD}+i` });
    await waitUntil(() => sinkTexts('polite').includes('Italic on'));
    await sendKeys({ press: `${MOD}+i` });
    await waitUntil(() => sinkTexts('polite').includes('Italic off'));
    expect(el.value).to.equal('<p>text</p>');
  });

  it('ignores formatting chords while read-only', async () => {
    const el = await mounted(html`<lr-rich-text-editor readonly value="<p>text</p>"></lr-rich-text-editor>`);
    el.focus();
    expect(activePart(el)).to.equal('content');
    await sendKeys({ press: `${MOD}+i` });
    expect(el.value).to.equal('<p>text</p>');
  });

  it('keeps Alt+F10 in the content when no toolbar button can take focus, with one stable tab stop', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="undo redo" value="<p>a</p>"></lr-rich-text-editor>`);
    expect(toolButton(el, 'undo').tabIndex).to.equal(0);
    expect(toolButton(el, 'redo').tabIndex).to.equal(-1);
    el.focus();
    await sendKeys({ press: 'Alt+F10' });
    expect(activePart(el)).to.equal('content');
    el.actions = '';
    await el.updateComplete;
    expect(part(el, 'toolbar') === null).to.equal(true);
    await sendKeys({ press: 'Alt+F10' });
    expect(activePart(el)).to.equal('content');
  });

  it('follows focus to another button and ignores keys that do not move', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="bold italic quote" value="<p>a</p>"></lr-rich-text-editor>`);
    toolButton(el, 'quote').focus();
    await waitUntil(() => toolButton(el, 'quote').tabIndex === 0);
    expect(toolButton(el, 'bold').tabIndex).to.equal(-1);
    await sendKeys({ press: 'x' });
    expect(el.shadowRoot!.activeElement === toolButton(el, 'quote')).to.equal(true);
    expect(el.value).to.equal('<p>a</p>');
  });

  it('does not open the link editor where links cannot apply, and reopens one editor in place', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<pre><code>code</code></pre>"></lr-rich-text-editor>`);
    el.focus();
    el.select();
    expect(el.applyFormat('link')).to.equal(false);
    await el.updateComplete;
    expect(part(el, 'link-editor') === null).to.equal(true);

    el.value = '<p>text</p>';
    el.select();
    el.applyFormat('link');
    await waitUntil(() => activePart(el) === 'link-input');
    el.applyFormat('link');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="link-editor"]').length).to.equal(1);
    await waitUntil(() => activePart(el) === 'link-input');
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(part(el, 'link-editor') === null).to.equal(true);
    await waitUntil(() => activePart(el) === 'content');
  });
});

describe('<lr-rich-text-editor> slotted toolbar boundaries', () => {
  it('manages authored and shadow-root stops while skipping hidden items and nested composites', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="bold"></lr-rich-text-editor>`);
    const item = document.createElement('div');
    item.slot = 'toolbar-end';
    item.innerHTML = `<div id="authored" tabindex="0"></div><button id="hidden" hidden type="button">h</button>
      <div role="menu"><button id="nested" type="button">m</button></div><div id="plain"></div>`;
    const composed = document.createElement('div');
    composed.slot = 'toolbar-end';
    composed.attachShadow({ mode: 'open' }).innerHTML = `<button id="inner" type="button">i</button>
      <div id="focusable" tabindex="0"></div><div role="listbox"><button id="option" type="button">o</button></div>`;
    el.append(item, composed);
    const query = (selector: string): HTMLElement =>
      (item.querySelector<HTMLElement>(selector) ?? composed.shadowRoot!.querySelector<HTMLElement>(selector))!;
    await waitUntil(() => query('#inner').getAttribute('tabindex') === '-1');
    expect(query('#authored').getAttribute('tabindex')).to.equal('-1');
    expect(query('#focusable').getAttribute('tabindex')).to.equal('-1');
    for (const selector of ['#hidden', '#nested', '#plain', '#option']) {
      expect(query(selector).hasAttribute('tabindex'), selector).to.equal(false);
    }
    expect(toolButton(el, 'bold').tabIndex).to.equal(0);
    el.remove();
    expect(query('#authored').getAttribute('tabindex')).to.equal('0');
    expect(query('#inner').hasAttribute('tabindex')).to.equal(false);
  });

  it('leaves a key that a slotted control already handled', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="bold">
      <button slot="toolbar-start" type="button">Own keys</button></lr-rich-text-editor>`);
    const button = el.querySelector('button')!;
    await waitUntil(() => button.getAttribute('tabindex') === '0');
    button.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    button.focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement === button).to.equal(true);
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === toolButton(el, 'bold')).to.equal(true);
  });

  it('keeps the toolbar usable when slotted action providers throw or return malformed actions', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="bold italic" value="<p>a</p>"></lr-rich-text-editor>`);
    const boom = (): never => { throw new Error('provider boom'); };
    const provider = (getToolbarActions: () => unknown, slot = 'toolbar-end'): HTMLElement => {
      const host = document.createElement('button');
      host.type = 'button';
      host.slot = slot;
      Object.defineProperty(host, 'getToolbarActions', { value: getToolbarActions });
      return host;
    };
    const synced: number[] = [];
    const healthy: LyraToolbarAction = {
      id: 'healthy', disabled: false, focus: boom, setTabIndex: (next) => { synced.push(next); },
      releaseTabIndex: boom, matchesEventPath: boom,
    };
    const hostile: LyraToolbarAction = {
      id: 'hostile', get disabled(): boolean { return boom(); }, focus: boom, setTabIndex: boom,
      releaseTabIndex: boom, matchesEventPath: () => false,
    };
    const good = provider(() => [healthy, hostile, null, { id: 'partial' }]);
    Object.defineProperty(good, 'updateComplete', { get: boom });
    // A provider ahead of the buttons cannot hide the focused button from the arrow keys either.
    const ahead = provider(() => [{ ...healthy, id: 'ahead', disabled: true, setTabIndex: () => {} }], 'toolbar-start');
    el.append(ahead, provider(boom), provider(() => 'nope'), good);
    await waitUntil(() => synced.includes(-1));

    toolButton(el, 'bold').focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === toolButton(el, 'italic')).to.equal(true);
    // The next stop is the provider's action; its focus() throws, and the roving stop still moves to it.
    await sendKeys({ press: 'ArrowRight' });
    expect(synced.at(-1)).to.equal(0);
    expect(toolButton(el, 'italic').tabIndex).to.equal(-1);

    // Removing the provider gives the stop back to a formatting button even though its release throws.
    const before = synced.length;
    const slotted = oneEvent(el.shadowRoot!.querySelector('slot[name="toolbar-end"]')!, 'slotchange');
    good.remove();
    await slotted;
    await waitUntil(() => toolButton(el, 'bold').tabIndex === 0);
    expect(synced.length).to.equal(before);
    el.applyFormat('bold');
    el.append(good);
    await waitUntil(() => synced.length > before);
    el.remove();
    expect(el.isConnected).to.equal(false);
    expect(good.getAttribute('slot')).to.equal('toolbar-end');
  });
});
