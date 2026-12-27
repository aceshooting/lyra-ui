import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import {
  TEXT_QUOTE_CONTEXT_CHARS,
  textQuoteContextScore,
  type LyraAnchor,
  type LyraAnchorKind,
  type LyraHighlight,
  type LyraHighlightTone,
  type AnchorTargetCapabilities,
  type HighlightActivateDetail,
  type TextSelectDetail,
  type AnchorResultDetail,
} from './document-anchors.js';

// Compile-time exhaustiveness check: if a new `LyraAnchor` variant is ever added without updating
// this switch, TypeScript's `never` assignment fails the build -- this function's mere existence
// (and the fact the whole package still compiles) is what proves the exhaustiveness switch works.
function describeAnchorKind(anchor: LyraAnchor): LyraAnchorKind {
  switch (anchor.kind) {
    case 'page':
    case 'text-quote':
    case 'fragment':
    case 'line-range':
    case 'cell-range':
    case 'cfi':
    case 'time-range':
    case 'region':
    case 'node-path':
      return anchor.kind;
    default: {
      const exhaustive: never = anchor;
      throw new Error(`Unhandled anchor kind: ${JSON.stringify(exhaustive)}`);
    }
  }
}

describe('anchors.ts', () => {
  it('exposes TEXT_QUOTE_CONTEXT_CHARS as 32', () => {
    expect(TEXT_QUOTE_CONTEXT_CHARS).to.equal(32);
  });

  it('accepts one literal value per LyraAnchor kind and describeAnchorKind is exhaustive', () => {
    const samples: LyraAnchor[] = [
      { kind: 'page', page: 3 },
      { kind: 'text-quote', quote: 'revenue grew 12%', prefix: 'Overall ', suffix: ', driven', page: 12 },
      { kind: 'fragment', id: 'section-2' },
      { kind: 'line-range', start: 10, end: 20 },
      { kind: 'cell-range', sheet: 'Sheet1', range: 'A1:C3' },
      { kind: 'cfi', cfi: 'epubcfi(/6/4[chap01ref]!/4[body01]/10[para05]/2/1:1)' },
      { kind: 'time-range', start: 30, end: 45 },
      { kind: 'region', page: 1, rect: { x: 10, y: 20, width: 30, height: 5 } },
      { kind: 'node-path', path: ['items', 0, 'name'] },
    ];
    for (const anchor of samples) expect(describeAnchorKind(anchor)).to.equal(anchor.kind);
  });

  it('LyraHighlight requires id/anchor and accepts the optional label/note/tone fields', () => {
    const highlight: LyraHighlight = {
      id: 'cite-1',
      anchor: { kind: 'page', page: 1 },
      label: 'Citation 1',
      note: 'Internal reviewer note',
      tone: 'warning',
    };
    expect(highlight.id).to.equal('cite-1');
    const tones: LyraHighlightTone[] = ['accent', 'success', 'warning', 'danger', 'neutral'];
    expect(tones).to.include(highlight.tone);
  });

  it('AnchorTargetCapabilities/HighlightActivateDetail/TextSelectDetail/AnchorResultDetail shapes compile', () => {
    const capabilities: AnchorTargetCapabilities = { anchors: ['page', 'text-quote'], search: true, textSelect: true };
    const activate: HighlightActivateDetail = { highlightId: 'cite-1' };
    const select: TextSelectDetail = { text: 'hello', anchor: null, rects: [] };
    const result: AnchorResultDetail = { found: true };
    expect(capabilities.anchors).to.deep.equal(['page', 'text-quote']);
    expect(activate.highlightId).to.equal('cite-1');
    expect(select.anchor).to.be.null;
    expect(result.found).to.be.true;
  });
});

