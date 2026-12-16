import { expect } from '@open-wc/testing';
import { compareNullable } from './sort-compare.js';

it('keeps each locale’s order while switching between more locales than it remembers', () => {
  const locales = ['en', 'sv', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'cs', 'sk', 'hu', 'ro', 'tr', 'fi', 'et', 'lv', 'lt', 'hr'];
  for (let round = 0; round < 2; round += 1) {
    for (const locale of locales) {
      const expected = ['z2', 'ä', 'z10'].sort(new Intl.Collator(locale, { numeric: true }).compare);
      expect(['z10', 'ä', 'z2'].sort((a, b) => compareNullable(a, b, 1, locale)), locale).to.deep.equal(expected);
    }
  }
});

it('orders large integers exactly, in both directions', () => {
  const values = [9_007_199_254_740_993n, 9_007_199_254_740_992n, 9_007_199_254_740_993n, 1n];
  const sorted = (dir: 1 | -1) => [...values].sort((a, b) => compareNullable(a, b, dir, 'en')).map(String);
  expect(sorted(1)).to.deep.equal(['1', '9007199254740992', '9007199254740993', '9007199254740993']);
  expect(sorted(-1)).to.deep.equal(['9007199254740993', '9007199254740993', '9007199254740992', '1']);
  expect(compareNullable(1n, 1n, -1, 'en')).to.equal(0);
});
