import { expect } from '@open-wc/testing';
import { loadMarkdownDeps, type MarkedModule } from './markdown-loader.js';
import { createMarkdownRenderContext, parseMarkdownDocument, type ParseMarkdownOptions, type MarkdownHeadingItem } from './markdown-shared.js';
import { MarkdownProgressiveSession, markdownHtmlBalanced, markdownProgressiveEligible, type MarkdownProgressiveOptions } from './markdown-progressive.js';
import type { MarkdownCodeBlockRecord } from './markdown-code-header.js';

let marked: MarkedModule;
before(async () => { marked = (await loadMarkdownDeps()).marked!; });

function options(content = ''): ParseMarkdownOptions {
  return {
    marked, content, gfm: true, linkTarget: null, headingOffset: 0,
    escapeHtmlOption: false, trustedHtmlOption: false, highlightCodeOption: false,
    getCachedHighlight: () => undefined, failedHighlightKeys: new Set(),
    headingAnchorsOption: true, mathOption: false, cachedKatex: null,
    pendingKeys: [], headingTreeOut: [],
  };
}

function session(): MarkdownProgressiveSession {
  return new MarkdownProgressiveSession({
    parser: createMarkdownRenderContext(options()).instance,
    gfm: true,
    tabSize: 4,
    render: (source, rawContent, links, state, slugger) => {
      const headings: MarkdownHeadingItem[] = [];
      const codeBlocks: MarkdownCodeBlockRecord[] = [];
      const result = createMarkdownRenderContext({
        ...options(source), rawContent, slugger, headingTreeOut: headings, codeBlocksOut: codeBlocks,
      }).render(source, { links, state });
      return { ...result, rawHtml: result.html, headings, codeBlocks, pendingKeys: [] };
    },
  });
}

function drain(value: MarkdownProgressiveSession): void {
  for (let frame = 0; frame < 250; frame += 1) {
    value.step();
    if (!value.pending) return;
  }
  throw new Error('Progressive Markdown did not settle within the bounded frame count.');
}

it('recognizes complete declarations and processing instructions while holding an open declaration', () => {
  expect(markdownHtmlBalanced('<!DOCTYPE html><p>Ready</p>')).to.equal(true);
  expect(markdownHtmlBalanced('<?process value?><p>Ready</p>')).to.equal(true);
  expect(markdownHtmlBalanced('<!DOCTYPE html')).to.equal(false);
  // The tokenizer ignores a stray close when there is no matching open element.
  expect(markdownHtmlBalanced('<!DOCTYPE html><p>Ready</p></orphan>')).to.equal(true);
});

it('withdraws an EOF-only reference definition on resume and renders the replacement target', () => {
  const value = session();
  const settled = '# Stable\n\nSee [ref].\n\n';
  value.update(settled);
  drain(value);
  expect(value.blocks[0]?.headings.map((item) => item.label)).to.deep.equal(['Stable']);

  const provisional = `${settled}[ref]: /old-target\n\nold tail`;
  value.update(provisional);
  value.step(true, true);
  expect(value.blocks.at(-1)?.eofOnly).to.equal(true);
  expect(value.blocks.map((block) => block.html).join('')).to.contain("href='/old-target'");

  value.resume();
  const replacement = `${settled}[ref]: /new-target\n\nnew tail`;
  value.update(replacement);
  value.step(true, true);

  const rendered = value.blocks.map((block) => block.html).join('');
  expect(rendered).to.contain("href='/new-target'");
  expect(rendered).not.to.contain("href='/old-target'");
  expect(rendered).to.equal(parseMarkdownDocument(options(replacement)).html);
});

it('holds an unclosed raw-text element, an unterminated tag, and tolerates stray angle brackets', () => {
  expect(markdownHtmlBalanced('<script>alert(1)')).to.equal(false);
  expect(markdownHtmlBalanced('<style>a > b {}')).to.equal(false);
  expect(markdownHtmlBalanced('<div class="x"')).to.equal(false);
  expect(markdownHtmlBalanced('1 < 2 <')).to.equal(true);
  expect(markdownHtmlBalanced('<script>alert(1)</script><p>done</p>')).to.equal(true);
});

