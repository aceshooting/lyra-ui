import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../components/lr-code-block-core.js';
import '../../components/lr-code-editor.js';
import '../../components/lr-diff-view.js';
import '../../components/lr-markdown-core.js';
import type { LyraCodeEditor } from '../../components/lr-code-editor.js';
import type { LyraDiffView } from '../../components/lr-diff-view.js';

const languages = { json: jsonGrammar };
const texts = (root: ParentNode, selector: string): string[] =>
  Array.from(root.querySelectorAll(selector), (line) => line.textContent!);
const coloured = (root: ParentNode): boolean => root.querySelector('span[style*="--shiki-dark"]') !== null;

// U+2028 is no line break in either view.
for (const [name, breaks] of [['CR', '\r'], ['CRLF', '\r\n'], ['LF', '\n']] as const) {
  describe(`code with ${name} line breaks`, () => {
    const source = ['{', '"a": 1,', '"b": "x\u2028y"', '}'].join(breaks);
    const lines = ['{', '"a": 1,', '"b": "x\u2028y"', '}'];

    it('has the same lines highlighted as plain in lr-code-block-core', async function () {
      this.timeout(30_000);
      const plain = await fixture(html`<lr-code-block-core line-numbers .code=${source}></lr-code-block-core>`);
      const block = await fixture(html`<lr-code-block-core line-numbers language="json" .languages=${languages} .code=${source}></lr-code-block-core>`);
      await waitUntil(() => coloured(block.shadowRoot!), 'highlighted', { timeout: 20_000 });
      expect(texts(plain.shadowRoot!, '.line-source')).to.deep.equal(lines);
      expect(texts(block.shadowRoot!, '.line-source')).to.deep.equal(lines);
      expect(texts(block.shadowRoot!, '.line-number')).to.deep.equal(texts(plain.shadowRoot!, '.line-number'));
    });

    it('has the same lines highlighted as plain in lr-diff-view', async function () {
      this.timeout(30_000);
      const diff = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${source} .newText=${`${source}${breaks}`}></lr-diff-view>`);
      const plain = texts(diff.shadowRoot!, '[part="line"]');
      expect(plain.length).to.equal(5);
      diff.languages = languages;
      diff.language = 'json';
      await waitUntil(() => coloured(diff.shadowRoot!), 'highlighted', { timeout: 20_000 });
      expect(texts(diff.shadowRoot!, '[part="line"]')).to.deep.equal(plain);
      expect(diff.oldText).to.equal(source);
    });

    it('has the lines of the native text in lr-code-editor', async function () {
      this.timeout(30_000);
      const editor = await fixture<LyraCodeEditor>(html`<lr-code-editor syntax-highlighting language="json" .languages=${languages} .value=${source}></lr-code-editor>`);
      const root = editor.shadowRoot!;
      await waitUntil(() => coloured(root), 'highlighted', { timeout: 20_000 });
      expect(root.querySelector('.editor-highlight')!.textContent!.trim()).to.equal(root.querySelector('textarea')!.value);
    });

    it('has the same lines in lr-markdown-core', async function () {
      this.timeout(30_000);
      const markdown = await fixture(html`<lr-markdown-core .languages=${languages} .content=${['```json', source, '```'].join(breaks)}></lr-markdown-core>`);
      await waitUntil(() => coloured(markdown.shadowRoot!), 'highlighted', { timeout: 20_000 });
      expect(markdown.shadowRoot!.querySelector('pre')!.textContent!.trimEnd()).to.equal(lines.join('\n'));
    });
  });
}
