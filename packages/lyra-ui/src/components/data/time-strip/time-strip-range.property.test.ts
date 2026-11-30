import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { clipTimeStripRange } from './time-strip-range.js';

const coordinate = fc.integer({ min: -10_000, max: 10_000 });

it('clips intervals to the intersection and represents it by bounded axis fractions', () => {
  fc.assert(fc.property(coordinate, coordinate, coordinate, coordinate, (start, end, lower, upper) => {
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

it('preserves placement when translating and uniformly scaling the axis', () => {
  fc.assert(fc.property(coordinate, coordinate, fc.integer({ min: 1, max: 10_000 }),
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
