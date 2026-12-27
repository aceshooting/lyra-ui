import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { timeStepMismatch } from './time-step.js';

it('tests the same millisecond grid on either side of the base', async () => {
  await fc.assert(fc.property(
    fc.integer({ min: -2_000_000_000, max: 2_000_000_000 }),
    fc.integer({ min: 2, max: 60_000 }),
    fc.integer({ min: -100_000, max: 100_000 }),
    (base, interval, multiple) => {
      const value = base + interval * multiple;
      expect(timeStepMismatch(value, base, interval / 1000)).to.equal(false);
      expect(timeStepMismatch(value + 1, base, interval / 1000)).to.equal(true);
      expect(timeStepMismatch(value + 1, base, 'any')).to.equal(false);
    },
  ), propertyRuns());
});