describe('markdownProgressiveEligible rejects parsers it cannot render incrementally', () => {
  const fresh = () => createMarkdownRenderContext(options()).instance;

  it('rejects a parser that lacks the lexer, parser, or token walker capability', () => {
    for (const capability of ['Lexer', 'parser', 'walkTokens'] as const) {
      const parser = fresh();
      Object.assign(parser, { [capability]: undefined });
      expect(markdownProgressiveEligible(parser, true), capability).to.equal(false);
    }
  });

  it('rejects customized tokenizer or hooks defaults', () => {
    const scalar = fresh();
    scalar.defaults['tokenizer'] = 'custom';
    expect(markdownProgressiveEligible(scalar, true), 'a non-object tokenizer').to.equal(false);

    const overriding = fresh();
    overriding.defaults['tokenizer'] = { custom: () => undefined };
    expect(markdownProgressiveEligible(overriding, true), 'a tokenizer with overriding functions').to.equal(false);

    const foreignHooks = fresh();
    foreignHooks.defaults['hooks'] = {};
    expect(markdownProgressiveEligible(foreignHooks, true), 'hooks that are not the parser\'s own').to.equal(false);
  });

  it('rejects a parser whose lexer cannot be constructed', () => {
    const parser = fresh();
    Object.assign(parser, {
      Lexer: class {
        constructor() {
          throw new Error('lexer unavailable');
        }
      },
    });
    expect(markdownProgressiveEligible(parser, true)).to.equal(false);
  });
});

describe('MarkdownProgressiveSession failure and boundary states', () => {
  function sessionWith(render: MarkdownProgressiveOptions['render']): MarkdownProgressiveSession {
    return new MarkdownProgressiveSession({ parser: createMarkdownRenderContext(options()).instance, gfm: true, tabSize: 4, render });
  }

  it('resumes an empty session at the start of the document', () => {
    const value = session();
    value.resume();
    expect(value.end).to.equal(0);
    expect(value.blocks).to.have.lengthOf(0);
    expect(value.pending).to.equal(false);
  });

  it('freezes when a group render fails and then ignores further steps', () => {
    const value = sessionWith(() => {
      throw new Error('render failed');
    });
    value.update('# Title\n\nBody\n\n');
    value.step();

    expect(value.failed).to.equal(true);
    expect(value.blocks).to.have.lengthOf(0);
    const frames = value.stats.frames;
    value.step();
    expect(value.stats.frames).to.equal(frames);
    expect(value.pending).to.equal(false);
  });
});

describe('MarkdownProgressiveSession state transitions', () => {
  function cannedRender(fallsBackToMath: (source: string) => boolean): MarkdownProgressiveOptions['render'] {
    return (source) => ({
      html: `<p>${source.length}</p>`,
      rawHtml: `<p>${source.length}</p>`,
      state: { inLink: false, inRawBlock: false },
      hasRawHtml: false,
      hadMathFallback: fallsBackToMath(source),
      headings: [],
      codeBlocks: [],
      pendingKeys: [],
    });
  }
  const cheapSession = (render: MarkdownProgressiveOptions['render']): MarkdownProgressiveSession =>
    new MarkdownProgressiveSession({ parser: createMarkdownRenderContext(options()).instance, gfm: true, tabSize: 4, render });

  it('re-merges the definitions of retained groups after an edit that is not an append', () => {
    const settled = '[a]: /one\n\nSee [a].\n\n';
    const value = session();
    value.update(`${settled}First tail`);
    drain(value);
    expect(value.blocks.length).to.be.greaterThan(0);

    value.update(`${settled}Second tail`);
    drain(value);
    value.step(true, true);

    expect(value.blocks.map((block) => block.html).join('')).to.equal(parseMarkdownDocument(options(`${settled}Second tail`)).html);
  });

  it('skips a recomputation aimed at a group that an edit already discarded', () => {
    const first = 'a'.repeat(2100);
    const second = 'b'.repeat(2100);
    const value = cheapSession(cannedRender((source) => source.includes('marker')));
    value.update(`${first}\n\n${second}\n\nlast marker\n\n`);
    drain(value);
    expect(value.blocks).to.have.lengthOf(3);

    value.invalidateMath();
    value.update(`${first}\n\nreplacement\n\n`);
    drain(value);

    expect(value.failed).to.equal(false);
    const texts = value.blocks.map((block) => value.source.slice(block.start, block.end));
    expect(texts[0]).to.equal(`${first}\n\n`);
    expect(texts.at(-1)).to.include('replacement');
  });

  it('reports no live tail when only blank space follows the last settled group', () => {
    const value = session();
    value.update('Hello\n\n   ');
    drain(value);

    expect(value.blocks.length).to.be.greaterThan(0);
    expect(value.tail).to.equal(null);
  });
});

