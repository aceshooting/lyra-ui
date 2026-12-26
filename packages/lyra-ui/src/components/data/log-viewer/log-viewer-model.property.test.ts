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
  normalizeLogEntry,
  normalizeLogLevels,
  type NormalizedLogRecord,
} from './log-viewer-model.js';

describe('log-viewer-model properties', () => {
  it('compileLogMatcher and findTextMatches never throw or produce out-of-bounds/overlapping ranges', () => {
    fc.assert(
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

  it('every admitted search finishes quickly on a line built to make it backtrack', () => {
    const atom = fc.constantFrom('a', 'A', 'aA', 'AAAAAAAA', 'aAaAaAaA', '[ab]', '\\w', '.', '(a|aA)', '(?:A|b)', '(a)');
    const quantifier = fc.constantFrom('', '', '?', '{0,5}', '{0,25}', '{1,40}', '{0,99}', '+', '*');
    const searches = fc.array(fc.tuple(atom, quantifier), { minLength: 1, maxLength: 12 })
      .map((parts) => `${parts.map(([text, suffix]) => text + suffix).join('')}!`);
    const line = 'a'.repeat(400);
    fc.assert(
      fc.property(searches, (search) => {
        const matcher = compileLogMatcher(search, true);
        const start = performance.now();
        expect(findTextMatches(line, matcher).length).to.equal(0);
        expect(performance.now() - start, search).to.be.lessThan(1_000);
      }),
      propertyRuns(1_000),
    );
  });

  it('normalizeLogLevels always returns unique canonical LyraLogLevel values', () => {
    fc.assert(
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

  it('normalizeLogEntry, extractFieldRows, and exportRecordsToJsonl always produce valid bounded outputs', () => {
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

    fc.assert(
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
