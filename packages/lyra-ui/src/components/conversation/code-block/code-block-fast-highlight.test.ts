import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import diffGrammar from 'shiki/langs/diff.mjs';
import htmlGrammar from 'shiki/langs/html.mjs';
import jsGrammar from 'shiki/langs/javascript.mjs';
import jsonGrammar from 'shiki/langs/json.mjs';
import mdGrammar from 'shiki/langs/markdown.mjs';
import '../../lr-code-block-core.js';
import type { LyraCodeBlockCore } from '../../lr-code-block-core.js';
import {
  loadShikiHighlighterCore,
  type ShikiGrammar,
  type ShikiHighlighterCore,
  type ShikiLanguageRegistration,
  type ShikiTokenHighlighter,
} from '../../../internal/shiki/core.js';
import {
  codeBlockLineTransformer,
  tokenizeCodeBlock,
} from './code-block-shared.js';

const baseOptions = {
  lineNumbers: false,
  activatableLines: false,
  focusedLine: 1,
  highlightedLines: new Set<number>(),
  activeLines: new Set<number>(),
  lineLabel: (line: number) => `Line ${line}`,
  lineNumberText: String,
};

const emptyEndBlockGrammar: ShikiLanguageRegistration = {
  name: 'empty-end-block',
  scopeName: 'source.empty-end-block',
  patterns: [
    {
      name: 'comment.block.emptyend',
      begin: '^BEGIN',
      end: '^$',
    },
  ],
};