for (const separator of ['\n', '\n\n']) {
  it(`preserves the first duplicate reference definition across ${separator.length === 1 ? 'adjacent' : 'separated'} streamed definitions`, () => {
    const value = session();
    const first = '# Stable\n\nRead [ref].\n\n[ref]: /original "First"';
    const duplicate = `${separator}[ref]: /ignored "Second"\n\n`;
    const final = first + duplicate + 'After [ref].\n';
    value.update(first + '\n'); drain(value);
    value.update(first + duplicate); drain(value);
    value.update(final); drain(value); value.step(true, true);
    const rendered = value.blocks.map(block => block.html).join('');
    expect(value.failed).to.equal(false);
    expect(rendered).to.equal(parseMarkdownDocument(options(final)).html);
    expect(rendered).to.contain("href='/original'");
    expect(rendered).not.to.contain("href='/ignored'");
    expect(value.stats.stalls).to.equal(0);
    value.resume();
    const appended = final + '\nLast [ref].\n';
    value.update(appended); drain(value); value.step(true, true);
    expect(value.blocks.map(block => block.html).join('')).to.equal(parseMarkdownDocument(options(appended)).html);
  });
}


it('upgrades a streamed code block when its highlight completes and preserves the earlier heading', () => {
  const highlighted = new Map<string, string>();
  const value = new MarkdownProgressiveSession({
    parser: createMarkdownRenderContext(options()).instance, gfm: true, tabSize: 4,
    render: (source, rawContent, links, state, slugger) => {
      const opts = options(source);
      const result = createMarkdownRenderContext({
        ...opts, rawContent, slugger, highlightCodeOption: true, getCachedHighlight: key => highlighted.get(key),
      }).render(source, { links, state });
      return { ...result, rawHtml: result.html, headings: opts.headingTreeOut, codeBlocks: [], pendingKeys: opts.pendingKeys };
    },
  });
  value.update('# Status\n\n```js\nconst ready = true;\n```\n\nNext message');
  value.step(false, true);
  const pending = value.nextHighlight();
  expect(pending?.lang).to.equal('js');
  expect(pending?.code).to.include('const ready');
  expect(value.nextHighlight()).to.equal(undefined);
  const heading = value.blocks[0]?.headings[0];
  expect(heading?.label).to.equal('Status');
  highlighted.set(pending!.key, '<pre><code><span class="keyword">const</span> ready = true;</code></pre>');
  value.invalidateHighlights([pending!.key]);
  drain(value);
  expect(value.blocks.map(block => block.html).join('')).to.contain('class="keyword"');
  expect(value.blocks[0]?.headings[0]).to.deep.equal(heading);
});

