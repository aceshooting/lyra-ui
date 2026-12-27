import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { DAY_MS, dayOfWeek } from '../../../internal/calendar-event-time.js';
import { TIME_SCALE_UNITS, addWall, floorWall, scaleTiers, unitMs, wallTicks, type TimeScaleUnit } from './time-scale.js';

const unit = fc.constantFrom(...TIME_SCALE_UNITS);
/** Wall-clock milliseconds between 1900 and 2200. */
const wall = fc.integer({ min: -25_567 * DAY_MS, max: 84_000 * DAY_MS });
const firstDay = fc.integer({ min: 0, max: 6 });

describe('time scale properties', () => {
  it('floors to a unit boundary at or before the time, and the next boundary is after it', async () => {
    await fc.assert(fc.property(wall, unit, firstDay, (time, scale, first) => {
      const floor = floorWall(time, scale, first);
      expect(floor <= time).to.equal(true);
      expect(addWall(floor, scale, 1) > time).to.equal(true);
      expect(floorWall(floor, scale, first)).to.equal(floor);
    }), propertyRuns());
  });

  it('steps by whole units monotonically and round-trips', async () => {
    await fc.assert(fc.property(wall, unit, firstDay, fc.integer({ min: -40, max: 40 }), (time, scale, first, count) => {
      const floor = floorWall(time, scale, first);
      const moved = addWall(floor, scale, count);
      expect(Math.sign(moved - floor)).to.equal(Math.sign(count));
      expect(addWall(moved, scale, -count)).to.equal(floor);
      expect(floorWall(moved, scale, first)).to.equal(moved);
    }), propertyRuns());
  });

  it('produces contiguous ticks covering the span', async () => {
    await fc.assert(fc.property(wall, fc.integer({ min: 1, max: 30 }), unit, firstDay, (from, units, scale, first) => {
      const to = from + units * unitMs(scale);
      const ticks = wallTicks(from, to, scale, first);
      expect(ticks[0]!.start <= from).to.equal(true);
      expect(ticks[ticks.length - 1]!.end >= to).to.equal(true);
      // One assertion per run: an hourly scale yields thousands of ticks, too many to assert one by one.
      const broken = ticks.findIndex((tick, index) =>
        Number.isNaN(new Date(tick.start).getTime()) || Number.isNaN(new Date(tick.end).getTime()) ||
        tick.end <= tick.start || (index > 0 && tick.start !== ticks[index - 1]!.end));
      expect(broken).to.equal(-1);
    }), propertyRuns());
  });

  it('caps the tick count', () => {
    expect(wallTicks(0, 10_000 * DAY_MS, 'hour', 0, 50)).to.have.length(50);
  });

  it('starts weeks on the requested day and pairs coarser major tiers', async () => {
    await fc.assert(fc.property(wall, firstDay, (time, first) => {
      expect(dayOfWeek(floorWall(time, 'week', first) / DAY_MS)).to.equal(first);
    }), propertyRuns());
    const order: readonly TimeScaleUnit[] = TIME_SCALE_UNITS;
    for (const scale of order) {
      const { major, minor } = scaleTiers(scale);
      expect(unitMs(major) >= unitMs(minor), scale).to.equal(true);
    }
  });

  it('floors calendar units to their first day', () => {
    const wallOfDate = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m, d, h);
    expect(floorWall(wallOfDate(2026, 4, 17, 13), 'month', 0)).to.equal(wallOfDate(2026, 4, 1));
    expect(floorWall(wallOfDate(2026, 4, 17, 13), 'quarter', 0)).to.equal(wallOfDate(2026, 3, 1));
    expect(floorWall(wallOfDate(2026, 4, 17, 13), 'year', 0)).to.equal(wallOfDate(2026, 0, 1));
    expect(floorWall(wallOfDate(2026, 4, 17, 13), 'hour', 0)).to.equal(wallOfDate(2026, 4, 17, 13));
    expect(addWall(wallOfDate(2026, 0, 1), 'month', 13)).to.equal(wallOfDate(2027, 1, 1));
  });

  it('keeps ticks valid, contiguous and covering at both ends of the date range', async () => {
    const max = 8_640_000_000_000_000;
    const span = fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 800 * DAY_MS }), fc.integer({ min: 1, max: 800 * DAY_MS }));
    await fc.assert(fc.property(span, unit, firstDay, ([early, inset, length], scale, first) => {
      const from = early ? -max + inset : Math.max(max - inset - length, -max);
      const to = from + length;
      const ticks = wallTicks(from, to, scale, first, 100_000);
      expect(ticks[0]!.start <= from).to.equal(true);
      expect(ticks[ticks.length - 1]!.end >= to).to.equal(true);
      // One assertion per run: an hourly scale yields thousands of ticks, too many to assert one by one.
      const broken = ticks.findIndex((tick, index) =>
        Number.isNaN(new Date(tick.start).getTime()) || Number.isNaN(new Date(tick.end).getTime()) ||
        tick.end <= tick.start || (index > 0 && tick.start !== ticks[index - 1]!.end));
      expect(broken).to.equal(-1);
    }), propertyRuns());
    // The first month is cut short by the earliest date, the next one starts on its first day.
    expect(wallTicks(-max, -max + 20 * DAY_MS, 'month', 0)[0]!.end).to.equal(-max + 11 * DAY_MS);
  });
});

it('draws no ticks for a range that is not finite or starts at the last representable date', () => {
  expect(wallTicks(Number.NaN, 0, 'day', 1)).to.deep.equal([]);
  expect(wallTicks(0, Number.POSITIVE_INFINITY, 'day', 1)).to.deep.equal([]);
  expect(wallTicks(8.64e15, 8.64e15, 'day', 1)).to.deep.equal([]);
});
