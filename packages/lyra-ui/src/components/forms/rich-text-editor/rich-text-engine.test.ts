import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { FormatToolbarAction } from '../../../internal/format-toolbar.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { loadProseMirror } from '../../../internal/prosemirror-loader.js';
import { createRichTextEngine, type RichTextEngine } from './rich-text-engine.js';
import { createRichTextSchema, createRichTextValueSerializer, serializeRichTextDoc } from './rich-text-schema.js';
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

/** Moves the caret to just after `text`, the start of the first block, one observed step at a time:
 *  right after a focus the editor can still restore its own selection over the first key. */
async function caretAfter(el: LyraRichTextEditor, text: string): Promise<void> {
  if (el.shadowRoot!.activeElement !== content(el)) el.focus();
  const before = (): string => el.textBeforeCaret(100);
  for (let presses = 0; before() !== text && presses < 30; presses++) {
    const from = before();
    await sendKeys({ press: from.length < text.length ? 'ArrowRight' : 'ArrowLeft' });
    await waitUntil(() => before() !== from, undefined, { timeout: 200, interval: 10 }).catch(() => {});
  }
  expect(before()).to.equal(text);
}

function transferOf(data: Record<string, string>, files: readonly File[] = []): DataTransfer {
  const transfer = new DataTransfer();
  for (const [type, value] of Object.entries(data)) transfer.setData(type, value);
  for (const file of files) transfer.items.add(file);
  return transfer;
}

function paste(el: LyraRichTextEditor, clipboardData?: DataTransfer): ClipboardEvent {
  const event = new ClipboardEvent('paste', {
    ...(clipboardData ? { clipboardData } : {}), bubbles: true, cancelable: true, composed: true,
  });
  content(el).dispatchEvent(event);
  return event;
}

function drop(el: LyraRichTextEditor, dataTransfer: DataTransfer): DragEvent {
  const rect = content(el).querySelector('p')!.getBoundingClientRect();
  const event = new DragEvent('drop', {
    dataTransfer, clientX: Math.round(rect.left + 1), clientY: Math.round(rect.top + rect.height / 2),
    bubbles: true, cancelable: true, composed: true,
  });
  content(el).dispatchEvent(event);
  return event;
}

/** Firefox drops `clipboardData` from a script-constructed paste event. */
const keepsClipboardData = (): boolean =>
  new ClipboardEvent('paste', { clipboardData: transferOf({ 'text/plain': 'probe' }) }).clipboardData?.getData('text/plain') === 'probe';

describe('<lr-rich-text-editor> engine: keyboard and ingress', () => {
  it('lets the browser neither format nor undo on its own', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="italic"></lr-rich-text-editor>`);
    el.focus();
    await sendKeys({ type: 'typed' });
    el.select();
    await sendKeys({ press: `${MOD}+b` });
    expect(el.value).to.equal('<p>typed</p>');
    // A programmatic write clears the editor's history, whatever the browser still remembers.
    el.value = '<p>written</p>';
    el.focus();
    await sendKeys({ press: `${MOD}+z` });
    await sendKeys({ press: `${MOD}+Shift+Z` });
    expect(el.value).to.equal('<p>written</p>');
  });

  it('refuses keys, pastes and drops as soon as readonly is set, before the next render', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>keep</p>"></lr-rich-text-editor>`);
    el.readonly = true;
    content(el).dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true, composed: true,
    }));
    expect(paste(el, transferOf({ 'text/plain': 'pasted' })).defaultPrevented).to.equal(true);
    expect(drop(el, transferOf({ 'text/plain': 'dropped' })).defaultPrevented).to.equal(true);
    expect(el.value).to.equal('<p>keep</p>');
    await el.updateComplete;
    expect(el.value).to.equal('<p>keep</p>');
  });

  it('inserts sanitized dropped content at the pointer and reports what it removed', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>keep</p>"></lr-rich-text-editor>`);
    const filtered = oneEvent(el, 'lr-content-filtered');
    const event = drop(el, transferOf({ 'text/html': '<b>new</b><img src="https://x.test/a.png">' }));
    expect((await filtered).detail).to.deep.equal({ source: 'drop', removed: 1 });
    expect(event.defaultPrevented).to.equal(true);
    expect(el.value).to.equal('<p><strong>new</strong>keep</p>');
  });

  it('never ingests files', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>keep</p>"></lr-rich-text-editor>`);
    const file = new File(['x'], 'x.png', { type: 'image/png' });
    expect(drop(el, transferOf({}, [file])).defaultPrevented).to.equal(true);
    if (keepsClipboardData()) expect(paste(el, transferOf({}, [file])).defaultPrevented).to.equal(true);
    expect(el.value).to.equal('<p>keep</p>');
  });

  it('takes plain text, and tolerates a paste without data, during composition', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    el.focus();
    content(el).dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    expect(paste(el).defaultPrevented).to.equal(true);
    expect(el.value).to.equal('');
    if (keepsClipboardData()) {
      expect(paste(el, transferOf({ 'text/plain': 'a <b>' })).defaultPrevented).to.equal(true);
      expect(el.value).to.equal('<p>a &lt;b&gt;</p>');
    }
    content(el).dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });

  it('continues the previous numbered list only with its next number', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    el.focus();
    await sendKeys({ type: '1. a' });
    for (const text of ['b', '', '3. c', '', '9. d']) {
      await sendKeys({ press: 'Enter' });
      if (text) await sendKeys({ type: text });
    }
    expect(el.value).to.equal('<ol><li><p>a</p></li><li><p>b</p></li><li><p>c</p></li></ol><ol start="9"><li><p>d</p></li></ol>');
  });

  it('leaves clicks outside links to the page', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>text</p>"></lr-rich-text-editor>`);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    content(el).querySelector('p')!.dispatchEvent(click);
    expect(click.defaultPrevented).to.equal(false);
  });
});

