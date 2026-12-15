import { expect } from '@open-wc/testing';
import { compareNullable, normalizeSortValue } from './sort-compare.js';

describe('sort-compare', () => {
  it('folds missing values including invalid dates', () => {
    for (const v of [null, undefined, NaN, Infinity, -Infinity, new Date(NaN)]) {
      expect(normalizeSortValue(v)).to.equal(null);
    }
    const validDate = new Date(1000);
    expect(normalizeSortValue(validDate) === validDate).to.equal(true);
    expect(normalizeSortValue(0)).to.equal(0);
    expect(normalizeSortValue('')).to.equal('');
  });
  it('puts nulls and invalid dates last in both directions across types', () => {
    expect(compareNullable(null, 1, 1, 'en')).to.equal(1);
    expect(compareNullable(null, 1, -1, 'en')).to.equal(1);
    expect(compareNullable(1, undefined, -1, 'en')).to.equal(-1);
    expect(compareNullable(null, NaN, 1, 'en')).to.equal(0);
    expect(compareNullable(new Date(NaN), 'zzz', 1, 'en')).to.equal(1);
    expect(compareNullable(new Date(NaN), 'zzz', -1, 'en')).to.equal(1);
    expect(compareNullable('aaa', new Date(NaN), -1, 'en')).to.equal(-1);
    expect(compareNullable(new Date(NaN), null, 1, 'en')).to.equal(0);
    expect(compareNullable(new Date(NaN), undefined, -1, 'en')).to.equal(0);
  });
  it('orders numbers, mixed types and strings with numeric collation and never returns -0 on ties', () => {
    expect(compareNullable(2, 10, 1, 'en')).to.be.lessThan(0);
    expect(compareNullable(2, 10, -1, 'en')).to.be.greaterThan(0);
    expect(compareNullable('item2', 'item10', 1, 'en')).to.be.lessThan(0);
    expect(compareNullable(5, 'abc', 1, 'en')).to.be.lessThan(0);
    expect(Object.is(compareNullable('same', 'same', -1, 'en'), 0)).to.equal(true);
    expect(Object.is(compareNullable(5, 5, -1, 'en'), 0)).to.equal(true);
    expect(Object.is(compareNullable(5n, 5n, -1, 'en'), 0)).to.equal(true);
    expect(Object.is(compareNullable(new Date(1000), new Date(1000), -1, 'en'), 0)).to.equal(true);
  });
  it('is locale aware and caches numeric collators without repeated option-bag reflection', () => {
    expect(compareNullable('z', 'ä', 1, 'sv')).to.be.lessThan(0);
    expect(compareNullable('z', 'ä', 1, 'de')).to.be.greaterThan(0);

    // Warm both locales, then assert repeated comparisons avoid getCollator's descriptor reflection.
    const originalDescriptor = Object.getOwnPropertyDescriptor;
    let descriptorReads = 0;
    Object.getOwnPropertyDescriptor = ((...args: Parameters<typeof Object.getOwnPropertyDescriptor>) => {
      descriptorReads += 1;
      return originalDescriptor(...args);
    }) as typeof Object.getOwnPropertyDescriptor;
    try {
      for (let i = 0; i < 20; i += 1) {
        expect(compareNullable('z', 'ä', 1, 'sv')).to.be.lessThan(0);
        expect(compareNullable('z', 'ä', 1, 'de')).to.be.greaterThan(0);
        expect(compareNullable('item2', 'item10', 1, 'en')).to.be.lessThan(0);
      }
      expect(descriptorReads, 'cached collator lookups must not re-inspect options').to.equal(0);
    } finally {
      Object.getOwnPropertyDescriptor = originalDescriptor;
    }

    // Overlong malformed locale strings still resolve safely without throwing.
    expect(compareNullable('item2', 'item10', 1, 'x'.repeat(600))).to.be.lessThan(0);
  });
});
