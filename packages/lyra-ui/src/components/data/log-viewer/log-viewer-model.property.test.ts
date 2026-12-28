import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  LOG_LEVELS,
  MAX_FIELD_ROWS,
  MAX_MATCHES_PER_LINE,
  compileLogMatcher,
  exportRecordsToJsonl,
  extractFieldRows,
  findTextMatches,
  isSafeRegexPattern,
  matchesLogRecord,
  normalizeLogEntry,
  normalizeLogLevels,
  textMatchesQuery,
  type NormalizedLogRecord,
} from './log-viewer-model.js';

describe('log-viewer-model properties', () => {
  it('compileLogMatcher and findTextMatches never throw or produce out-of-bounds/overlapping ranges', async () => {
    await fc.assert(
      fc.property(
        fc.string({ maxLength: 80 }),
        fc.boolean(),
        fc.string({ maxLength: 200 }),
        (query, useRegex, text) => {
          const matcher = compileLogMatcher(query, useRegex);
          if (useRegex && query.length > 0 && !isSafeRegexPattern(query)) {
            expect(matcher.regexError).to.equal(true);
            expect(matcher.pattern).to.equal(null);
          }
          const ranges = findTextMatches(text, matcher);
          expect(ranges.length).to.be.at.most(MAX_MATCHES_PER_LINE);
          let previousEnd = 0;
          for (const range of ranges) {
            expect(range.start).to.be.at.least(previousEnd);
            expect(range.end).to.be.greaterThan(range.start);
            expect(range.end).to.be.at.most(text.length);
            previousEnd = range.end;
          }
        },
      ),
      propertyRuns(),
    );
  });

  it('every admitted search finishes quickly on a line built to make it backtrack', async () => {
    const atom = fc.constantFrom('a', 'A', 'aA', 'AAAAAAAA', 'aAaAaAaA', '[ab]', '\\w', '.', '(a|aA)', '(?:A|b)', '(a)');
    const quantifier = fc.constantFrom('', '', '?', '{0,5}', '{0,25}', '{1,40}', '{0,99}', '+', '*');
    const searches = fc.array(fc.tuple(atom, quantifier), { minLength: 1, maxLength: 12 })
      .map((parts) => `${parts.map(([text, suffix]) => text + suffix).join('')}!`);
    const line = 'a'.repeat(400);
    await fc.assert(
      fc.property(searches, (search) => {
        const matcher = compileLogMatcher(search, true);
        const start = performance.now();
        expect(findTextMatches(line, matcher).length).to.equal(0);
        expect(performance.now() - start, search).to.be.lessThan(1_000);
      }),
      propertyRuns(),
    );
  });

  it('a costly search marks the ranges the native expression marks', async () => {
    const atom = fc.constantFrom('a', 'B', 'ab', '[ab]', '[\\w-.]', '[.-\\d]', '\\-', '\\_', '.', '(a|aB)', '(?:A|b)?', '\\b', '^', '$', ']', '\\x61', '{');
    const quantifier = fc.constantFrom('', '', '?', '{0,40}', '{1,99}', '{2,60}?', '+', '*?');
    const quantified = fc.tuple(atom, quantifier).map(([text, suffix]) => /^(?:\\b|\^|\$|\{|.*\?)$/.test(text) || text === '\\b' ? text : text + suffix);
    const searches = fc.array(quantified, { minLength: 1, maxLength: 6 }).map((parts) => parts.join(''));
    const line = fc.array(fc.constantFrom('a', 'b', 'A', 'B', '-', '_', '.', '1', ' ', ']', '{'), { maxLength: 14 }).map((parts) => parts.join(''));
    let costly = 0;
    await fc.assert(
      fc.property(searches, fc.array(line, { minLength: 3, maxLength: 3 }), (search, lines) => {
        const matcher = compileLogMatcher(search, true);
        if (matcher.regexError) return;
        if (matcher.linear) costly += 1;
        for (const text of lines) {
          const expected = [...text.matchAll(new RegExp(search, 'gi'))].filter((match) => match[0]).map((match) => [match.index, match.index + match[0].length]);
          expect(findTextMatches(text, matcher).map((range) => [range.start, range.end]), `${search} on ${text}`).to.deep.equal(expected);
          expect(matcher.testPattern!.test(text), `${search} on ${text}`).to.equal(new RegExp(search, 'i').test(text));
        }
      }),
      propertyRuns(1_500),
    );
    expect(costly).to.be.greaterThan(50);
  });

  it('no admitted search holds the page on one line of the greatest length', () => {
    const run = 'a'.repeat(4_000);
    for (const search of ['a+a{0,30}!', 'a{0,30}a{0,30}a{0,30}!', 'a{0,99}a{0,99}!', '\\w{0,30}[\\w-.]{0,30}\\w{0,30}!']) {
      const matcher = compileLogMatcher(search, true);
      expect(matcher.regexError, search).to.equal(false);
      const start = performance.now();
      expect(matcher.testPattern!.test(run), search).to.equal(false);
      expect(findTextMatches(run, matcher).length, search).to.equal(0);
      const late = findTextMatches(`${run} aaa! b aa!`, matcher).map((range) => `${run} aaa! b aa!`.slice(range.start, range.end).trim());
      expect(late, search).to.deep.equal(['aaa!', 'aa!']);
      expect(performance.now() - start, search).to.be.lessThan(500);
    }
  });

  it('a plain search finds and marks text far into a long message', () => {
    const message = `${'x'.repeat(5_000)}Timeout`;
    const matcher = compileLogMatcher('timeout', false);
    expect(textMatchesQuery(message, matcher)).to.equal(true);
    expect(matchesLogRecord(normalizeLogEntry({ message }, 0)!, new Set(), matcher)).to.equal(true);
    expect(findTextMatches(message, matcher)).to.deep.equal([{ start: 5_000, end: 5_007 }]);
  });

  it('normalizeLogLevels always returns unique canonical LyraLogLevel values', async () => {
    await fc.assert(
      fc.property(fc.array(fc.oneof(fc.constantFrom(...LOG_LEVELS), fc.string({ maxLength: 12 })), { maxLength: 20 }), (raw) => {
        const result = normalizeLogLevels(raw);
        expect(new Set(result).size).to.equal(result.length);
        for (const item of result) {
          expect(LOG_LEVELS.includes(item)).to.equal(true);
        }
      }),
      propertyRuns(),
    );
  });

  it('normalizeLogEntry, extractFieldRows, and exportRecordsToJsonl always produce valid bounded outputs', async () => {
    const levelArb = fc.option(fc.constantFrom(...LOG_LEVELS), { nil: undefined });
    const entryArb = fc.record({
      id: fc.option(fc.string({ maxLength: 20 }), { nil: undefined }),
      level: levelArb,
      source: fc.option(fc.string({ maxLength: 20 }), { nil: undefined }),
      message: fc.string({ maxLength: 80 }),
      fields: fc.option(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), fc.oneof(fc.string({ maxLength: 20 }), fc.integer(), fc.boolean(), fc.constant(null)), {
          maxKeys: 8,
        }),
        { nil: undefined },
      ),
    });

    await fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 10 }), (entries) => {
        const normalized: NormalizedLogRecord[] = [];
        for (let i = 0; i < entries.length; i += 1) {
          const rec = normalizeLogEntry(entries[i], i + 1);
          expect(rec !== null).to.equal(true);
          normalized.push(rec!);
          const tree = extractFieldRows(rec!.fields, 'Circular');
          expect(tree.rows.length).to.be.at.most(MAX_FIELD_ROWS);
        }
        const jsonl = exportRecordsToJsonl(normalized);
        if (normalized.length === 0) {
          expect(jsonl).to.equal('');
        } else {
          const lines = jsonl.split('\n');
          expect(lines.length).to.equal(normalized.length);
          for (const line of lines) {
            expect(() => JSON.parse(line)).to.not.throw();
          }
        }
      }),
      propertyRuns(),
    );
  });
});

it('finds and marks a part of a Greek word that ends in a capital sigma', () => {
  const matcher = compileLogMatcher('ΟΣ', false);
  const record = normalizeLogEntry({ message: 'ΟΣΟ' }, 0)!;
  expect(matchesLogRecord(record, new Set(), matcher)).to.equal(true);
  expect(findTextMatches('ΟΣΟ', matcher)).to.deep.equal([{ start: 0, end: 2 }]);
});
