import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { sampleCategoryWindow } from './chart-category-zoom.js';

it('keeps bounded, ordered source indices and the visible category endpoints', async () => {
  await fc.assert(fc.property(fc.integer({ min: 2, max: 400 }), fc.nat(399), fc.nat(399), fc.integer({ min: 2, max: 50 }),
    (count, a, b, budget) => {
      const startIndex = Math.min(a % count, b % count);
      const endIndex = Math.max(a % count, b % count);
      const { rows, sample, min, max } = sampleCategoryWindow({ startIndex, endIndex }, count, budget, [0], row => Math.sin(row));
      expect(rows.length).to.be.at.most(budget);
      expect(rows).to.deep.equal([...new Set(rows)].sort((left, right) => left - right));
      expect(rows[min]).to.equal(startIndex);
      expect(rows[max]).to.equal(endIndex);
      expect(rows.slice(min, max + 1)).to.deep.equal(sample);
    }), propertyRuns());
});
