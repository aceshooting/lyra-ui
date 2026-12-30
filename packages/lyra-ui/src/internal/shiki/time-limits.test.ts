import { expect } from '@open-wc/testing';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import {
  __resetShikiCoreEngineForTesting, loadShikiHighlighterCore, setShikiCoreEngine,
  type ShikiHighlighter, type ShikiLanguageInput, type ShikiRegexEngine,
} from './core.js';
import { highlightToHtml, tokenizeToLines } from './tokenize.js';
import { tokenizeCodeBlock } from '../../components/conversation/code-block/code-block-shared.js';

function busy(ms: number): void {
  const end = performance.now() + ms;
  while (performance.now() < end) { /* a regular expression cannot be interrupted either */ }
}

/** Shiki with a grammar of `word`s and an embedded `{{word}}`, whose regular expressions take time. */
async function slowHighlighter(onScan: (line: string) => void, onCompile: (patterns: string) => void): Promise<ShikiHighlighter> {
  setShikiCoreEngine(() => {
    const engine = createJavaScriptRegexEngine();
    return {
      createString: (value: string) => engine.createString(value),
      createScanner(patterns: string[]) {
        onCompile(patterns.join());
        const scanner = engine.createScanner(patterns);
        return {
          findNextMatchSync(line: string | { content: string }, position: number, options: never) {
            onScan(typeof line === 'string' ? line : line.content);
            return scanner.findNextMatchSync(line as string, position, options);
          },
        };
      },
    } as unknown as ShikiRegexEngine;
  });
  const highlighter = await loadShikiHighlighterCore({
    slow: {
      name: 'slow',
      scopeName: 'source.slow',
      patterns: [
        { name: 'keyword', match: '\\bword\\b' },
        { begin: '\\{\\{', end: '\\}\\}', patterns: [{ name: 'string', match: 'inner' }] },
      ],
    } as unknown as ShikiLanguageInput,
  });
  expect(highlighter === null).to.equal(false);
  return highlighter!;
}

/** What `lr-code-block` asks for: its own transformers and the scope names of every token. */
function codeBlockLines(highlighter: ShikiHighlighter, code: string): HTMLElement[] {
  const markup = tokenizeCodeBlock(highlighter, {
    code,
    lang: 'slow',
    lineNumbers: true,
    activatableLines: true,
    focusedLine: 1,
    highlightedLines: new Set(),
    activeLines: new Set(),
    lineLabel: (line) => `Line ${line}`,
    lineNumberText: String,
  });
  expect(markup === null, 'plain fallback').to.equal(false);
  const lines = [...new DOMParser().parseFromString(markup!, 'text/html').querySelectorAll<HTMLElement>('code > .line')];
  expect(lines.map((line) => line.querySelector('.line-source')!.textContent)).to.deep.equal(code.split('\n'));
  expect(lines.map((line) => line.querySelectorAll('.line-gutter').length)).to.deep.equal(lines.map(() => 1));
  return lines;
}

const text = (line: string): string => new DOMParser().parseFromString(line, 'text/html').body.textContent!;
const pieces = (line: string): number => line.split('<span').length - 1;

describe('highlighting time limits', () => {
  afterEach(() => __resetShikiCoreEngineForTesting());

  it('leaves the rest plain when many lines are each slow but under the limit of one line', async function () {
    this.timeout(30_000);
    const highlighter = await slowHighlighter((line) => { if (line.startsWith('slow')) busy(20); }, () => {});
    const source = ['word one', ...Array.from({ length: 100 }, (_, index) => `slow word ${index}`)];
    const code = `${'filler\n'.repeat(80)}${source.join('\n')}`;
    const lines = tokenizeToLines(highlighter, code, 'slow')!;
    expect(lines.map(text)).to.deep.equal(code.split('\n'));
    expect(pieces(lines[80]!), 'first line').to.be.greaterThan(1);
    expect(pieces(lines.at(-1)!), 'last line').to.equal(1);
  });

  it('colours an embedded language whose first use takes longer than the limit', async function () {
    this.timeout(30_000);
    const highlighter = await slowHighlighter(() => {}, (patterns) => { if (patterns.includes('inner')) busy(700); });
    const lines = tokenizeToLines(highlighter, `${'filler\n'.repeat(80)}{{ inner }} word`, 'slow')!;
    expect(text(lines[80]!)).to.equal('{{ inner }} word');
    expect(pieces(lines[80]!)).to.be.greaterThan(2);
  });

  it('colours such an embedded language in a code block, with its token categories', async function () {
    this.timeout(30_000);
    const highlighter = await slowHighlighter(() => {}, (patterns) => { if (patterns.includes('inner')) busy(700); });
    const lines = codeBlockLines(highlighter, `${'filler\n'.repeat(80)}{{ inner }} word`);
    expect([...lines[80]!.querySelectorAll('[data-token]')].map((token) => [token.getAttribute('data-token'), token.textContent!.trim()]))
      .to.deep.equal([['string', 'inner'], ['keyword', 'word']]);
  });

  it('keeps the colours of a code block when a limit ends in the middle of a line', async function () {
    this.timeout(30_000);
    const highlighter = await slowHighlighter((line) => { if (line.startsWith('slow')) busy(20); }, () => {});
    const lines = codeBlockLines(highlighter, `${'filler\n'.repeat(80)}word one\nslow${' word'.repeat(100)}`);
    expect(lines[80]!.querySelectorAll('.line-source > span').length).to.be.greaterThan(1);
  });

  it('enforces the per-line limit on a pathological first line even on first use', async function () {
    this.timeout(30_000);
    for (const trailing of ['', `\n${'filler\n'.repeat(80)}word`]) {
      let scans = 0;
      const highlighter = await slowHighlighter((line) => {
        if (line.startsWith('slow')) {
          scans += 1;
          busy(20);
        }
      }, () => {});
      const code = `slow${' word'.repeat(60)}${trailing}`;
      const lines = codeBlockLines(highlighter, code);
      // Without a limit, 60 words x 2 tokens x 2+ scans takes >240 scans; the 500 ms limit caps it well below 100.
      expect(scans, `trailing=${trailing.length}`).to.be.lessThan(100);
      expect(lines[0]!.querySelectorAll('.line-source > span').length).to.be.lessThan(60);
    }
  });

  it('does not repeat a failure that has nothing to do with the limits', () => {
    let calls = 0;
    const failing: ShikiHighlighter = {
      codeToHtml: (code) => { calls += 1; if (code.length > 500) throw new Error('grammar failed'); return ''; },
      getLoadedLanguages: () => ['slow'],
      loadLanguage: () => Promise.resolve(),
    };
    expect(highlightToHtml(failing, 'a'.repeat(600), 'slow', [], { includeExplanation: 'scopeName' })).to.equal(null);
    expect(calls, 'preparation and one run').to.equal(2);
  });
});
