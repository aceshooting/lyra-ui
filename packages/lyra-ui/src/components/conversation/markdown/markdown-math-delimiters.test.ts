import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-streaming-text.js';
import type { LyraMarkdown } from '../../lr-markdown.js';
import type { LyraStreamingText } from '../../lr-streaming-text.js';
import { loadMarkdownDeps } from './markdown-loader.js';
import { parseMarkdownDocument, type MarkdownMathFilter } from './markdown-shared.js';
import { completeStreamingMarkdown } from './markdown-tail-completion.js';

async function renderInline(content: string, mathFilterOption?: MarkdownMathFilter): Promise<{ math: string[]; text: string }> {
  const marked = (await loadMarkdownDeps()).marked!;
  const { html } = parseMarkdownDocument({
    marked,
    content,
    gfm: true,
    linkTarget: null,
    headingOffset: 0,
    escapeHtmlOption: false,
    trustedHtmlOption: false,
    highlightCodeOption: false,
    getCachedHighlight: () => undefined,
    failedHighlightKeys: new Set(),
    headingAnchorsOption: false,
    mathOption: true,
    mathFilterOption,
    cachedKatex: {
      renderToString: (tex: string) => `<math><mi>${tex}</mi></math>`,
    },
    pendingKeys: [],
    headingTreeOut: [],
  });
  const container = document.createElement('div');
  container.innerHTML = html;
  return {
    math: Array.from(container.querySelectorAll('[part="math"]'), (node) => node.textContent ?? ''),
    text: container.textContent ?? '',
  };
}

describe('inline math delimiters', () => {
  it('leaves two currency amounts on one line as prose', async () => {
    const result = await renderInline('It costs $500,000 and $200 more.');
    expect(result.math).to.deep.equal([]);
    expect(result.text).to.contain('It costs $500,000 and $200 more.');
  });

  it('does not close a span on a dollar sign followed by a digit', async () => {
    const result = await renderInline('Pay $5 now or $10 later.');
    expect(result.math).to.deep.equal([]);
    expect(result.text).to.contain('Pay $5 now or $10 later.');
  });

  it('does not close a span on a dollar sign preceded by whitespace', async () => {
    const result = await renderInline('From $x to $ y.');
    expect(result.math).to.deep.equal([]);
  });

  it('does not open a span on a dollar sign followed by whitespace', async () => {
    const result = await renderInline('A $ x$ sign.');
    expect(result.math).to.deep.equal([]);
  });

  it('still recognizes ordinary inline math', async () => {
    const result = await renderInline('Area $x^2$ and $a$ plus $b$.');
    expect(result.math).to.deep.equal(['x^2', 'a', 'b']);
  });

  it('keeps an escaped dollar sign inside a span', async () => {
    const result = await renderInline('Price $\\$5$ exactly.');
    expect(result.math).to.deep.equal(['$5']);
  });

  it('still recognizes display math', async () => {
    const result = await renderInline('$$E = mc^2$$');
    expect(result.math).to.deep.equal(['E = mc^2']);
  });

  for (const prose of ['10$/an et 20$.', 'US$5/US$ rate', 'Entre 5$ et 6$', 'à 10$ é$x$', '٥$ و ٦$']) {
    it(`leaves "${prose}" as prose: the sign follows a digit or a letter`, async () => {
      const result = await renderInline(prose);
      expect(result.math).to.deep.equal([]);
      expect(result.text.trim()).to.equal(prose);
    });
  }

  it('opens after punctuation, markup and text of a script without spaces between words', async () => {
    const result = await renderInline('($a$), **b**$c$, 公式$d$是, ค่า$e$, و$f$, 10$ then $g$');
    expect(result.math).to.deep.equal(['a', 'c', 'd', 'e', 'f', 'g']);
  });

  it('keeps the source of a span the filter refuses and goes on after its opening sign', async () => {
    const asked: [string, boolean][] = [];
    const result = await renderInline('Run $HOME/$USER/bin for $x$ and $$y$$', (tex, { display }) => {
      asked.push([tex, display]);
      return !/^[A-Z]{2,}/.test(tex);
    });
    expect(result.math).to.deep.equal(['x', 'y']);
    expect(result.text).to.contain('Run $HOME/$USER/bin for x');
    expect(asked).to.deep.equal([['HOME/', false], ['x', false], ['y', true]]);
  });

  it('accepts the span when the filter throws or returns nothing', async () => {
    expect((await renderInline('$x$', () => { throw new Error('no'); })).math).to.deep.equal(['x']);
    expect((await renderInline('$x$', (() => undefined) as unknown as MarkdownMathFilter)).math).to.deep.equal(['x']);
  });
});

