import { expect } from '@open-wc/testing';
import type { TextQuoteScope } from './text-quote.js';
import { scopeFromElement, scopeFromItems, rangesFromTextQuoteMatches, buildQuoteAnchor } from './text-quote.js';
import { TEXT_QUOTE_LIMITS } from './text-selection.js';
import { createTextQuoteIndex, emptyTextQuoteMatches, findTextQuoteMatches, resolveTextQuote } from './text-quote-index.js';

/** Find-then-materialize, mirroring the production pattern every viewer uses
 *  (`findTextQuoteMatches` + `rangesFromTextQuoteMatches`). */
function toRanges(scope: TextQuoteScope, query: string, locale?: string): Range[] {
  const matches = [...findTextQuoteMatches(scope, query, locale)];
  return rangesFromTextQuoteMatches(scope, matches).filter((range): range is Range => range !== null);
}

describe('buildQuoteAnchor deep boundaries', () => {
  it('resolves deeply nested element boundaries without recursive descent', () => {
    const root = document.createElement('div');
    let parent: Element = root;
    for (let depth = 0; depth < 5_000; depth++) {
      const child = document.createElement('span');
      parent.appendChild(child);
      parent = child;
    }
    const node = document.createTextNode('needle');
    parent.appendChild(node);
    document.body.appendChild(root);
    try {
      const scope: TextQuoteScope = {
        text: 'needle',
        segments: [{
          node,
          normalizedStart: 0,
          normalizedLength: 6,
          rawOffsetRuns: new Uint32Array(),
          rawClusterRuns: new Uint32Array(),
          rawLength: 6,
        }],
        truncated: false,
      };
      const range = document.createRange();
      range.selectNodeContents(root);
      expect(buildQuoteAnchor(range, scope)).to.deep.include({ kind: 'text-quote', quote: 'needle' });
    } finally {
      root.remove();
    }
  });

  it('fails closed without overflowing the stack beyond the traversal ceiling', () => {
    const root = document.createElement('div');
    const template = document.createElement('div');
    // Clone small chains so fixture construction does not walk every ancestor for every node.
    template.innerHTML = '<span>'.repeat(128) + '</span>'.repeat(128);
    let tail: Element = root;
    let depth = 0;
    while (depth <= TEXT_QUOTE_LIMITS.maxTraversalNodes) {
      const count = Math.min(128, TEXT_QUOTE_LIMITS.maxTraversalNodes + 1 - depth);
      const branch = template.firstElementChild!.cloneNode(true) as Element;
      let end = branch;
      for (let level = 1; level < count; level++) end = end.firstElementChild!;
      end.replaceChildren();
      tail.appendChild(branch);
      tail = end;
      depth += count;
    }
    tail.appendChild(document.createTextNode('needle'));
    const range = document.createRange();
    range.selectNodeContents(root);
    const scope: TextQuoteScope = { text: '', segments: [], truncated: true };
    let anchor: ReturnType<typeof buildQuoteAnchor>;
    expect(() => { anchor = buildQuoteAnchor(range, scope); }).to.not.throw();
    expect(anchor!).to.deep.equal({ kind: 'text-quote', quote: '' });
  });

  it('caps a selected quote before materializing it', () => {
    const root = document.createElement('div');
    root.textContent = 'q'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits + 1_000);
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const range = document.createRange();
      range.selectNodeContents(root);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.have.length(TEXT_QUOTE_LIMITS.maxQueryCodeUnits);
    } finally {
      root.remove();
    }
  });
});

