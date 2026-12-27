import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  LYRA_SEARCH_OPERATORS,
  buildSearchSuggestions,
  extractActiveDraftSegment,
  extractCommittedFacetsFromDraft,
  formatFacetToken,
  normalizeMaxSearchTokens,
  normalizeSearchQueryTokens,
  parseSearchQuery,
  sanitizeSearchFacets,
  serializeSearchQuery,
  splitTokensToChipsAndDraft,
  type LyraSearchFacet,
  type LyraSearchOperator,
  type LyraSearchQueryToken,
} from './search-query-parser.js';

const keyCharArb = fc.constantFrom(
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-'.split(''),
);
const keyStartArb = fc.constantFrom(
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_'.split(''),
);
const facetKeyArb = fc
  .tuple(keyStartArb, fc.array(keyCharArb, { minLength: 0, maxLength: 10 }))
  .map(([head, rest]) => `${head}${rest.join('')}`);

const operatorArb = fc.constantFrom<LyraSearchOperator>(...LYRA_SEARCH_OPERATORS);

const valueCharArb = fc.constantFrom(
  ...'abcXYZ012 -_:!="\\./'.split(''),
);
const tokenValueArb = fc
  .array(valueCharArb, { minLength: 0, maxLength: 18 })
  .map((chars) => chars.join(''));

const facetTokenArb = fc
  .record({
    key: facetKeyArb,
    operator: operatorArb,
    value: tokenValueArb,
    negated: fc.boolean(),
  })
  .map(
    (entry): LyraSearchQueryToken => ({
      kind: 'facet',
      ...entry,
      raw: formatFacetToken(entry),
    }),
  );

const textTokenArb = tokenValueArb.map(
  (value): LyraSearchQueryToken => ({
    kind: 'text',
    value,
    raw: value,
  }),
);

const tokenArb = fc.oneof(facetTokenArb, textTokenArb);

