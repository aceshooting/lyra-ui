import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';
import '../../lr-rich-text-editor.js';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control';

async function mounted(template: ReturnType<typeof html>): Promise<LyraRichTextEditor> {
  const el = await fixture<LyraRichTextEditor>(template);
  expect(await el.editorReady).to.equal(true);
  await el.updateComplete;
  return el;
}

const content = (el: LyraRichTextEditor): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
const toolButton = (el: LyraRichTextEditor, action: string): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="toolbar-button-${action}"]`)!;

async function selectAll(el: LyraRichTextEditor): Promise<void> {
  el.focus();
  el.select();
  await el.updateComplete;
}

function paste(target: HTMLElement, data: Record<string, string>): ClipboardEvent {
  const transfer = new DataTransfer();
  for (const [type, value] of Object.entries(data)) transfer.setData(type, value);
  const event = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(event);
  return event;
}

/** Whether this engine keeps `clipboardData` on a script-constructed paste event (Firefox drops it). */
function syntheticClipboardSupported(): boolean {
  const transfer = new DataTransfer();
  transfer.setData('text/plain', 'probe');
  return new ClipboardEvent('paste', { clipboardData: transfer }).clipboardData?.getData('text/plain') === 'probe';
}

describe('<lr-rich-text-editor> editing', () => {
  it('applies every action through applyFormat and tracks pressed state', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"
      actions="heading bold italic underline strikethrough code quote bulleted-list numbered-list code-block horizontal-rule clear-formatting undo redo"></lr-rich-text-editor>`);
    await selectAll(el);
    const steps: ReadonlyArray<readonly [Parameters<LyraRichTextEditor['applyFormat']>[0], string]> = [
      ['bold', '<p><strong>text</strong></p>'],
      ['italic', '<p><strong><em>text</em></strong></p>'],
      ['underline', '<p><strong><em><u>text</u></em></strong></p>'],
      ['clear-formatting', '<p>text</p>'],
      ['strikethrough', '<p><s>text</s></p>'],
      ['strikethrough', '<p>text</p>'],
      ['code', '<p><code>text</code></p>'],
      ['code', '<p>text</p>'],
      ['heading', '<h2>text</h2>'],
      ['heading', '<h3>text</h3>'],
      ['heading', '<p>text</p>'],
      ['quote', '<blockquote><p>text</p></blockquote>'],
      ['quote', '<p>text</p>'],
      ['bulleted-list', '<ul><li><p>text</p></li></ul>'],
      ['numbered-list', '<ol><li><p>text</p></li></ol>'],
      ['numbered-list', '<p>text</p>'],
      ['code-block', '<pre><code>text</code></pre>'],
      ['code-block', '<p>text</p>'],
    ];
    for (const [action, expected] of steps) {
      expect(el.applyFormat(action), action).to.equal(true);
      expect(el.value, action).to.equal(expected);
    }
    el.applyFormat('bold');
    await el.updateComplete;
    expect(toolButton(el, 'bold').getAttribute('aria-pressed')).to.equal('true');
    expect(toolButton(el, 'bold').part.contains('toolbar-button-pressed')).to.equal(true);
    expect(el.isFormatActive('bold')).to.equal(true);
    expect(el.undo()).to.equal(true);
    expect(el.value).to.equal('<p>text</p>');
    expect(el.redo()).to.equal(true);
    expect(el.value).to.equal('<p><strong>text</strong></p>');
    expect(el.applyFormat('heading', { level: 3 })).to.equal(true);
    expect(el.value).to.equal('<h3><strong>text</strong></h3>');
    expect(el.applyFormat('heading', { level: 5 })).to.equal(false);
    expect(el.applyFormat('horizontal-rule')).to.equal(true);
    expect(el.value).to.contain('<hr>');
  });

  it('lets a beforeinput listener veto a toolbar edit', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"></lr-rich-text-editor>`);
    await selectAll(el);
    const types: string[] = [];
    el.addEventListener('beforeinput', (event) => {
      types.push((event as InputEvent).inputType);
      event.preventDefault();
    });
    expect(el.applyFormat('bold')).to.equal(false);
    expect(el.value).to.equal('<p>text</p>');
    expect(types).to.deep.equal(['formatBold']);
  });

  it('toggles marks from the keyboard and announces the new state', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"></lr-rich-text-editor>`);
    await selectAll(el);
    await sendKeys({ press: `${MOD}+b` });
    expect(el.value).to.equal('<p><strong>text</strong></p>');
    await waitUntil(() => sinkTexts('polite').includes('Bold on'));
    await sendKeys({ press: `${MOD}+u` });
    expect(el.value).to.equal('<p><strong><u>text</u></strong></p>');
    await sendKeys({ press: `${MOD}+z` });
    expect(el.value).to.equal('<p><strong>text</strong></p>');
    // Strikethrough is not offered by default, so its chord does nothing.
    await sendKeys({ press: `${MOD}+Shift+X` });
    expect(el.value).to.equal('<p><strong>text</strong></p>');
  });

  it('applies a toolbar button with the pointer while keeping focus in the content', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"></lr-rich-text-editor>`);
    await selectAll(el);
    toolButton(el, 'italic').click();
    expect(el.value).to.equal('<p><em>text</em></p>');
    await el.updateComplete;
    expect(toolButton(el, 'italic').getAttribute('aria-pressed')).to.equal('true');
  });

  it('edits links through the link editor and the link policy', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>" link-target="_blank" link-rel="opener nofollow"></lr-rich-text-editor>`);
    await selectAll(el);
    expect(el.applyFormat('link', { href: 'javascript:alert(1)' })).to.equal(false);
    expect(el.applyFormat('link', { href: 'https://x.test/' })).to.equal(true);
    expect(el.value).to.equal('<p><a href="https://x.test/" target="_blank" rel="nofollow noopener noreferrer">text</a></p>');
    await sendKeys({ press: `${MOD}+k` });
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="link-input"]')!;
    await waitUntil(() => el.shadowRoot!.activeElement === input);
    expect(input.value).to.equal('https://x.test/');
    input.value = 'ftp://x.test/';
    input.dispatchEvent(new Event('input'));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('true');
    expect(el.shadowRoot!.querySelector('.link-error')?.textContent).to.equal('Enter a valid link address.');
    await expect(el).to.be.accessible();
    input.value = 'mailto:a@b.test';
    input.dispatchEvent(new Event('input'));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="link-editor"]') === null).to.equal(true);
    expect(el.value).to.contain('href="mailto:a@b.test"');
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('content');
    await sendKeys({ press: `${MOD}+k` });
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'link-input');
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="link-editor"]') === null).to.equal(true);
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'content');
    el.select();
    toolButton(el, 'link').click();
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="link-remove"]')!.click();
    expect(el.value).to.equal('<p>text</p>');
  });

  it('converts Markdown-style prefixes unless input rules are off', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    el.focus();
    await sendKeys({ type: '## Title' });
    expect(el.value).to.equal('<h2>Title</h2>');
    const plain = await mounted(html`<lr-rich-text-editor without-input-rules></lr-rich-text-editor>`);
    plain.focus();
    await sendKeys({ type: '- item' });
    expect(plain.value).to.equal('<p>- item</p>');
    const unset = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    unset.focus();
    await sendKeys({ type: '- item' });
    expect(unset.value).to.equal('<ul><li><p>item</p></li></ul>');
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Tab' });
    await sendKeys({ type: 'nested' });
    expect(unset.value).to.equal('<ul><li><p>item</p><ul><li><p>nested</p></li></ul></li></ul>');
  });

  it('inserts a line break with Shift+Enter', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    el.focus();
    await sendKeys({ type: 'a' });
    await sendKeys({ press: 'Shift+Enter' });
    await sendKeys({ type: 'b' });
    expect(el.value).to.equal('<p>a<br>b</p>');
    expect(el.getText()).to.equal('a\nb');
  });

  it('sanitizes pasted HTML, reports filtering once and lets the application take over', async function () {
    if (!syntheticClipboardSupported()) this.skip();
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    el.focus();
    const filtered = oneEvent(el, 'lr-content-filtered');
    const pasteEvent = oneEvent(el, 'lr-paste');
    paste(content(el), { 'text/html': '<p style="color:red">ok <b>bold</b><img src="https://x.test/a.png" onerror="x()"><script>x()</script></p>', 'text/plain': 'ok bold' });
    expect((await pasteEvent).detail).to.deep.equal({
      text: 'ok bold',
      html: '<p style="color:red">ok <b>bold</b><img src="https://x.test/a.png" onerror="x()"><script>x()</script></p>',
      files: 0,
    });
    const detail = (await filtered).detail as { source: string; removed: number };
    expect(detail.source).to.equal('paste');
    expect(detail.removed).to.equal(2);
    expect(el.value).to.equal('<p>ok <strong>bold</strong></p>');
    expect(el.value).not.to.contain('style');
    await waitUntil(() => sinkTexts('polite').includes('Some content was removed because the editor does not support it.'));
    el.addEventListener('lr-paste', (event) => event.preventDefault(), { once: true });
    const vetoed = paste(content(el), { 'text/plain': 'ignored' });
    expect(vetoed.defaultPrevented).to.equal(true);
    expect(el.value).to.equal('<p>ok <strong>bold</strong></p>');
  });

  it('inserts text and sanitized HTML through insertContent', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>a</p>"></lr-rich-text-editor>`);
    await selectAll(el);
    expect(el.insertContent('<b>x</b>')).to.equal(true);
    expect(el.value).to.equal('<p>&lt;b&gt;x&lt;/b&gt;</p>');
    el.select();
    const filtered = oneEvent(el, 'lr-content-filtered');
    expect(el.insertContent('<p><em>y</em><iframe src="https://x.test/"></iframe></p>', { as: 'html' })).to.equal(true);
    expect(((await filtered).detail as { source: string }).source).to.equal('insert');
    expect(el.value).to.equal('<p><em>y</em></p>');
  });

  it('keeps lines written as separate blocks apart, in a value, a paste and an insertion', async () => {
    const lines = '<div dir="ltr" onclick="x()">First <b>line</b></div><div><br></div><div>Second line</div>';
    const shown = (el: LyraRichTextEditor): string[] => el.getText().split('\n').filter((line) => line.trim());
    for (const options of ['none', 'task-list', 'table']) {
      const el = await mounted(html`<lr-rich-text-editor ?task-list=${options === 'task-list'} ?table=${options === 'table'}
        value=${lines}></lr-rich-text-editor>`);
      const filtered: unknown[] = [];
      el.addEventListener('lr-content-filtered', (event) => filtered.push(event));
      expect(shown(el), options).to.deep.equal(['First line', 'Second line']);
      expect(el.value).to.match(/^<p>First <strong>line<\/strong><\/p>.*<p>Second line<\/p>$/);
      await selectAll(el);
      expect(el.insertContent(lines, { as: 'html' })).to.equal(true);
      expect(shown(el), options).to.deep.equal(['First line', 'Second line']);
      if (syntheticClipboardSupported()) {
        await selectAll(el);
        paste(content(el), { 'text/html': lines, 'text/plain': 'First line\n\nSecond line' });
        expect(shown(el), options).to.deep.equal(['First line', 'Second line']);
      }
      await new Promise((resolve) => { setTimeout(resolve); });
      expect(filtered.length, 'nothing the user wrote was dropped').to.equal(0);
    }
    const plain = await mounted(html`<lr-rich-text-editor
      value="<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>"></lr-rich-text-editor>`);
    expect(plain.value).to.equal('<p>A</p><p>B</p>');
  });

  it('inserts plain text with one paragraph per line, and with line breaks in code', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<h2>a</h2>"></lr-rich-text-editor>`);
    await selectAll(el);
    expect(el.insertContent('one\r\ntwo\n\nthree')).to.equal(true);
    expect(el.value).to.equal('<h2>one</h2><p>two</p><p>three</p>');
    expect(el.insertContent('!')).to.equal(true);
    expect(el.value, 'the caret is behind the text').to.equal('<h2>one</h2><p>two</p><p>three!</p>');
    el.value = '<pre><code>a</code></pre>';
    el.focus();
    el.insertContent('one\r\ntwo');
    expect(el.value).to.contain('one\ntwo').and.not.contain('\r');
  });

  it('reports the selection and implements the caret protocol for completions', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>hello @jo</p>"></lr-rich-text-editor>`);
    const selections: unknown[] = [];
    el.addEventListener('lr-selection-change', (event) => selections.push((event as CustomEvent).detail));
    await selectAll(el);
    expect(selections.at(-1)).to.deep.equal({ text: 'hello @jo', empty: false, active: [] });
    const detail = selections.at(-1) as { active: string[] };
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.isFrozen(detail.active)).to.equal(true);
    expect(Object.isFrozen((el.constructor as unknown as { immutableEventDetails: readonly string[] }).immutableEventDetails))
      .to.equal(true);
    expect(el.selectionRect()?.width).to.be.greaterThan(0);
    el.focus();
    await sendKeys({ press: 'End' });
    expect(el.textBeforeCaret(3)).to.equal('@jo');
    expect(el.caretRect() !== null).to.equal(true);
    expect(el.replaceBeforeCaret(3, '@joan ')).to.equal(true);
    expect(el.value).to.equal('<p>hello @joan </p>');
  });

  it('keeps the caret, undo history and change event while a host writes every input back', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>ab</p>"></lr-rich-text-editor>`);
    let changes = 0;
    el.addEventListener('change', () => { changes += 1; });
    // Frameworks write the value back from the listener or from the render it schedules.
    el.addEventListener('input', () => {
      const echo = el.value;
      el.value = echo;
      void Promise.resolve().then(() => { el.value = echo; });
    });
    el.focus();
    await sendKeys({ press: 'End' });
    await waitUntil(() => el.textBeforeCaret(2) === 'ab');
    await sendKeys({ type: 'cd' });
    expect(el.value).to.equal('<p>abcd</p>');
    expect(el.textBeforeCaret(4)).to.equal('abcd');
    expect(el.canApplyFormat('undo')).to.equal(true);
    el.blur();
    await waitUntil(() => changes === 1, 'the edit still fires change');
    el.value = '<p>other</p>';
    expect(el.canApplyFormat('undo')).to.equal(false);
  });

  it('never navigates a link in the content on a plain click', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p><a href='https://x.test/'>go</a></p>"></lr-rich-text-editor>`);
    const anchor = content(el).querySelector('a')!;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    anchor.dispatchEvent(click);
    expect(click.defaultPrevented).to.equal(true);
  });
});