/** Tests the fast 2-scan tokenization path and HTML parity. */
describe('code-block fast tokenization', function () {
  this.timeout(60_000);

  let core: ShikiHighlighterCore;

  before(async () => {
    const loaded = await loadShikiHighlighterCore({
      javascript: jsGrammar,
      json: jsonGrammar,
      markdown: mdGrammar,
      diff: diffGrammar,
      html: htmlGrammar,
      'empty-end-block': emptyEndBlockGrammar,
    });
    expect(loaded !== null).to.equal(true);
    core = loaded!;
  });

  after(() => {
    (core as ShikiHighlighterCore & { dispose?: () => void }).dispose?.();
  });

  it('uses at most 2 grammar scans per line via public Shiki API instead of 4', () => {
    const grammar = (core as ShikiTokenHighlighter).getLanguage!('javascript') as ShikiGrammar & {
      tokenizeLine2: (...args: unknown[]) => unknown;
    };
    const origLine = grammar.tokenizeLine;
    const origLine2 = grammar.tokenizeLine2;
    let lineScans = 0;
    let line2Scans = 0;
    grammar.tokenizeLine = function (this: ShikiGrammar, ...args) {
      lineScans += 1;
      return origLine.apply(this, args);
    };
    grammar.tokenizeLine2 = function (this: unknown, ...args: unknown[]) {
      line2Scans += 1;
      return origLine2.apply(this, args);
    };
    try {
      const code = 'export function add(a, b) {\n  // sum\n  return a + b;\n}';
      const markup = tokenizeCodeBlock(core, { ...baseOptions, code, lang: 'javascript' });
      expect(markup !== null).to.equal(true);
      expect(lineScans + line2Scans, 'at most 2 grammar scans per line (1 merged color + 1 scope)').to.equal(8);
      expect(line2Scans, 'no per-theme tokenizeLine2 scans').to.equal(0);

      lineScans = 0;
      line2Scans = 0;
      const nested = '['.repeat(201);
      const nestedMarkup = tokenizeCodeBlock(core, { ...baseOptions, code: nested, lang: 'javascript' });
      expect(nestedMarkup !== null).to.equal(true);
      expect(lineScans + line2Scans, 'deeply nested input skips the scope scan (1 scan)').to.equal(1);
      expect(line2Scans).to.equal(0);
    } finally {
      grammar.tokenizeLine = origLine;
      grammar.tokenizeLine2 = origLine2;
    }
  });

  it('produces byte-identical HTML to codeToHtml across languages, gutters, highlights, and escaping', () => {
    // Wrap `core` as a custom codeToHtml-only highlighter so the legacy codeToHtml + transformer
    // path runs as our exact reference oracle (and also proves custom wrappers keep codeToHtml).
    let wrapperCalls = 0;
    const referenceWrapper: ShikiHighlighterCore = {
      codeToHtml: (code, options) => {
        wrapperCalls += 1;
        return core.codeToHtml(code, options);
      },
      getLoadedLanguages: () => core.getLoadedLanguages(),
      loadLanguage: (lang) => core.loadLanguage(lang),
    };

    const cases: readonly {
      name: string;
      lang: string;
      code: string;
      overrides?: Partial<typeof baseOptions>;
    }[] = [
      {
        name: 'javascript with escaping, comments, strings, non-ASCII space',
        lang: 'javascript',
        code: 'export function step(x) {\n  // <tag> & "quote" \'s\'\n  const s = "<&>\u00a0";\n  return x + 1;\n}\n',
      },
      {
        name: 'empty lines and CRLF',
        lang: 'javascript',
        code: '\r\nconst a = 1;\r\n\r\n   \t  \r\nconst b = 2;\r\n',
      },
      {
        name: 'empty source',
        lang: 'javascript',
        code: '',
      },
      {
        name: 'json with line numbers, activatable lines, highlights, active line, and escaped labels',
        lang: 'json',
        code: '{\n  "key": "val",\n  "n": 42,\n  "ok": true\n}',
        overrides: {
          lineNumbers: true,
          activatableLines: true,
          focusedLine: 2,
          highlightedLines: new Set([2, 3]),
          activeLines: new Set([2]),
          lineLabel: (n) => `Line "${n}" & 'x' \`q\` \u0000`,
        },
      },
      {
        name: 'json with non-interactive line numbers',
        lang: 'json',
        code: '{"a": 1}\n{"b": 2}',
        overrides: { lineNumbers: true, activatableLines: false },
      },
      {
        name: 'markdown with italic and bold font styles',
        lang: 'markdown',
        code: '# Heading\n\n*italic* **bold** `code`\n',
      },
      {
        name: 'diff with inserted and deleted tokens',
        lang: 'diff',
        code: '--- a.js\n+++ b.js\n@@ -1,2 +1,2 @@\n-const oldVal = 1;\n+const newVal = 2;\n context',
      },
      {
        name: 'html tags and attributes',
        lang: 'html',
        code: '<!DOCTYPE html><div class="a">hello &amp; world</div>',
      },
      {
        name: 'plain text special language without a TextMate grammar',
        lang: 'text',
        code: 'plain <line> &\nsecond',
      },
      {
        name: 'grammar with empty-line terminator matches codeToHtml empty-line handling',
        lang: 'empty-end-block',
        code: 'BEGIN\ninside\n\noutside',
      },
    ];

    for (const testCase of cases) {
      const opts = { ...baseOptions, ...testCase.overrides, code: testCase.code, lang: testCase.lang };
      const fastHtml = tokenizeCodeBlock(core, opts);
      const refHtml = tokenizeCodeBlock(referenceWrapper, opts);
      expect(fastHtml !== null, testCase.name).to.equal(true);
      expect(fastHtml, testCase.name).to.equal(refHtml);
    }
    expect(wrapperCalls).to.be.greaterThan(cases.length - 1);

    // A highlighter whose codeToTokens throws fails closed to null.
    const failingTokens: ShikiTokenHighlighter = {
      codeToHtml: () => '<pre></pre>',
      codeToTokens: () => { throw new Error('token failure'); },
      getLoadedLanguages: () => ['javascript'],
      loadLanguage: async () => undefined,
    };
    expect(tokenizeCodeBlock(failingTokens, { ...baseOptions, code: 'x', lang: 'javascript' })).to.equal(null);

    // Minimal codeToTokens-only peer without fg/bg/themeName/getLanguage still renders safely.
    const minimalTokens: ShikiTokenHighlighter = {
      codeToHtml: () => '<pre></pre>',
      codeToTokens: () => ({ tokens: [[{ content: 'ok', offset: 0 }]] }),
      getLoadedLanguages: () => ['x'],
      loadLanguage: async () => undefined,
    };
    expect(tokenizeCodeBlock(minimalTokens, { ...baseOptions, code: 'ok', lang: 'x' })).to.contain('>ok</span>');

    // Verify codeBlockLineTransformer still functions on custom wrappers.
    expect(typeof codeBlockLineTransformer(baseOptions).pre).to.equal('function');
  });

  it('renders identical highlighted DOM, parts, gutters, and theme tokens in the browser', async () => {
    const code = '{\n  "key": "value",\n  "count": 42\n}\n';
    const el = await fixture<LyraCodeBlockCore>(html`
      <lr-code-block-core
        language="json"
        line-numbers
        activatable-lines
        highlight-lines="2"
        .languages=${{ json: jsonGrammar }}
        .highlights=${[{ id: 'h1', anchor: { kind: 'line-range', start: 2 } }]}
        active-highlight-id="h1"
        .code=${code}
      ></lr-code-block-core>
    `);
    await waitUntil(() => el.matches(':state(highlighted)'), 'highlighted', { timeout: 10_000 });
    await el.updateComplete;

    const renderedPre = el.shadowRoot!.querySelector<HTMLElement>('[part="pre"]')!;
    expect(renderedPre.tagName).to.equal('PRE');
    expect(renderedPre.classList.contains('shiki')).to.equal(true);
    expect(renderedPre.classList.contains('line-numbers')).to.equal(true);
    expect(renderedPre.querySelectorAll('[data-token="property"]').length).to.be.greaterThan(0);
    expect(renderedPre.querySelectorAll('[data-token="string"]').length).to.be.greaterThan(0);
    expect(renderedPre.querySelectorAll('[data-token="constant"]').length).to.be.greaterThan(0);
    expect(renderedPre.querySelectorAll('span[style*="--shiki-dark"]').length).to.be.greaterThan(0);

    const numbered = await fixture<LyraCodeBlockCore>(html`
      <lr-code-block-core language="json" line-numbers .languages=${{ json: jsonGrammar }} .code=${'{"a":1}\n{"b":2}'}></lr-code-block-core>
    `);
    await waitUntil(() => numbered.matches(':state(highlighted)'), 'numbered highlighted', { timeout: 10_000 });
    expect(numbered.shadowRoot!.querySelectorAll('.line-number').length).to.equal(2);
  });
});
