import { expect } from '@open-wc/testing';
import type { TextQuoteScope } from './text-quote.js';
import { scopeFromElement, scopeFromItems, rangeFromTextQuoteMatch, rangesFromTextQuoteMatches, buildQuoteAnchor } from './text-quote.js';
import { boundedSelectionText, normalizeQuoteText } from './text-selection.js';
import { createTextQuoteIndex, findTextQuoteMatches, resolveTextQuote } from './text-quote-index.js';
import * as quoteHelpers from './text-quote.js';

/** Find-then-materialize, mirroring the production pattern every viewer uses
 *  (`findTextQuoteMatches` + `rangesFromTextQuoteMatches`). */
function toRanges(scope: TextQuoteScope, query: string, locale?: string): Range[] {
  const matches = [...findTextQuoteMatches(scope, query, locale)];
  return rangesFromTextQuoteMatches(scope, matches).filter((range): range is Range => range !== null);
}

describe('normalization and materialization failure boundaries', () => {
  it('fails closed at each independent corpus-construction ceiling', () => {
    const plain = document.createElement('div');
    plain.textContent = 'abc';
    const plainScope = scopeFromElement(plain, { maxCorpusCodeUnits: 1 });
    expect(plainScope.text).to.equal('a');
    expect(plainScope.truncated).to.equal(true);

    const special = document.createElement('div');
    special.textContent = 'a b';
    const specialScope = scopeFromElement(special, { maxCorpusCodeUnits: 1 });
    expect(specialScope.text).to.equal('a');
    expect(specialScope.truncated).to.equal(true);

    const unchangedThenComposed = document.createElement('div');
    unchangedThenComposed.textContent = 'ae\u0301';
    const unchangedScope = scopeFromElement(unchangedThenComposed, { maxCorpusCodeUnits: 0 });
    expect(unchangedScope.text).to.equal('');
    expect(unchangedScope.truncated).to.equal(true);

    const composed = document.createElement('div');
    composed.textContent = 'e\u0301';
    const composedScope = scopeFromElement(composed, { maxCorpusCodeUnits: 0 });
    expect(composedScope.text).to.equal('');
    expect(composedScope.truncated).to.equal(true);

    const longCluster = document.createElement('div');
    longCluster.textContent = `a${'\u0301'.repeat(4_096)}`;
    const longClusterScope = scopeFromElement(longCluster);
    expect(longClusterScope.text).to.have.lengthOf(4_096);
    expect(longClusterScope.truncated).to.equal(false);

    const emptyTruncated = document.createElement('div');
    emptyTruncated.textContent = '\u00adX';
    const emptyTruncatedScope = scopeFromElement(emptyTruncated, { maxNodeCodeUnits: 1 });
    expect(emptyTruncatedScope.text).to.equal('');
    expect(emptyTruncatedScope.truncated).to.equal(true);

    const exhausted = document.createElement('div');
    exhausted.append(document.createTextNode('a'), document.createTextNode('b'));
    const exhaustedScope = scopeFromElement(exhausted, { maxNormalizationWorkCodeUnits: 1 });
    expect(exhaustedScope.text).to.equal('a');
    expect(exhaustedScope.truncated).to.equal(true);

    const exactBoundary = document.createElement('div');
    exactBoundary.append(document.createTextNode('a'), document.createElement('span'));
    const exactBoundaryScope = scopeFromElement(exactBoundary, { maxCorpusCodeUnits: 1 });
    expect(exactBoundaryScope.text).to.equal('a');
    expect(exactBoundaryScope.truncated).to.equal(true);
  });

  it('bounds hostile and empty item collections before inspecting later values', () => {
    const empty = document.createElement('span');
    const zeroNodes = scopeFromItems([{ text: '', element: empty }], { maxNodes: 0 });
    expect(zeroNodes.text).to.equal('');
    expect(zeroNodes.truncated).to.equal(true);

    const skippedEmpty = scopeFromItems([{ text: '', element: empty }]);
    expect(skippedEmpty.text).to.equal('');
    expect(skippedEmpty.truncated).to.equal(false);

    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'a';
    second.textContent = 'b';
    const exhausted = scopeFromItems([
      { text: 'a', element: first },
      { text: 'b', element: second },
    ], { maxNormalizationWorkCodeUnits: 1 });
    expect(exhausted.text).to.equal('a');
    expect(exhausted.truncated).to.equal(true);

    const softHyphen = document.createElement('span');
    softHyphen.textContent = '\u00adX';
    const emptyTruncated = scopeFromItems([
      { text: '\u00adX', element: softHyphen },
    ], { maxNodeCodeUnits: 1 });
    expect(emptyTruncated.text).to.equal('');
    expect(emptyTruncated.truncated).to.equal(true);

    const partlyRetained = document.createElement('span');
    partlyRetained.textContent = 'ab';
    const partlyRetainedScope = scopeFromItems([
      { text: 'ab', element: partlyRetained },
    ], { maxNodeCodeUnits: 1 });
    expect(partlyRetainedScope.text).to.equal('a');
    expect(partlyRetainedScope.truncated).to.equal(true);
  });

  it('marks item scopes spanning unrelated documents as structurally unmappable', () => {
    const first = document.createElement('span');
    first.textContent = 'first';
    const foreignDocument = document.implementation.createHTMLDocument('foreign');
    const second = foreignDocument.createElement('span');
    second.textContent = 'second';

    const scope = scopeFromItems([
      { text: 'first', element: first },
      { text: 'second', element: second },
    ]);
    expect(scope.text).to.equal('first second');
    expect(scope.truncated).to.equal(true);
    expect(resolveTextQuote(scope, { quote: 'first second' })).to.equal(null);
  });

  it('maps selection boundaries inside a canonically composed raw cluster', () => {
    const root = document.createElement('div');
    root.textContent = 'e\u0301x';
    document.body.append(root);
    try {
      const scope = scopeFromElement(root);
      const text = root.firstChild as Text;
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, 1);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('é');

      root.textContent = 'ae\u0301';
      const prefixedScope = scopeFromElement(root);
      const prefixedText = root.firstChild as Text;
      const prefixRange = document.createRange();
      prefixRange.setStart(prefixedText, 0);
      prefixRange.setEnd(prefixedText, 1);
      const prefixAnchor = buildQuoteAnchor(prefixRange, prefixedScope);
      expect(prefixAnchor.kind).to.equal('text-quote');
      if (prefixAnchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(prefixAnchor.quote).to.equal('a');
    } finally {
      root.remove();
    }
  });

  it('maps a selection through whole-scope normalization across item nodes', () => {
    const root = document.createElement('div');
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.textContent = 'e';
    second.textContent = '\u0301';
    root.append(first, second);
    document.body.append(root);
    try {
      const scope = scopeFromItems([
        { text: 'e', element: first },
        { text: '\u0301', element: second },
      ]);
      const range = document.createRange();
      range.setStart(first.firstChild as Text, 0);
      range.setEnd(second.firstChild as Text, 1);
      const anchor = buildQuoteAnchor(range, scope);
      expect(anchor.kind).to.equal('text-quote');
      if (anchor.kind !== 'text-quote') throw new Error('unreachable');
      expect(anchor.quote).to.equal('é');
    } finally {
      root.remove();
    }
  });

  it('rejects cross-document ranges and hostile platform materialization', () => {
    const firstDocument = document.implementation.createHTMLDocument('first');
    const secondDocument = document.implementation.createHTMLDocument('second');
    const first = firstDocument.createTextNode('a');
    const second = secondDocument.createTextNode('b');
    const crossDocumentScope: TextQuoteScope = {
      text: 'ab',
      segments: [
        { node: first, normalizedStart: 0, normalizedLength: 1, rawOffsetRuns: new Uint32Array() },
        { node: second, normalizedStart: 1, normalizedLength: 1, rawOffsetRuns: new Uint32Array() },
      ],
      truncated: false,
    };
    expect(rangeFromTextQuoteMatch(crossDocumentScope, { start: 0, end: 2 })).to.equal(null);

    const node = document.createTextNode('a');
    const scope: TextQuoteScope = {
      text: 'a',
      segments: [{ node, normalizedStart: 0, normalizedLength: 1, rawOffsetRuns: new Uint32Array() }],
      truncated: false,
    };
    const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'createRange');
    Object.defineProperty(document, 'createRange', {
      configurable: true,
      value() {
        throw new Error('range allocation failed');
      },
    });
    try {
      expect(rangeFromTextQuoteMatch(scope, { start: 0, end: 1 })).to.equal(null);
    } finally {
      if (originalDescriptor) Object.defineProperty(document, 'createRange', originalDescriptor);
      else Reflect.deleteProperty(document, 'createRange');
    }

    const hostileMatch = {
      get start(): number {
        throw new Error('hostile start getter');
      },
      end: 1,
    };
    expect(rangeFromTextQuoteMatch(scope, hostileMatch)).to.equal(null);
  });

  it('isolates hostile batch entries and fails a stale batch atomically', () => {
    const root = document.createElement('div');
    root.textContent = 'needle';
    document.body.append(root);
    try {
      const scope = scopeFromElement(root);
      const hostileEntries = new Proxy([{ start: 0, end: 6 }], {
        get(target, key, receiver) {
          if (key === '0') throw new Error('hostile item getter');
          return Reflect.get(target, key, receiver);
        },
      });
      expect(rangesFromTextQuoteMatches(scope, hostileEntries)).to.deep.equal([null]);

      const throwingSegments = new Proxy(scope.segments, {
        get(target, key, receiver) {
          if (key === Symbol.iterator) throw new Error('hostile segment iterator');
          return Reflect.get(target, key, receiver);
        },
      });
      const hostileScope: TextQuoteScope = { ...scope, segments: throwingSegments };
      expect(rangesFromTextQuoteMatches(hostileScope, [{ start: 0, end: 6 }])).to.deep.equal([null]);
      expect(toRanges(hostileScope, 'needle')).to.deep.equal([]);

      const range = document.createRange();
      range.selectNodeContents(root);
      expect(boundedSelectionText(range, Infinity)).to.equal('needle');
    } finally {
      root.remove();
    }
  });
});

