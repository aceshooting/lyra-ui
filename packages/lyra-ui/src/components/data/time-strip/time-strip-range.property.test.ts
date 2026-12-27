import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { clipTimeStripRange, packTimeStripLanes } from './time-strip-range.js';

const coordinate = fc.integer({ min: -10_000, max: 10_000 });

it('clips intervals to the intersection and represents it by bounded axis fractions', async () => {
  await fc.assert(fc.property(coordinate, coordinate, coordinate, coordinate, (start, end, lower, upper) => {
    const min = Math.min(lower, upper);
    const max = Math.max(lower, upper);
    const clipped = clipTimeStripRange(start, end, min, max);
    const expectedStart = Math.max(start, min);
    const expectedEnd = Math.min(end, max);
    if (expectedEnd <= expectedStart) {
      expect(clipped).to.equal(null);
      return;
    }
    expect(clipped?.start).to.equal(expectedStart);
    expect(clipped?.end).to.equal(expectedEnd);
    expect(clipped?.offset).to.be.within(0, 1);
    expect(clipped?.width).to.be.greaterThan(0);
    expect(clipped!.offset + clipped!.width).to.be.at.most(1 + Number.EPSILON);
    expect(min + clipped!.offset * (max - min)).to.be.closeTo(expectedStart, 1e-10);
    expect(clipped!.width * (max - min)).to.be.closeTo(expectedEnd - expectedStart, 1e-10);
  }), propertyRuns());
});

it('preserves placement when translating and uniformly scaling the axis', async () => {
  await fc.assert(fc.property(coordinate, coordinate, fc.integer({ min: 1, max: 10_000 }),
    fc.integer({ min: 1, max: 100 }), (anchor, shift, duration, scale) => {
      const start = anchor + duration / 4;
      const end = start + duration / 2;
      const a = clipTimeStripRange(start, end, anchor, anchor + duration);
      const b = clipTimeStripRange(start * scale + shift, end * scale + shift,
        anchor * scale + shift, (anchor + duration) * scale + shift);
      expect(b?.offset).to.equal(a?.offset);
      expect(b?.width).to.equal(a?.width);
    }), propertyRuns());
});

it('rejects non-finite endpoints and reversed axes', () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    expect(clipTimeStripRange(invalid, 2, 0, 3)).to.equal(null);
    expect(clipTimeStripRange(1, invalid, 0, 3)).to.equal(null);
    expect(clipTimeStripRange(1, 2, invalid, 3)).to.equal(null);
    expect(clipTimeStripRange(1, 2, 0, invalid)).to.equal(null);
  }
  expect(clipTimeStripRange(1, 2, 3, 0)).to.equal(null);
});

it('retains placement when the domain span exceeds the finite number range', () => {
  const max = Number.MAX_VALUE;
  expect(clipTimeStripRange(-max / 2, max / 2, -max, max)).to.deep.equal({
    start: -max / 2,
    end: max / 2,
    offset: 0.25,
    width: 0.5,
  });
});

it('packs each sorted interval into the first reusable lane, including ties and touching endpoints', async () => {
  const ranges = fc.array(fc.record({ start: fc.integer({ min: 0, max: 40 }), duration: fc.integer({ min: 1, max: 40 }) }));
  await fc.assert(fc.property(ranges, intervals => {
    const rows = intervals.map(({ start, duration }) => ({ range: { start, end: start + duration } }))
      .sort((a, b) => a.range.start - b.range.start);
    const ends: number[] = [];
    const expected = rows.map(({ range }) => {
      const first = ends.findIndex(end => end <= range.start);
      const lane = first < 0 ? ends.length : first;
      ends[lane] = range.end;
      return lane;
    });
    expect(packTimeStripLanes(rows)).to.deep.equal({ lanes: expected, count: Math.max(1, ends.length) });
  }), propertyRuns());
});
