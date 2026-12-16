import { expect } from '@open-wc/testing';
import { formatPeriodValue, isoDayFromNumber, normalizePeriod, parsePeriodValue, shiftPeriod, type LyraPeriod } from './period-picker-value.js';

const broken = (value: Partial<Record<keyof LyraPeriod, unknown>>): LyraPeriod => value as unknown as LyraPeriod;

describe('period values from untrusted input', () => {
  it('reads a one-day custom period and rejects an "all" period with a body', () => {
    expect(formatPeriodValue(parsePeriodValue('custom:2026-03-04'))).to.equal('custom:2026-03-04/2026-03-04');
    expect(parsePeriodValue('all:2026')).to.equal(null);
    expect(formatPeriodValue(parsePeriodValue('all:'))).to.equal('all');
  });

  it('treats a non-finite first day of week as Sunday', () => {
    expect(parsePeriodValue('week:2026-03-04', Number.NaN)).to.deep.equal(parsePeriodValue('week:2026-03-04', 0));
    expect(parsePeriodValue('week:2026-03-04', 8)).to.deep.equal(parsePeriodValue('week:2026-03-04', 1));
  });

  it('answers null or empty for incomplete period records and days', () => {
    expect(isoDayFromNumber(Number.NaN)).to.equal(null);
    expect(formatPeriodValue(broken({ granularity: 'year', start: null, end: null }))).to.equal('');
    expect(formatPeriodValue(broken({ granularity: 'year', start: '2026-01-01', end: null }))).to.equal('');
    expect(normalizePeriod({ granularity: 3, start: '2026-01-01' })).to.equal(null);
    expect(normalizePeriod({ granularity: 'year', start: 2026 })).to.equal(null);
    expect(normalizePeriod({ granularity: 'custom', start: '2026-01-01' })).to.equal(null);
    expect(shiftPeriod(broken({ granularity: 'day', start: 'soon', end: 'later' }), 1)).to.equal(null);
    expect(shiftPeriod(broken({ granularity: 'custom', start: '2026-01-01', end: 'later' }), 1)).to.equal(null);
  });
});
