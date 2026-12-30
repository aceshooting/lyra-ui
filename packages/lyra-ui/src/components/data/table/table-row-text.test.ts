import { expect } from '@open-wc/testing';
import { createFilterStringifier, createRowFilterMatcher, isImmutableSearchRow } from './table-support.js';

const matches = (needle: string, locale: string, row: unknown): boolean =>
  createRowFilterMatcher(needle, locale, createFilterStringifier())(row);

it('treats a row whose own state cannot be read as mutable', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  expect(isImmutableSearchRow(revoked.proxy)).to.equal(false);
  expect(isImmutableSearchRow(Object.freeze({ name: 'Ada' }))).to.equal(true);
});

it('serializes big integers of class rows and escapes unusual keys and values', () => {
  class Account { readonly balance = 9007199254740993n; }
  const stringify = createFilterStringifier();
  expect(stringify(new Account())).to.equal('{"balance":"9007199254740993"}');
  expect(stringify({ 'a"b': 'c\\d', tab: 'x\ty' })).to.equal(JSON.stringify({ 'a"b': 'c\\d', tab: 'x\ty' }));
});

it('finds a needle in a column name of a flat row', () => {
  expect(matches('ame', 'en', { name: 7, other: 8 })).to.equal(true);
  expect(matches('ame', 'en', { nested: { name: 1 } })).to.equal(true);
  expect(matches('zzz', 'en', { name: 7 })).to.equal(false);
});

it('folds accented needles and accented cells alike', () => {
  expect(matches('λαμια', 'en', { city: 'ΛΑΜΊΑ' })).to.equal(true);
  expect(matches('orleans', 'en', { city: 'ORLÉANS' })).to.equal(true);
  expect(matches('orleans', 'en', { city: 'é' })).to.equal(false);
});

for (const locale of ['tr', 'tr-TR', 'az']) {
  it(`uses the dotless capital I of ${locale} instead of the ASCII shortcut`, () => {
    expect(matches('istanbul', locale, { city: 'ISTANBUL' })).to.equal(false);
    expect(matches('istanbul', locale, { city: '\u0130STANBUL' })).to.equal(true);
    expect(matches('istanbul', 'en', { city: 'ISTANBUL' })).to.equal(true);
  });
}

it('keeps every row for a needle made only of marks that folding removes', () => {
  // Trimming keeps a lone combining accent, and folding then leaves an empty needle.
  expect(matches('', 'en', {})).to.equal(true);
  expect(matches('', 'en', { city: 'Lyon' })).to.equal(true);
  expect(matches('', 'en', { count: 3 })).to.equal(true);
});