describe('TextQuoteIndex anchor field types', () => {
  type AnchorFields = { quote: string; prefix?: string; suffix?: string };
  const anchor = (fields: Record<string, unknown>): AnchorFields => fields as unknown as AnchorFields;

  it('treats JSON null context as absent and an unusable quote or context as unresolvable', () => {
    const root = document.createElement('div');
    root.textContent = 'A: revenue. B: revenue.';
    document.body.append(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en');
      expect(index.resolve(anchor({ quote: 'revenue', prefix: null, suffix: null }))?.start).to.equal(3);
      expect(index.resolve(anchor({ quote: 'revenue', prefix: 'B: ', suffix: null }))?.start).to.equal(15);
      for (const quote of [null, undefined, 42, {}, ['revenue']]) {
        expect(index.resolve(anchor({ quote })), String(quote)).to.equal(null);
      }
      expect(index.resolve(anchor({ quote: 'revenue', prefix: 7 }))).to.equal(null);
      expect(index.resolve(anchor({ quote: 'revenue', suffix: { text: 'x' } }))).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('fails one accessor-backed anchor closed instead of throwing', () => {
    const root = document.createElement('div');
    root.textContent = 'revenue';
    document.body.append(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en');
      const hostile = {
        get quote(): string {
          throw new Error('accessor anchor');
        },
      };
      expect(index.resolve(hostile)).to.equal(null);
      expect(resolveTextQuote(scopeFromElement(root), anchor({ quote: 'revenue', prefix: null }))?.toString())
        .to.equal('revenue');
    } finally {
      root.remove();
    }
  });
});

describe('TextQuoteIndex occurrence cache', () => {
  it('keeps every quote of a full highlight paint pass cached across a repaint', () => {
    const words = Array.from({ length: 100 }, (_, index) => `term${index}x`);
    const root = document.createElement('div');
    root.textContent = words.join(' ');
    document.body.append(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en');
      // Upper-cased quotes miss the exact pass, so each one caches an exact and a folded key.
      const quotes = [...words, ...words.slice(0, 20).map((word) => word.toUpperCase())];
      for (const quote of quotes) expect(index.resolve({ quote }), quote).to.not.equal(null);
      const scans = index.scanCount;
      for (const quote of quotes) expect(index.resolve({ quote }), quote).to.not.equal(null);
      expect(index.scanCount).to.equal(scans);
    } finally {
      root.remove();
    }
  });

  it('refreshes an entry on every hit so the least recently used query is evicted first', () => {
    const root = document.createElement('div');
    root.textContent = 'alpha beta gamma';
    document.body.append(root);
    try {
      const index = createTextQuoteIndex(scopeFromElement(root), 'en', { maxCacheEntries: 2 });
      index.search('alpha');
      index.search('beta');
      index.search('alpha');
      index.search('gamma');
      const scans = index.scanCount;
      index.search('alpha');
      expect(index.scanCount, 'alpha was used more recently than beta').to.equal(scans);
      index.search('beta');
      expect(index.scanCount).to.equal(scans + 1);
    } finally {
      root.remove();
    }
  });

  it('grows the occurrence buffer with the matches found instead of pre-allocating the ceiling', () => {
    const root = document.createElement('div');
    root.textContent = `${'ab '.repeat(300)}needle`;
    document.body.append(root);
    const Original = globalThis.Uint32Array;
    let largest = 0;
    class Recording extends Original {
      constructor(...args: unknown[]) {
        super(...(args as [number]));
        if (typeof args[0] === 'number') largest = Math.max(largest, args[0]);
      }
    }
    try {
      const scope = scopeFromElement(root);
      const index = createTextQuoteIndex(scope, 'en');
      (globalThis as { Uint32Array: unknown }).Uint32Array = Recording;
      expect(index.resolve({ quote: 'needle' })?.start).to.equal(900);
      (globalThis as { Uint32Array: unknown }).Uint32Array = Original;
      expect(largest).to.be.at.most(128);
      const many = createTextQuoteIndex(scope, 'en').search('ab');
      expect(many.length).to.equal(300);
      expect(many.at(299)).to.deep.equal({ start: 897, end: 899 });
      expect(createTextQuoteIndex(scope, 'en', { maxMatches: 100 }).search('ab').length).to.equal(100);
    } finally {
      (globalThis as { Uint32Array: unknown }).Uint32Array = Original;
      root.remove();
    }
  });
});

describe('corpus normalization fast path', () => {
  /** Per-code-unit reference of the corpus rule: soft hyphens vanish, each whitespace run becomes
   * one space, and a space directly after a collapsed space (also across text nodes) is dropped. */
  function referenceCorpus(raw: string): string {
    let out = '';
    let lastWasSpace = false;
    for (const unit of raw.split('')) {
      if (unit === '­') continue;
      if (/\s/.test(unit)) {
        if (lastWasSpace) continue;
        lastWasSpace = true;
        out += ' ';
      } else {
        lastWasSpace = false;
        out += unit;
      }
    }
    return out;
  }

  it('matches the per-character rule and maps every word back to its raw text', () => {
    const alphabet = ['a', 'b', 'c', 'd', ' ', ' ', ' ', '\t', '\n', '­', ' ', '　', 'é', '😀'];
    let seed = 7;
    const random = (): number => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    const sample = (): string => {
      let raw = '';
      for (let length = Math.floor(random() * 40); length > 0; length--) {
        raw += alphabet[Math.floor(random() * alphabet.length)];
      }
      return raw;
    };
    for (let round = 0; round < 300; round++) {
      const first = sample();
      const second = sample();
      const root = document.createElement('div');
      root.append(first, second);
      document.body.append(root);
      try {
        const label = JSON.stringify([first, second]);
        const scope = scopeFromElement(root);
        expect(scope.text, label).to.equal(referenceCorpus(first + second));
        for (const word of new Set(scope.text.split(' ').filter(Boolean))) {
          const range = resolveTextQuote(scope, { quote: word });
          expect(range !== null, `${label} ${word}`).to.equal(true);
          expect(normalizeQuoteText(range!.toString()), `${label} ${word}`).to.equal(normalizeQuoteText(word));
        }
        const capped = scopeFromElement(root, { maxCorpusCodeUnits: 7 });
        const prefix = referenceCorpus(first + second).slice(0, 7);
        // A cap that splits a surrogate pair leaves a lone half, which Gecko's NFC pass replaces.
        const whole = /[\uD800-\uDBFF]$/.test(prefix) ? prefix.slice(0, -1) : prefix;
        expect(capped.text.length, label).to.equal(prefix.length);
        expect(capped.text.slice(0, whole.length), label).to.equal(whole);
      } finally {
        root.remove();
      }
    }
  });
});

it('extends an append-only text scope without revisiting a thousand retained text nodes', () => {
  const root = document.createElement('div');
  root.innerHTML = '<p>prefix </p>'.repeat(1000);
  const Constructor = (quoteHelpers as unknown as { IncrementalTextQuoteScope: new (root: Element) => { update(): TextQuoteScope; scannedNodes: number; disconnect(): void } }).IncrementalTextQuoteScope;
  expect(typeof Constructor).equal('function');
  const builder = new Constructor(root);
  try {
    const first = builder.update(); const scanned = builder.scannedNodes;
    root.insertAdjacentHTML('beforeend', '<p>suffix </p>'.repeat(1000));
    const second = builder.update();
    expect(second.text).equal(scopeFromElement(root).text);
    expect(second.text.startsWith(first.text)).equal(true);
    expect(builder.scannedNodes - scanned).equal(2000);
    root.querySelector('p')!.textContent = 'edited ';
    expect(builder.update().text).equal(scopeFromElement(root).text);
    root.replaceChildren(document.createTextNode('e'));
    builder.update(); root.append(document.createTextNode('\u0301'));
    expect(builder.update().text).equal(scopeFromElement(root).text);
  } finally { builder.disconnect(); }
});

it('retains only settled text while rescanning a mutable preview and fails closed on stale ranges', () => {
  const root = document.createElement('div'); root.innerHTML = '<p>stable </p><p>tail</p>';
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const preview = root.lastElementChild!;
    expect(builder.update(preview).text).equal(scopeFromElement(root).text);
    preview.textContent = 'changed';
    expect(builder.update(preview).text).equal(scopeFromElement(root).text);
    const stale = builder.update(preview);
    root.firstElementChild!.textContent = 'edited ';
    expect(toRanges(stale, 'stable').length).equal(0);
    expect(builder.update(preview).text).equal(scopeFromElement(root).text);
    preview.insertAdjacentHTML('beforebegin', '<p>new settled </p>');
    expect(builder.update(preview).text).equal(scopeFromElement(root).text);
  } finally { builder.disconnect(); }
});

it('extends settled text across trailing template markers without revisiting the prefix', () => {
  const root = document.createElement('div'); root.innerHTML = '<p>stable </p><!--template-end--><p>tail</p>';
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const preview = root.lastElementChild!; const marker = preview.previousSibling!;
    builder.update(preview); const scanned = builder.scannedNodes;
    const added = document.createElement('p'); added.textContent = 'new ';
    root.insertBefore(added, marker);
    expect(builder.update(preview).text).equal(scopeFromElement(root).text);
    expect(builder.scannedNodes - scanned).equal(5);
  } finally { builder.disconnect(); }
});

it('bounds normalization and prefix copying when extending a settled quote corpus', () => {
  const root = document.createElement('div'); root.innerHTML = '<p>prefix </p>'.repeat(1000);
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  const normalize = String.prototype.normalize;
  const slice = Array.prototype.slice;
  let normalizedUnits = 0, copiedEntries = 0;
  try {
    builder.update();
    const state = (builder as unknown as { scan: { segments: unknown[]; textChunks: unknown[]; textInterval: unknown[]; textValues: unknown[] } }).scan;
    const retained = new Set([state.segments, state.textChunks, state.textInterval, state.textValues]);
    String.prototype.normalize = function(form) { normalizedUnits += this.length; return normalize.call(this, form); };
    Array.prototype.slice = function(start?: number, end?: number) { if (retained.has(this)) copiedEntries += this.length; return slice.call(this, start, end); };
    root.insertAdjacentHTML('beforeend', '<p>new suffix</p>');
    const scope = builder.update();
    expect(scope.text.endsWith('new suffix')).equal(true);
    expect(normalizedUnits).at.most(100);
    expect(copiedEntries).equal(0);
  } finally { String.prototype.normalize = normalize; Array.prototype.slice = slice; builder.disconnect(); }
});

it('extends cached quote occurrences over only the changed suffix', () => {
  const root = document.createElement('div'); root.innerHTML = '<p>prefix </p>'.repeat(1000);
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const index = createTextQuoteIndex(builder.update());
    index.resolve({ quote: 'prefix' }); index.search('PREFIX');
    root.insertAdjacentHTML('beforeend', '<p>new suffix</p>');
    const scope = builder.update();
    expect(index.rebindScope(scope)).equal(true);
    const budget = index.createWorkBudget(100);
    expect(index.resolve({ quote: 'prefix' }, budget)?.start).equal(0);
    expect(index.search('PREFIX', budget).length).equal(1000);
    expect(budget.remainingCodeUnits).greaterThan(0);
  } finally { builder.disconnect(); }
});