describe('<lr-rich-text-editor> engine: formatting at a caret and across blocks', () => {
  it('inserts the address as linked text at a caret outside any link', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>ab</p>"></lr-rich-text-editor>`);
    await caretAfter(el, 'a');
    expect(el.canApplyFormat('link')).to.equal(true);
    expect(el.applyFormat('link', { href: 'https://x.test/' })).to.equal(true);
    expect(el.value).to.equal('<p>a<a href="https://x.test/">https://x.test/</a>b</p>');
  });

  it('retargets the whole link around a caret, across its differently formatted parts', async () => {
    const el = await mounted(html`<lr-rich-text-editor
      value="<p>a<a href='https://x.test/'>b<strong>c</strong>d</a>e</p>"></lr-rich-text-editor>`);
    // In the middle part, then at the end of the link, which still counts as inside it.
    for (const [before, href] of [['ab', 'https://y.test/'], ['abc', 'https://z.test/'], ['abcd', 'https://end.test/']] as const) {
      await caretAfter(el, before);
      expect(el.isFormatActive('link'), before).to.equal(true);
      expect(el.applyFormat('link', { href }), before).to.equal(true);
      expect(el.value, before).to.equal(`<p>a<a href="${href}">b<strong>c</strong>d</a>e</p>`);
    }
    await caretAfter(el, '');
    expect(el.isFormatActive('link')).to.equal(false);
  });

  it('clears a format armed at a caret before anything is typed', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>ab</p>"
      actions="bold clear-formatting"></lr-rich-text-editor>`);
    await caretAfter(el, 'ab');
    expect(el.canApplyFormat('clear-formatting')).to.equal(false);
    expect(el.applyFormat('bold')).to.equal(true);
    expect(el.canApplyFormat('clear-formatting')).to.equal(true);
    expect(el.applyFormat('clear-formatting')).to.equal(true);
    expect(el.isFormatActive('bold')).to.equal(false);
    await sendKeys({ type: 'c' });
    expect(el.value).to.equal('<p>abc</p>');
  });

  it('toggles a requested heading level off and converts a numbered list to bullets', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<h2>text</h2>"></lr-rich-text-editor>`);
    el.select();
    expect(el.applyFormat('heading', { level: 2 })).to.equal(true);
    expect(el.value).to.equal('<p>text</p>');
    el.value = '<ol start="4"><li><p>a</p></li></ol>';
    el.select();
    expect(el.applyFormat('bulleted-list')).to.equal(true);
    expect(el.value).to.equal('<ul><li><p>a</p></li></ul>');
  });

  it('links every selected block, and finds no text block in a lone rule', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>a</p><p>b</p>"></lr-rich-text-editor>`);
    el.focus();
    el.select();
    expect(el.applyFormat('link', { href: 'https://x.test/' })).to.equal(true);
    expect(el.value).to.equal('<p><a href="https://x.test/">a</a></p><p><a href="https://x.test/">b</a></p>');
    el.value = '<hr>';
    el.select();
    expect(el.isFormatActive('heading')).to.equal(false);
    expect(el.isFormatActive('code-block')).to.equal(false);
    expect(el.canApplyFormat('link')).to.equal(false);
  });
});