describe('scopeFromItems + resolveTextQuote (simulated pdf text-layer items)', () => {
  it('keeps a large flat sibling scope mappable within the aggregate traversal ceiling', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    try {
      const items: Array<{ text: string; element: Element }> = [];
      const fragment = document.createDocumentFragment();
      for (let index = 0; index < 4_096; index++) {
        const span = document.createElement('span');
        span.textContent = `item${index}`;
        fragment.appendChild(span);
        items.push({ text: span.textContent, element: span });
      }
      container.appendChild(fragment);
      const scope = scopeFromItems(items);
      expect(scope.truncated).to.be.false;
      expect(resolveTextQuote(scope, { quote: 'item4095' })?.toString()).to.equal('item4095');
    } finally {
      container.remove();
    }
  });

  it('round-trips across multiple per-word span items', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    try {
      const words = ['Revenue', 'grew', '12%', 'year', 'over', 'year.'];
      const items = words.map((word) => {
        const span = document.createElement('span');
        span.textContent = word;
        container.appendChild(span);
        return { text: word, element: span };
      });
      const scope = scopeFromItems(items);
      expect(scope.text).to.equal('Revenue grew 12% year over year.');

      const range = resolveTextQuote(scope, { quote: 'grew 12% year' });
      expect(range).to.exist;
      // Each word lives in its own sibling <span> with no DOM text node between them, so a Range
      // spanning several items stringifies as their raw text content with no inter-word space --
      // unlike `scope.text`, which synthesizes that space for searching. Confirm the match covers
      // exactly the three words by comparing against that same un-spaced concatenation.
      expect(range!.toString()).to.equal('grew12%year');

      const anchor = buildQuoteAnchor(range!, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('grew 12% year');
      const resolvedAgain = resolveTextQuote(scope, anchor as { quote: string; prefix?: string; suffix?: string });
      expect(resolvedAgain).to.exist;
      expect(resolvedAgain!.toString()).to.equal('grew12%year');
    } finally {
      container.remove();
    }
  });

  it('keeps nested text nodes in one peer text run contiguous when joinBefore is false', () => {
    const container = document.createElement('span');
    const first = document.createElement('b');
    const second = document.createElement('i');
    first.textContent = 'hel';
    second.textContent = 'lo';
    container.append(first, second);
    document.body.appendChild(container);
    try {
      const scope = scopeFromItems([
        { text: 'hel', element: first, node: first.firstChild as Text },
        { text: 'lo', element: second, node: second.firstChild as Text, joinBefore: false },
      ]);
      expect(scope.text).to.equal('hello');
      expect(resolveTextQuote(scope, { quote: 'hello' })?.toString()).to.equal('hello');
    } finally {
      container.remove();
    }
  });

  it('skips items whose element has no text node', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    try {
      const empty = document.createElement('span');
      container.appendChild(empty);
      const scope = scopeFromItems([{ text: 'ignored', element: empty }]);
      expect(scope.text).to.equal('');
      expect(scope.segments).to.have.length(0);
      expect(scope.truncated).to.be.true;
    } finally {
      container.remove();
    }
  });

  it('fails closed at an item whose authoritative text differs from its DOM node', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    try {
      const makeSpan = (content: string) => {
        const span = document.createElement('span');
        span.textContent = content;
        container.appendChild(span);
        return span;
      };
      const items = [
        { text: 'Hello', element: makeSpan('Hello') },
        // The item's authoritative `text` collapses to empty even though its element has real content.
        { text: '­­', element: makeSpan('x') },
        { text: 'World', element: makeSpan('World') },
      ];
      const scope = scopeFromItems(items);
      expect(scope.text).to.equal('Hello');
      expect(scope.segments).to.have.length(1);
      expect(scope.truncated).to.be.true;
      expect(resolveTextQuote(scope, { quote: 'Hello World' })).to.be.null;
    } finally {
      container.remove();
    }
  });

  it('fails closed when an explicit item node belongs to a different element', () => {
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'first';
    second.textContent = 'second';
    const scope = scopeFromItems([
      { text: 'second', element: first, node: second.firstChild as Text },
    ]);
    expect(scope.text).to.equal('');
    expect(scope.truncated).to.equal(true);
  });

  it('distinguishes an exact corpus boundary from omitted later items', () => {
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'a';
    second.textContent = 'b';
    expect(scopeFromItems([{ text: 'a', element: first }], { maxCorpusCodeUnits: 1 }).truncated)
      .to.equal(false);
    const truncated = scopeFromItems([
      { text: 'a', element: first },
      { text: 'b', element: second },
    ], { maxCorpusCodeUnits: 1 });
    expect(truncated.text).to.equal('a');
    expect(truncated.truncated).to.equal(true);
  });
});

