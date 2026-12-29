import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import DOMPurify from 'dompurify';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { tag } from '../../../internal/prefix.js';
import {
  __setProseMirrorImporterForTesting,
  clearProseMirrorCache,
  loadProseMirror,
} from './prosemirror-loader.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';
import { createRichTextSchema, createRichTextValueSerializer } from './rich-text-schema.js';
import '../../lr-button.js';
import '../../lr-icon-button.js';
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

function syntheticClipboardSupported(): boolean {
  const transfer = new DataTransfer();
  transfer.setData('text/plain', 'probe');
  return new ClipboardEvent('paste', { clipboardData: transfer }).clipboardData?.getData('text/plain') === 'probe';
}

function dispatchPaste(target: HTMLElement, data: Record<string, string>): ClipboardEvent {
  const transfer = new DataTransfer();
  for (const [type, value] of Object.entries(data)) transfer.setData(type, value);
  const event = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(event);
  return event;
}

function dispatchDrop(
  target: HTMLElement,
  data: Record<string, string>,
  coords: { clientX: number; clientY: number },
): DragEvent {
  const transfer = new DataTransfer();
  for (const [type, value] of Object.entries(data)) transfer.setData(type, value);
  const event = new DragEvent('drop', {
    dataTransfer: transfer,
    clientX: coords.clientX,
    clientY: coords.clientY,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  target.dispatchEvent(event);
  return event;
}

describe('<lr-rich-text-editor> schema, security and ingress contracts', () => {
  it('validates heading level and ordered-list start in the schema and clamps heading serialization', async () => {
    const kit = (await loadProseMirror())!;
    let schemes: string | null = 'https';
    const settings = {
      headingLevels: () => [2, 3],
      images: () => 'none' as const,
      linkSchemes: () => schemes,
      linkTarget: () => '',
      linkRel: () => '',
    };
    const schema = createRichTextSchema(kit, settings);
    const serializer = createRichTextValueSerializer(kit, schema, settings);

    for (const badLevel of [0, 7, 2.5, Number.NaN, '1', 'script', null]) {
      expect(() => schema.nodes['heading']!.create({ level: badLevel }), String(badLevel)).to.throw('Invalid heading level');
    }
    for (const level of [1, 2, 3, 4, 5, 6]) {
      expect(schema.nodes['heading']!.create({ level }).attrs['level']).to.equal(level);
    }
    for (const badStart of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, '2', null]) {
      expect(() => schema.nodes['ordered_list']!.create({ start: badStart }), String(badStart)).to.throw('Invalid ordered list start');
    }
    const view = new kit.view.EditorView(null, {
      state: kit.state.EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Kept' }] },
      ] }) }),
    });
    try {
      const { doc } = view.state;
      expect(() => view.dispatch(view.state.tr.setNodeAttribute(0, 'level', 9))).to.throw('Invalid heading level');
      for (const [type, attrs, error] of [
        ['heading', { level: 9 }, 'Invalid heading level'],
        ['ordered_list', { start: -1 }, 'Invalid ordered list start'],
      ] as const) {
        expect(() => view.dispatch(view.state.tr.replaceWith(0, doc.content.size, schema.nodeFromJSON({ type, attrs }))), type)
          .to.throw(error);
      }
      expect(view.state.doc === doc, 'the document is untouched').to.equal(true);
      expect([...view.dom.children].map((block) => `${block.localName} ${block.textContent}`)).to.deep.equal(['h2 Kept']);
    } finally {
      view.destroy();
    }
    expect(schema.nodes['ordered_list']!.create({ start: 0 }).attrs['start']).to.equal(0);
    expect(schema.nodes['ordered_list']!.create({ start: 5 }).attrs['start']).to.equal(5);

    const headingSpec = schema.nodes['heading']!.spec;
    const fakeNode = { attrs: { level: 'script' } } as unknown as Parameters<NonNullable<typeof headingSpec.toDOM>>[0];
    expect((headingSpec.toDOM!(fakeNode) as readonly unknown[])[0]).to.equal('h2');
    const serialized = serializer.nodes['heading']!(fakeNode) as readonly unknown[];
    expect(serialized[0]).to.equal('h2');

    // Schema link.parseDOM independently rejects unsafe or unlisted schemes even without DOMPurify.
    const parser = kit.model.DOMParser.fromSchema(schema);
    const holder = document.createElement('div');
    holder.innerHTML = '<p><a href="javascript:alert(1)">js</a> <a href="http://x.test/">http</a> <a href="blob:https://x.test/1">blob</a> <a href="https://x.test/">ok</a></p>';
    const doc = parser.parse(holder);
    const hrefs: string[] = [];
    doc.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type === schema.marks['link']) hrefs.push(mark.attrs['href'] as string);
      }
    });
    expect(hrefs).to.deep.equal(['https://x.test/']);

    schemes = 'https http';
    const doc2 = parser.parse(holder);
    const hrefs2: string[] = [];
    doc2.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type === schema.marks['link']) hrefs2.push(mark.attrs['href'] as string);
      }
    });
    expect(hrefs2).to.deep.equal(['http://x.test/', 'https://x.test/']);
  });

  it('normalizes absent, blank and invalid ordered-list start attributes to 1 while keeping 0 and safe integers', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<ol><li><p>a</p></li></ol>"></lr-rich-text-editor>`);
    expect(el.value).to.equal('<ol><li><p>a</p></li></ol>');

    el.value = '<ol start=""><li><p>a</p></li></ol>';
    expect(el.value).to.equal('<ol><li><p>a</p></li></ol>');

    el.value = '<ol start="   "><li><p>a</p></li></ol>';
    expect(el.value).to.equal('<ol><li><p>a</p></li></ol>');

    el.value = '<ol start="0"><li><p>a</p></li></ol>';
    expect(el.value).to.equal('<ol start="0"><li><p>a</p></li></ol>');

    el.value = '<ol start="4"><li><p>a</p></li></ol>';
    expect(el.value).to.equal('<ol start="4"><li><p>a</p></li></ol>');

    el.value = '<ol start="-3"><li><p>a</p></li></ol>';
    expect(el.value).to.equal('<ol><li><p>a</p></li></ol>');

    el.value = '<ol start="99999999999999999999999"><li><p>a</p></li></ol>';
    expect(el.value).to.equal('<ol><li><p>a</p></li></ol>');

    // Input rule guards overflowing numbers cleanly instead of throwing on schema validation.
    el.value = '';
    el.focus();
    await sendKeys({ type: '99999999999999999999999. item' });
    expect(el.value).to.equal('<ol><li><p>item</p></li></ol>');

    el.value = '';
    el.focus();
    await sendKeys({ type: '3. third' });
    expect(el.value).to.equal('<ol start="3"><li><p>third</p></li></ol>');
  });

  it('sanitizes crafted data-pm-slice paste payloads and pastes while composing', async function () {
    if (!syntheticClipboardSupported()) this.skip();
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    el.focus();

    dispatchPaste(content(el), {
      'text/html': '<p data-pm-slice=\'0 0 ["heading",{"level":"script"}]\'>safe</p>',
      'text/plain': 'safe',
    });
    expect(el.value).to.equal('<p>safe</p>');
    expect(content(el).querySelector('hscript') === null).to.equal(true);

    // During IME composition ProseMirror yields to the browser unless intercepted; the editor must still sanitize.
    el.value = '';
    el.focus();
    content(el).dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    const filtered = oneEvent(el, 'lr-content-filtered');
    const event = dispatchPaste(content(el), {
      'text/html': '<p>ime <strong>ok</strong><script>alert(1)</script><img src="https://x.test/a.png"></p>',
      'text/plain': 'ime ok',
    });
    expect(event.defaultPrevented).to.equal(true);
    const detail = (await filtered).detail as { source: string; removed: number };
    expect(detail).to.deep.equal({ source: 'paste', removed: 2 });
    expect(el.value).to.equal('<p>ime <strong>ok</strong></p>');
    content(el).dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });

  it('prevents native drops on content padding where posAtCoords returns null', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>keep</p>"></lr-rich-text-editor>`);
    const event = dispatchDrop(
      content(el),
      { 'text/html': '<p><script>alert(1)</script>injected</p>' },
      { clientX: -500, clientY: -500 },
    );
    expect(event.defaultPrevented).to.equal(true);
    expect(el.value).to.equal('<p>keep</p>');
  });

  it('flushes lr-content-filtered and announces on paste and drop even when the document is unchanged', async function () {
    if (!syntheticClipboardSupported()) this.skip();
    const el = await mounted(html`<lr-rich-text-editor value="<p>stay</p>"></lr-rich-text-editor>`);
    el.focus();

    const filtered: Array<{ source: string; removed: number }> = [];
    el.addEventListener('lr-content-filtered', (event) => {
      filtered.push((event as CustomEvent<{ source: string; removed: number }>).detail);
    });

    dispatchPaste(content(el), { 'text/html': '<img src="https://x.test/a.png">' });
    await Promise.resolve();
    expect(filtered, 'paste filtered').to.deep.equal([{ source: 'paste', removed: 1 }]);
    expect(el.value).to.equal('<p>stay</p>');
    await waitUntil(
      () => sinkTexts('polite').includes('Some content was removed because the editor does not support it.'),
      'polite announcement after paste',
    );

    const paragraph = content(el).querySelector('p')!;
    const rect = paragraph.getBoundingClientRect();
    const dropEvent = dispatchDrop(
      content(el),
      { 'text/html': '<img src="https://x.test/a.png">' },
      { clientX: Math.round(rect.left + 4), clientY: Math.round(rect.top + rect.height / 2) },
    );
    await Promise.resolve();
    expect(dropEvent.defaultPrevented, 'drop prevented').to.equal(true);
    expect(filtered, 'paste + drop filtered').to.deep.equal([
      { source: 'paste', removed: 1 },
      { source: 'drop', removed: 1 },
    ]);
    expect(el.value).to.equal('<p>stay</p>');
  });

  it('re-validates href against link-schemes before window.open on Mod+click', async () => {
    const el = await mounted(html`<lr-rich-text-editor link-schemes="https" value="<p><a href='https://x.test/'>go</a></p>"></lr-rich-text-editor>`);
    const opened: unknown[][] = [];
    const originalOpen = window.open;
    window.open = ((...args: unknown[]) => {
      opened.push(args);
      return null;
    }) as typeof window.open;
    try {
      const anchor = content(el).querySelector('a')!;
      const modInit = MOD === 'Meta' ? { metaKey: true } : { ctrlKey: true };
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...modInit }));
      expect(opened).to.deep.equal([['https://x.test/', '_blank', 'noopener,noreferrer']]);

      opened.length = 0;
      anchor.setAttribute('href', 'javascript:alert(1)');
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...modInit }));
      expect(opened).to.deep.equal([]);

      anchor.setAttribute('href', 'http://x.test/');
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...modInit }));
      expect(opened).to.deep.equal([]);
    } finally {
      window.open = originalOpen;
    }
  });

  it('parses once on mount and programmatic value writes without double sanitization', async () => {
    let calls = 0;
    const countingPurify = {
      sanitize(dirty: string, cfg?: Record<string, unknown>): string {
        calls++;
        return DOMPurify.sanitize(dirty, cfg as never) as unknown as string;
      },
      get removed() {
        return DOMPurify.removed;
      },
    };
    __setDompurifyImporterForTesting(async () => countingPurify);
    clearDompurifyCache();
    try {
      const el = await mounted(html`<lr-rich-text-editor value="<p>hello</p>"></lr-rich-text-editor>`);
      expect(calls).to.equal(1);
      // Writing back the unchanged canonical HTML skips re-sanitization and re-parsing.
      el.value = el.value;
      expect(calls).to.equal(1);
      el.value = '<p>second</p>';
      expect(calls).to.equal(2);
      el.images = 'remote';
      await el.updateComplete;
      expect(calls).to.equal(3);
    } finally {
      __setDompurifyImporterForTesting(undefined);
      clearDompurifyCache();
    }
  });
});

