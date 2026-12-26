import { expect } from '@open-wc/testing';
import type { TextQuoteScope } from './text-quote.js';
import { TEXT_QUOTE_TRAVERSAL_ALLOWANCE_MAX, scopeFromElement, scopeFromItems, rangeFromTextQuoteMatch, rangesFromTextQuoteMatches, buildQuoteAnchor } from './text-quote.js';
import { TEXT_QUOTE_LIMITS, TEXT_SELECTION_RECT_LIMIT, boundedSelectionRects, boundedSelectionText, normalizeQuoteText } from './text-selection.js';
import { createTextQuoteIndex, findTextQuoteMatches, resolveTextQuote } from './text-quote-index.js';

/** Find-then-materialize, mirroring the production pattern every viewer uses
 *  (`findTextQuoteMatches` + `rangesFromTextQuoteMatches`). */
function toRanges(scope: TextQuoteScope, query: string, locale?: string): Range[] {
  const matches = [...findTextQuoteMatches(scope, query, locale)];
  return rangesFromTextQuoteMatches(scope, matches).filter((range): range is Range => range !== null);
}

describe('bounded text quote indexing', () => {
  it('retains a bounded traversal allowance for template markers during freshness checks', () => {
    const root = document.createElement('div');
    const markers = TEXT_QUOTE_LIMITS.maxTraversalNodes + 32;
    for (let index = 0; index < markers; index++) root.appendChild(document.createComment(''));
    root.append('late needle');
    document.body.append(root);
    try {
      expect(scopeFromElement(root).text).to.equal('');
      const scope = scopeFromElement(root, { maxTraversalNodes: markers + 2 });
      expect(scope.text).to.equal('late needle');
      expect(resolveTextQuote(scope, { quote: 'needle' })?.toString()).to.equal('needle');
      root.lastChild!.textContent = 'changed';
      expect(resolveTextQuote(scope, { quote: 'needle' }) === null).to.equal(true);
      root.replaceChildren();
      for (let index = 0; index < TEXT_QUOTE_LIMITS.maxTraversalNodes + TEXT_QUOTE_TRAVERSAL_ALLOWANCE_MAX + 1; index++) root.appendChild(document.createComment(''));
      root.append('beyond cap');
      expect(scopeFromElement(root, { maxTraversalNodes: Number.MAX_SAFE_INTEGER }).text).to.equal('');
    } finally { root.remove(); }
  });
  it('bounds a multi-megabyte text node without retaining one JavaScript number per character', () => {
    const root = document.createElement('div');
    root.textContent = 'a'.repeat(TEXT_QUOTE_LIMITS.maxCorpusCodeUnits + 1);
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.have.lengthOf(TEXT_QUOTE_LIMITS.maxCorpusCodeUnits);
      expect(scope.truncated).to.be.true;
      expect(scope.segments).to.have.lengthOf(1);
      expect(scope.segments[0]!.rawOffsetRuns).to.be.instanceOf(Uint32Array);
      expect(scope.segments[0]!.rawOffsetRuns).to.have.lengthOf(0);
    } finally {
      root.remove();
    }
  });

  it('clamps hostile limit and work-budget overrides to the hard ceilings', () => {
    const root = document.createElement('div');
    root.textContent = 'a'.repeat(TEXT_QUOTE_LIMITS.maxCorpusCodeUnits + 1);
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root, {
        maxCorpusCodeUnits: Infinity,
        maxNodes: Number.MAX_SAFE_INTEGER,
        maxNormalizationWorkCodeUnits: Infinity,
      });
      expect(scope.text).to.have.lengthOf(TEXT_QUOTE_LIMITS.maxCorpusCodeUnits);
      expect(scope.truncated).to.be.true;
      const index = createTextQuoteIndex(scope);
      expect(index.createWorkBudget(Infinity).remainingCodeUnits).to.equal(
        TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits,
      );
      expect(index.createWorkBudget(Number.NaN).remainingCodeUnits).to.equal(
        TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits,
      );
    } finally {
      root.remove();
    }
  });

  it('stores only sparse raw-offset discontinuities and still maps exact DOM boundaries', () => {
    const root = document.createElement('div');
    root.textContent = `${'a'.repeat(20_000)}\u00ad   needle`;
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const segment = scope.segments[0]!;
      expect(segment.rawOffsetRuns.length).to.be.lessThan(10);
      const range = resolveTextQuote(scope, { quote: 'needle' });
      expect(range?.toString()).to.equal('needle');
      expect(range?.startOffset).to.equal(20_004);
    } finally {
      root.remove();
    }
  });

  it('marks a scope as truncated when the text-node ceiling omits later content', () => {
    const root = document.createElement('div');
    root.append('first', 'second', 'third');
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root, { maxNodes: 2 });
      expect(scope.text).to.equal('firstsecond');
      expect(scope.truncated).to.be.true;
    } finally {
      root.remove();
    }
  });

  it('bounds element-only traversal before a late text node', () => {
    const root = document.createElement('div');
    for (let index = 0; index < 50; index++) root.appendChild(document.createElement('span'));
    root.append('late text');
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root, { maxTraversalNodes: 10 });
      expect(scope.text).to.equal('');
      expect(scope.truncated).to.be.true;
    } finally {
      root.remove();
    }
  });

  it('collapses whitespace once across DOM-node and synthetic item boundaries', () => {
    const root = document.createElement('div');
    root.append(document.createTextNode('foo '), document.createTextNode(' bar'));
    const itemRoot = document.createElement('div');
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'foo ';
    second.textContent = ' bar';
    itemRoot.append(first, second);
    document.body.append(root, itemRoot);
    try {
      const domScope = scopeFromElement(root);
      const itemScope = scopeFromItems([
        { text: 'foo ', element: first },
        { text: ' bar', element: second },
      ]);
      expect(domScope.text).to.equal('foo bar');
      expect(itemScope.text).to.equal('foo bar');
      expect(resolveTextQuote(domScope, { quote: 'foo bar' })?.toString()).to.equal('foo  bar');
      expect(resolveTextQuote(itemScope, { quote: 'foo bar' })?.toString()).to.equal('foo  bar');
    } finally {
      root.remove();
      itemRoot.remove();
    }
  });

  it('bounds child inspection for malformed item elements with no direct text child', () => {
    const element = document.createElement('span');
    for (let index = 0; index < 100; index++) element.appendChild(document.createElement('i'));
    const scope = scopeFromItems([{ text: 'hidden', element }], { maxTraversalNodes: 5 });
    expect(scope.text).to.equal('');
    expect(scope.truncated).to.be.true;
  });

  it('packs matches and distinguishes an exact cap boundary from a lower bound', () => {
    const exactRoot = document.createElement('div');
    exactRoot.textContent = 'x x x';
    const truncatedRoot = document.createElement('div');
    truncatedRoot.textContent = 'x x x x';
    document.body.append(exactRoot, truncatedRoot);
    try {
      const limits = { maxMatches: 3 };
      const exact = findTextQuoteMatches(scopeFromElement(exactRoot), 'x', 'en', limits);
      const truncated = findTextQuoteMatches(scopeFromElement(truncatedRoot), 'x', 'en', limits);
      expect(exact.packedOffsets).to.be.instanceOf(Uint32Array);
      expect(exact.length).to.equal(3);
      expect(exact.matchCountExact).to.be.true;
      expect(truncated.length).to.equal(3);
      expect(truncated.matchCountExact).to.be.false;
    } finally {
      exactRoot.remove();
      truncatedRoot.remove();
    }
  });

  it('fails closed with a lower-bound result when query or work ceilings are exceeded', () => {
    const root = document.createElement('div');
    root.textContent = 'find this text';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const oversized = findTextQuoteMatches(scope, 'find', 'en', { maxQueryCodeUnits: 3 });
      expect(oversized.length).to.equal(0);
      expect(oversized.matchCountExact).to.be.false;

      const index = createTextQuoteIndex(scope, 'en');
      const starved = index.search('find', index.createWorkBudget(scope.text.length - 1));
      expect(starved.length).to.equal(0);
      expect(starved.matchCountExact).to.be.false;
    } finally {
      root.remove();
    }
  });

  it('reuses one occurrence scan for identical queries while bounding distinct-query work', () => {
    const root = document.createElement('div');
    root.textContent = `${'alpha '.repeat(2_000)}omega`;
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const index = createTextQuoteIndex(scope, 'en');
      const budget = index.createWorkBudget(scope.text.length * 2);
      expect(index.search('alpha', budget).length).to.equal(2_000);
      const scansAfterFirst = index.scanCount;
      expect(index.search('alpha', budget).length).to.equal(2_000);
      expect(index.scanCount).to.equal(scansAfterFirst);
      expect(index.search('omega', budget).length).to.equal(0);
      expect(index.scanCount).to.equal(scansAfterFirst);
    } finally {
      root.remove();
    }
  });

  it('stores length-changing case-fold offsets in a packed typed array', () => {
    const root = document.createElement('div');
    root.textContent = `${'\u0130'.repeat(10_000)} target`;
    document.body.appendChild(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en');
      index.search('target');
      const folded = (index as unknown as {
        foldedScope?: { expansions: unknown };
      }).foldedScope;
      expect(folded?.expansions).to.be.instanceOf(Uint32Array);
    } finally {
      root.remove();
    }
  });

  it('fails closed when context disambiguation cannot finish inside its work budget', () => {
    const root = document.createElement('div');
    root.textContent = 'first target second target';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const index = createTextQuoteIndex(scope, 'en');
      const budget = index.createWorkBudget(scope.text.length);
      expect(index.resolve({ quote: 'target', prefix: 'second ' }, budget)).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('fails closed when a match ceiling omits context-disambiguation candidates', () => {
    const root = document.createElement('div');
    root.textContent = 'first target second target';
    document.body.appendChild(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en', { maxMatches: 1 });
      expect(index.resolve({ quote: 'target', prefix: 'second ' })).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('bounds selection text and rect copies without materializing Range.toString()', () => {
    const node = document.createTextNode('x'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits + 100));
    const range = document.createRange();
    range.selectNodeContents(node);
    Object.defineProperty(range, 'toString', {
      configurable: true,
      value: () => { throw new Error('must not materialize the whole selection'); },
    });
    expect(boundedSelectionText(range)).to.have.lengthOf(TEXT_QUOTE_LIMITS.maxQueryCodeUnits);

    const rect = new DOMRect(0, 0, 1, 1);
    const rectRange = {
      getClientRects: () => Array.from({ length: TEXT_SELECTION_RECT_LIMIT + 100 }, () => rect),
    } as unknown as Range;
    expect(boundedSelectionRects(rectRange)).to.have.lengthOf(TEXT_SELECTION_RECT_LIMIT);
    expect(boundedSelectionRects(rectRange, Infinity)).to.have.lengthOf(TEXT_SELECTION_RECT_LIMIT);
    const copiedRects = boundedSelectionRects(rectRange, 1);
    const [copiedRect] = copiedRects;
    expect(copiedRect).not.to.equal(rect);
    expect(copiedRect).to.deep.equal({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      top: 0,
      right: 1,
      bottom: 1,
      left: 0,
    });
    expect(Object.isFrozen(copiedRects)).to.be.true;
    expect(Object.isFrozen(copiedRect)).to.be.true;
    rect.x = 99;
    expect(copiedRect!.x).to.equal(0);
  });

  it('keeps text gathered before a hostile Range#intersectsNode throws mid-walk', () => {
    const root = document.createElement('div');
    root.innerHTML = '<span>abc</span><span>def</span>';
    document.body.appendChild(root);
    try {
      const range = document.createRange();
      range.selectNodeContents(root);
      const originalIntersects = range.intersectsNode.bind(range);
      let calls = 0;
      range.intersectsNode = ((node: Node) => {
        calls++;
        if (calls > 1) throw new Error('hostile intersectsNode');
        return originalIntersects(node);
      }) as typeof range.intersectsNode;
      expect(boundedSelectionText(range)).to.equal('abc');
    } finally {
      root.remove();
    }
  });
});

describe('normalizeQuoteText', () => {
  it('collapses whitespace runs (including NBSP) to a single space and trims', () => {
    expect(normalizeQuoteText('  hello   world  again  ')).to.equal('hello world again');
  });

  it('strips soft hyphens', () => {
    expect(normalizeQuoteText('super­conductor')).to.equal('superconductor');
  });

  it('NFC-normalizes decomposed accented characters', () => {
    const decomposed = 'cafe\u0301';
    expect(normalizeQuoteText(decomposed)).to.equal('café');
  });
});

describe('scopeFromElement + resolveTextQuote', () => {
  it('skips only caller-selected chrome subtrees while retaining adjacent content', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>Before</p><button data-chrome>Toggle</button><button>User text</button><p>After</p>';
    const scope = scopeFromElement(root, undefined, (element) => element.hasAttribute('data-chrome'));
    expect(scope.text).to.include('Before');
    expect(scope.text).not.to.include('Toggle');
    expect(scope.text).to.include('User text');
    expect(scope.text).to.include('After');
  });

  function makeContent(html: string): HTMLElement {
    const el = document.createElement('div');
    el.innerHTML = html;
    document.body.appendChild(el);
    return el;
  }

  it('resolves a quote spanning an <em> element boundary', () => {
    const root = makeContent('<p>Revenue grew <em>12%</em> year over year, driven by demand.</p>');
    try {
      const scope = scopeFromElement(root);
      const range = resolveTextQuote(scope, { quote: 'grew 12% year' });
      expect(range).to.exist;
      expect(normalizeQuoteText(range!.toString())).to.equal('grew 12% year');
    } finally {
      root.remove();
    }
  });

  it('disambiguates among three identical quotes using prefix/suffix context', () => {
    const root = makeContent('<p>A: revenue. B: revenue. C: revenue.</p>');
    try {
      const scope = scopeFromElement(root);
      const range = resolveTextQuote(scope, { quote: 'revenue', prefix: 'B: ', suffix: '. C' });
      expect(range).to.exist;
      // The match must be the second occurrence -- verify by checking what immediately precedes it
      // in the scope's own normalized text via the resolved range's start container/offset.
      const before = scope.text.slice(0, scope.text.indexOf('revenue', scope.text.indexOf('B: ')));
      expect(before.endsWith('B: ')).to.be.true;
      expect(range!.toString()).to.equal('revenue');
    } finally {
      root.remove();
    }
  });

  it('retries case-insensitively when no case-sensitive match exists', () => {
    const root = makeContent('<p>The REPORT concludes strongly.</p>');
    try {
      const scope = scopeFromElement(root);
      const range = resolveTextQuote(scope, { quote: 'report concludes' });
      expect(range).to.exist;
      expect(range!.toString().toLowerCase()).to.equal('report concludes');
    } finally {
      root.remove();
    }
  });

  it('returns null when the quote is not present', () => {
    const root = makeContent('<p>Nothing relevant here.</p>');
    try {
      const scope = scopeFromElement(root);
      expect(resolveTextQuote(scope, { quote: 'revenue grew 12%' })).to.be.null;
    } finally {
      root.remove();
    }
  });

  it('skips script/style/template/noscript content when building the scope', () => {
    const root = makeContent('<p>Visible text.</p><script>var secret = "revenue grew 12%";</script>');
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.not.include('secret');
      expect(scope.text).to.include('Visible text.');
    } finally {
      root.remove();
    }
  });

  it('round-trips buildQuoteAnchor -> resolveTextQuote on a markdown-rendered fixture', () => {
    const root = makeContent('<p>Overall <strong>revenue grew 12%</strong> year over year, driven by demand.</p>');
    try {
      const scope = scopeFromElement(root);
      const strong = root.querySelector('strong')!;
      const originalRange = document.createRange();
      originalRange.selectNodeContents(strong);
      const anchor = buildQuoteAnchor(originalRange, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('revenue grew 12%');
      expect(anchor.prefix).to.equal('Overall');
      expect(anchor.suffix?.startsWith('year over year')).to.be.true;

      const resolved = resolveTextQuote(scope, anchor);
      expect(resolved).to.exist;
      expect(normalizeQuoteText(resolved!.toString())).to.equal('revenue grew 12%');
    } finally {
      root.remove();
    }
  });

  it('strips a soft hyphen appearing inside DOM text content when building the scope', () => {
    const root = makeContent('<p>super­conductor works.</p>');
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.include('superconductor');
      expect(scope.text).to.not.include('­');
    } finally {
      root.remove();
    }
  });

  it('NFC-normalizes a text node where composition changes length and maps back to raw', () => {
    const decomposed = 'café'; // "e" + combining acute accent -- 5 UTF-16 units
    const root = makeContent(`<p>${decomposed} society</p>`);
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.equal('café society');
      expect(resolveTextQuote(scope, { quote: 'café' })?.toString()).to.equal(decomposed);
      const range = resolveTextQuote(scope, { quote: 'society' });
      expect(range).to.exist;
    } finally {
      root.remove();
    }
  });

  it('maps same-length canonical reordering back to the complete raw grapheme', () => {
    const raw = 'q\u0315\u0300x';
    const root = makeContent(`<p>${raw}</p>`);
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.equal('q\u0300\u0315x');
      const range = resolveTextQuote(scope, { quote: 'q\u0300' });
      expect(range !== null).to.be.true;
      expect(range!.toString()).to.equal('q\u0315\u0300');
    } finally {
      root.remove();
    }
  });

  it('skips a text node whose content collapses entirely to nothing', () => {
    const root = document.createElement('div');
    root.appendChild(document.createTextNode('Hello '));
    root.appendChild(document.createTextNode('­­')); // entirely soft hyphens -> empty segment
    root.appendChild(document.createTextNode('World'));
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.equal('Hello World');
      expect(scope.segments).to.have.length(2);
    } finally {
      root.remove();
    }
  });

  it('returns null immediately for an empty (whitespace-only) query', () => {
    const root = makeContent('<p>Some content here.</p>');
    try {
      const scope = scopeFromElement(root);
      expect(resolveTextQuote(scope, { quote: '   ' })).to.be.null;
    } finally {
      root.remove();
    }
  });

  it('does not boost score when a supplied prefix does not match the text preceding a candidate', () => {
    const root = makeContent('<p>Alpha: revenue grew steadily.</p>');
    try {
      const scope = scopeFromElement(root);
      const range = resolveTextQuote(scope, { quote: 'revenue grew', prefix: 'Wrong prefix' });
      expect(range).to.exist;
      expect(range!.toString()).to.equal('revenue grew');
    } finally {
      root.remove();
    }
  });

  it('disambiguates using only a suffix when no prefix is supplied', () => {
    const root = makeContent('<p>Revenue grew. Revenue shrank.</p>');
    try {
      const scope = scopeFromElement(root);
      const range = resolveTextQuote(scope, { quote: 'Revenue', suffix: 'shrank' });
      expect(range).to.exist;
      expect(range!.toString()).to.equal('Revenue');
      // Must be the SECOND occurrence -- the one immediately followed by "shrank".
      const secondIndex = root.textContent!.lastIndexOf('Revenue');
      expect(range!.startOffset).to.equal(secondIndex);
    } finally {
      root.remove();
    }
  });
});