describe('search-query-parser properties', () => {
  it('round-trips arbitrary token lists losslessly through serialize -> parse', async () => {
    await fc.assert(
      fc.property(fc.array(tokenArb, { minLength: 0, maxLength: 20 }), (tokens) => {
        const serialized = serializeSearchQuery(tokens);
        const reparsed = parseSearchQuery(serialized, undefined, 50);
        expect(reparsed.length).to.equal(tokens.length);
        for (let i = 0; i < tokens.length; i += 1) {
          const original = tokens[i]!;
          const parsed = reparsed[i]!;
          expect(parsed.kind).to.equal(original.kind);
          expect(parsed.value).to.equal(original.value);
          if (original.kind === 'facet' && parsed.kind === 'facet') {
            expect(parsed.key).to.equal(original.key);
            expect(parsed.operator).to.equal(original.operator);
            expect(parsed.negated).to.equal(original.negated);
          }
        }
      }),
      propertyRuns(),
    );
  });

  it('never exceeds the normalized maxTokens ceiling on arbitrary strings', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 200 }), fc.integer({ min: -5, max: 30 }), (raw, limit) => {
        const expectedCap = normalizeMaxSearchTokens(limit);
        const tokens = parseSearchQuery(raw, undefined, limit);
        expect(tokens.length).to.be.at.most(expectedCap);
        expect(Object.isFrozen(tokens)).to.equal(true);
      }),
      propertyRuns(),
    );
  });

  it('produces idempotent canonical strings when re-serialized after parsing arbitrary strings', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 160 }), (raw) => {
        const first = parseSearchQuery(raw, undefined, 50);
        const serialized = serializeSearchQuery(first);
        const second = parseSearchQuery(serialized, undefined, 50);
        expect(serializeSearchQuery(second)).to.equal(serialized);
        expect(second.length).to.equal(first.length);
      }),
      propertyRuns(),
    );
  });

  it('keeps active draft segment partitioning lossless (prefix + active === draft)', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (draft) => {
        const { prefix, active } = extractActiveDraftSegment(draft);
        expect(prefix + active).to.equal(draft);
      }),
      propertyRuns(),
    );
  });

  it('never throws on arbitrary facet and draft combinations in suggestions or extraction', async () => {
    const facetArb: fc.Arbitrary<LyraSearchFacet> = fc.record({
      key: facetKeyArb,
      label: fc.option(fc.string({ maxLength: 24 }), { nil: undefined }),
      description: fc.option(fc.string({ maxLength: 40 }), { nil: undefined }),
      negated: fc.option(fc.boolean(), { nil: undefined }),
      operators: fc.option(fc.array(operatorArb, { maxLength: 6 }), { nil: undefined }),
      options: fc.option(
        fc.array(
          fc.record({
            value: tokenValueArb,
            label: fc.option(fc.string({ maxLength: 20 }), { nil: undefined }),
            description: fc.option(fc.string({ maxLength: 30 }), { nil: undefined }),
          }),
          { maxLength: 8 },
        ),
        { nil: undefined },
      ),
    });

    await fc.assert(
      fc.property(
        fc.array(facetArb, { maxLength: 8 }),
        fc.string({ maxLength: 80 }),
        fc.boolean(),
        (rawFacets, draft, commitTrailing) => {
          const facets = sanitizeSearchFacets(rawFacets);
          const suggestions = buildSearchSuggestions(draft, facets, 'p');
          expect(suggestions.length).to.be.at.most(50);
          const extracted = extractCommittedFacetsFromDraft(draft, facets, 10, commitTrailing);
          expect(extracted.promoted.length).to.be.at.most(10);
          const normalized = normalizeSearchQueryTokens(extracted.promoted, facets, 10);
          const split = splitTokensToChipsAndDraft(normalized);
          expect(split.committed.length).to.equal(normalized.length);
        },
      ),
      propertyRuns(100),
    );
  });

  it('parses concrete GitHub/Datadog/Linear syntax examples accurately', () => {
    const facets: readonly LyraSearchFacet[] = [
      { key: 'status', operators: [':', '!='], options: [{ value: 'open' }, { value: 'closed' }] },
      { key: 'level', negated: true },
      { key: 'latency', operators: [':', '>', '>=', '<', '<='] },
      { key: 'readonlyKey', negated: false },
    ];
    const parsed = parseSearchQuery(
      'status:open -level:debug latency:>=250 author:"Ada Lovelace" "quoted \\"text\\"" https://example.com -readonlyKey:x timeout',
      facets,
    );
    expect(parsed.map((t) => t.kind)).to.deep.equal([
      'facet',
      'facet',
      'facet',
      'facet',
      'text',
      'text',
      'text',
      'text',
    ]);
    expect(parsed[0]).to.deep.equal({
      kind: 'facet',
      key: 'status',
      operator: ':',
      value: 'open',
      negated: false,
      raw: 'status:open',
    });
    expect(parsed[1]).to.deep.equal({
      kind: 'facet',
      key: 'level',
      operator: ':',
      value: 'debug',
      negated: true,
      raw: '-level:debug',
    });
    expect(parsed[2]).to.deep.equal({
      kind: 'facet',
      key: 'latency',
      operator: '>=',
      value: '250',
      negated: false,
      raw: 'latency:>=250',
    });
    expect(parsed[3]).to.deep.equal({
      kind: 'facet',
      key: 'author',
      operator: ':',
      value: 'Ada Lovelace',
      negated: false,
      raw: 'author:"Ada Lovelace"',
    });
    expect(parsed[4]).to.deep.equal({
      kind: 'text',
      value: 'quoted "text"',
      raw: '"quoted \\"text\\""',
    });
    expect(parsed[5]).to.deep.equal({
      kind: 'text',
      value: 'https://example.com',
      raw: 'https://example.com',
    });
    expect(parsed[6]).to.deep.equal({
      kind: 'text',
      value: '-readonlyKey:x',
      raw: '-readonlyKey:x',
    });
    expect(parsed[7]).to.deep.equal({
      kind: 'text',
      value: 'timeout',
      raw: 'timeout',
    });
  });

  it('handles direct comparison operators, unterminated quotes, disallowed operators, and empty inputs', () => {
    const facets: readonly LyraSearchFacet[] = [
      { key: 'status', operators: [':'] },
      { key: 'latency', operators: ['>=', '<=', '>', '<', '!='] },
    ];
    expect(parseSearchQuery('')).to.deep.equal([]);
    expect(parseSearchQuery(null as unknown as string)).to.deep.equal([]);
    expect(serializeSearchQuery([])).to.equal('');
    expect(serializeSearchQuery(null as unknown as readonly LyraSearchQueryToken[])).to.equal('');
    expect(
      serializeSearchQuery([
        null as unknown as LyraSearchQueryToken,
        { kind: 'facet', key: '123bad', operator: ':', value: 'a', negated: false, raw: '' },
        { kind: 'facet', key: 'ok', operator: 'bad' as LyraSearchOperator, value: 'a', negated: false, raw: '' },
      ]),
    ).to.equal('');

    const direct = parseSearchQuery('latency>=250 latency<=500 latency>10 latency<90 latency!=0', facets);
    expect(direct.map((t) => (t.kind === 'facet' ? `${t.key}${t.operator}${t.value}` : t.value))).to.deep.equal([
      'latency>=250',
      'latency<=500',
      'latency>10',
      'latency<90',
      'latency!=0',
    ]);

    const disallowed = parseSearchQuery('status:>=open latency:open "unterminated', facets);
    expect(disallowed[0]).to.deep.equal({
      kind: 'facet',
      key: 'status',
      operator: ':',
      value: '>=open',
      negated: false,
      raw: 'status:>=open',
    });
    // latency does not allow ':', so latency:open falls back to text
    expect(disallowed[1]).to.deep.equal({
      kind: 'text',
      value: 'latency:open',
      raw: 'latency:open',
    });
    expect(disallowed[2]).to.deep.equal({
      kind: 'text',
      value: 'unterminated',
      raw: '"unterminated',
    });

    // Quoted value containing escaped backslash and embedded quote inside unquoted text
    const complex = parseSearchQuery('note:"a\\\\b" foo"bar baz" trailing:', facets);
    expect(complex[0]).to.deep.equal({
      kind: 'facet',
      key: 'note',
      operator: ':',
      value: 'a\\b',
      negated: false,
      raw: 'note:"a\\\\b"',
    });
    expect(complex[1]?.kind).to.equal('text');
    expect(complex[2]).to.deep.equal({
      kind: 'text',
      value: 'trailing:',
      raw: 'trailing:',
    });
  });

  it('handles adversarial huge strings in linear time without backtracking', () => {
    const hostile = `${'a:'.repeat(10_000)} "${'x'.repeat(20_000)}`;
    const start = performance.now();
    const parsed = parseSearchQuery(hostile, undefined, 25);
    const elapsed = performance.now() - start;
    expect(parsed.length).to.be.at.most(25);
    expect(elapsed).to.be.below(500);
  });

  it('quotes ambiguous leading-equals values for < and > operators and covers suggestion/extraction edge cases', () => {
    const ambiguous: readonly LyraSearchQueryToken[] = [
      { kind: 'facet', key: 'a', operator: '<', value: '=', negated: false, raw: '' },
      { kind: 'facet', key: 'b', operator: '>', value: '=5', negated: false, raw: '' },
    ];
    const serialized = serializeSearchQuery(ambiguous);
    expect(serialized).to.equal('a:<"=" b:>"=5"');
    const reparsed = parseSearchQuery(serialized);
    expect(reparsed.length).to.equal(2);
    expect(reparsed[0]).to.deep.include({ kind: 'facet', key: 'a', operator: '<', value: '=' });
    expect(reparsed[1]).to.deep.include({ kind: 'facet', key: 'b', operator: '>', value: '=5' });

    // normalizeMaxSearchTokens non-number fallback
    expect(normalizeMaxSearchTokens(null)).to.equal(50);
    expect(normalizeMaxSearchTokens(undefined)).to.equal(50);

    // sanitizeSearchFacets edge cases: null, invalid keys, duplicates, duplicate options/operators
    expect(sanitizeSearchFacets(null)).to.deep.equal([]);
    const sanitized = sanitizeSearchFacets([
      null,
      { key: '' },
      { key: '123bad' },
      { key: 'a'.repeat(200) },
      { key: 'status', operators: [':', ':', 'bad'], options: [null, { value: 'open' }, { value: 'open' }] },
      { key: 'status', label: 'Duplicate ignored' },
    ]);
    expect(sanitized.length).to.equal(1);
    expect(sanitized[0]!.operators).to.deep.equal([':']);
    expect(sanitized[0]!.options?.length).to.equal(1);

    // normalizeSearchQueryTokens invalid entries
    expect(normalizeSearchQueryTokens(null, sanitized, 10)).to.deep.equal([]);
    const norm = normalizeSearchQueryTokens(
      [
        null,
        { kind: 'facet', key: '123bad', operator: ':', value: 'x' },
        { kind: 'facet', key: 'status', operator: 'invalid', value: 123, negated: true },
        { kind: 'text', value: 42 },
        { kind: 'unknown' },
      ],
      sanitized,
      10,
    );
    expect(norm.length).to.equal(2);
    expect(norm[0]).to.deep.include({ kind: 'facet', key: 'status', operator: ':', value: '' });
    expect(norm[1]).to.deep.include({ kind: 'text', value: '' });

    // extractCommittedFacetsFromDraft edge cases (whitespace only, kept text + trailing, kept text only)
    expect(extractCommittedFacetsFromDraft('   ', sanitized, 10, false)).to.deep.equal({
      promoted: [],
      remainingDraft: '   ',
      hitLimit: false,
    });
    expect(extractCommittedFacetsFromDraft('   ', sanitized, 10, true)).to.deep.equal({
      promoted: [],
      remainingDraft: '',
      hitLimit: false,
    });
    expect(extractCommittedFacetsFromDraft('free status:open next', sanitized, 10, false)).to.deep.include({
      remainingDraft: 'free next',
      hitLimit: false,
    });
    expect(extractCommittedFacetsFromDraft('free ', sanitized, 10, false)).to.deep.include({
      remainingDraft: 'free ',
      hitLimit: false,
    });

    // buildSearchSuggestions edge cases: direct operator, unknown facet, quoted value, substring description match
    const richFacets = sanitizeSearchFacets([
      {
        key: 'latency',
        label: 'Latency',
        description: 'Response duration',
        operators: [':', '>=', '<='],
        options: [
          { value: '250', label: '250', description: 'Quarter second' },
          { value: '1000', label: '1 second' },
        ],
      },
      { key: 'locked', negated: false, options: [{ value: 'yes' }] },
    ]);
    expect(buildSearchSuggestions('unknown:x', richFacets, 'id')).to.deep.equal([]);
    expect(buildSearchSuggestions('-locked:y', richFacets, 'id')).to.deep.equal([]);
    expect(buildSearchSuggestions('latency>=2', richFacets, 'id').length).to.equal(1);
    expect(buildSearchSuggestions('latency:"25', richFacets, 'id').length).to.equal(1);
    expect(buildSearchSuggestions('latency:quarter', richFacets, 'id').length).to.equal(1);
    expect(buildSearchSuggestions('duration', richFacets, 'id')[0]?.key).to.equal('latency');
    expect(buildSearchSuggestions('status', [], 'id')).to.deep.equal([]);

    // Escaped quotes inside extractActiveDraftSegment and >24 cap on facets/options
    expect(extractActiveDraftSegment('foo "bar \\"baz" status:')).to.deep.equal({
      prefix: 'foo "bar \\"baz" ',
      active: 'status:',
    });
    expect(extractActiveDraftSegment('')).to.deep.equal({ prefix: '', active: '' });

    expect(
      serializeSearchQuery([
        { kind: 'facet', key: 'a$b', operator: ':', value: 'x', negated: false, raw: '' },
        {
          kind: 'facet',
          key: 'ok',
          operator: ':',
          value: undefined as unknown as string,
          negated: false,
          raw: '',
        },
        { kind: 'text', value: undefined as unknown as string, raw: '' },
        { kind: 'other' as 'text', value: 'skip', raw: '' },
      ]),
    ).to.equal('ok:"" ""');

    expect(
      normalizeSearchQueryTokens([{ kind: 'facet', key: 42, operator: ':', value: 'x' }], sanitized, 10),
    ).to.deep.equal([]);

    const manyFacets = sanitizeSearchFacets(
      Array.from({ length: 60 }, (_, i) => ({
        key: `f${i}`,
        ...(i === 0 ? { description: 'First facet' } : {}),
        operators: [':', '>=', '<='],
        options: Array.from({ length: 60 }, (__, j) => ({
          value: `v${j}`,
          ...(j === 0 ? { description: 'first match' } : {}),
        })),
      })),
    );
    expect(buildSearchSuggestions('', manyFacets, 'id').length).to.equal(50);
    expect(buildSearchSuggestions('f0:', manyFacets, 'id').length).to.equal(50);
    expect(buildSearchSuggestions('f1:', manyFacets, 'id').length).to.equal(50);
    expect(buildSearchSuggestions('f0:first', manyFacets, 'id').length).to.equal(1);
    expect(buildSearchSuggestions('f0:nomatch', manyFacets, 'id')).to.deep.equal([]);
    expect(buildSearchSuggestions('-f0:', manyFacets, 'id')[0]?.negated).to.equal(true);
    expect(buildSearchSuggestions('f0:"v0', manyFacets, 'id').length).to.equal(1);
  });

  it('suggests a facet for every typed start of its label, whatever letters it mixes', async () => {
    const letterArb = fc.constantFrom(...'aIizSkgşŞıİğöüßéжЖ東京9_./&'.split(''));
    const labelArb = fc
      .array(letterArb, { minLength: 1, maxLength: 12 })
      .map((letters) => letters.join(''));
    await fc.assert(
      fc.property(labelArb, fc.nat(12), fc.boolean(), (label, cut, negated) => {
        const facets = sanitizeSearchFacets([{ key: 'field', label, negated: true }]);
        const typed = `${negated ? '-' : ''}${label.slice(0, cut)}`;
        const [first] = buildSearchSuggestions(typed, facets, 'p');
        expect(first?.kind).to.equal('facet');
        expect(first?.kind === 'facet' && first.insertText).to.equal(`${negated ? '-' : ''}field:`);
        // A delimiter still ends the key, so an unknown key gives nothing.
        expect(buildSearchSuggestions(`unknown:${label}`, facets, 'p')).to.deep.equal([]);
        expect(buildSearchSuggestions(`unknown>${label}`, facets, 'p')).to.deep.equal([]);
      }),
      propertyRuns(),
    );
  });
});