it('keeps incremental NFC, folded queries and mutable previews equivalent to a fresh scope', () => {
  for (const chunks of [['e', '\u0301', ' fin'], ['\u1100', '\u1161', '\u11a8', ' fin'], ['a\u0315', '\u0300', ' fin'], ['I', '\u0301', ' fin'], ['\u0130', ' fin'], ['ΟΣ', ' ', 'τέλος']]) {
    const root = document.createElement('div'); root.innerHTML = '<p>prefix </p>';
    const preview = document.createElement('p'); root.append(preview);
    const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
    try {
      let index = createTextQuoteIndex(builder.update(preview), 'lt');
      for (const chunk of chunks) {
        const text = document.createTextNode(chunk); root.insertBefore(text, preview);
        preview.textContent = 'temporary';
        const scope = builder.update(preview);
        if (!index.rebindScope(scope)) index = createTextQuoteIndex(scope, 'lt');
        const fresh = scopeFromElement(root); const expected = createTextQuoteIndex(fresh, 'lt');
        expect(scope.text).equal(fresh.text);
        for (const query of ['prefix', 'temporary', 'é', '각', 'ì', 'i', 'fin']) {
          expect([...index.search(query)]).deep.equal([...expected.search(query)]);
        }
        preview.textContent = 'changed';
        const changed = builder.update(preview);
        expect(changed.text).equal(scopeFromElement(root).text);
        expect(toRanges(scope, 'prefix').length).equal(0);
      }
    } finally { builder.disconnect(); }
  }
});