describe('MarkdownProgressiveSession boundary branches', () => {
  it('distinguishes high-codepoint Unicode whitespace from non-whitespace text in line scanning', () => {
    const value = session();
    // Ideographic space (\u3000) is whitespace with code >= 0x1680; CJK text is non-whitespace >= 0x1680.
    value.update('# Title\n\n\u3000\u2003\n');
    drain(value);
    expect(value.tail).to.equal(null);

    value.update('# Title\n\n\u3000\u2003\n漢字\n\n');
    drain(value);
    value.step(true, true);
    expect(value.blocks.map((block) => block.html).join('')).to.contain('漢字');
  });

  it('detects reference-map key replacements, title changes, and null href definitions', () => {
    // 1. Same key & href with a title arriving on the next appended line hits definitionsEqual's title check (L220).
    const titled = session();
    titled.update('See [a].\n\n[a]: /one\n');
    drain(titled);
    titled.update('See [a].\n\n[a]: /one\n"Added title"\n\nNext');
    drain(titled);
    expect(titled.blocks.map((block) => block.html).join('')).to.contain(`title='Added title'`);

    // 2. Same count of provisional definitions with a swapped key hits !Object.hasOwn(right, key) (L217),
    //    and a non-string href exercises ownDefinition's fallback.
    const baseParser = createMarkdownRenderContext(options()).instance;
    let swapCall = 0;
    const SwappingDefLexer = class extends baseParser.Lexer {
      override blockTokens(...args: Parameters<InstanceType<typeof baseParser.Lexer>['blockTokens']>) {
        const result = super.blockTokens(...args);
        swapCall += 1;
        if (swapCall === 1) this.tokens.links['alpha'] = { href: null as unknown as string, title: null };
        else this.tokens.links['beta'] = { href: '/beta', title: null };
        return result;
      }
    };
    const custom = new MarkdownProgressiveSession({
      parser: { ...baseParser, Lexer: SwappingDefLexer },
      gfm: true,
      tabSize: 4,
      render: (source, rawContent, links, state, slugger) => {
        const result = createMarkdownRenderContext({ ...options(source), rawContent, slugger }).render(source, { links, state });
        return { ...result, rawHtml: result.html, headings: [], codeBlocks: [], pendingKeys: [] };
      },
    });
    custom.update('First line\n');
    drain(custom);
    custom.update('First line\nSecond line\n');
    drain(custom);
    expect(custom.hasDefinitions).to.equal(true);
  });

  it('propagates heading-count, slug, and lexical-state changes across recomputed blocks', () => {
    let pass = 0;
    const value = new MarkdownProgressiveSession({
      parser: createMarkdownRenderContext(options()).instance,
      gfm: true,
      tabSize: 4,
      render: (source, _raw, _links, state, slugger) => {
        if (source.includes('BLOCK0')) {
          pass += 1;
          const headings = pass === 1
            ? [{ id: slugger.slug('Intro'), label: 'Intro', level: 1 }]
            : [
                { id: slugger.slug('Intro'), label: 'Intro', level: 1 },
                { id: slugger.slug('Dup'), label: 'Dup', level: 2 },
              ];
          return {
            html: `<p>${pass}</p>`,
            rawHtml: `<p>${pass}</p>`,
            state: { inLink: pass > 1, inRawBlock: false },
            hasRawHtml: false,
            hadMathFallback: true,
            headings,
            codeBlocks: [],
            pendingKeys: [],
          };
        }
        return {
          html: `<p>${state.inLink ? 'in-link' : 'plain'}</p>`,
          rawHtml: `<p>${state.inLink ? 'in-link' : 'plain'}</p>`,
          state: { ...state },
          hasRawHtml: false,
          hadMathFallback: false,
          headings: [{ id: slugger.slug('Dup'), label: 'Dup', level: 2 }],
          codeBlocks: [],
          pendingKeys: [],
        };
      },
    });
    const b0 = `BLOCK0 ${'a'.repeat(2100)}\n\n`;
    const b1 = `BLOCK1 ${'b'.repeat(2100)}\n\n`;
    value.update(`${b0}${b1}tail`);
    drain(value);
    expect(value.blocks).to.have.lengthOf(2);
    expect(value.blocks[1]?.headings[0]?.id).to.equal('dup');

    value.invalidateMath();
    drain(value);
    expect(value.blocks[0]?.headings).to.have.lengthOf(2);
    expect(value.blocks[1]?.headings[0]?.id).to.equal('dup-1');
    expect(value.blocks[1]?.html).to.equal('<p>in-link</p>');
  });

  it('prunes invalidated EOF blocks on resume while preserving earlier invalidations and handles trailing spaces at EOF', () => {
    const b0 = `FIRST ${'a'.repeat(2100)}\n\n`;
    const b1 = `SECOND ${'b'.repeat(2100)}`;
    const make = (fallbackOnFirst: boolean) => new MarkdownProgressiveSession({
      parser: createMarkdownRenderContext(options()).instance,
      gfm: true,
      tabSize: 4,
      render: (source) => ({
        html: `<p>${source.slice(0, 6)}</p>`,
        rawHtml: `<p>${source.slice(0, 6)}</p>`,
        state: { inLink: false, inRawBlock: false },
        hasRawHtml: false,
        hadMathFallback: fallbackOnFirst || source.includes('SECOND'),
        headings: [],
        codeBlocks: [],
        pendingKeys: [],
      }),
    });

    // Only the EOF block is invalidated -> recomputeFrom >= eofIndex clears recomputeFrom.
    const eofOnly = make(false);
    eofOnly.update(`${b0}${b1}`);
    eofOnly.step(true, true);
    expect(eofOnly.blocks).to.have.lengthOf(2);
    eofOnly.invalidateMath();
    eofOnly.resume();
    expect(eofOnly.blocks).to.have.lengthOf(1);
    expect(eofOnly.pending).to.equal(false);

    // Both an earlier block and the EOF block are invalidated -> earlier invalidation survives resume.
    const both = make(true);
    both.update(`${b0}${b1}`);
    both.step(true, true);
    both.invalidateMath();
    both.resume();
    expect(both.blocks).to.have.lengthOf(1);
    expect(both.pending).to.equal(true);
    // Calling preview() while sluggerDirty is true re-syncs the slugger cleanly.
    expect(both.preview((src) => src)?.html).to.contain('SECOND');

    // Only whitespace remaining after the last committed block at EOF exercises eof && groupStart < source.length.
    const spaced = session();
    spaced.update('# End\n\n');
    drain(spaced);
    spaced.update('# End\n\n   \n   \n');
    spaced.step(true, true);
    expect(spaced.isComplete).to.equal(true);
    expect(spaced.tail).to.equal(null);
  });

  it('skips lexer-omitted duplicate definitions and records a stall when token alignment diverges', () => {
    const baseParser = createMarkdownRenderContext(options()).instance;

    // Duplicate def omitted by lexer.tokens but present in tokens.links is skipped via tokenizer.def.
    const DuplicateSkippingLexer = class extends baseParser.Lexer {
      override blockTokens(...args: Parameters<InstanceType<typeof baseParser.Lexer>['blockTokens']>) {
        const result = super.blockTokens(...args);
        let skipped = false;
        const filtered = (this.tokens as unknown[]).filter((tok) => {
          const item = tok as { type?: string; raw?: string };
          if (!skipped && item.type === 'def' && item.raw?.includes('/dup')) {
            skipped = true;
            return false;
          }
          return true;
        });
        this.tokens.length = 0;
        this.tokens.push(...(filtered as typeof this.tokens));
        return result;
      }
    };
    const dupSession = new MarkdownProgressiveSession({
      parser: { ...baseParser, Lexer: DuplicateSkippingLexer },
      gfm: true,
      tabSize: 4,
      render: (source) => ({
        html: `<p>${source.length}</p>`,
        rawHtml: `<p>${source.length}</p>`,
        state: { inLink: false, inRawBlock: false },
        hasRawHtml: false,
        hadMathFallback: false,
        headings: [],
        codeBlocks: [],
        pendingKeys: [],
      }),
    });
    dupSession.update('[ref]: /orig\n[ref]: /dup\n\nAfter\n\nNext');
    drain(dupSession);
    expect(dupSession.stats.stalls).to.equal(0);
    expect(dupSession.blocks.length).to.be.greaterThan(0);

    // Unaligned token raw without a matching duplicate definition increments stalls and exits safely.
    const MisalignedLexer = class extends baseParser.Lexer {
      override blockTokens(...args: Parameters<InstanceType<typeof baseParser.Lexer>['blockTokens']>) {
        const result = super.blockTokens(...args);
        if (this.tokens.length > 0) {
          this.tokens[0] = { ...this.tokens[0]!, raw: 'UNMATCHED_RAW' };
        }
        return result;
      }
    };
    const stallSession = new MarkdownProgressiveSession({
      parser: { ...baseParser, Lexer: MisalignedLexer },
      gfm: true,
      tabSize: 4,
      render: () => ({
        html: '<p>x</p>',
        rawHtml: '<p>x</p>',
        state: { inLink: false, inRawBlock: false },
        hasRawHtml: false,
        hadMathFallback: false,
        headings: [],
        codeBlocks: [],
        pendingKeys: [],
      }),
    });
    stallSession.update('Hello\n\nWorld\n\n');
    stallSession.step();
    expect(stallSession.stats.stalls).to.equal(1);
    expect(stallSession.blocks).to.have.lengthOf(0);
  });

  it('freezes at the 2000-block progressive cap and absorbs preview render failures', () => {
    const failingPreview = new MarkdownProgressiveSession({
      parser: createMarkdownRenderContext(options()).instance,
      gfm: true,
      tabSize: 4,
      render: (source, _raw, _links, _state, _slugger, _prefix, preview) => {
        if (preview) throw new Error('preview failed');
        return {
          html: `<p>${source.length}</p>`,
          rawHtml: `<p>${source.length}</p>`,
          state: { inLink: false, inRawBlock: false },
          hasRawHtml: false,
          hadMathFallback: false,
          headings: [],
          codeBlocks: [],
          pendingKeys: [],
        };
      },
    });
    failingPreview.update('# Settled\n\nPending tail');
    drain(failingPreview);
    expect(failingPreview.preview((src) => src)).to.equal(undefined);

    const capped = new MarkdownProgressiveSession({
      parser: createMarkdownRenderContext(options()).instance,
      gfm: true,
      tabSize: 4,
      render: () => ({
        html: '<p>b</p>',
        rawHtml: '<p>b</p>',
        state: { inLink: false, inRawBlock: false },
        hasRawHtml: false,
        hadMathFallback: false,
        headings: [],
        codeBlocks: [],
        pendingKeys: [],
      }),
    });
    const block = `${'x'.repeat(2100)}\n\n`;
    capped.update(block.repeat(2002));
    capped.step(false, true);
    expect(capped.blocks).to.have.lengthOf(2000);
    expect(capped.failed).to.equal(true);
  });
});