describe('textQuoteContextScore', () => {
  const referenceFold = (value: string): string => value.replace(/\s+/g, ' ').trim().toLowerCase();
  const referenceScore = (text: string, start: number, end: number, prefix = '', suffix = ''): number => {
    const before = referenceFold(prefix).slice(-TEXT_QUOTE_CONTEXT_CHARS).trim();
    const after = referenceFold(suffix).slice(0, TEXT_QUOTE_CONTEXT_CHARS).trim();
    return (before && referenceFold(text.slice(0, start)).endsWith(before) ? 1 : 0)
      + (after && referenceFold(text.slice(end)).startsWith(after) ? 1 : 0);
  };

  it('scores matching prefix and suffix sides with whitespace folding and case-insensitivity', () => {
    const text = '  Intro\t\n  QUARTERLY   revenue grew 12%\u00a0\u3000DRIVEN   by   enterprise  ';
    const start = text.indexOf('revenue');
    const end = start + 'revenue grew 12%'.length;
    expect(textQuoteContextScore(text, start, end, 'intro quarterly', 'driven by enterprise')).to.equal(2);
    expect(textQuoteContextScore(text, start, end, 'intro quarterly', 'other suffix')).to.equal(1);
    expect(textQuoteContextScore(text, start, end, 'other prefix', 'driven by enterprise')).to.equal(1);
    expect(textQuoteContextScore(text, start, end, 'other prefix', 'other suffix')).to.equal(0);
    expect(textQuoteContextScore(text, start, end, '   ', '\t\n')).to.equal(0);
  });

  it('preserves Unicode case folding, surrogate pairs, Greek final sigma, and slice clamping', () => {
    // Dotted capital I expands to two code units under toLowerCase().
    const dotted = 'XX\u0130B QUOTE \u0130YZZ';
    const qStart = dotted.indexOf('QUOTE');
    const qEnd = qStart + 'QUOTE'.length;
    expect(textQuoteContextScore(dotted, qStart, qEnd, '\u0130b', '\u0130y')).to.equal(2);

    // Greek final sigma depends on adjacent cased characters in the same word.
    const greek = 'ΧΑΟΣ QUOTE ΧΑΟΣΑ';
    const gStart = greek.indexOf('QUOTE');
    const gEnd = gStart + 'QUOTE'.length;
    expect(textQuoteContextScore(greek, gStart, gEnd, 'ς', 'χαος')).to.equal(1);
    expect(textQuoteContextScore(greek, gStart, gEnd, 'ς', 'χαοσα')).to.equal(2);

    // Astral cased surrogate pair (\uD801\uDC00 -> \uD801\uDC28).
    const astral = 'A\uD801\uDC00 QUOTE \uD801\uDC00B';
    const aStart = astral.indexOf('QUOTE');
    const aEnd = aStart + 'QUOTE'.length;
    expect(textQuoteContextScore(astral, aStart, aEnd, '\uD801\uDC28', '\uD801\uDC28b')).to.equal(2);

    // Negative, out-of-range, and NaN indices match String.prototype.slice semantics.
    expect(textQuoteContextScore('alpha beta gamma', -6, -5, 'alpha beta', 'gamma')).to.equal(2);
    expect(textQuoteContextScore('alpha', Number.NaN, Number.NaN, 'alpha', 'alpha')).to.equal(1);
    expect(textQuoteContextScore('alpha', 999, 999, 'alpha', 'alpha')).to.equal(1);
  });

  it('matches the full-string reference implementation across arbitrary inputs', async () => {
    const alphabet = fc.constantFrom(
      'a', 'A', 'b', 'B', ' ', '\t', '\n', '\u00a0', '\u3000',
      '\u0130', 'i', '\u0307', 'Σ', 'Α', 'ς', 'σ', '\uD801\uDC00', '\uD801\uDC28',
    );
    const sample = fc.string({ unit: alphabet, maxLength: 90 });
    await fc.assert(
      fc.property(
        sample,
        fc.integer({ min: -10, max: 100 }),
        fc.integer({ min: -10, max: 100 }),
        sample,
        sample,
        (text, start, end, prefix, suffix) => {
          expect(textQuoteContextScore(text, start, end, prefix, suffix)).to.equal(
            referenceScore(text, start, end, prefix, suffix),
          );
        },
      ),
      { numRuns: 300 },
    );
  });

  it('scores matches in large documents without scanning or slicing the full document', () => {
    const pad = 'lorem ipsum dolor sit amet '.repeat(40_000); // ~1.08 MB each side
    const leftContext = 'preceding   context   window   here';
    const quote = 'TARGET QUOTE';
    const rightContext = 'following   context   window   here';
    const text = `${pad}${leftContext} ${quote} ${rightContext}${pad}`;
    const start = pad.length + leftContext.length + 1;
    const end = start + quote.length;

    const began = performance.now();
    for (let iteration = 0; iteration < 500; iteration += 1) {
      expect(textQuoteContextScore(text, start, end, 'preceding context window here', 'following context window here')).to.equal(2);
      expect(textQuoteContextScore(text, start, end, 'wrong context', 'following context window here')).to.equal(1);
      expect(textQuoteContextScore(text, start, end, 'wrong context', 'wrong suffix')).to.equal(0);
    }
    const elapsedMs = performance.now() - began;
    expect(elapsedMs, `1,500 context scores on a ~2.2 MB string took ${elapsedMs.toFixed(1)}ms`).to.be.lessThan(1000);
  });
});