it('rejects append reuse across a missed retained-prefix reset', () => {
  const root = document.createElement('div'); root.innerHTML = '<p>original prefix</p>';
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const index = createTextQuoteIndex(builder.update()); index.search('original');
    root.firstElementChild!.textContent = 'replacement'; builder.update();
    root.insertAdjacentHTML('beforeend', '<p> suffix</p>');
    expect(index.rebindScope(builder.update())).equal(false);
  } finally { builder.disconnect(); }
});

it('drops obsolete preview matches when the index skips intermediate appends', () => {
  const root = document.createElement('div'); root.innerHTML = '<p>prefix </p><p>temporary</p>';
  const preview = root.lastElementChild!;
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const index = createTextQuoteIndex(builder.update(preview)); expect(index.search('tem').length).equal(1);
    preview.insertAdjacentHTML('beforebegin', '<p>new </p>'); preview.textContent = 'moving'; builder.update(preview);
    preview.insertAdjacentHTML('beforebegin', '<p>more </p>'); preview.textContent = 'tail';
    expect(index.rebindScope(builder.update(preview))).equal(true);
    expect(index.search('tem').length).equal(0); expect(index.search('new').length).equal(1);
  } finally { builder.disconnect(); }
});

it('retains a folded match when suffix overlap lands inside a case expansion', () => {
  const root = document.createElement('div'); root.textContent = 'İaX';
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const index = createTextQuoteIndex(builder.update(), 'en'); expect(index.search('i\u0307a').length).equal(1);
    root.append(document.createTextNode('Y')); expect(index.rebindScope(builder.update())).equal(true);
    expect([...index.search('i\u0307a')]).deep.equal([...createTextQuoteIndex(scopeFromElement(root), 'en').search('i\u0307a')]);
  } finally { builder.disconnect(); }
});