it('assigning mathFilter parses the document again and is forwarded by lr-streaming-text', async () => {
  const text = await fixture<LyraStreamingText>(html`<lr-streaming-text content-mode="markdown" math content="$HOME/$ and $x$"></lr-streaming-text>`);
  const inner = (): LyraMarkdown | null => text.shadowRoot!.querySelector('lr-markdown');
  const formulas = (): number => inner()?.shadowRoot?.querySelectorAll('[part="math"]').length ?? 0;
  await waitUntil(() => formulas() === 2, 'both spans render as formulas', { timeout: 10_000 });
  text.mathFilter = (tex) => !tex.startsWith('HOME');
  await waitUntil(() => formulas() === 1, 'the refused span is text', { timeout: 5_000 });
  expect(inner()!.shadowRoot!.textContent).to.contain('$HOME/$');
});

describe('streaming tail math completion boundaries', () => {
  it('never leaks half-written link URLs past the held tail boundary', () => {
    const inlineLink = completeStreamingMarkdown('[label $x](https://example.com/$y', { gfm: true, math: true });
    expect(inlineLink).to.not.contain('https://example.com');
    expect(inlineLink).to.not.contain('$y');
    expect(inlineLink).to.equal('label ');

    const displayLink = completeStreamingMarkdown('[label $$x](https://example.com/$$', { gfm: true, math: true });
    expect(displayLink).to.not.contain('https://example.com');
    expect(displayLink).to.equal('label ');

    const closedLabel = completeStreamingMarkdown('[label $x$](https://example.com/$y', { gfm: true, math: true });
    expect(closedLabel).to.not.contain('https://example.com');
    expect(closedLabel).to.equal('label $x$');
  });

  it('aligns CJK inline math, word-adjacent display math, and empty display delimiters with the parser', async () => {
    expect(completeStreamingMarkdown('中文$x', { gfm: true, math: true })).to.equal('中文');
    expect(completeStreamingMarkdown('中文$x$', { gfm: true, math: true })).to.equal('中文$x$');
    expect(completeStreamingMarkdown('العربية$x', { gfm: true, math: true })).to.equal('العربية');
    expect(completeStreamingMarkdown('ไทย$x', { gfm: true, math: true })).to.equal('ไทย');
    expect(completeStreamingMarkdown('word$x', { gfm: true, math: true })).to.equal('word$x');
    expect(completeStreamingMarkdown('word$$x', { gfm: true, math: true })).to.equal('word');
    expect(completeStreamingMarkdown('word$$x$$', { gfm: true, math: true })).to.equal('word$$x$$');
    expect(completeStreamingMarkdown('$$   $$x', { gfm: true, math: true })).to.equal('$$   ');
    expect(completeStreamingMarkdown('$$   $$x$$', { gfm: true, math: true })).to.equal('$$   $$x$$');
    expect(completeStreamingMarkdown('$$$$x', { gfm: true, math: true })).to.equal('$');
    expect(completeStreamingMarkdown('$$$$x$$', { gfm: true, math: true })).to.equal('$$$$x$$');

    const cjk = await renderInline('中文$x$');
    expect(cjk.math).to.deep.equal(['x']);
    const adjacentDisplay = await renderInline('word$$x$$');
    expect(adjacentDisplay.math).to.deep.equal(['x']);
    const emptyDisplay = await renderInline('$$$$');
    expect(emptyDisplay.math).to.deep.equal([]);
    const blankDisplay = await renderInline('$$  $$');
    expect(blankDisplay.math).to.deep.equal([]);
    const afterEmptyDisplay = await renderInline('$$   $$x$$');
    expect(afterEmptyDisplay.math).to.deep.equal(['x']);
  });
});