describe('buildQuoteAnchor boundary resolution edge cases', () => {
  function makeContent(html: string): HTMLElement {
    const el = document.createElement('div');
    el.innerHTML = html;
    document.body.appendChild(el);
    return el;
  }

  it('resolves start/end boundaries whose container element requires descending into nested elements', () => {
    const root = makeContent('<p>Intro <span><em>bold</em> tail</span></p>');
    try {
      const scope = scopeFromElement(root);
      // `p`'s children are [textNode "Intro ", <span>]; starting at offset 1 makes the boundary
      // container the <span> element itself, forcing `firstTextNodeDeep`/`lastTextNodeDeep` to
      // descend through <em> to find the actual start/end text nodes.
      const p = root.querySelector('p')!;
      const range = document.createRange();
      range.setStart(p, 1);
      range.setEnd(p, 2);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('bold tail');
    } finally {
      root.remove();
    }
  });

  it('maps a start boundary positioned past a trailing soft hyphen to the segment end', () => {
    const root = makeContent('<p>super­<em>conductor</em></p>');
    try {
      const scope = scopeFromElement(root);
      const p = root.querySelector('p')!;
      const leadTextNode = p.firstChild as Text;
      const range = document.createRange();
      range.setStart(leadTextNode, leadTextNode.data.length); // past the trailing soft hyphen
      range.setEnd(p, p.childNodes.length);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('conductor');
    } finally {
      root.remove();
    }
  });

  it('falls back to range.toString() when the range boundaries live outside the scoped content', () => {
    const outside = document.createElement('div');
    outside.textContent = 'Unrelated content here';
    document.body.appendChild(outside);
    const root = makeContent('<p>Some scoped text.</p>');
    try {
      const scope = scopeFromElement(root);
      const range = document.createRange();
      range.selectNodeContents(outside);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('Unrelated content here');
      expect(anchor.prefix).to.be.undefined;
      expect(anchor.suffix).to.be.undefined;
    } finally {
      root.remove();
      outside.remove();
    }
  });

  it('returns a null boundary when a container offset points past its last child', () => {
    const root = makeContent('<p>Some text</p><div id="empty"></div>');
    try {
      const scope = scopeFromElement(root);
      const emptyDiv = root.querySelector('#empty')!;
      const range = document.createRange();
      range.setStart(emptyDiv, 0);
      range.setEnd(emptyDiv, 0);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('');
      expect(anchor.prefix).to.be.undefined;
      expect(anchor.suffix).to.be.undefined;
    } finally {
      root.remove();
    }
  });

  it('returns a null boundary when an offset child has no text descendants at all', () => {
    const root = makeContent('<p>Lead in <span></span></p>');
    try {
      const scope = scopeFromElement(root);
      const p = root.querySelector('p')!;
      const range = document.createRange();
      range.setStart(p, 1);
      range.setEnd(p, 2);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('');
    } finally {
      root.remove();
    }
  });

  it('falls back to range.toString() for a collapsed (zero-length) range inside the scope', () => {
    const root = makeContent('<p>Some scoped text here.</p>');
    try {
      const scope = scopeFromElement(root);
      const textNode = root.querySelector('p')!.firstChild as Text;
      const range = document.createRange();
      range.setStart(textNode, 5);
      range.setEnd(textNode, 5);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('');
    } finally {
      root.remove();
    }
  });
});

