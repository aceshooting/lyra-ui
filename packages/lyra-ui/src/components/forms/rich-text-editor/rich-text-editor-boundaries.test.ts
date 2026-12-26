import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { twoFrames } from '../../../../test/frames.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import { __setProseMirrorImporterForTesting, clearProseMirrorCache, loadProseMirror } from './prosemirror-loader.js';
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

  it('re-syncs roving tabindex when a slotted toolbar control mutates its disabled attribute', async () => {
    const el = await mounted(html`<lr-rich-text-editor label="Notes" actions="bold italic">
      <button slot="toolbar-start" type="button">Custom</button>
    </lr-rich-text-editor>`);
    const slottedBtn = el.querySelector<HTMLButtonElement>('button[slot="toolbar-start"]')!;
    await waitUntil(() => slottedBtn.tabIndex === 0 || toolButton(el, 'bold').tabIndex === 0);
    slottedBtn.focus();
    await waitUntil(() => slottedBtn.tabIndex === 0);
    slottedBtn.disabled = true;
    await waitUntil(() => toolButton(el, 'bold').tabIndex === 0, 'bold became active tab stop after slotted disable');
    slottedBtn.disabled = false;
    await waitUntil(() => slottedBtn.tabIndex === 0, 'slotted stop reclaimed active tab stop');
    expect(toolButton(el, 'bold').tabIndex).to.equal(-1);
  });

  it('marks required editor touched when native invalid fires on form submission', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-rich-text-editor name="body" label="Body" required></lr-rich-text-editor>
    </form>`);
    const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    expect(await el.editorReady).to.equal(true);
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    el.dispatchEvent(new Event('invalid', { cancelable: true }));
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(true);
  });

  it('preserves content selection on primary toolbar mousedown and handles non-button and active-link toolbar states', async () => {
    const el = await mounted(html`<lr-rich-text-editor
      label="Notes"
      actions="bold link undo"
      value='<p><a href="https://example.test/doc">Link</a></p>'
    ></lr-rich-text-editor>`);
    const boldBtn = toolButton(el, 'bold');
    const undoBtn = toolButton(el, 'undo') as HTMLButtonElement;
    const linkBtn = toolButton(el, 'link');
    const formatting = part(el, 'formatting')!;

    // Primary mousedown on a toolbar button while content holds focus prevents default so selection stays highlighted.
    el.focus();
    await el.updateComplete;
    const primaryDown = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
    boldBtn.dispatchEvent(primaryDown);
    expect(primaryDown.defaultPrevented).to.equal(true);

    // Secondary mousedown or mousedown on the formatting group background does not prevent default.
    const secondaryDown = new MouseEvent('mousedown', { button: 2, bubbles: true, cancelable: true });
    boldBtn.dispatchEvent(secondaryDown);
    expect(secondaryDown.defaultPrevented).to.equal(false);
    const bgDown = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
    formatting.dispatchEvent(bgDown);
    expect(bgDown.defaultPrevented).to.equal(false);

    // Click on formatting text node, background, disabled button, or unknown action button are all ignored cleanly.
    const textProbe = document.createTextNode(' ');
    formatting.append(textProbe);
    textProbe.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    textProbe.remove();
    formatting.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(undoBtn.disabled).to.equal(true);
    undoBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    const bogus = document.createElement('button');
    bogus.setAttribute('data-tool', '');
    bogus.setAttribute('data-action', 'not-a-real-action');
    formatting.append(bogus);
    bogus.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    bogus.remove();

    // Pointer click (detail: 1) vs keyboard click (detail: 0) on a formatting button.
    el.select();
    boldBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(el.value).to.include('<strong>');

    // Opening the link editor while selection is on an active link exercises the active link toolbar state key.
    el.focus();
    await sendKeys({ press: 'ArrowRight' });
    linkBtn.click();
    await waitUntil(() => part(el, 'link-editor') !== null, 'link editor opened');
    el.select();
    await el.updateComplete;
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => part(el, 'link-editor') === null, 'link editor closed');

    // If the link-editor panel is missing before the async overlay setup completes, linkEditorOpen resets cleanly.
    linkBtn.click();
    await el.updateComplete;
    part(el, 'link-editor')?.remove();
    await twoFrames();
    expect(part(el, 'link-editor') === null).to.equal(true);
  });

  it('tracks valueAtFocus across detach/reconnect and fails closed when startEngine loses connection or mount surface', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <lr-rich-text-editor label="Notes" value="<p>start</p>"></lr-rich-text-editor>
    </div>`);
    const el = host.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    expect(await el.editorReady).to.equal(true);

    // Dispatch a non-browser focus on content (so el.remove() fires no blur) to keep valueAtFocus set
    // across the detached write and initial canonicalization on reconnect.
    el.blur();
    content(el).dispatchEvent(new FocusEvent('focus', { bubbles: false }));
    el.remove();
    expect(el.isConnected).to.equal(false);
    el.value = '<p>clean</p><script>bad()</script>';
    host.append(el);
    expect(await el.editorReady).to.equal(true);
    expect(el.value).to.equal('<p>clean</p>');

    // Test startEngine races with a deferred ProseMirror loader (do not await editor.updateComplete before resolving
    // the loader because getUpdateComplete() awaits enginePending).
    const realKit = (await loadProseMirror())!;
    try {
      let resolveKit!: (kit: unknown) => void;
      clearProseMirrorCache();
      __setProseMirrorImporterForTesting(() => new Promise((resolve) => { resolveKit = resolve; }));

      const disconnecting = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
      host.append(disconnecting);
      await waitUntil(() => part(disconnecting, 'content') !== null && typeof resolveKit === 'function', 'mounted');
      // Resolve peers BEFORE queuing the Lit update so Promise.all settles first while isUpdatePending is true,
      // and performUpdate disconnects the element before super.getUpdateComplete() resolves.
      const updateHook = disconnecting as unknown as { performUpdate(): void };
      const originalPerformUpdate = updateHook.performUpdate.bind(disconnecting);
      let detachOnUpdate = true;
      updateHook.performUpdate = () => {
        originalPerformUpdate();
        if (detachOnUpdate) {
          detachOnUpdate = false;
          disconnecting.remove();
        }
      };
      const readyDisconnected = disconnecting.editorReady;
      // Queue the Lit update in the same tick Promise.all settles so startEngine sees isUpdatePending === true
      // and awaits super.getUpdateComplete(), during which performUpdate removes the element.
      void loadProseMirror().then(() => {
        disconnecting.label = 'Pending update';
      });
      resolveKit(realKit);
      expect(await readyDisconnected).to.equal(false);

      // Missing [part="content"] mount surface after peers resolve fails closed with unavailable state.
      clearProseMirrorCache();
      __setProseMirrorImporterForTesting(() => new Promise((resolve) => { resolveKit = resolve; }));
      const missingMount = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
      host.append(missingMount);
      await waitUntil(() => part(missingMount, 'content') !== null && typeof resolveKit === 'function', 'mounted 2');
      part(missingMount, 'content')?.remove();
      const readyMissing = missingMount.editorReady;
      resolveKit(realKit);
      expect(await readyMissing).to.equal(false);
      expect(missingMount.matches(':state(unavailable)')).to.equal(true);
      missingMount.remove();
    } finally {
      __setProseMirrorImporterForTesting(undefined);
      clearProseMirrorCache();
    }
  });
});
