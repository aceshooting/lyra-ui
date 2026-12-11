import { expect } from '@open-wc/testing';
import { formatScaledUnit } from './format.js';

describe('formatScaledUnit() input edges', () => {
  it('formats a whole quantity beyond the Number range without a fraction when no fraction digits are allowed', () => {
    const options = { unit: 'W', locale: 'de', maximumFractionDigits: 0, useGrouping: false };
    expect(formatScaledUnit(10n ** 400n, options)).to.equal((10n ** 388n).toString() + ' TW');
    expect(formatScaledUnit('1' + '0'.repeat(400), options)).to.equal((10n ** 388n).toString() + ' TW');
  });

  it('returns undefined for values that are not numeric text, numbers or bigints', () => {
    for (const value of [null, undefined, true, {}, [], Symbol('W')]) {
      expect(formatScaledUnit(value as never, { unit: 'W', locale: 'en' })).to.equal(undefined);
    }
  });

  it('returns undefined when a decimal exponent leaves the exact integer range', () => {
    expect(formatScaledUnit('1e-99999999999999999', { unit: 'W', locale: 'en' })).to.equal(undefined);
    expect(formatScaledUnit('1500e-3', { unit: 'W', locale: 'en' })).to.equal('1.5 W');
  });
});