describe('segmenter and case-fold defensive fallbacks', () => {
  it('falls back to the default-locale segmenter when Intl.Segmenter throws a RangeError for the requested locale', () => {
    const OriginalSegmenter = Intl.Segmenter;
    class ThrowingSegmenter extends OriginalSegmenter {
      constructor(...args: ConstructorParameters<typeof OriginalSegmenter>) {
        if (args[0] === 'xx') throw new RangeError('synthetic: locale unsupported by this fake segmenter');
        super(...args);
      }
    }
    Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: ThrowingSegmenter });
    const root = document.createElement('div');
    root.textContent = 'İ Foo';
    document.body.appendChild(root);
    try {
      const ranges = toRanges(scopeFromElement(root), 'foo', 'xx');
      expect(ranges).to.have.length(1);
      expect(ranges[0]!.toString()).to.equal('Foo');
    } finally {
      root.remove();
      Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: OriginalSegmenter });
    }
  });

  it('propagates a non-RangeError thrown while constructing a segmenter', () => {
    const OriginalSegmenter = Intl.Segmenter;
    class ThrowingSegmenter extends OriginalSegmenter {
      constructor(...args: ConstructorParameters<typeof OriginalSegmenter>) {
        if (args[0] === 'yy') throw new TypeError('synthetic: unexpected segmenter failure');
        super(...args);
      }
    }
    Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: ThrowingSegmenter });
    const root = document.createElement('div');
    root.textContent = 'İ Foo';
    document.body.appendChild(root);
    try {
      expect(() => findTextQuoteMatches(scopeFromElement(root), 'foo', 'yy')).to.throw(TypeError);
    } finally {
      root.remove();
      Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: OriginalSegmenter });
    }
  });

  it('resolves expanding, decomposed and split Hangul text by grapheme', () => {
    const root = document.createElement('div');
    root.textContent = 'İ Foo';
    const hangulRoot = document.createElement('div');
    const leadingConsonant = document.createElement('span');
    const vowel = document.createElement('span');
    leadingConsonant.textContent = '\u1100';
    vowel.textContent = '\u1161';
    hangulRoot.append(leadingConsonant, vowel);
    document.body.appendChild(root);
    document.body.appendChild(hangulRoot);
    try {
      const ranges = toRanges(scopeFromElement(root), 'foo', 'en');
      expect(ranges).to.have.length(1);
      expect(ranges[0]!.toString()).to.equal('Foo');
      const decomposedRoot = document.createElement('div');
      decomposedRoot.textContent = 'e\u0301b';
      const decomposedScope = scopeFromElement(decomposedRoot);
      expect(decomposedScope.text).to.equal('éb');
      expect(resolveTextQuote(decomposedScope, { quote: 'éb' })?.toString()).to.equal('e\u0301b');
      const hangulScope = scopeFromItems([
        { text: '\u1100', element: leadingConsonant },
        { text: '\u1161', element: vowel },
      ]);
      expect(hangulScope.text).to.equal('가');
      expect(resolveTextQuote(hangulScope, { quote: '가' })?.toString()).to.equal('\u1100\u1161');
    } finally {
      root.remove();
      hangulRoot.remove();
    }
  });

  it('uses whole-string contextual folding when per-segment folding would not reproduce it', () => {
    // Every real length-changing contextual case-fold rule (e.g. Lithuanian's dot-above
    // insertion) triggers on a combining mark that Unicode's own grapheme-cluster rules always
    // keep attached to its base character -- so isolated per-grapheme folding already agrees
    // with whole-string folding in practice (see the locale tests above). To exercise the
    // `isolatedTotal !== text.length` fallback in `foldText` -- and the raw<->folded offset
    // converters it feeds -- simulate a synthetic locale ('zz') whose lowering of 'A' depends on
    // the FOLLOWING character, something no real Intl implementation does across separate
    // base-character graphemes, but which the code must still handle correctly.
    const original = String.prototype.toLocaleLowerCase;
    String.prototype.toLocaleLowerCase = function (
      this: string,
      ...args: Parameters<typeof original>
    ): string {
      if (args[0] !== 'zz') return original.apply(this, args);
      const s = this.toString();
      let out = '';
      for (let i = 0; i < s.length; i++) {
        out += s[i] === 'A' && s[i + 1] === 'B' ? 'aX' : s[i]!.toLowerCase();
      }
      return out;
    };
    const root = document.createElement('div');
    root.textContent = 'ABC';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      // No prefix (exercises the "no supplied prefix" ternary arm alongside the fallback fold).
      const a = resolveTextQuote(scope, { quote: 'A', suffix: 'BC' }, 'zz');
      // Offset lands inside the single recorded expansion.
      const b = resolveTextQuote(scope, { quote: 'B', prefix: 'A' }, 'zz');
      // Offset lands past the single recorded expansion (adjustment accumulation).
      const c = resolveTextQuote(scope, { quote: 'C', prefix: 'AB' }, 'zz');
      expect(a?.toString()).to.equal('A');
      expect(b?.toString()).to.equal('B');
      expect(c?.toString()).to.equal('C');
    } finally {
      root.remove();
      String.prototype.toLocaleLowerCase = original;
    }
  });
});

