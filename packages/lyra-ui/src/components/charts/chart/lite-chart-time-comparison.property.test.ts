import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { nearestTimeSample, timeBandPath } from './lite-chart-time-comparison.js';

function curve(start: number, end: number, y: number) {
  return { samples: [start, end].map((x, sourceIndex) => ({ x, y, sourceIndex, breakBefore: sourceIndex === 0 })) };
}

it('intersects independent signed timestamp intervals and never extrapolates either bound', async () => {
  const instant = fc.integer({ min: -10_000, max: 10_000 });
  await fc.assert(fc.property(instant, instant, instant, instant, (a, b, c, d) => {
    const low = curve(Math.min(a, b), Math.max(a, b), -2);
    const high = curve(Math.min(c, d), Math.max(c, d), 3);
    const start = Math.max(Math.min(a, b), Math.min(c, d)), end = Math.min(Math.max(a, b), Math.max(c, d));
    const path = timeBandPath(low, high, n => n, Math.round);
    expect(path).to.equal(start < end ? `M${start},-2L${end},-2L${end},3L${start},3Z` : '');
  }), propertyRuns());
});

it('returns the nearest eligible timestamp and retains source order for ties', async () => {
  await fc.assert(fc.property(fc.array(fc.integer({ min: -1000, max: 1000 }), { maxLength: 40 }),
    fc.integer({ min: -1500, max: 1500 }), fc.nat(300), (timestamps, time, tolerance) => {
      const samples = timestamps.map((x, sourceIndex) => ({ x, y: sourceIndex, sourceIndex, breakBefore: false }));
      const eligible = samples.filter(point => Math.abs(point.x - time) <= tolerance)
        .sort((a, b) => Math.abs(a.x - time) - Math.abs(b.x - time));
      expect(nearestTimeSample({ samples }, time, tolerance)).to.equal(eligible[0]);
    }), propertyRuns());
});
