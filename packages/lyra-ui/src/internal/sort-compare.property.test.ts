import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { compareNullable, normalizeSortValue } from './sort-compare.js';

const value = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  fc.constant(new Date(NaN)),
  fc.date({ min: new Date(-8.64e12), max: new Date(8.64e12), noInvalidDate: true }),
  fc.double(),
  fc.string({ maxLength: 6 }),
);

describe('sort-compare properties', () => {
  it('is antisymmetric and never returns -0', () => {
    fc.assert(
      fc.property(value, value, fc.constantFrom<1 | -1>(1, -1), (a, b, dir) => {
        const result = compareNullable(a, b, dir, 'en');
        expect(Object.is(result, -0)).to.equal(false);
        expect(Math.sign(result)).to.equal(-Math.sign(compareNullable(b, a, dir, 'en')) || 0);
      }),
      propertyRuns(),
    );
  });

  it('orders missing values (including invalid Date) strictly after every present value in both directions', () => {
    fc.assert(
      fc.property(value, fc.constantFrom<1 | -1>(1, -1), (v, dir) => {
        const normalized = normalizeSortValue(v);
        const againstNull = compareNullable(new Date(NaN), v, dir, 'en');
        expect(againstNull).to.equal(normalized === null ? 0 : 1);
      }),
      propertyRuns(),
    );
  });
});