describe('TextQuoteIndex.rebindScope', () => {
  it('rejects a scope whose text or truncation state differs and leaves the current scope in place', () => {
    const root = document.createElement('div');
    root.textContent = 'alpha beta';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const index = createTextQuoteIndex(scope, 'en');

      const differentText: TextQuoteScope = { text: 'alpha gamma', segments: [], truncated: false };
      expect(index.rebindScope(differentText)).to.equal(false);
      expect(index.scope).to.equal(scope);

      const differentTruncated: TextQuoteScope = { text: scope.text, segments: [], truncated: true };
      expect(index.rebindScope(differentTruncated)).to.equal(false);
      expect(index.scope).to.equal(scope);
    } finally {
      root.remove();
    }
  });

  it('rebinds to a structurally repainted but textually identical scope and keeps the occurrence cache', () => {
    const root = document.createElement('div');
    root.textContent = 'alpha beta alpha';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const index = createTextQuoteIndex(scope, 'en');
      expect(index.search('alpha').length).to.equal(2);
      const scansAfterFirst = index.scanCount;

      const repainted = scopeFromElement(root);
      expect(index.rebindScope(repainted)).to.equal(true);
      expect(index.scope).to.equal(repainted);
      expect(index.search('alpha').length).to.equal(2);
      expect(index.scanCount).to.equal(scansAfterFirst);
    } finally {
      root.remove();
    }
  });
});

describe('TextQuoteIndex occurrence cache limits', () => {
  it('never caches when maxCacheEntries is 0, forcing a rescan on every repeated query', () => {
    const root = document.createElement('div');
    root.textContent = 'needle needle';
    document.body.appendChild(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en', { maxCacheEntries: 0 });
      index.search('needle');
      const scansAfterFirst = index.scanCount;
      index.search('needle');
      expect(index.scanCount).to.equal(scansAfterFirst + 1);
    } finally {
      root.remove();
    }
  });

  it('evicts the oldest cached occurrence list once maxCacheEntries is exceeded', () => {
    const root = document.createElement('div');
    root.textContent = 'alpha beta gamma';
    document.body.appendChild(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en', { maxCacheEntries: 2 });
      index.search('alpha');
      index.search('beta');
      const scansAfterTwo = index.scanCount;

      index.search('gamma'); // inserts a 3rd entry, evicting the oldest ('alpha')
      expect(index.scanCount).to.equal(scansAfterTwo + 1);

      index.search('beta'); // still cached
      expect(index.scanCount).to.equal(scansAfterTwo + 1);

      index.search('alpha'); // evicted earlier -- must rescan
      expect(index.scanCount).to.equal(scansAfterTwo + 2);
    } finally {
      root.remove();
    }
  });
});

describe('TextQuoteMatches edge cases', () => {
  it('emptyTextQuoteMatches returns an exact, empty, allocation-light result', () => {
    const matches = emptyTextQuoteMatches();
    expect(matches.length).to.equal(0);
    expect(matches.matchCountExact).to.be.true;
    expect(matches.scanComplete).to.be.true;
    expect([...matches]).to.deep.equal([]);
    expect(matches.at(0)).to.be.undefined;
  });

  it('at() returns undefined for a non-integer, negative, or out-of-bounds index', () => {
    const root = document.createElement('div');
    root.textContent = 'x x x';
    document.body.appendChild(root);
    try {
      const matches = findTextQuoteMatches(scopeFromElement(root), 'x', 'en');
      expect(matches.length).to.equal(3);
      expect(matches.at(1.5)).to.be.undefined;
      expect(matches.at(-1)).to.be.undefined;
      expect(matches.at(3)).to.be.undefined;
      expect(matches.at(0)).to.not.be.undefined;
    } finally {
      root.remove();
    }
  });

  it('returns an exact empty result for an empty or whitespace-only search() query', () => {
    const root = document.createElement('div');
    root.textContent = 'alpha beta';
    document.body.appendChild(root);
    try {
      const empty = findTextQuoteMatches(scopeFromElement(root), '   ', 'en');
      expect(empty.length).to.equal(0);
      expect(empty.matchCountExact).to.be.true;
      expect(empty.scanComplete).to.be.true;
    } finally {
      root.remove();
    }
  });

  it('returns an exact empty result when the query is longer than the whole corpus', () => {
    const root = document.createElement('div');
    root.textContent = 'short';
    document.body.appendChild(root);
    try {
      const matches = findTextQuoteMatches(
        scopeFromElement(root),
        'this needle is definitely longer than the corpus',
        'en',
      );
      expect(matches.length).to.equal(0);
      expect(matches.matchCountExact).to.be.true;
      expect(matches.scanComplete).to.be.true;
    } finally {
      root.remove();
    }
  });
});

