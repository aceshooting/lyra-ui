import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import { acquireCodeEditorHighlighter } from './code-editor-highlight.js';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

const always = (): boolean => true;
const textareaOf = (el: LyraCodeEditor): HTMLTextAreaElement => el.shadowRoot!.querySelector('textarea')!;
const layer = (el: LyraCodeEditor): HTMLElement | null => el.shadowRoot!.querySelector('.editor-highlight');
const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('acquireCodeEditorHighlighter', () => {
  it('resolves null for a blank language without loading anything', async () => {
    expect(await acquireCodeEditorHighlighter(undefined, undefined, '   ', always)).to.equal(null);
    expect(await acquireCodeEditorHighlighter(undefined, undefined, '', always)).to.equal(null);
  });

  it('falls through to the bundled grammars when the supplied entry is undefined', async function () {
    this.timeout(30_000);
    const resolved = await acquireCodeEditorHighlighter(
      { json: undefined as never },
      undefined,
      ' .JSON ',
      always,
    );
    expect(resolved?.language).to.equal('json');
  });

  it('answers a supplied grammar under the key that matched it', async function () {
    this.timeout(30_000);
    const resolved = await acquireCodeEditorHighlighter({ 'jsonc-config': jsonGrammar }, undefined, 'jsonc-config', always);
    expect(resolved?.language).to.equal('jsonc-config');
    expect(typeof resolved?.highlighter.codeToHtml).to.equal('function');
  });

  it('answers undefined when the request is superseded during a supplied-grammar load', async function () {
    this.timeout(30_000);
    expect(await acquireCodeEditorHighlighter({ 'jsonc-config': jsonGrammar }, undefined, 'jsonc-config', () => false)).to.equal(
      undefined,
    );
  });

  it('answers undefined when superseded after the peer highlighter loads', async function () {
    this.timeout(30_000);
    expect(await acquireCodeEditorHighlighter(undefined, undefined, 'json', () => false)).to.equal(undefined);
  });

  it('answers undefined when superseded after the bundled grammar loads', async function () {
    this.timeout(30_000);
    let calls = 0;
    const resolved = await acquireCodeEditorHighlighter(undefined, undefined, 'json', () => ++calls < 2);
    expect(resolved).to.equal(undefined);
    expect(calls).to.equal(2);
  });

  it('answers null for a language the bundled set does not know', async function () {
    this.timeout(30_000);
    expect(await acquireCodeEditorHighlighter(undefined, undefined, 'not-a-real-language', always)).to.equal(null);
  });
});

describe('code editor highlight lifecycle edges', () => {
  it('paints nothing when disconnected between the module load and the grammar request', async () => {
    const el = document.createElement('lr-code-editor') as LyraCodeEditor;
    el.syntaxHighlighting = true;
    el.language = 'json';
    el.value = '[1]';
    document.body.append(el);
    await el.updateComplete;
    el.remove();
    // wait-reason: proves a negative; nothing may paint after disconnection within a generous settle window.
    await settle(100);
    expect(layer(el) === null).to.equal(true);
    document.body.append(el);
    await waitUntil(() => layer(el), 'the reconnected editor never painted', { timeout: 5_000 });
    el.remove();
  });

  it('tolerates textarea scrolling while no highlight layer exists', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-code-editor.capped::part(textarea) {
            max-block-size: 40px;
          }
        </style>
        <lr-code-editor
          class="capped"
          resize="auto"
          style="--lr-code-editor-min-block-size: 0px"
          value="a: 1&#10;b: 2&#10;c: 3&#10;d: 4&#10;e: 5&#10;f: 6"
        ></lr-code-editor>
      </div>
    `);
    const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
    const textarea = textareaOf(el);
    textarea.scrollTop = 30;
    await waitUntil(() => textarea.scrollTop > 0, 'the textarea never scrolled');
    await settle(30);
    await el.updateComplete;
    expect(layer(el) === null).to.equal(true);
    expect(textarea.scrollTop).to.be.greaterThan(0);
  });

  it('ignores a theme change that arrives after the layer is gone, then themes the next layer', async () => {
    const el = await fixture<LyraCodeEditor>(html`
      <lr-code-editor data-lr-theme-scope syntax-highlighting language="json" value="[1]"></lr-code-editor>
    `);
    await waitUntil(() => layer(el)?.querySelector('span[style]'), 'the highlight layer never painted', { timeout: 5_000 });
    el.syntaxHighlighting = false;
    await el.updateComplete;
    expect(layer(el) === null).to.equal(true);
    el.setAttribute('style', '--lr-color-text: #f5f5f5; --lr-color-surface: #101010');
    // wait-reason: proves a negative; a late theme change must not recreate the removed layer.
    await settle(100);
    expect(layer(el) === null).to.equal(true);
    el.syntaxHighlighting = true;
    await waitUntil(() => layer(el)?.querySelector('span[style]'), 'the highlight layer never repainted', { timeout: 5_000 });
    await waitUntil(() => layer(el)?.getAttribute('data-dark-theme') === 'true', 'the dark palette was never detected');
  });
});

