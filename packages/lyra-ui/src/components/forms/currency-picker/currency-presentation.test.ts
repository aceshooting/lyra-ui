import { expect } from '@open-wc/testing';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { DEFAULT_CURRENCY_ENTRIES } from './currency-catalog.js';
import { resolveCurrencyPresentation } from './currency-presentation.js';

// A retried attempt must start from an unresolved locale, or a warm presentation cache hides the regression.
const coldLocales = ['mt-MT', 'ga-IE', 'cy-GB', 'eu-ES', 'gl-ES'];

it('resolves a new locale without evicting shared number formatters', () => {
  const shared = getNumberFormat('en', { style: 'percent', maximumFractionDigits: 3 });
  resolveCurrencyPresentation(DEFAULT_CURRENCY_ENTRIES, coldLocales.shift()!);
  getNumberFormat('en');
  expect(getNumberFormat('en', { style: 'percent', maximumFractionDigits: 3 }) === shared).to.equal(true);
});

describe('currency presentation cache keys', () => {
  it('shares one memoized presentation across equivalent locale spellings and bounds hostile ones', () => {
    const prototype = Intl.DisplayNames.prototype;
    const original = prototype.of;
    let calls = 0;
    prototype.of = function (this: Intl.DisplayNames, code: string) {
      calls += 1;
      return original.call(this, code);
    };
    try {
      const entries = [{ code: 'EUR' }];
      resolveCurrencyPresentation(entries, 'lt-LT');
      const warm = calls;
      expect(warm).to.be.above(0);
      resolveCurrencyPresentation(entries, 'lt_LT');
      resolveCurrencyPresentation(entries, ' lt-lt ');
      expect(calls).to.equal(warm);
      const hostile = `${'x'.repeat(4096)}-invalid`;
      const [row] = resolveCurrencyPresentation(entries, hostile);
      expect(row!.code).to.equal('EUR');
    } finally {
      prototype.of = original;
    }
  });

});

describe('currency presentation cache keys', () => {
  it('keeps no entry for a valid locale longer than the cacheable limit', () => {
    const long = `en-x-${Array.from({ length: 80 }, () => 'abcdefgh').join('-')}`;
    const prototype = Intl.NumberFormat.prototype;
    const original = prototype.formatToParts;
    let calls = 0;
    prototype.formatToParts = function (this: Intl.NumberFormat, value?: number | bigint) {
      calls += 1;
      return original.call(this, value as number);
    };
    try {
      resolveCurrencyPresentation([{ code: 'EUR' }], long);
      const first = calls;
      expect(first).to.be.above(0);
      const [row] = resolveCurrencyPresentation([{ code: 'EUR' }], long);
      expect(calls).to.equal(first * 2);
      expect(row!.symbol).to.equal('€');
    } finally {
      prototype.formatToParts = original;
    }
  });
});

it('keeps resolving codes after the memo reaches its limit', () => {
  const letters = 'ABCDEFGHIJK'.split('');
  const codes = letters.flatMap(a => letters.flatMap(b => letters.map(c => ({ code: a + b + c }))));
  const rows = resolveCurrencyPresentation(codes, 'en');
  expect(rows.length).to.equal(codes.length);
  expect(resolveCurrencyPresentation([{ code: 'AAA' }], 'en')[0]!.symbol).to.equal(rows[0]!.symbol);
});