describe('resolvedLimits clamping', () => {
  it('clamps a negative maxQueryCodeUnits override to 0, rejecting even a single-character query', () => {
    const root = document.createElement('div');
    root.textContent = 'x x x x x';
    document.body.appendChild(root);
    try {
      const matches = findTextQuoteMatches(scopeFromElement(root), 'x', 'en', { maxQueryCodeUnits: -5 });
      expect(matches.length).to.equal(0);
      expect(matches.matchCountExact).to.be.false;
    } finally {
      root.remove();
    }
  });

  it('clamps a negative maxMatches override to 0, retaining no occurrences as a lower bound', () => {
    const root = document.createElement('div');
    root.textContent = 'x x x x x';
    document.body.appendChild(root);
    try {
      const matches = findTextQuoteMatches(scopeFromElement(root), 'x', 'en', { maxMatches: -5 });
      expect(matches.length).to.equal(0);
      expect(matches.matchCountExact).to.be.false;
    } finally {
      root.remove();
    }
  });
});

describe('TextQuoteIndex.resolve context ceilings', () => {
  it('returns null when the supplied prefix or suffix exceeds the query ceiling', () => {
    const root = document.createElement('div');
    root.textContent = 'find this text';
    document.body.appendChild(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en');
      const oversizedPrefix = 'p'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits + 1);
      expect(index.resolve({ quote: 'find', prefix: oversizedPrefix })).to.equal(null);
      const oversizedSuffix = 's'.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits + 1);
      expect(index.resolve({ quote: 'find', suffix: oversizedSuffix })).to.equal(null);
    } finally {
      root.remove();
    }
  });
});

describe('defensive edge cases for range-materialization helpers', () => {
  it('materializes no ranges once the scope structure has gone stale', () => {
    const root = document.createElement('div');
    root.textContent = 'needle';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      (root.firstChild as Text).data = 'changed';
      expect(toRanges(scope, 'needle', 'en')).to.deep.equal([]);
    } finally {
      root.remove();
    }
  });

  it('rangesFromTextQuoteMatches returns [] when the matches length accessor throws or is not a valid length', () => {
    const root = document.createElement('div');
    root.textContent = 'needle';
    document.body.appendChild(root);
    try {
      const scope = scopeFromElement(root);
      const throwingLength = {
        get length(): number {
          throw new Error('hostile length getter');
        },
      } as unknown as readonly ({ start: number; end: number } | null)[];
      expect(rangesFromTextQuoteMatches(scope, throwingLength)).to.deep.equal([]);

      const nanLength = { length: Number.NaN } as unknown as readonly ({ start: number; end: number } | null)[];
      expect(rangesFromTextQuoteMatches(scope, nanLength)).to.deep.equal([]);

      const negativeLength = { length: -1 } as unknown as readonly ({ start: number; end: number } | null)[];
      expect(rangesFromTextQuoteMatches(scope, negativeLength)).to.deep.equal([]);
    } finally {
      root.remove();
    }
  });
});