describe('<lr-rich-text-editor> events, reentry, validity and lifecycle contracts', () => {
  it('avoids spurious change after programmatic writes while focused and guards value-write reentry', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>start</p>"></lr-rich-text-editor>`);
    const changes: string[] = [];
    el.addEventListener('change', () => changes.push('change'));
    el.addEventListener('lr-change', () => changes.push('lr-change'));

    el.focus();
    el.value = '<p>programmatic</p>';
    el.blur();
    await el.updateComplete;
    expect(changes).to.deep.equal([]);

    // Reentry inside lr-selection-change sees committed value and suppresses stale lr-content-filtered.
    const seenValues: string[] = [];
    const filtered: unknown[] = [];
    let reentered = false;
    el.addEventListener('lr-selection-change', () => {
      seenValues.push(el.value);
      if (!reentered) {
        reentered = true;
        el.value = '<p>override</p>';
      }
    });
    el.addEventListener('lr-content-filtered', (event) => filtered.push((event as CustomEvent).detail));
    el.value = '<p>first</p><script>x()</script>';
    expect(seenValues[0]).to.equal('<p>first</p>');
    expect(el.value).to.equal('<p>override</p>');
    expect(filtered).to.deep.equal([]);
  });

  it('reports filtered insertContent() HTML before the edit events, once, even when nothing is left to insert', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>start</p>"></lr-rich-text-editor>`);
    const events: string[] = [];
    for (const type of ['lr-content-filtered', 'input', 'lr-input', 'lr-selection-change']) {
      el.addEventListener(type, (event) => {
        const { source, removed } = ((event as CustomEvent).detail ?? {}) as { source?: string; removed?: number };
        events.push(source ? `${type}:${source}:${removed}` : type);
      });
    }
    el.select();
    events.length = 0;
    expect(el.insertContent('<p>kept</p><script>x()</script>', { as: 'html' })).to.equal(true);
    expect(el.value).to.equal('<p>kept</p>');
    expect(events).to.deep.equal(['lr-content-filtered:insert:1', 'input', 'lr-input', 'lr-selection-change']);

    events.length = 0;
    expect(el.insertContent('<img src="https://x.test/a.png">', { as: 'html' })).to.equal(true);
    expect(el.value).to.equal('<p>kept</p>');
    await Promise.resolve();
    expect(events).to.deep.equal(['lr-content-filtered:insert:1']);
  });

  it('keeps a filter report still pending from a paste when insertContent() follows at once', async function () {
    if (!syntheticClipboardSupported()) this.skip();
    const el = await mounted(html`<lr-rich-text-editor value="<p>start</p>"></lr-rich-text-editor>`);
    el.focus();
    const sources: string[] = [];
    el.addEventListener('lr-content-filtered', (event) => sources.push((event as CustomEvent<{ source: string }>).detail.source));
    dispatchPaste(content(el), { 'text/html': '<img src="https://x.test/a.png">' });
    el.insertContent('<p>kept</p><script>x()</script>', { as: 'html' });
    await Promise.resolve();
    expect(sources.sort()).to.deep.equal(['insert', 'paste']);
  });

  it('stops after a disconnect inside lr-content-filtered and reports nothing stale after a re-entrant value write', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>start</p>"></lr-rich-text-editor>`);
    const events: string[] = [];
    for (const type of ['lr-content-filtered', 'input', 'lr-input']) el.addEventListener(type, () => events.push(type));

    el.addEventListener('input', () => { el.value = '<p>clean</p>'; }, { once: true });
    el.insertContent('<p>a</p><script>x()</script>', { as: 'html' });
    expect(el.value).to.equal('<p>clean</p>');
    expect(events).to.deep.equal(['lr-content-filtered', 'input', 'lr-input']);

    el.addEventListener('lr-content-filtered', () => { el.value = '<p>replaced</p>'; }, { once: true });
    el.insertContent('<p>b</p><script>x()</script>', { as: 'html' });
    expect(el.value, 'a value written while the report fires wins').to.equal('<p>replaced</p>');

    events.length = 0;
    el.addEventListener('lr-content-filtered', () => el.remove(), { once: true });
    el.insertContent('<p>c</p><script>x()</script>', { as: 'html' });
    expect(events).to.deep.equal(['lr-content-filtered']);
  });

  it('re-checks readonly after beforeinput, checks canApply with options, and guards live values after dispatch', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<pre><code>code</code></pre>"></lr-rich-text-editor>`);
    el.focus();
    el.select();

    const intents: string[] = [];
    const recordIntent = (event: Event): void => {
      intents.push((event as InputEvent).inputType);
    };
    el.addEventListener('beforeinput', recordIntent);

    // Link is not applicable inside a code block, so no beforeinput should be dispatched.
    expect(el.applyFormat('link', { href: 'https://x.test/' })).to.equal(false);
    // Heading level 5 is not offered by default heading-levels="2 3".
    expect(el.applyFormat('heading', { level: 5 })).to.equal(false);
    expect(intents).to.deep.equal([]);
    el.removeEventListener('beforeinput', recordIntent);

    // A beforeinput listener toggling readonly must block the edit.
    el.value = '<p>hello</p>';
    el.select();
    el.addEventListener('beforeinput', () => { el.readonly = true; }, { once: true });
    expect(el.applyFormat('bold')).to.equal(false);
    expect(el.value).to.equal('<p>hello</p>');

    // Live value is read when emitting lr-input and lr-change, and disconnects suppress follow-up events.
    el.readonly = false;
    await el.updateComplete;
    el.select();
    const lrInputs: string[] = [];
    el.addEventListener('input', () => { el.value = '<p>rewritten</p>'; }, { once: true });
    el.addEventListener('lr-input', (event) => lrInputs.push((event as CustomEvent<{ value: string }>).detail.value));
    el.applyFormat('bold');
    expect(lrInputs).to.deep.equal(['<p>rewritten</p>']);

    const lrChanges: string[] = [];
    el.focus();
    await sendKeys({ type: '!' });
    el.addEventListener('change', () => { el.value = '<p>final</p>'; }, { once: true });
    el.addEventListener('lr-change', (event) => lrChanges.push((event as CustomEvent<{ value: string }>).detail.value));
    el.blur();
    expect(lrChanges).to.deep.equal(['<p>final</p>']);

    // Disconnecting inside input suppresses lr-input.
    el.select();
    const afterDisconnect: string[] = [];
    el.addEventListener('input', () => el.remove(), { once: true });
    el.addEventListener('lr-input', () => afterDisconnect.push('lr-input'));
    el.applyFormat('italic');
    expect(afterDisconnect).to.deep.equal([]);
  });

  it('syncs data-invalid after constraint updates and custom validity changes', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>hi</p>"></lr-rich-text-editor>`);
    el.focus();
    el.blur();
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);

    el.minlength = 10;
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    el.readonly = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);

    el.readonly = false;
    el.minlength = undefined;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);

    el.setCustomValidity('Bad input');
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    el.setCustomValidity('');
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('settles an editorReady captured before the engine starts when the editor disconnects', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
    host.append(el);
    const early = el.editorReady;
    el.remove();
    // wait-reason: a deadline that reports a pending promise instead of timing the file out.
    expect(await Promise.race([early, new Promise((resolve) => setTimeout(() => resolve('pending'), 500))])).to.equal(false);

    const detached = el.editorReady;
    host.append(el);
    expect(await el.editorReady).to.equal(true);
    expect(await detached, 'captured while detached').to.equal(true);
  });

  it('settles enginePending and readyPromise on disconnect during load and applies autofocus once without stealing focus', async () => {
    const realKit = (await loadProseMirror())!;
    let releaseLoad: (() => void) | undefined;
    __setProseMirrorImporterForTesting(() => new Promise((resolve) => {
      releaseLoad = () => resolve(realKit);
    }));
    clearProseMirrorCache();
    try {
      const host = document.createElement('div');
      document.body.append(host);
      try {
        const el = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
        host.append(el);
        await waitUntil(() => releaseLoad !== undefined);
        const pendingReady = el.editorReady;
        el.remove();
        expect(await pendingReady).to.equal(false);
        expect(await el.updateComplete).to.equal(true);

        // Reconnect and verify autofocus does not steal focus when another element is already focused.
        const other = document.createElement('button');
        other.type = 'button';
        other.textContent = 'Other';
        host.append(other);
        other.focus();

        const el2 = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
        el2.autofocus = true;
        host.append(el2);
        releaseLoad!();
        expect(await el2.editorReady).to.equal(true);
        await el2.updateComplete;
        expect(deepActiveElementIn(document) === other).to.equal(true);

        // Autofocus is one-shot when no other element owns focus, and does not re-focus on reconnect.
        other.blur();
        const el3 = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
        el3.autofocus = true;
        host.append(el3);
        expect(await el3.editorReady).to.equal(true);
        await el3.updateComplete;
        expect(el3.shadowRoot!.activeElement === content(el3)).to.equal(true);

        el3.blur();
        el3.remove();
        host.append(el3);
        expect(await el3.editorReady).to.equal(true);
        await el3.updateComplete;
        expect(el3.shadowRoot!.activeElement === content(el3)).to.equal(false);

        // A startup error after mount listeners attach fails closed and cleans up mount listeners.
        const el4 = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
        const errors: unknown[] = [];
        el4.addEventListener('lr-editor-error', (event) => errors.push((event as CustomEvent).detail));
        let threwOnce = false;
        const origUpdateValidity = (el4 as unknown as { updateValidity: () => void }).updateValidity.bind(el4);
        (el4 as unknown as { updateValidity: () => void }).updateValidity = () => {
          if (!threwOnce && (el4 as unknown as { engine?: unknown }).engine) {
            threwOnce = true;
            throw new Error('startup boom');
          }
          origUpdateValidity();
        };
        host.append(el4);
        expect(await el4.editorReady).to.equal(false);
        await el4.updateComplete;
        expect(el4.matches(':state(unavailable)')).to.equal(true);
        expect(errors.length).to.equal(1);
      } finally {
        host.remove();
      }
    } finally {
      __setProseMirrorImporterForTesting(undefined);
      clearProseMirrorCache();
    }
  });
});