it('preserves raw quote ranges across a normalized long-text chunk boundary', () => {
  const root = document.createElement('div');
  root.textContent = 'e\u0301' + 'x'.repeat(4_097) + 'A\u030a tail';
  document.body.append(root);
  try {
    const scope = scopeFromElement(root);
    expect(scope.truncated).to.equal(false);
    expect(scope.text).to.equal('é' + 'x'.repeat(4_097) + 'Å tail');
    const range = resolveTextQuote(scope, { quote: 'xxxÅ tail' });
    expect(range?.toString()).to.equal('xxxA\u030a tail');
    expect(range?.startOffset).to.equal(4_096);
    expect(range?.endOffset).to.equal(root.textContent.length);
  } finally { root.remove(); }
});

it('does not retain a trailing comment of the settled prefix', () => {
  const root = document.createElement('div');
  root.innerHTML = '<p>alpha</p><!--marker--><!--tail--><p>preview</p>';
  document.body.append(root);
  const builder = new quoteHelpers.IncrementalTextQuoteScope(root);
  try {
    const preview = root.lastElementChild!;
    expect(builder.update(preview).text).to.equal(scopeFromElement(root).text);
    preview.textContent = 'changed';
    expect(builder.update(preview).text).to.equal(scopeFromElement(root).text);
  } finally {
    builder.disconnect();
    root.remove();
  }
});