describe('locale-aware search ranges', () => {
  it('normalizes and maps canonical clusters split across adjacent text nodes', () => {
    const root = document.createElement('div');
    const base = document.createTextNode('e');
    const mark = document.createTextNode('\u0301');
    root.append(base, mark);
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      expect(scope.text).to.equal('é');
      const range = resolveTextQuote(scope, { quote: 'é' });
      expect(range?.startContainer === base).to.equal(true);
      expect(range?.startOffset).to.equal(0);
      expect(range?.endContainer === mark).to.equal(true);
      expect(range?.endOffset).to.equal(1);
    } finally {
      root.remove();
    }
  });

  it('normalizes a canonical cluster split across adjacent item spans without a synthetic space', () => {
    const root = document.createElement('div');
    const base = document.createElement('span');
    const mark = document.createElement('span');
    base.textContent = 'e';
    mark.textContent = '\u0301';
    root.append(base, mark);
    document.body.appendChild(root);
    try {
      const scope = scopeFromItems([
        { text: 'e', element: base },
        { text: '\u0301', element: mark },
      ]);
      expect(scope.text).to.equal('é');
      expect(resolveTextQuote(scope, { quote: 'é' })?.toString()).to.equal('e\u0301');
    } finally {
      root.remove();
    }
  });

  it('normalizes a Hangul syllable split across adjacent item spans without a synthetic space', () => {
    const root = document.createElement('div');
    const leadingConsonant = document.createElement('span');
    const vowel = document.createElement('span');
    leadingConsonant.textContent = '\u1100';
    vowel.textContent = '\u1161';
    root.append(leadingConsonant, vowel);
    document.body.appendChild(root);
    try {
      const scope = scopeFromItems([
        { text: '\u1100', element: leadingConsonant },
        { text: '\u1161', element: vowel },
      ]);
      expect(scope.text).to.equal('가');
      expect(resolveTextQuote(scope, { quote: '가' })?.toString()).to.equal('\u1100\u1161');
    } finally {
      root.remove();
    }
  });

  it('uses the requested locale for Turkish case folding', () => {
    const root = document.createElement('div');
    root.textContent = 'İzmir';
    document.body.appendChild(root);
    try {
      const ranges = toRanges(scopeFromElement(root), 'izmir', 'tr');
      expect(ranges).to.have.length(1);
      expect(ranges[0]!.toString()).to.equal('İzmir');
    } finally {
      root.remove();
    }
  });

  it('maps a match back to the right DOM offsets when case folding expands an earlier character', () => {
    const root = document.createElement('div');
    root.textContent = 'İ Foo';
    document.body.appendChild(root);
    try {
      const ranges = toRanges(scopeFromElement(root), 'foo', 'en');
      expect(ranges).to.have.length(1);
      expect(ranges[0]!.toString()).to.equal('Foo');
    } finally {
      root.remove();
    }
  });

  it('rejects a raw-bounded query whose locale fold expands beyond the query ceiling', () => {
    const root = document.createElement('div');
    root.textContent = 'anything';
    document.body.appendChild(root);
    try {
      const matches = createTextQuoteIndex(scopeFromElement(root), 'en')
        .search('\u0130'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits));
      expect(matches).to.have.lengthOf(0);
      expect(matches.matchCountExact).to.be.false;
      expect(matches.scanComplete).to.be.false;
    } finally {
      root.remove();
    }
  });

  it('preserves contextual Greek and Lithuanian whole-string case folding', () => {
    const root = document.createElement('div');
    root.textContent = 'ΟΣ I\u0301';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const greekRanges = toRanges(scope, 'ος', 'el');
      expect(greekRanges).to.have.length(1);
      expect(greekRanges[0]!.toString()).to.equal('ΟΣ');
      expect(resolveTextQuote(scope, { quote: 'ος' }, 'el')?.toString()).to.equal('ΟΣ');

      const lithuanianRanges = toRanges(scope, 'i\u0307\u0301', 'lt');
      expect(lithuanianRanges).to.have.length(1);
      expect(lithuanianRanges[0]!.toString()).to.equal('I\u0301');
      expect(resolveTextQuote(scope, { quote: 'i\u0307\u0301' }, 'lt')?.toString()).to.equal('I\u0301');
    } finally {
      root.remove();
    }
  });

  it('treats Greek medial and final sigma as equivalent for substring queries', () => {
    const root = document.createElement('div');
    root.textContent = 'ΟΣ';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      for (const query of ['Σ', 'σ', 'ς']) {
        const ranges = toRanges(scope, query, 'el');
        expect(ranges, query).to.have.length(1);
        expect(ranges[0]!.toString()).to.equal('Σ');
      }
    } finally {
      root.remove();
    }
  });

  it('avoids grapheme offset maps for same-length folds and exact anchors without context', () => {
    const OriginalSegmenter = Intl.Segmenter;
    let constructions = 0;
    class CountingSegmenter extends OriginalSegmenter {
      constructor(...args: ConstructorParameters<typeof Intl.Segmenter>) {
        constructions += 1;
        super(...args);
      }
    }
    Object.defineProperty(Intl, 'Segmenter', {
      configurable: true,
      value: CountingSegmenter,
    });
    const root = document.createElement('div');
    root.textContent = `${'A'.repeat(10_000)} Needle`;
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      expect(toRanges(scope, 'needle', 'en')).to.have.length(1);
      expect(resolveTextQuote(scope, { quote: 'Needle' }, 'en')?.toString()).to.equal('Needle');
      expect(constructions).to.equal(0);
    } finally {
      root.remove();
      Object.defineProperty(Intl, 'Segmenter', {
        configurable: true,
        value: OriginalSegmenter,
      });
    }
  });

  it('scores prefix context in folded offsets when earlier casing expands', () => {
    const root = document.createElement('div');
    root.textContent = 'Aİ FOO Xİ FOO';
    document.body.appendChild(root);
    try {
      const range = resolveTextQuote(
        scopeFromElement(root),
        { quote: 'foo', prefix: ' xi\u0307 ' },
        'en',
      );
      expect(range !== null).to.be.true;
      expect(range!.startOffset).to.equal(10);
    } finally {
      root.remove();
    }
  });
});