describe('grapheme-continuation joining across item boundaries', () => {
  // `scopeFromItems` inserts a synthetic space between two items unless the second item continues
  // the first item's final grapheme cluster. These fixtures drive that predicate directly: a joined
  // pair normalizes to `first + second`, a separated pair to `first + ' ' + second`, so the two
  // outcomes can never coincide and each row proves which arm ran. Every character is written as an
  // escape -- half of them are invisible, and a literal would be unreviewable.
  const scopeTextForPair = (first: string, second: string): string => {
    const root = document.createElement('div');
    const firstSpan = document.createElement('span');
    const secondSpan = document.createElement('span');
    firstSpan.textContent = first;
    secondSpan.textContent = second;
    root.append(firstSpan, secondSpan);
    document.body.appendChild(root);
    try {
      return scopeFromItems([
        { text: first, element: firstSpan },
        { text: second, element: secondSpan },
      ]).text;
    } finally {
      root.remove();
    }
  };

  const joined: [label: string, first: string, second: string][] = [
    ['a leading jamo followed by another leading jamo', '\u1100', '\u1100'],
    ['an extended leading jamo followed by a vowel jamo', '\ua960', '\u1161'],
    ['a leading jamo followed by a precomposed LV syllable', '\u1100', '\uac00'],
    ['a leading jamo followed by a precomposed LVT syllable', '\u1100', '\uac01'],
    ['a vowel jamo followed by an extended vowel jamo', '\u1161', '\ud7b0'],
    ['a vowel jamo followed by a trailing jamo', '\u1161', '\u11a8'],
    ['a precomposed LV syllable followed by a trailing jamo', '\uac00', '\u11a8'],
    ['a precomposed LVT syllable followed by a trailing jamo', '\uac01', '\u11a8'],
    ['a trailing jamo followed by an extended trailing jamo', '\u11a8', '\ud7cb'],
    ['a combining mark continuing the previous base character', 'e', '\u0301'],
    ['a variation selector continuing the previous character', 'a', '\ufe0f'],
    ['a zero-width joiner opening the second item', 'a', '\u200db'],
    ['a zero-width joiner closing the first item', 'a\u200d', 'b'],
  ];

  for (const [label, first, second] of joined) {
    it(`joins ${label} without a synthetic space`, () => {
      expect(scopeTextForPair(first, second)).to.equal(
        `${first}${second}`.normalize('NFC')
      );
    });
  }

  const separated: [label: string, first: string, second: string][] = [
    ['two unrelated letters', 'a', 'b'],
    ['a non-Hangul character before a leading jamo', 'a', '\u1100'],
    ['a trailing jamo before a vowel jamo', '\u11a8', '\u1161'],
    ['a vowel jamo before a leading jamo', '\u1161', '\u1100'],
    ['two private-use characters above the syllable block', '\ue000', '\ue001'],
  ];

  for (const [label, first, second] of separated) {
    it(`separates ${label} with a synthetic space`, () => {
      expect(scopeTextForPair(first, second)).to.equal(
        `${first} ${second}`.normalize('NFC')
      );
    });
  }

  it('skips a leading soft hyphen when deciding whether the second item continues a cluster', () => {
    expect(scopeTextForPair('e', '\u00ad\u0301')).to.equal('\u00e9');
  });

  it('treats a leading whitespace character as an existing separator', () => {
    expect(scopeTextForPair('a', ' b')).to.equal('a b');
  });

  it('reads a trailing surrogate pair as one code point when joining the next item', () => {
    expect(scopeTextForPair('\u{1f600}', '\u200d\u{1f680}')).to.equal(
      '\u{1f600}\u200d\u{1f680}'
    );
  });

  it('keeps matches usable around an item whose text normalizes away, but not around unreported text', () => {
    const root = document.createElement('div');
    root.innerHTML = '<span>one</span><span>\u00ad</span><span>two</span>';
    document.body.appendChild(root);
    try {
      const items = [...root.children].map((element) => ({ text: element.textContent!, element }));
      const scope = scopeFromItems(items);
      expect(toRanges(scope, 'one').map(String)).to.deep.equal(['one']);
      expect(resolveTextQuote(scope, { quote: 'one two' })?.toString()).to.equal('one\u00adtwo');
      expect(toRanges(scopeFromItems([items[0]!, items[2]!]), 'one')).to.have.length(0);
    } finally {
      root.remove();
    }
  });

  it('does not join across an item whose text normalizes away entirely', () => {
    const root = document.createElement('div');
    const before = document.createElement('span');
    const soft = document.createElement('span');
    const after = document.createElement('span');
    before.textContent = 'a';
    soft.textContent = '\u00ad';
    after.textContent = 'b';
    root.append(before, soft, after);
    document.body.appendChild(root);
    try {
      const scope = scopeFromItems([
        { text: 'a', element: before },
        { text: '\u00ad', element: soft },
        { text: 'b', element: after },
      ]);
      expect(scope.text).to.equal('a b');
    } finally {
      root.remove();
    }
  });
});
