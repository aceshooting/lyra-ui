import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { formatNumber } from '../utilities/format.js';

it('places the decimal point in integer minor units without dropping digits', async () => {
  await fc.assert(fc.property(fc.bigInt({ min: -(10n ** 40n), max: 10n ** 40n }), fc.integer({ min: 0, max: 12 }), (amount, scale) => {
    const digits = (amount < 0n ? -amount : amount).toString().padStart(scale + 1, '0');
    const unsigned = scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits;
    const expected = (amount < 0n ? '-' : '') + unsigned;
    const options = { minorUnits: scale, useGrouping: false, minimumFractionDigits: scale, maximumFractionDigits: scale };
    expect(formatNumber(amount, 'en', options)).to.equal(expected);
    expect(formatNumber(amount.toString(), 'en', options)).to.equal(expected);
  }), propertyRuns());
});