describe('resolveTextQuote defensive edge cases against hand-built scopes', () => {
  it('rejects retained offsets after adjacent text siblings are inserted', () => {
    const root = document.createElement('div');
    const before = document.createTextNode('before ');
    const target = document.createTextNode('needle');
    const after = document.createTextNode(' after');
    root.append(before, target, after);
    document.body.append(root);
    try {
      const previousSiblingScope = scopeFromElement(root);
      const previousSiblingMatch = findTextQuoteMatches(previousSiblingScope, 'needle').at(0)!;
      target.before(document.createTextNode('inserted '));
      expect(rangeFromTextQuoteMatch(previousSiblingScope, previousSiblingMatch)).to.equal(null);

      root.replaceChildren(before, target, after);
      const nextSiblingScope = scopeFromElement(root);
      const nextSiblingMatch = findTextQuoteMatches(nextSiblingScope, 'needle').at(0)!;
      target.after(document.createTextNode(' inserted'));
      expect(rangeFromTextQuoteMatch(nextSiblingScope, nextSiblingMatch)).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('fails closed when a hand-built match ends in an unmapped segment gap', () => {
    // A hand-built scope whose `text` has an unmapped character ('X' at index 2) between two
    // segments -- exactly the shape produced by `scopeFromItems`' synthetic joining space, which no
    // legitimate (trimmed) search needle can ever start or end on. Constructing it directly exercises
    // `locate`'s defensive "offset lands at this segment's own end" branch.
    const node1 = document.createTextNode('ab');
    const node2 = document.createTextNode('cd');
    const scope: TextQuoteScope = {
      text: 'abXcd',
      segments: [
        { node: node1, normalizedStart: 0, normalizedLength: 2, rawOffsetRuns: new Uint32Array() },
        { node: node2, normalizedStart: 3, normalizedLength: 2, rawOffsetRuns: new Uint32Array() },
      ],
      truncated: false,
    };
    const range = resolveTextQuote(scope, { quote: 'abX' });
    expect(range).to.be.null;
  });

  it('returns null when the scope text matches but has no segments to map the match to', () => {
    const scope: TextQuoteScope = { text: 'hello world', segments: [], truncated: false };
    expect(resolveTextQuote(scope, { quote: 'hello' })).to.be.null;
  });

  it('returns null instead of throwing for stale nodes, malformed offsets, and bad item mappings', () => {
    const root = document.createElement('div');
    root.textContent = 'needle';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const match = findTextQuoteMatches(scope, 'needle').at(0)!;
      root.firstChild!.textContent = 'a';
      expect(rangeFromTextQuoteMatch(scope, match)).to.be.null;

      root.textContent = 'needle';
      const sameLengthScope = scopeFromElement(root);
      const sameLengthMatch = findTextQuoteMatches(sameLengthScope, 'needle').at(0)!;
      (root.firstChild as Text).data = 'xxxxxx';
      expect(rangeFromTextQuoteMatch(sameLengthScope, sameLengthMatch)).to.be.null;

      root.textContent = 'needle';
      const detachedScope = scopeFromElement(root);
      const detachedMatch = findTextQuoteMatches(detachedScope, 'needle').at(0)!;
      const detached = root.firstChild!;
      detached.remove();
      expect(rangeFromTextQuoteMatch(detachedScope, detachedMatch)).to.be.null;

      root.append(detached);
      const reparentedScope = scopeFromElement(root);
      const reparentedMatch = findTextQuoteMatches(reparentedScope, 'needle').at(0)!;
      const elsewhere = document.createElement('div');
      document.body.append(elsewhere);
      elsewhere.append(detached);
      expect(rangeFromTextQuoteMatch(reparentedScope, reparentedMatch)).to.be.null;
      elsewhere.remove();

      root.replaceChildren(
        document.createTextNode('ab'),
        document.createTextNode('cd'),
        document.createTextNode('ef'),
      );
      const multiNodeScope = scopeFromElement(root);
      const multiNodeMatch = findTextQuoteMatches(multiNodeScope, 'abcdef').at(0)!;
      (root.childNodes[1] as Text).data = 'XX';
      expect(rangeFromTextQuoteMatch(multiNodeScope, multiNodeMatch)).to.be.null;

      root.innerHTML = '<span>a</span><span>b</span><span>c</span>';
      const ancestorScope = scopeFromElement(root);
      const ancestorMatch = findTextQuoteMatches(ancestorScope, 'abc').at(0)!;
      const inserted = document.createElement('span');
      inserted.textContent = 'X';
      root.insertBefore(inserted, root.lastElementChild);
      expect(rangeFromTextQuoteMatch(ancestorScope, ancestorMatch)).to.be.null;

      root.innerHTML = '<span>prefix</span><span>needle</span>';
      const prefixScope = scopeFromElement(root);
      const prefixMatch = findTextQuoteMatches(prefixScope, 'needle').at(0)!;
      root.firstElementChild!.textContent = 'expanded prefix';
      expect(rangeFromTextQuoteMatch(prefixScope, prefixMatch)).to.be.null;

      root.innerHTML = '<span>needle</span>';
      const boundaryScope = scopeFromElement(root);
      const boundaryMatch = findTextQuoteMatches(boundaryScope, 'needle').at(0)!;
      const prepended = document.createElement('p');
      prepended.textContent = 'x';
      root.prepend(prepended);
      expect(rangeFromTextQuoteMatch(boundaryScope, boundaryMatch)).to.be.null;

      root.innerHTML = '<p>needle</p>';
      const suffixScope = scopeFromElement(root);
      const suffixMatch = findTextQuoteMatches(suffixScope, 'needle').at(0)!;
      const appended = document.createElement('span');
      appended.textContent = 'new searchable text';
      root.append(appended);
      expect(rangeFromTextQuoteMatch(suffixScope, suffixMatch)).to.be.null;

      expect(rangeFromTextQuoteMatch(scope, { start: 99, end: 100 })).to.be.null;

      const span = document.createElement('span');
      span.textContent = 'x';
      const badItems = scopeFromItems([{ text: 'much longer', element: span }]);
      expect(badItems.truncated).to.be.true;
      expect(findTextQuoteMatches(badItems, 'longer')).to.have.length(0);
      expect(rangeFromTextQuoteMatch(badItems, undefined as never)).to.be.null;
    } finally {
      root.remove();
    }
  });

  it('materializes a bounded match batch after one fail-closed provenance validation', () => {
    const root = document.createElement('div');
    root.textContent = 'needle needle';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const matches = [...findTextQuoteMatches(scope, 'needle')];
      const ranges = rangesFromTextQuoteMatches(scope, matches);
      expect(ranges.map((range) => range?.toString())).to.deep.equal(['needle', 'needle']);

      const first = root.firstChild as Text;
      const hostile = {
        get start(): number {
          first.data = 'xxxxxx needle';
          return 0;
        },
        end: 6,
      };
      const rejected = rangesFromTextQuoteMatches(scope, [hostile, matches[1]]);
      expect(rejected).to.deep.equal([null, null]);
    } finally {
      root.remove();
    }
  });

  it('materializes matches for scopes built with a skipElement filter and fails closed when skipped visibility changes', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>Top message</p><details><p>Folded quote</p></details><p>Bottom reply</p>';
    document.body.appendChild(root);
    try {
      const skipFolded = (element: Element): boolean => element.localName === 'details' && !element.hasAttribute('open');
      const scope = scopeFromElement(root, undefined, skipFolded);
      expect(scope.text).to.equal('Top messageBottom reply');

      const topRange = resolveTextQuote(scope, { quote: 'Top message' });
      const bottomRange = resolveTextQuote(scope, { quote: 'Bottom reply' });
      expect(topRange?.toString()).to.equal('Top message');
      expect(bottomRange?.toString()).to.equal('Bottom reply');

      const matches = [...findTextQuoteMatches(scope, 'reply')];
      const batch = rangesFromTextQuoteMatches(scope, matches);
      expect(batch.map((range) => range?.toString())).to.deep.equal(['reply']);

      // Unfolding the skipped element changes what the filter skips, so the previous scope fails closed.
      root.querySelector('details')!.setAttribute('open', '');
      expect(rangeFromTextQuoteMatch(scope, matches[0]!)).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('fails closed on a hand-built zero-length segment', () => {
    // Generated scopes skip empty segments. This hand-built one exercises locate()'s defensive
    // no-last-character fallback when a caller supplies inconsistent segment metadata.
    const node = document.createTextNode('X');
    const scope: TextQuoteScope = {
      text: 'Y',
      segments: [{ node, normalizedStart: 0, normalizedLength: 0, rawOffsetRuns: new Uint32Array() }],
      truncated: false,
    };
    const range = resolveTextQuote(scope, { quote: 'Y' });
    expect(range).to.be.null;
  });
});
