import { expect } from '@open-wc/testing';
import {
  formatPeriodValue,
  normalizePeriod,
  parsePeriodValue,
  periodLengthDays,
  shiftPeriod,
} from './period-picker-value.js';
import { isoWeekNumber } from '../../../internal/calendar-date.js';

const MON = 1;
const SUN = 0;

describe('period-picker value helpers', () => {
  it('returns null rather than an unparseable date for steps beyond the Date range', () => {
    const day = parsePeriodValue('day:2026-01-01');
    const custom = parsePeriodValue('custom:2026-01-01/2026-01-10');
    expect([shiftPeriod(day, 1e9), shiftPeriod(day, -1e9), shiftPeriod(custom, 1e9)]).to.deep.equal([null, null, null]);
  });

  it('parses every canonical form', () => {
    expect(parsePeriodValue('all')).to.deep.equal({ granularity: 'all', start: null, end: null });
    expect(parsePeriodValue('year:2026')).to.deep.equal({ granularity: 'year', start: '2026-01-01', end: '2026-12-31' });
    expect(parsePeriodValue('month:2026-02')).to.deep.equal({ granularity: 'month', start: '2026-02-01', end: '2026-02-28' });
    expect(parsePeriodValue('month:2024-02')!.end).to.equal('2024-02-29');
    expect(parsePeriodValue('week:2026-11-23', MON)).to.deep.equal({ granularity: 'week', start: '2026-11-23', end: '2026-11-29' });
    expect(parsePeriodValue('day:2026-11-30')).to.deep.equal({ granularity: 'day', start: '2026-11-30', end: '2026-11-30' });
    expect(parsePeriodValue('custom:2026-01-05/2026-03-01')).to.deep.equal({
      granularity: 'custom',
      start: '2026-01-05',
      end: '2026-03-01',
    });
  });

  it('parses leniently: case, whitespace, aliases, finer dates and bare forms', () => {
    expect(formatPeriodValue(parsePeriodValue('  MONTH : 2026-11 '))).to.equal('month:2026-11');
    expect(formatPeriodValue(parsePeriodValue('Monthly:2026-11-17'))).to.equal('month:2026-11');
    expect(formatPeriodValue(parsePeriodValue('year:2026-11-05'))).to.equal('year:2026');
    expect(formatPeriodValue(parsePeriodValue('week:2026-11-26', MON))).to.equal('week:2026-11-23');
    expect(formatPeriodValue(parsePeriodValue('week:2026-11-26', SUN))).to.equal('week:2026-11-22');
    expect(formatPeriodValue(parsePeriodValue('week:2026-11-23/2026-11-29', MON))).to.equal('week:2026-11-23');
    expect(formatPeriodValue(parsePeriodValue('range:2026-03-01/2026-01-05'))).to.equal('custom:2026-01-05/2026-03-01');
    expect(formatPeriodValue(parsePeriodValue('ALL'))).to.equal('all');
    expect(formatPeriodValue(parsePeriodValue('2026'))).to.equal('year:2026');
    expect(formatPeriodValue(parsePeriodValue('2026-11'))).to.equal('month:2026-11');
    expect(formatPeriodValue(parsePeriodValue('2026-11-30'))).to.equal('day:2026-11-30');
    expect(formatPeriodValue(parsePeriodValue('2026-01-05/2026-03-01'))).to.equal('custom:2026-01-05/2026-03-01');
  });

  it('rejects unreadable text as null', () => {
    for (const text of [
      '',
      '   ',
      'month',
      'month:',
      'month:2026-13',
      'month:2026',
      'day:2026-02-30',
      'day:2026-11-01/2026-11-02',
      'year:26',
      'week:2026-11-23/2026-02-31',
      'week:2026-11-23/',
      'quarter:2026-Q1',
      'custom:2026-01-05/nope',
      'custom:a/b/c',
      'all:2026',
      'constructor:2026',
      '2026-11-30/2026-12-01/2026-12-02',
    ]) {
      expect(parsePeriodValue(text), text).to.equal(null);
    }
    expect(parsePeriodValue(undefined)).to.equal(null);
    expect(parsePeriodValue(42)).to.equal(null);
    expect(formatPeriodValue(null)).to.equal('');
  });

  it('normalizes period objects', () => {
    expect(formatPeriodValue(normalizePeriod({ granularity: 'month', start: '2026-11-17', end: 'ignored' }))).to.equal('month:2026-11');
    expect(formatPeriodValue(normalizePeriod({ granularity: 'custom', start: '2026-02-01', end: '2026-01-01' }))).to.equal(
      'custom:2026-01-01/2026-02-01',
    );
    expect(formatPeriodValue(normalizePeriod({ granularity: 'all', start: null, end: null }))).to.equal('all');
    for (const granularity of ['range', 'CUSTOM']) {
      expect(formatPeriodValue(normalizePeriod({ granularity, start: '2026-01-01', end: '2026-01-20' }))).to.equal('custom:2026-01-01/2026-01-20');
    }
    expect(formatPeriodValue(normalizePeriod({ granularity: 'All' }))).to.equal('all');
    expect(normalizePeriod({ granularity: 'toString', start: '2026-01-01' })).to.equal(null);
    expect(normalizePeriod({ granularity: 'custom', start: '2026-01-01' })).to.equal(null);
    expect(normalizePeriod(null)).to.equal(null);
    expect(normalizePeriod('month:2026-11')).to.equal(null);
  });

  it('steps by the period length', () => {
    const step = (text: string, steps: number, fdow = MON): string => formatPeriodValue(shiftPeriod(parsePeriodValue(text, fdow), steps, fdow));
    expect(step('year:2026', 1)).to.equal('year:2027');
    expect(step('month:2026-12', 1)).to.equal('month:2027-01');
    expect(step('month:2026-01', -1)).to.equal('month:2025-12');
    expect(step('month:2026-01', -13)).to.equal('month:2024-12');
    expect(step('week:2026-11-23', 1)).to.equal('week:2026-11-30');
    expect(step('week:2026-11-22', -1, SUN)).to.equal('week:2026-11-15');
    expect(step('day:2026-12-31', 1)).to.equal('day:2027-01-01');
    expect(step('custom:2026-01-01/2026-01-10', 1)).to.equal('custom:2026-01-11/2026-01-20');
    expect(step('custom:2026-01-11/2026-01-20', -1)).to.equal('custom:2026-01-01/2026-01-10');
    expect(shiftPeriod(parsePeriodValue('all'), 1)).to.equal(null);
    expect(shiftPeriod(null, 1)).to.equal(null);
    expect(shiftPeriod(parsePeriodValue('year:9999'), 1)).to.equal(null);
    expect(shiftPeriod(parsePeriodValue('day:0000-01-01'), -1)).to.equal(null);
    expect(periodLengthDays(parsePeriodValue('custom:2026-01-01/2026-01-10'))).to.equal(10);
    expect(periodLengthDays(parsePeriodValue('all'))).to.equal(undefined);
  });

  it('numbers ISO weeks like the date picker week column', () => {
    expect(isoWeekNumber(2026, 11, 23)).to.equal(48);
    expect(isoWeekNumber(2027, 1, 1)).to.equal(53);
    expect(isoWeekNumber(2026, 1, 1)).to.equal(1);
    expect(isoWeekNumber(2024, 12, 30)).to.equal(1);
  });
});
