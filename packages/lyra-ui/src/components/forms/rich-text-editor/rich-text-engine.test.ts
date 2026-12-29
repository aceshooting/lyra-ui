import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { FormatToolbarAction } from '../../../internal/format-toolbar.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { loadProseMirror } from './prosemirror-loader.js';
import { createRichTextEngine, type RichTextEngine } from './rich-text-engine.js';
import { createRichTextSchema, createRichTextValueSerializer, serializeRichTextDoc } from './rich-text-schema.js';
import {
  focusToolbarStop, isToolbarStopAvailable, richTextShortcutAction, richTextToolbarButtonMeta, slottedToolbarRoots,
} from './rich-text-toolbar.js';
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
      paste(el, transferOf({ 'text/plain': '1\n2' }));
      expect(el.value).to.equal('<p>a &lt;b&gt;1</p><p>2</p>');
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

  it('covers trusted beforeinput guards, drop/paste edges, attribute filtering, caching, and detached rects', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="" value="<p>hello</p>"></lr-rich-text-editor>`);
    el.focus();
    el.select();

    // Unoffered browser formatting chord does not format; history undo/redo runs through ProseMirror.
    await sendKeys({ press: `${MOD}+b` });
    expect(el.value).to.equal('<p>hello</p>');

    await sendKeys({ press: 'End' });
    await sendKeys({ type: '!' });
    expect(el.value).to.equal('<p>hello!</p>');
    await sendKeys({ press: `${MOD}+z` });
    expect(el.value).to.equal('<p>hello</p>');
    await sendKeys({ press: `${MOD}+Shift+Z` });
    expect(el.value).to.equal('<p>hello!</p>');

    // Mousedown when task-list is disabled does not intercept.
    const md = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
    content(el).dispatchEvent(md);
    expect(md.defaultPrevented).to.equal(false);

    // Drop without a dataTransfer prevents default cleanly.
    const emptyDrop = new DragEvent('drop', { bubbles: true, cancelable: true, composed: true });
    content(el).dispatchEvent(emptyDrop);
    expect(emptyDrop.defaultPrevented).to.equal(true);

    // Dropping HTML that sanitizes to nothing flushes the pending filter report (slice.size === 0).
    const filteredPromise = oneEvent(el, 'lr-content-filtered');
    drop(el, transferOf({ 'text/html': '<img src="https://x.test/a.png">' }));
    expect((await filteredPromise).detail).to.deep.equal({ source: 'drop', removed: 1 });

    // Paste during composition with empty DataTransfer, and with HTML inside a code block.
    el.value = '<pre><code>code</code></pre>';
    await el.updateComplete;
    el.focus();
    content(el).dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    if (keepsClipboardData()) {
      expect(paste(el, transferOf({})).defaultPrevented).to.equal(true);
      expect(paste(el, transferOf({ 'text/html': '<b>ignored</b>', 'text/plain': 'plain' })).defaultPrevented).to.equal(true);
      expect(el.value).to.include('plain');
      expect(el.value).to.not.include('<strong>');
    }
    content(el).dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));

    // firstTextblock skips non-textblock nodes like <hr> under AllSelection.
    el.value = '<hr><p>after rule</p>';
    await el.updateComplete;
    el.select();
    expect(el.isFormatActive('heading')).to.equal(false);
    expect(el.applyFormat('heading', { level: 2 })).to.equal(true);
    expect(el.value).to.equal('<hr><h2>after rule</h2>');

    // Direct engine tests: disabled task-list/table actions, attribute filtering, caches, and handleDrop editable flip.
    const kit = (await loadProseMirror())!;
    const purify = (await loadDompurify())!;
    const mount = await fixture<HTMLDivElement>(html`<div></div>`);
    let isEditable = true;
    let flipOnDrop = false;
    engine = createRichTextEngine(kit, purify, mount, '<p>first</p><p>second</p>', {
      images: () => 'remote',
      headingLevels: () => '2 3',
      linkSchemes: () => null,
      linkTarget: () => '',
      linkRel: () => '',
      inputRules: () => true,
      editable: () => {
        if (flipOnDrop) {
          flipOnDrop = false;
          isEditable = false;
          return true;
        }
        return isEditable;
      },
      attributes: () => ({ role: 'textbox', contenteditable: 'false', class: 'ignored-class' }),
    }, {
      documentChanged() {}, selectionChanged() {}, filtered() {}, keydown: () => false, paste: () => false,
    }, false);

    expect(engine.dom.classList.contains('ignored-class')).to.equal(false);
    expect(engine.canApply('task-list')).to.equal(false);
    expect(engine.apply('task-list')).to.equal(false);
    expect(engine.canApply('table')).to.equal(false);
    expect(engine.apply('table')).to.equal(false);

    // blockTextCache reuse on structurally shared first block + docHasImage cache hit with image.
    expect(engine.getText()).to.equal('first\nsecond');
    engine.insert('!', 'text');
    expect(engine.getText()).to.include('second');
    engine.setContent('<p><img src="https://example.test/img.png" alt="pic"></p>');
    expect(engine.hasImage()).to.equal(true);
    expect(engine.hasImage()).to.equal(true);
    expect(engine.hasContent()).to.equal(true);

    // Trigger handleDrop when editable flips false right after handleDOMEvents.drop admits it.
    engine.setContent('<p>drop target</p>');
    const pRect = engine.dom.querySelector('p')!.getBoundingClientRect();
    flipOnDrop = true;
    engine.dom.dispatchEvent(new DragEvent('drop', {
      dataTransfer: transferOf({ 'text/plain': 'dropped' }),
      clientX: Math.round(pRect.left + 2),
      clientY: Math.round(pRect.top + pRect.height / 2),
      bubbles: true,
      cancelable: true,
    }));
    expect(engine.getHtml()).to.equal('<p>drop target</p>');

    // Detached HTMLDocument without defaultView returns null from selectionRect() / caretRect().
    const headlessDoc = document.implementation.createHTMLDocument('headless');
    const headlessMount = headlessDoc.createElement('div');
    headlessDoc.body.append(headlessMount);
    const headlessEngine = createRichTextEngine(kit, purify, headlessMount, '<p>headless</p>', {
      images: () => 'none',
      headingLevels: () => '2 3',
      linkSchemes: () => null,
      linkTarget: () => '',
      linkRel: () => '',
      inputRules: () => false,
      editable: () => true,
      attributes: () => ({ role: 'textbox' }),
    }, {
      documentChanged() {}, selectionChanged() {}, filtered() {}, keydown: () => false, paste: () => false,
    }, false);
    try {
      expect(headlessEngine.selectionRect()).to.equal(null);
      expect(headlessEngine.caretRect()).to.equal(null);
    } finally {
      headlessEngine.destroy();
    }
  });

  it('covers rich-text-schema span validation, disabled opt-in parse rules, task_item toDOM, plain links, and multi-block serialization', async () => {
    const kit = (await loadProseMirror())!;

    // Schema with taskList and table enabled: validateSpan, unmarked task-list <li>, task_item.toDOM,
    // plain link serialization (no target/rel), nbsp attribute escaping, and multi-block serializeRichTextDoc.
    const enabledSettings = {
      headingLevels: () => [2, 3],
      images: () => 'remote' as const,
      linkSchemes: () => null,
      linkTarget: () => '',
      linkRel: () => '',
      taskList: () => true,
      table: () => true,
    };
    const enabledSchema = createRichTextSchema(kit, enabledSettings);
    const enabledParser = kit.model.DOMParser.fromSchema(enabledSchema);
    const enabledValueSerializer = createRichTextValueSerializer(kit, enabledSchema, enabledSettings);
    const enabledSchemaSerializer = kit.model.DOMSerializer.fromSchema(enabledSchema);

    // validateSpan rejects invalid colspan/rowspan values.
    for (const invalid of [0, -1, 21, 1.5, '2']) {
      expect(() =>
        enabledSchema.nodes['table_cell']!.create(
          { colspan: invalid as unknown as number, rowspan: 1 },
          enabledSchema.nodes['paragraph']!.create(),
        ).check(),
      ).to.throw('Invalid table span');
      expect(() =>
        enabledSchema.nodes['table_header']!.create(
          { colspan: 1, rowspan: invalid as unknown as number },
          enabledSchema.nodes['paragraph']!.create(),
        ).check(),
      ).to.throw('Invalid table span');
    }

    // Unmarked <li> inside <ul data-type="task-list"> parses via the priority-55 rule, and
    // DOMSerializer.fromSchema exercises task_item.toDOM and ordered_list.toDOM.
    const multiHolder = document.createElement('div');
    multiHolder.innerHTML =
      '<ul data-type="task-list"><li><p>Unmarked</p></li><li data-checked="true"><p>Checked</p></li></ul>' +
      '<ol><li><p>One</p></li></ol>' +
      '<ol start="5"><li><p>Five</p></li></ol>' +
      '<p><a href="https://example.test/">plain link</a><img src="https://example.test/a.png" alt="a\u00a0b"><img src="https://example.test/b.png"><img src="http://example.test/bad.png"></p>';
    const multiDoc = enabledParser.parse(multiHolder);

    const schemaDom = document.createElement('div');
    schemaDom.append(enabledSchemaSerializer.serializeFragment(multiDoc.content));
    const taskLis = [...schemaDom.querySelectorAll('ul[data-type="task-list"] > li')];
    expect(taskLis.map((li) => [li.getAttribute('data-checked'), li.getAttribute('dir')])).to.deep.equal([
      ['false', 'auto'],
      ['true', 'auto'],
    ]);

    const valueDom = document.createElement('div');
    valueDom.append(enabledValueSerializer.serializeFragment(multiDoc.content));
    const uncachedHtml = serializeRichTextDoc(multiDoc, enabledSettings);
    expect(uncachedHtml).to.equal(valueDom.innerHTML);
    expect(uncachedHtml).to.include('<a href="https://example.test/">plain link</a>');
    expect(uncachedHtml).to.include('alt="a&nbsp;b"');
    expect(uncachedHtml).to.include('<img src="https://example.test/b.png" alt="">');
    expect(uncachedHtml).to.not.include('http://example.test/bad.png');

    const blockCache = new WeakMap<Parameters<typeof serializeRichTextDoc>[0], string>();
    expect(serializeRichTextDoc(multiDoc, enabledSettings, blockCache)).to.equal(uncachedHtml);
    expect(serializeRichTextDoc(multiDoc, enabledSettings, blockCache)).to.equal(uncachedHtml);

    // Schema with taskList, table, and images disabled rejects all opted-in structures at parseDOM.
    const disabledSettings = {
      headingLevels: () => [2, 3],
      images: () => 'none' as const,
      linkSchemes: () => null,
      linkTarget: () => '',
      linkRel: () => '',
      taskList: () => false,
      table: () => false,
    };
    const disabledSchema = createRichTextSchema(kit, disabledSettings);
    const disabledParser = kit.model.DOMParser.fromSchema(disabledSchema);
    const disabledHolder = document.createElement('div');
    disabledHolder.innerHTML =
      '<ul data-type="task-list"><li data-checked="true"><p>Task</p></li><li><p>Plain</p></li></ul>' +
      '<table><tbody><tr><th>H</th><td>D</td></tr></tbody></table>' +
      '<p><img src="https://example.test/blocked.png">Keep</p>';
    const disabledDoc = disabledParser.parse(disabledHolder);
    const disabledHtml = serializeRichTextDoc(disabledDoc, disabledSettings);
    expect(disabledHtml).to.not.include('data-type="task-list"');
    expect(disabledHtml).to.not.include('data-checked');
    expect(disabledHtml).to.not.include('<table>');
    expect(disabledHtml).to.not.include('<img');
    expect(disabledHtml).to.include('Keep');
  });
});

it('serializes documents whose attributes and content were never normalized', async () => {
  const kit = (await loadProseMirror())!;
  const settings = {
    headingLevels: () => [2, 3], images: () => 'remote' as const, linkSchemes: () => null,
    linkTarget: () => '', linkRel: () => '', taskList: () => true, table: () => true,
  };
  const schema = createRichTextSchema(kit, settings);
  const nodes = schema.nodes;
  const text = nodes['paragraph']!.create(null, schema.text('a'));
  const out = (...children: (typeof text)[]): string =>
    serializeRichTextDoc(nodes['doc']!.create(null, children), settings);
  expect(out(text, text)).to.equal('<p>a</p><p>a</p>');
  expect(out(nodes['blockquote']!.create())).to.equal('<blockquote></blockquote>');
  expect(out(nodes['paragraph']!.create(null, nodes['image']!.create({ src: null, alt: null }))))
    .to.equal('<p><img src="" alt=""></p>');
  expect(out(nodes['paragraph']!.create(null, schema.text('x', [schema.marks['link']!.create({ href: null })]))))
    .to.equal('<p><a href="">x</a></p>');
});

it('keeps the value when the browser asks for its own formatting or runs native undo', async () => {
  const el = await mounted(html`<lr-rich-text-editor label="Notes" actions="italic" value="<p>hello</p>"></lr-rich-text-editor>`);
  el.focus();
  await sendKeys({ press: `${MOD}+a` });
  await sendKeys({ press: `${MOD}+b` });
  await sendKeys({ press: `${MOD}+u` });
  expect(el.value).to.equal('<p>hello</p>');
  el.readonly = true;
  await el.updateComplete;
  document.execCommand('undo');
  expect(el.value).to.equal('<p>hello</p>');
  el.readonly = false;
  await el.updateComplete;
  // Task lists and tables are off, so their chords leave the document alone.
  el.focus();
  await sendKeys({ press: `${MOD}+Enter` });
  await sendKeys({ press: 'Shift+Tab' });
  expect(el.value).to.equal('<p>hello</p>');
});

it('names shortcuts for both platforms and ignores missing toolbar stops', () => {
  const words = () => ({ control: 'Ctrl', alt: 'Alt', shift: 'Shift' });
  expect(richTextToolbarButtonMeta('bold', true, words)).to.include({ title: '⌘B' });
  expect(richTextToolbarButtonMeta('bold', false, words)).to.include({ title: 'Ctrl+B' });
  const mac = richTextToolbarButtonMeta('task-list', true, words);
  expect(mac.title).to.equal('⇧⌘9');
  expect(mac.shortcut).to.equal('Meta+Shift+9');
  expect(richTextToolbarButtonMeta('table', true, words).title).to.equal(undefined);
  const nine = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { key: '(', code: 'Digit9', shiftKey: true, ...init });
  expect(richTextShortcutAction(nine({ ctrlKey: true }), ['task-list'], false)).to.equal('task-list');
  expect(richTextShortcutAction(nine({ metaKey: true }), ['task-list'], true)).to.equal('task-list');
  expect(richTextShortcutAction(nine({ metaKey: true, ctrlKey: true }), ['task-list'], true)).to.equal(undefined);
  expect(richTextShortcutAction(nine({ ctrlKey: true, altKey: true }), ['task-list'], false)).to.equal(undefined);
  expect(isToolbarStopAvailable(undefined)).to.equal(false);
  expect(() => focusToolbarStop(undefined)).not.to.throw();
  expect(slottedToolbarRoots(document.createElement('div'), 'toolbar-end').length).to.equal(0);
});

it('guards cut, dragover without dataTransfer, empty sanitized drop, AllSelection textblock lookup, image detection, and link-scheme setContent equivalence', async () => {
  const el = await mounted(html`<lr-rich-text-editor
    label="Notes"
    images="remote"
    link-schemes="https mailto"
    value='<hr><p>one</p><p>two</p>'
  ></lr-rich-text-editor>`);

  // A document containing only a horizontal rule exercises firstTextblock's nodesBetween non-textblock path.
  el.value = '<hr>';
  await el.updateComplete;
  el.select();
  expect(el.canApplyFormat('heading')).to.equal(false);

  // AllSelection across <hr> and multiple paragraphs exercises firstTextblock lookup.
  el.value = '<hr><p>one</p><p>two</p>';
  await el.updateComplete;
  el.select();
  expect(el.applyFormat('heading', { level: 2 })).to.equal(true);
  expect(el.value).to.include('<h2>one</h2>');

  // Cut event in editable vs readonly modes exercises handleDOMEvents.cut.
  // Like a real cut, both carry a clipboard: without one, ProseMirror copies through a hidden element
  // and takes the focus back 50 ms later, from whatever has it then.
  const cut = (): DataTransfer => {
    const clipboardData = transferOf({});
    const event = new ClipboardEvent('cut', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    content(el).dispatchEvent(event);
    return clipboardData;
  };
  expect(cut().getData('text/plain')).to.include('one');
  expect(el.value).not.to.include('one');
  el.value = '<p>kept</p>';
  el.readonly = true;
  await el.updateComplete;
  el.select();
  cut();
  expect(el.value).to.equal('<p>kept</p>');
  el.readonly = false;
  await el.updateComplete;

  // Dragover without dataTransfer, with partial dataTransfer (no files), and with text-only items.
  const noDtDrag = new Event('dragover', { bubbles: true, cancelable: true });
  content(el).dispatchEvent(noDtDrag);
  const partialDtDrag = new Event('dragover', { bubbles: true, cancelable: true });
  Object.defineProperty(partialDtDrag, 'dataTransfer', { value: { types: [], items: [{ kind: 'string' }] } });
  content(el).dispatchEvent(partialDtDrag);
  const textDrag = new DragEvent('dragover', {
    dataTransfer: transferOf({ 'text/plain': 'ok' }),
    bubbles: true,
    cancelable: true,
  });
  content(el).dispatchEvent(textDrag);

  // Dropping HTML that sanitizes completely to empty exercises handleDrop's slice.size === 0 branch.
  el.images = 'none';
  el.value = '<p>keep</p>';
  await el.updateComplete;
  const filteredEmpty = oneEvent(el, 'lr-content-filtered');
  drop(el, transferOf({ 'text/html': '<img src="https://example.test/blocked.png">' }));
  expect((await filteredEmpty).detail).to.deep.equal({ source: 'drop', removed: 1 });
  expect(el.value).to.equal('<p>keep</p>');

  // Image-only document: getText() populates cachedTextDoc with '', then required validity/hasContent runs docHasImage.
  el.images = 'remote';
  el.required = true;
  el.value = '<p><img src="https://example.test/photo.png" alt="Photo"></p>';
  await el.updateComplete;
  expect(el.textContent).to.equal('');
  expect(el.checkValidity()).to.equal(true);

  // Narrowing linkSchemes makes view.state.doc serialize without the mailto link so a subsequent equal-HTML
  // write hits setContent's serialized-equality short-circuit even though doc.eq() is false.
  el.value = '<p><a href="mailto:user@example.test">mail</a></p>';
  await el.updateComplete;
  el.linkSchemes = 'https';
  await el.updateComplete;
  el.value = '<p>mail</p>';
  await el.updateComplete;
  expect(el.value).to.equal('<p>mail</p>');

  // Direct engine test for hasImage(), link-scheme serialized-equality short-circuit, and rectAround() catch resilience.
  const kit = (await loadProseMirror())!;
  const purify = (await loadDompurify())!;
  const mount = document.createElement('div');
  mount.style.whiteSpace = 'pre-wrap';
  document.body.append(mount);
  let engine: RichTextEngine | undefined;
  try {
    let schemes: string | null = 'https mailto';
    let engineEditable = true;
    engine = createRichTextEngine(kit, purify, mount, '<p><img src="https://example.test/a.png" alt=""></p>', {
      images: () => 'remote',
      headingLevels: () => '2 3',
      linkSchemes: () => schemes,
      linkTarget: () => '',
      linkRel: () => '',
      inputRules: () => true,
      editable: () => engineEditable,
      attributes: () => ({}),
    }, {
      documentChanged: () => {},
      selectionChanged: () => {},
      filtered: () => {},
      keydown: () => false,
      paste: () => false,
    }, false);
    expect(engine.hasImage()).to.equal(true);
    expect(engine.getText()).to.equal('');
    expect(engine.hasContent()).to.equal(true);
    expect(engine.hasImage()).to.equal(true);

    // Narrow linkSchemes and re-apply content so the disallowed mailto link is stripped on re-parse.
    engine.setContent('<p><a href="mailto:user@example.test">mail</a></p>');
    schemes = 'https';
    const narrowed = engine.setContent('<p>mail</p>', { onlyIfChanged: true });
    expect(narrowed.changed).to.equal(true);
    expect(narrowed.html).to.equal('<p>mail</p>');

    // Simulate DOMRect constructor throwing so rectAround catches and returns null.
    const OriginalDOMRect = window.DOMRect;
    window.DOMRect = function ThrowingDOMRect(): DOMRect {
      throw new TypeError('blocked rect');
    } as unknown as typeof DOMRect;
    try {
      expect(engine.caretRect()).to.equal(null);
      expect(engine.selectionRect()).to.equal(null);
    } finally {
      window.DOMRect = OriginalDOMRect;
    }

    // Exercise trusted beforeinput('historyUndo') — matching Edit > Undo / touchbar undo that
    // bypasses ProseMirror's keydown keymap — in both editable and non-editable states.
    engine.setContent('<p>hello</p>');
    engine.focus();
    // Right after a focus the editor can still restore its own selection over the first key.
    await nextFrame(); await nextFrame();
    await sendKeys({ type: 'x' });
    await waitUntil(() => engine!.getHtml() === '<p>xhello</p>');
    let sawTrustedUndo = false;
    const observeUndo = (event: Event): void => {
      if (event.isTrusted && (event as InputEvent).inputType === 'historyUndo') sawTrustedUndo = true;
    };
    const bypassKeydown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.stopImmediatePropagation();
      }
    };
    mount.addEventListener('beforeinput', observeUndo, true);
    window.addEventListener('keydown', bypassKeydown, true);
    try {
      engineEditable = false;
      await sendKeys({ press: `${MOD}+z` });
      expect(engine.getHtml()).to.equal('<p>xhello</p>');
      sawTrustedUndo = false;
      engineEditable = true;
      await sendKeys({ press: `${MOD}+z` });
      expect(engine.getHtml()).to.equal(sawTrustedUndo ? '<p>hello</p>' : '<p>xhello</p>');
    } finally {
      window.removeEventListener('keydown', bypassKeydown, true);
      mount.removeEventListener('beforeinput', observeUndo, true);
    }
  } finally {
    engine?.destroy();
    mount.remove();
  }
});
