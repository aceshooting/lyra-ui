import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  formatPeriodValue,
  isoDayFromNumber,
  isoDayNumber,
  parsePeriodValue,
  periodLengthDays,
  shiftPeriod,
  type LyraPeriod,
} from './period-picker-value.js';

// Day numbers of 0001-01-01 and 9998-12-31, leaving a year of margin for whole periods.
const FIRST_DAY = Date.UTC(2000, 0, 1) / 86_400_000 - 730_119;
const LAST_DAY = Date.UTC(2000, 0, 1) / 86_400_000 + 2_921_573;

const dayArb = fc.integer({ min: FIRST_DAY, max: LAST_DAY }).map((n) => isoDayFromNumber(n)!);
const fdowArb = fc.integer({ min: 0, max: 6 });
const granularityArb = fc.constantFrom('year', 'month', 'week', 'day', 'custom' as const);

/** Independent oracle: the weekday of an ISO day through the platform's own calendar. */
function weekdayOf(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

function periodArb(): fc.Arbitrary<{ period: LyraPeriod; fdow: number }> {
  return fc.tuple(granularityArb, dayArb, dayArb, fdowArb).map(([granularity, a, b, fdow]) => {
    const text = granularity === 'custom' ? `custom:${a}/${b}` : `${granularity}:${a}`;
    return { period: parsePeriodValue(text, fdow)!, fdow };
  });
}

describe('period-picker value properties', () => {
  it('never throws on arbitrary text and canonical strings round trip', async () => {
    await fc.assert(
      fc.property(fc.string(), fdowArb, (text, fdow) => {
        const period = parsePeriodValue(text, fdow);
        if (period === null) return;
        const canonical = formatPeriodValue(period);
        expect(parsePeriodValue(canonical, fdow), canonical).to.deep.equal(period);
      }),
      propertyRuns(),
    );
  });

  it('builds whole periods whose bounds contain the parsed day', async () => {
    await fc.assert(
      fc.property(granularityArb, dayArb, fdowArb, (granularity, day, fdow) => {
        if (granularity === 'custom') return;
        const period = parsePeriodValue(`${granularity}:${day}`, fdow);
        expect(period, day).to.not.equal(null);
        const { start, end } = period!;
        expect(start! <= day && day <= end!, `${start} ${day} ${end}`).to.equal(true);
        if (granularity === 'year') expect([start!.slice(5), end!.slice(5)]).to.deep.equal(['01-01', '12-31']);
        if (granularity === 'month') {
          expect(start!.slice(8)).to.equal('01');
          expect(isoDayFromNumber(isoDayNumber(end!)! + 1)!.slice(8)).to.equal('01');
        }
        if (granularity === 'week') {
          expect(weekdayOf(start!)).to.equal(fdow);
          expect(periodLengthDays(period)).to.equal(7);
        }
        if (granularity === 'day') expect(start).to.equal(end);
      }),
      propertyRuns(),
    );
  });

  it('steps are contiguous, keep the granularity and invert exactly', async () => {
    await fc.assert(
      fc.property(periodArb(), ({ period, fdow }) => {
        const next = shiftPeriod(period, 1, fdow);
        if (!next) return;
        expect(next.granularity).to.equal(period.granularity);
        expect(isoDayNumber(next.start!)).to.equal(isoDayNumber(period.end!)! + 1);
        if (period.granularity === 'custom') expect(periodLengthDays(next)).to.equal(periodLengthDays(period));
        expect(shiftPeriod(next, -1, fdow)).to.deep.equal(period);
      }),
      propertyRuns(),
    );
  });

  it('a multi-step shift equals repeated single steps', async () => {
    await fc.assert(
      fc.property(periodArb(), fc.integer({ min: -3, max: 3 }), ({ period, fdow }, steps) => {
        let walked: LyraPeriod | null = period;
        for (let i = 0; i < Math.abs(steps) && walked; i++) walked = shiftPeriod(walked, Math.sign(steps), fdow);
        const jumped = steps === 0 ? period : shiftPeriod(period, steps, fdow);
        if (walked && jumped) expect(jumped).to.deep.equal(walked);
      }),
      propertyRuns(),
    );
  });
});