describe('createRichTextEngine', () => {
  let engine: RichTextEngine | undefined;
  afterEach(() => {
    engine?.destroy();
    engine = undefined;
  });

  async function engineFor(initial: string, isMac = false): Promise<RichTextEngine> {
    const kit = await loadProseMirror();
    const purify = await loadDompurify();
    const mount = await fixture<HTMLDivElement>(html`<div></div>`);
    engine = createRichTextEngine(kit!, purify!, mount, initial, {
      images: () => 'none', headingLevels: () => '2 3', linkSchemes: () => null, linkTarget: () => '', linkRel: () => '',
      inputRules: () => true, editable: () => true, attributes: () => ({ role: 'textbox' }),
    }, {
      documentChanged() {}, selectionChanged() {}, filtered() {}, keydown: () => false, paste: () => false,
    }, isMac);
    return engine;
  }

  it('refuses an unknown action, a link without an address and edits that do not fit the selection', async () => {
    const target = await engineFor('<pre><code>code</code></pre>');
    const unknown = 'blink' as FormatToolbarAction;
    expect(target.canApply(unknown)).to.equal(false);
    expect(target.apply(unknown)).to.equal(false);
    expect(target.isActive(unknown)).to.equal(false);
    expect(target.apply('link')).to.equal(false);
    expect(target.apply('link', { href: 'https://x.test/' })).to.equal(false);
    expect(target.removeLink()).to.equal(false);
    expect(target.replaceBeforeCaret(50, 'x')).to.equal(false);
    target.selectAll();
    expect(target.replaceBeforeCaret(0, 'x')).to.equal(false);
    expect(target.getHtml()).to.equal('<pre><code>code</code></pre>');
  });

  it('opens a link with Command, not Control, on macOS', async () => {
    const target = await engineFor('<p><a href="https://x.test/">go</a></p>', true);
    const original = window.open;
    const opened: string[] = [];
    window.open = ((url?: string | URL) => { opened.push(String(url)); return null; }) as typeof window.open;
    try {
      const anchor = target.dom.querySelector('a')!;
      anchor.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true }));
      expect(opened).to.deep.equal([]);
      anchor.dispatchEvent(new MouseEvent('click', { metaKey: true, bubbles: true, cancelable: true }));
      expect(opened).to.deep.equal(['https://x.test/']);
    } finally {
      window.open = original;
    }
  });

  it('matches DOMSerializer byte-for-byte in serializeRichTextDoc across every node, mark and escape', async () => {
    const kit = (await loadProseMirror())!;
    const settings = {
      headingLevels: () => [1, 2, 3, 4, 5, 6],
      images: () => 'remote' as const,
      linkSchemes: () => null,
      linkTarget: () => '_blank' as const,
      linkRel: () => 'nofollow',
      taskList: () => true,
      table: () => true,
    };
    const schema = createRichTextSchema(kit, settings);
    const domSerializer = createRichTextValueSerializer(kit, schema, settings);
    const parser = kit.model.DOMParser.fromSchema(schema);
    const samples = [
      '',
      '<p></p>',
      '<p>Plain &amp; &lt;escaped&gt; &quot;quotes&quot;&nbsp;nbsp</p>',
      '<h1>Heading <em>nested <strong>bold</strong></em><br>line 2</h1>',
      '<p><a href="https://example.test/?a=1&amp;b=2"><strong>link</strong><u>u</u><s>s</s><code>c</code></a></p>',
      '<p><img src="https://example.test/pic.png?x=1&amp;y=2" alt="a &quot;quote&quot; &amp; alt"></p>',
      '<blockquote><p>quoted</p><hr></blockquote>',
      '<pre><code>const x = a &lt; b &amp;&amp; c &gt; d;</code></pre>',
      '<ul><li><p>bullet</p><ul><li><p>nested</p></li></ul></li></ul>',
      '<ol start="4"><li><p>fourth</p></li><li><p>fifth</p></li></ol>',
      '<ul data-type="task-list"><li data-checked="true"><p>done</p></li><li data-checked="false"><p>todo</p></li></ul>',
      '<table><tbody><tr><th colspan="2">H</th></tr><tr><td rowspan="2"><p>A</p></td><td><p>B</p></td></tr><tr><td><p>C</p></td></tr></tbody></table>',
    ];
    const cache = new WeakMap<typeof schema.topNodeType extends never ? never : Parameters<typeof serializeRichTextDoc>[0], string>();
    for (const sample of samples) {
      const holder = document.createElement('div');
      holder.innerHTML = sample;
      const doc = parser.parse(holder);
      const out = document.createElement('div');
      out.append(domSerializer.serializeFragment(doc.content));
      const expected = doc.childCount === 1 && doc.firstChild!.type.name === 'paragraph' && doc.firstChild!.content.size === 0
        ? '' : out.innerHTML;
      expect(serializeRichTextDoc(doc, settings), sample).to.equal(expected);
      expect(serializeRichTextDoc(doc, settings, cache), `${sample} (cached pass 1)`).to.equal(expected);
      expect(serializeRichTextDoc(doc, settings, cache), `${sample} (cached pass 2)`).to.equal(expected);
    }
  });

  it('matches ProseMirror textBetween for getText on mixed and leaf-only blocks', async () => {
    const kit = (await loadProseMirror())!;
    const schema = createRichTextSchema(kit, {
      headingLevels: () => [2, 3],
      images: () => 'none',
      linkSchemes: () => null,
      linkTarget: () => '',
      linkRel: () => '',
    });
    const parser = kit.model.DOMParser.fromSchema(schema);
    const target = await engineFor('');
    const cases = [
      ['<p>first</p><blockquote><hr></blockquote><p>last</p>', true],
      ['<p>first</p><p></p><p>last</p>', true],
      ['<p>first</p><blockquote><p></p></blockquote><p>last</p>', true],
      ['<blockquote><hr></blockquote>', false],
      ['<p></p>', false],
    ] as const;
    for (const [sample, expectedHasContent] of cases) {
      target.setContent(sample);
      const holder = document.createElement('div');
      holder.innerHTML = sample;
      const doc = parser.parse(holder);
      expect(target.getText(), sample).to.equal(doc.textBetween(0, doc.content.size, '\n'));
      expect(target.hasContent(), sample).to.equal(expectedHasContent);
    }
  });
});
