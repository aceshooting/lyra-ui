import { expect } from '@open-wc/testing';
import { normalizeQuoteText, scopeFromElement } from './text-quote.js';
import {
  TEXT_QUOTE_FUZZY_LIMITS,
  createTextQuoteIndex,
  resolveTextQuote,
} from './text-quote-index.js';

function makeRoot(markup: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = markup;
  document.body.append(root);
  return root;
}

describe('text-quote opt-in bounded fuzzy matching', () => {
  it('leaves default resolution unchanged when fuzzy is omitted or false', () => {
    const root = makeRoot('<p>Revenue grew 14% year over year.</p>');
    try {
      const scope = scopeFromElement(root);
      expect(resolveTextQuote(scope, { quote: 'Revenue grew 12% year' })).to.equal(null);
      expect(resolveTextQuote(scope, { quote: 'Revenue grew 12% year', fuzzy: false })).to.equal(null);
      expect(
        resolveTextQuote(scope, { quote: 'Revenue grew 12% year' }, 'en', { fuzzy: false }),
      ).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('prefers exact and case-folded matches before running fuzzy fallback', () => {
    const root = makeRoot('<p>Exact match: alpha beta gamma. Near match: alpha betx gamma.</p>');
    try {
      const scope = scopeFromElement(root);
      const exact = resolveTextQuote(scope, { quote: 'alpha beta gamma' }, 'en', {
        fuzzy: true,
        maxDistance: 2,
      });
      expect(exact?.toString()).to.equal('alpha beta gamma');

      const folded = resolveTextQuote(scope, { quote: 'ALPHA BETA GAMMA' }, 'en', {
        fuzzy: true,
        maxDistance: 2,
      });
      expect(folded?.toString()).to.equal('alpha beta gamma');

      // Exact resolution still works for quotes longer than the fuzzy length cap.
      const longExact = 'word '.repeat(70).trim();
      root.textContent = `Prefix ${longExact} suffix`;
      const longScope = scopeFromElement(root);
      expect(longExact.length).to.be.greaterThan(TEXT_QUOTE_FUZZY_LIMITS.maxQuoteCodeUnits);
      expect(resolveTextQuote(longScope, { quote: longExact }, 'en', { fuzzy: true })?.toString())
        .to.equal(longExact);
    } finally {
      root.remove();
    }
  });

  it('resolves substitutions, deletions, insertions, and inline-element boundaries when fuzzy is enabled', () => {
    const root = makeRoot(
      '<p>Overall revenue grew <em>14%</em> year over year. Hello wrld and hello woorld in the cat box.</p>',
    );
    try {
      const scope = scopeFromElement(root);

      const sub = resolveTextQuote(scope, { quote: 'revenue grew 12% year' }, 'en', {
        fuzzy: true,
        maxDistance: 1,
      });
      expect(sub !== null).to.equal(true);
      expect(normalizeQuoteText(sub!.toString())).to.equal('revenue grew 14% year');

      const del = resolveTextQuote(scope, { quote: 'hello world', fuzzy: true, maxDistance: 1 });
      expect(del !== null).to.equal(true);
      expect(del!.toString()).to.equal('Hello wrld');

      const ins = resolveTextQuote(scope, { quote: 'and hello world', fuzzy: true, maxDistance: 1 });
      expect(ins !== null).to.equal(true);
      expect(ins!.toString()).to.equal('and hello woorld');

      // Trims spurious leading space introduced by a deletion at the start of the quote.
      const trimmed = resolveTextQuote(scope, { quote: 'xcat' }, 'en', {
        fuzzy: true,
        maxDistance: 1,
      });
      expect(trimmed?.toString()).to.equal('cat');

      // Rejects when edits exceed maxDistance.
      expect(
        resolveTextQuote(scope, { quote: 'revenue grew 999% year' }, 'en', {
          fuzzy: true,
          maxDistance: 1,
        }),
      ).to.equal(null);
    } finally {
      root.remove();
    }
  });

  it('disambiguates equal-distance fuzzy candidates using prefix and suffix context', () => {
    const root = makeRoot('<p>Section A: revnue grew sharply. Section B: revnue grew sharply.</p>');
    try {
      const scope = scopeFromElement(root);
      const index = createTextQuoteIndex(scope, 'en');
      const match = index.resolve(
        { quote: 'revenue grew sharply', prefix: 'Section B: ', suffix: '.' },
        index.createWorkBudget(),
        { fuzzy: true, maxDistance: 2 },
      );
      expect(match !== null).to.equal(true);
      expect(match!.start).to.equal(scope.text.lastIndexOf('revnue grew sharply'));
      expect(scope.text.slice(match!.start, match!.end)).to.equal('revnue grew sharply');
    } finally {
      root.remove();
    }
  });

  it('locates fuzzy anchors in large documents via pigeonhole seeding and context anchoring without quadratic blowup', () => {
    const filler = 'Standard boilerplate paragraph with ordinary prose. '.repeat(2_400);
    const root = makeRoot(
      `<p>${filler}Quarterly summary: operating margin reached 27.4% after restructuring.</p>`,
    );
    try {
      const scope = scopeFromElement(root);
      expect(scope.text.length).to.be.greaterThan(TEXT_QUOTE_FUZZY_LIMITS.maxScanCodeUnits);

      const startedAt = performance.now();
      const seeded = resolveTextQuote(
        scope,
        { quote: 'operating margin reached 26.4% after restructuring' },
        'en',
        { fuzzy: true, maxDistance: 2 },
      );
      const elapsedSeeded = performance.now() - startedAt;
      expect(seeded?.toString()).to.equal('operating margin reached 27.4% after restructuring');
      expect(elapsedSeeded).to.be.lessThan(500);

      // Even when every chunk differs, matching prefix or suffix anchors the local window cleanly.
      const anchoredByPrefix = resolveTextQuote(
        scope,
        {
          quote: 'opXrating mXrgin reXched',
          prefix: 'Quarterly summary: ',
        },
        'en',
        { fuzzy: true, maxDistance: 3 },
      );
      expect(anchoredByPrefix?.toString()).to.equal('operating margin reached');

      const anchoredBySuffix = resolveTextQuote(
        scope,
        {
          quote: 'opXrating mXrgin reXched',
          suffix: ' 27.4% after restructuring.',
        },
        'en',
        { fuzzy: true, maxDistance: 3 },
      );
      expect(anchoredBySuffix?.toString()).to.equal('operating margin reached');
    } finally {
      root.remove();
    }
  });

  it('stays fast and fails closed on hostile repeated-character corpora, extreme maxDistance, and oversized quotes', () => {
    const root = makeRoot('');
    root.textContent = `${'a'.repeat(150_000)} target phrase`;
    try {
      const scope = scopeFromElement(root);
      const startedAt = performance.now();
      const hostile = resolveTextQuote(
        scope,
        { quote: `${'a'.repeat(30)}b` },
        'en',
        { fuzzy: true, maxDistance: Number.POSITIVE_INFINITY },
      );
      const elapsed = performance.now() - startedAt;
      expect(elapsed).to.be.lessThan(500);
      // Bounded match is allowed on the repeated prefix, or null if budget/seed skips; never throws or stalls.
      if (hostile !== null) {
        expect(hostile.toString().length).to.be.greaterThan(0);
      }

      // Oversized quote past maxQuoteCodeUnits fails closed for fuzzy fallback.
      const overCap = 'z'.repeat(TEXT_QUOTE_FUZZY_LIMITS.maxQuoteCodeUnits + 1);
      expect(resolveTextQuote(scope, { quote: overCap }, 'en', { fuzzy: true })).to.equal(null);

      // Invalid, zero, negative, or single-character fuzzy requests fail closed.
      const smallRoot = makeRoot('<p>alpha beta</p>');
      try {
        const smallScope = scopeFromElement(smallRoot);
        expect(resolveTextQuote(smallScope, { quote: 'alpxa' }, 'en', { fuzzy: true, maxDistance: 0 }))
          .to.equal(null);
        expect(resolveTextQuote(smallScope, { quote: 'alpxa' }, 'en', { fuzzy: true, maxDistance: -2 }))
          .to.equal(null);
        expect(resolveTextQuote(smallScope, { quote: 'alpxa' }, 'en', { fuzzy: true, maxDistance: Number.NaN }))
          .to.equal(null);
        expect(resolveTextQuote(smallScope, { quote: 'q' }, 'en', { fuzzy: true, maxDistance: 1 }))
          .to.equal(null);

        // Distance beyond the hard maxEditDistance cap is rejected even if caller passes Infinity.
        const distantRoot = makeRoot('<p>aaaaaaaaaaaaaaaaaaaaaaaaaaaa</p>');
        try {
          const distantScope = scopeFromElement(distantRoot);
          expect(
            resolveTextQuote(
              distantScope,
              { quote: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
              'en',
              { fuzzy: true, maxDistance: Number.POSITIVE_INFINITY },
            ),
          ).to.equal(null);
        } finally {
          distantRoot.remove();
        }
      } finally {
        smallRoot.remove();
      }
    } finally {
      root.remove();
    }
  });

  it('respects work budgets, length-changing Unicode case folding, surrogate pairs, and hostile accessors', () => {
    const root = makeRoot('<p>İzmir rocket 🚀 launch completed.</p>');
    try {
      const scope = scopeFromElement(root);

      const folded = resolveTextQuote(scope, { quote: 'izmir rockt 🚀 launch' }, 'tr', {
        fuzzy: true,
        maxDistance: 2,
      });
      expect(folded?.toString()).to.equal('İzmir rocket 🚀 launch');

      // Length-changing English dotted capital I expansion before the match still maps exact raw offsets.
      const expandedRoot = makeRoot('<p>İİ rocket 🚀 launch</p>');
      try {
        const expandedScope = scopeFromElement(expandedRoot);
        const mapped = resolveTextQuote(expandedScope, { quote: 'rocket 🚀 la_nch' }, 'en', {
          fuzzy: true,
          maxDistance: 2,
        });
        expect(mapped?.toString()).to.equal('rocket 🚀 launch');
      } finally {
        expandedRoot.remove();
      }

      // Starved budget fails closed cleanly.
      const index = createTextQuoteIndex(scope, 'en');
      expect(
        index.resolve({ quote: 'rocket 🚀 la_nch' }, index.createWorkBudget(5), { fuzzy: true }),
      ).to.equal(null);

      // Hostile accessor on fuzzy/maxDistance fails closed without throwing.
      const hostileAnchor = {
        quote: 'rocket 🚀 la_nch',
        get fuzzy(): boolean {
          throw new Error('hostile fuzzy getter');
        },
      };
      expect(index.resolve(hostileAnchor)).to.equal(null);
    } finally {
      root.remove();
    }
  });
});
