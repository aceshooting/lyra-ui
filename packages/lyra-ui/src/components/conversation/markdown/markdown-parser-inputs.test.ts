import { expect } from '@open-wc/testing';
import { loadMarkdownDeps } from './markdown-loader.js';
import { parseMarkdownDocument, type ParseMarkdownOptions } from './markdown-shared.js';

async function parse(content: string, options: Partial<ParseMarkdownOptions> = {}): Promise<string> {
  return parseMarkdownDocument({
    marked: (await loadMarkdownDeps()).marked!, content, gfm: true, linkTarget: null, headingOffset: 0,
    escapeHtmlOption: false, trustedHtmlOption: false, highlightCodeOption: false, getCachedHighlight: () => undefined,
    failedHighlightKeys: new Set(), headingAnchorsOption: false, mathOption: false, cachedKatex: null, pendingKeys: [], headingTreeOut: [],
    ...options,
  }).html;
}

describe('Markdown parser inputs', () => {
  it('checks image addresses except in trusted mode', async () => {
    const source = '![logo](ftp://example.test/a.png "Title")';
    expect(await parse(source)).to.equal("<p part='paragraph'>logo</p>\n");
    const trusted = document.createElement('template');
    trusted.innerHTML = await parse(source, { trustedHtmlOption: true });
    expect(trusted.content.querySelector('img')!.getAttribute('src')).to.equal('ftp://example.test/a.png');
  });

  it('keeps code that a configured tokenizer already escaped, and escapes ordinary code once', async () => {
    const tokenizer = {
      fences: (source: string) => {
        const match = /^```\n([^]*?)\n```/.exec(source);
        return match ? { type: 'code', raw: match[0], text: '&lt;b&gt;', escaped: true } : false;
      },
    };
    const text = async (options?: Partial<ParseMarkdownOptions>) => {
      const template = document.createElement('template');
      template.innerHTML = await parse('```\n<b>\n```', options);
      return template.content.querySelector('code')!.textContent;
    };
    expect(await text()).to.equal('<b>\n');
    expect(await text({ markedConfigurations: [{ tokenizer }] })).to.equal('<b>\n');
  });

  it('records the authored tabs of a fenced block with the default tab size', async () => {
    const codeBlocksOut: NonNullable<ParseMarkdownOptions['codeBlocksOut']> = [];
    await parse('```js\n    if (x)\n```', { rawContent: '```js\n\tif (x)\n```', codeBlockHeaderOption: true, codeFrameNonce: 'n', codeBlocksOut });
    expect(codeBlocksOut.map(({ language, ordinal }) => [language, ordinal])).to.deep.equal([['js', 0]]);
    expect(codeBlocksOut[0]!.source.trim()).to.equal('if (x)');
  });
});