describe('<lr-rich-text-editor> labels, toolbar, link editor, fallback and layout contracts', () => {
  it('focuses the editor on internal label clicks while ignoring interactive slotted descendants', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <label for="rte-ext">External notes</label>
      <lr-rich-text-editor id="rte-ext" value="<p>hi</p>">
        <span slot="label">Notes <button id="help-btn" type="button">Help</button></span>
      </lr-rich-text-editor>
    </div>`);
    const el = wrapper.querySelector<LyraRichTextEditor>(tag('rich-text-editor'))!;
    expect(await el.editorReady).to.equal(true);
    await el.updateComplete;

    expect(el[VALIDITY_ANCHOR]() === content(el)).to.equal(true);

    const internalLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!;
    internalLabel.click();
    expect(el.shadowRoot!.activeElement === content(el)).to.equal(true);

    const helpBtn = wrapper.querySelector<HTMLButtonElement>('#help-btn')!;
    helpBtn.focus();
    helpBtn.click();
    expect(deepActiveElementIn(document) === helpBtn).to.equal(true);

    // External <label for> reaches the editor via [VALIDITY_ANCHOR]().
    helpBtn.blur();
    wrapper.querySelector<HTMLLabelElement>('label[for="rte-ext"]')!.click();
    await waitUntil(() => el.shadowRoot!.activeElement === content(el));
  });

  it('manages composed slotted controls and providers in roving tabindex and releases leases on removal and disconnect', async () => {
    let releasedCustom = 0;
    const el = await mounted(html`<lr-rich-text-editor actions="bold italic">
      <lr-button id="slotted-lr-btn" slot="toolbar-start">Insert</lr-button>
      <button id="slotted-native" slot="toolbar-end" type="button" tabindex="0">Extra</button>
      <lr-icon-button id="slotted-provider" slot="toolbar-end" label="More">M</lr-icon-button>
    </lr-rich-text-editor>`);

    const lrBtn = el.querySelector<HTMLElement>('#slotted-lr-btn')!;
    const lrBtnInner = lrBtn.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
    const nativeBtn = el.querySelector<HTMLButtonElement>('#slotted-native')!;
    const iconBtn = el.querySelector<HTMLElement>('#slotted-provider')!;
    const iconBtnInner = iconBtn.shadowRoot!.querySelector<HTMLButtonElement>('button')!;

    await waitUntil(() => lrBtnInner.getAttribute('tabindex') === '0');
    // Lease targets <lr-button>'s inner focusable button, never the custom element host.
    expect(lrBtn.hasAttribute('tabindex')).to.equal(false);
    expect(toolButton(el, 'bold').getAttribute('tabindex')).to.equal('-1');
    expect(nativeBtn.getAttribute('tabindex')).to.equal('-1');
    expect(iconBtnInner.getAttribute('tabindex')).to.equal('-1');

    await focusByKeyboard(lrBtnInner);
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === toolButton(el, 'bold')).to.equal(true);
    await sendKeys({ press: 'End' });
    expect(deepActiveElementIn(document) === iconBtnInner).to.equal(true);
    await sendKeys({ press: 'ArrowLeft' });
    expect(deepActiveElementIn(document) === nativeBtn).to.equal(true);

    // Removing a slotted button releases its tabindex lease back to its authored value.
    nativeBtn.remove();
    await waitUntil(() => nativeBtn.getAttribute('tabindex') === '0');

    // Attach a custom LyraToolbarActionProvider and verify disconnect releases it too.
    const providerHost = document.createElement('div');
    providerHost.slot = 'toolbar-end';
    const customAction: LyraToolbarAction = {
      id: 'custom-1',
      disabled: false,
      focus: () => {},
      setTabIndex: () => {},
      releaseTabIndex: () => { releasedCustom++; },
      matchesEventPath: () => false,
    };
    Object.defineProperty(providerHost, 'getToolbarActions', { value: () => [customAction] });
    el.append(providerHost);
    await waitUntil(() => {
      // Wait for slotchange sync.
      return providerHost.assignedSlot !== null;
    });
    await el.updateComplete;

    el.remove();
    expect(lrBtnInner.hasAttribute('tabindex')).to.equal(false);
    expect(releasedCustom).to.be.greaterThan(0);

    // Cross-realm slotted button (from an iframe) is discovered via isHtmlElement, not instanceof.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const foreignBtn = frame.contentDocument!.createElement('button');
      foreignBtn.type = 'button';
      foreignBtn.slot = 'toolbar-start';
      foreignBtn.textContent = 'Foreign';
      const el2 = await mounted(html`<lr-rich-text-editor actions="bold"></lr-rich-text-editor>`);
      el2.append(foreignBtn);
      await waitUntil(() => foreignBtn.getAttribute('tabindex') === '0');
      expect(toolButton(el2, 'bold').getAttribute('tabindex')).to.equal('-1');
      foreignBtn.remove();
      await waitUntil(() => !foreignBtn.hasAttribute('tabindex'));
    } finally {
      frame.remove();
    }
  });

  it('moves the toolbar tab stop when the slotted item holding it is disabled, and back once enabled', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="bold italic">
      <lr-icon-button slot="toolbar-start" label="Insert">I</lr-icon-button>
      <div slot="toolbar-start"><lr-button>Template</lr-button></div>
    </lr-rich-text-editor>`);
    const icon = el.querySelector<HTMLElementTagNameMap['lr-icon-button']>('lr-icon-button')!;
    const button = el.querySelector<HTMLElementTagNameMap['lr-button']>('lr-button')!;
    const tabIndexOf = (host: HTMLElement): string | null =>
      host.shadowRoot!.querySelector('button')!.getAttribute('tabindex');
    await waitUntil(() => tabIndexOf(icon) === '0' && tabIndexOf(button) === '-1', 'the first slotted item holds the stop');
    icon.disabled = true;
    await waitUntil(() => tabIndexOf(button) === '0', 'the stop moves to the next slotted item');
    button.disabled = true;
    await waitUntil(() => toolButton(el, 'bold').tabIndex === 0, 'the stop moves to the first formatting button');
    icon.disabled = false;
    await waitUntil(() => tabIndexOf(icon) === '0' && toolButton(el, 'bold').tabIndex === -1, 'the enabled item takes it back');
  });

  it('suppresses plain link clicks and opens Mod+clicked links from the adopting frame', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameWindow = frame.contentWindow!;
    const originalOpen = window.open;
    const opened: string[] = [];
    const openedInFrame: string[] = [];
    window.open = ((url?: string | URL) => {
      opened.push(String(url));
      return null;
    }) as typeof window.open;
    frameWindow.open = ((url?: string | URL) => {
      openedInFrame.push(String(url));
      return null;
    }) as typeof window.open;
    try {
      const el = await mounted(html`<lr-rich-text-editor value="<p><a href='https://x.test/'>go</a></p>"></lr-rich-text-editor>`);
      frame.contentDocument!.body.append(el);
      await el.updateComplete;
      await waitUntil(() => content(el).querySelector('a') !== null);
      const anchor = content(el).querySelector('a')!;

      const plain = new frameWindow.MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
      anchor.dispatchEvent(plain);
      expect(plain.defaultPrevented).to.equal(true);
      expect(opened.length + openedInFrame.length).to.equal(0);

      const modified = new frameWindow.MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        composed: true,
        metaKey: MOD === 'Meta',
        ctrlKey: MOD === 'Control',
      });
      anchor.dispatchEvent(modified);
      expect(modified.defaultPrevented).to.equal(true);
      expect(openedInFrame).to.deep.equal(['https://x.test/']);
      expect(opened).to.deep.equal([]);
      el.remove();
    } finally {
      window.open = originalOpen;
      frame.remove();
    }
  });

  it('renders an initial tabIndex=0 stop on the first toolbar button before client updates settle', () => {
    const el = document.createElement(tag('rich-text-editor')) as LyraRichTextEditor;
    const container = document.createElement('div');
    // Render before engine startup completes; initial template must expose one tab stop.
    document.body.append(container);
    try {
      container.append(el);
      (el as unknown as { performUpdate(): void }).performUpdate();
      const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-tool]')];
      expect(buttons.length).to.be.greaterThan(0);
      expect(buttons[0]!.getAttribute('tabindex')).to.equal('0');
      expect(buttons.slice(1).every((button) => button.getAttribute('tabindex') === '-1')).to.equal(true);
    } finally {
      container.remove();
    }
  });

  it('opens the link editor even when actions is empty, stops beforeinput, announces invalid URLs and refocuses link-input', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="" value="<p>text</p>"></lr-rich-text-editor>`);
    expect(el.shadowRoot!.querySelector('[part="header"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null).to.equal(true);

    el.focus();
    el.select();
    el.applyFormat('link');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="header"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null).to.equal(true);
    const linkInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="link-input"]')!;
    await waitUntil(() => el.shadowRoot!.activeElement === linkInput);

    // beforeinput on link-input must not leak out of the editor host, and link-input carries field transition.
    let leakedBeforeInput = 0;
    el.addEventListener('beforeinput', () => { leakedBeforeInput++; });
    linkInput.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, composed: true, inputType: 'insertText', data: 'a' }));
    expect(leakedBeforeInput).to.equal(0);
    expect(getComputedStyle(linkInput).transitionProperty).to.include('border-color');

    // Invalid URL apply announces assertively and returns focus to link-input.
    linkInput.value = 'javascript:alert(1)';
    linkInput.dispatchEvent(new Event('input'));
    const applyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="link-apply"]')!;
    applyBtn.focus();
    applyBtn.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === linkInput).to.equal(true);
    await waitUntil(() => sinkTexts('assertive').includes('Enter a valid link address.'));

    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="header"]') === null).to.equal(true);

    // Bailing out if readonly flips before link-editor renders leaves no leaked Escape overlay.
    el.focus();
    el.select();
    el.applyFormat('link');
    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="link-editor"]') === null).to.equal(true);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true });
    document.dispatchEvent(esc);
    expect(esc.defaultPrevented).to.equal(false);
  });

  it('keeps the link editor buttons bordered, hoverable and visibly disabled in forced colors', async function () {
    const el = await mounted(html`<lr-rich-text-editor actions="link" value="<p><a href='https://x.test/'>go</a></p>"></lr-rich-text-editor>`);
    el.focus();
    el.select();
    el.applyFormat('link');
    await el.updateComplete;
    const part = (name: string): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${name}"]`)!;
    const probe = document.createElement('span');
    document.body.append(probe);
    const system = (keyword: string): string => {
      probe.style.color = keyword;
      return getComputedStyle(probe).color;
    };
    let honoured = false;
    try {
      try {
        await setForcedColors('active');
        await waitUntil(() => matchMedia('(forced-colors: active)').matches, 'forced colors never matched', { timeout: 1000 });
        honoured = true;
      } catch {
        honoured = false;
      }
      if (!honoured) this.skip();
      for (const name of ['link-apply', 'link-remove']) {
        const button = part(name);
        await waitUntil(() => getComputedStyle(button).borderTopColor === system('ButtonText'), `${name} border`);
        expect(getComputedStyle(button).borderTopStyle, name).to.equal('solid');
        expect(getComputedStyle(button).borderTopWidth, name).to.equal('1px');
        await hoverUntilMatched(button, `${name} did not receive :hover`);
        await waitUntil(() => getComputedStyle(button).backgroundColor === system('Highlight'), `${name} hover fill`);
        await waitUntil(() => getComputedStyle(button).color === system('HighlightText'), `${name} hover text`);
        await resetMouse();
        button.disabled = true;
        await waitUntil(() => getComputedStyle(button).borderTopColor === system('GrayText'), `${name} disabled border`);
        await waitUntil(() => getComputedStyle(button).color === system('GrayText'), `${name} disabled text`);
        button.disabled = false;
      }
    } finally {
      await resetMouse();
      probe.remove();
      await setForcedColors('none').catch(() => undefined);
      await waitUntil(() => !matchMedia('(forced-colors: active)').matches, 'forced colors never reset');
    }
  });

  it('preserves pressed toolbar button foreground and background mix on hover', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p><strong>bold</strong></p>" actions="bold italic"></lr-rich-text-editor>`);
    el.focus();
    el.select();
    await el.updateComplete;
    const bold = toolButton(el, 'bold');
    expect(bold.part.contains('toolbar-button-pressed')).to.equal(true);
    // Pressing eases the colors in when a frame was painted first; sample the settled ones.
    await Promise.all(bold.getAnimations().map((animation) => animation.finished));
    const restingColor = getComputedStyle(bold).color;
    const restingBg = getComputedStyle(bold).backgroundColor;
    const italic = toolButton(el, 'italic');
    const unpressedColor = getComputedStyle(italic).color;
    expect(restingColor).not.to.equal(unpressedColor);

    try {
      await hoverUntilMatched(bold, 'pressed toolbar button did not receive :hover');
      await waitUntil(() => getComputedStyle(bold).backgroundColor !== restingBg);
      expect(getComputedStyle(bold).color).to.equal(restingColor);
    } finally {
      await resetMouse();
    }
  });

  it('keeps resize="none" at rows height and lets resize="vertical" scroll and resize with base', async () => {
    const manyParagraphs = Array.from({ length: 30 }, (_, index) => `<p>Line ${index + 1}</p>`).join('');
    const fixed = await mounted(html`<lr-rich-text-editor resize="none" rows="3" value=${manyParagraphs}></lr-rich-text-editor>`);
    const fixedContent = content(fixed);
    expect(fixedContent.scrollHeight).to.be.greaterThan(fixedContent.clientHeight + 20);
    const fixedHeight = fixedContent.getBoundingClientRect().height;
    expect(fixedHeight).to.be.lessThan(200);

    const resizable = await mounted(html`<lr-rich-text-editor resize="vertical" rows="3" value=${manyParagraphs}></lr-rich-text-editor>`);
    const base = resizable.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const resizableContent = content(resizable);
    expect(resizableContent.scrollHeight).to.be.greaterThan(resizableContent.clientHeight + 20);

    base.style.blockSize = '420px';
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(resizableContent.getBoundingClientRect().height).to.be.greaterThan(300);

    base.style.blockSize = '120px';
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(resizableContent.getBoundingClientRect().height).to.be.lessThan(110);
    expect(resizableContent.scrollHeight).to.be.greaterThan(resizableContent.clientHeight);
  });

  it('mirrors directional toolbar glyph parts under RTL, guards Alt+F10, and constrains long placeholders', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <lr-rich-text-editor dir="rtl" actions="bold quote bulleted-list undo redo"
        placeholder="A very long placeholder string that must wrap inside the editor padding box"></lr-rich-text-editor>
    </div>`);
    const editor = wrapper.querySelector<LyraRichTextEditor>(tag('rich-text-editor'))!;
    expect(await editor.editorReady).to.equal(true);
    await editor.updateComplete;

    for (const action of ['quote', 'bulleted-list', 'undo', 'redo']) {
      const glyph = toolButton(editor, action).querySelector('[part~="toolbar-icon"]')!;
      expect(getComputedStyle(glyph).transform, action).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
    }
    expect(getComputedStyle(toolButton(editor, 'bold').querySelector('[part~="toolbar-icon"]')!).transform).to.equal('none');

    // Placeholder stays constrained without causing horizontal overflow.
    const editable = content(editor);
    expect(getComputedStyle(editable).position).to.equal('relative');
    expect(editable.scrollWidth).to.be.at.most(editable.clientWidth + 1);

    // Alt+F10 ignores repeated or already-prevented events.
    editor.focus();
    const repeated = new KeyboardEvent('keydown', { key: 'F10', altKey: true, repeat: true, bubbles: true, cancelable: true, composed: true });
    editable.dispatchEvent(repeated);
    expect(editor.shadowRoot!.activeElement === editable).to.equal(true);
  });

  it('wires unavailable fallback focus, aria-disabled, aria-describedby, disabled styling and image validity', async () => {
    expectDevWarning('lyra-prosemirror-unavailable');
    __setProseMirrorImporterForTesting(() => Promise.reject(new Error('missing peer')));
    clearProseMirrorCache();
    try {
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <span id="ext-desc">External description</span>
        <lr-rich-text-editor
          label="Notes"
          hint="Helpful hint"
          required
          value="<p><img src='https://x.test/a.png' alt='A'></p>"
        ></lr-rich-text-editor>
      </div>`);
      const el = wrapper.querySelector<LyraRichTextEditor>(tag('rich-text-editor'))!;
      expect(await el.editorReady).to.equal(false);
      await el.updateComplete;

      const fallback = el.shadowRoot!.querySelector<HTMLElement>('[part="fallback"]')!;
      const notice = el.shadowRoot!.querySelector<HTMLElement>('[part="fallback-notice"]')!;
      const extDesc = wrapper.querySelector<HTMLElement>('#ext-desc')!;
      expect(el[VALIDITY_ANCHOR]() === fallback).to.equal(true);
      expect(fallback.getAttribute('tabindex')).to.equal('0');
      expect(fallback.getAttribute('aria-disabled')).to.equal('false');
      expect(fallback.getAttribute('aria-describedby') ?? '').to.include('fallback-notice');
      expect(fallback.getAttribute('aria-describedby') ?? '').to.include('rich-text-editor-hint');

      el.setAttribute('aria-describedby', 'ext-desc');
      await el.updateComplete;
      const describedElements = (fallback as unknown as { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
      if (Array.isArray(describedElements)) {
        expect(describedElements.includes(notice)).to.equal(true);
        expect(describedElements.includes(extDesc)).to.equal(true);
      }

      el.focus();
      expect(el.shadowRoot!.activeElement === fallback).to.equal(true);
      let fallbackClicks = 0;
      fallback.addEventListener('click', () => { fallbackClicks++; });
      el.click();
      expect(fallbackClicks).to.equal(1);

      // images="none" does not count <img> toward required; images="remote" counts only valid https: URLs.
      expect(el.validity.valueMissing).to.equal(true);
      el.images = 'remote';
      await el.updateComplete;
      expect(el.validity.valueMissing).to.equal(false);
      el.value = '<p><img src="http://x.test/a.png"></p>';
      expect(el.validity.valueMissing).to.equal(true);
      await expect(el).to.be.accessible();

      // Disabled fallback removes tabindex, sets aria-disabled="true", blocks click, and applies disabled styling.
      el.disabled = true;
      await el.updateComplete;
      expect(fallback.hasAttribute('tabindex')).to.equal(false);
      expect(fallback.getAttribute('aria-disabled')).to.equal('true');
      expect(getComputedStyle(fallback).cursor).to.equal('not-allowed');
      el.click();
      expect(fallbackClicks).to.equal(1);
      await expect(el).to.be.accessible();
    } finally {
      __setProseMirrorImporterForTesting(undefined);
      clearProseMirrorCache();
    }
  });

  it('supports label-placement="start" form-control chrome', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-rich-text-editor']>(html`
      <lr-rich-text-editor style="inline-size: 40rem" label="Summary" hint="Rich text" label-placement="start"></lr-rich-text-editor>
    `);
    await el.updateComplete;
    expect(el.labelPlacement).to.equal('start');
    expect(el.getAttribute('label-placement')).to.equal('start');
    const control = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control"]')!;
    expect(getComputedStyle(control).flexDirection).to.equal('row');
  });
});
