import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { polarBoundaries, polarSampleRows, polarSector } from './lite-chart-polar.js';

it('partitions the full circle into proportional nonnegative shares and conserves both endpoints', async () => {
  await fc.assert(fc.property(fc.array(fc.oneof(fc.integer({ min: -1000, max: 1000 }), fc.constant(null))), values => {
    const bounds = polarBoundaries(values);
    const total = values.reduce<number>((sum, value) => sum + Math.max(0, value ?? 0), 0);
    expect(bounds[0]).to.equal(0);
    expect(bounds.at(-1)).to.equal(total ? 1 : 0);
    const rows = values.length > 1 ? [0, values.length - 1] : values.map((_, index) => index);
    const sample = polarSampleRows(rows, bounds);
    expect(sample.length).to.equal(rows.length);
    expect([...new Set(sample)].sort((a, b) => a - b)).to.deep.equal(sample);
    expect(sample.some(index => (values[index] ?? 0) > 0)).to.equal(total > 0);
    for (const [index, value] of values.entries()) {
      const start = bounds[index]!;
      const end = bounds[index + 1]!;
      expect(end - start).to.be.closeTo(total ? Math.max(0, value ?? 0) / total : 0, 1e-12);
      if (end > start) {
        const sector = polarSector(start, end, 100, 50, 50, 25);
        expect(sector.x).to.be.within(50, 150);
        expect(sector.d).not.to.match(/NaN|Infinity/);
      }
    }
  }), propertyRuns());
});
