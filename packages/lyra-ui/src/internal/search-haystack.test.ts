import { expect } from '@open-wc/testing';
import { createHaystackMemo, foldCase, foldCodeSearchText, foldSearchText, prepareNeedle } from './search-haystack.js';

describe('search haystacks', () => {
  it('folds once per identity and locale across needle changes', () => {
    let calls = 0;
    const memo = createHaystackMemo<string>((entry, locale) => { calls++; return foldSearchText(entry, locale); });
    const entries = ['Café', 'I'];
    const first = memo(entries, 'en');
    expect(first.filter(text => text.includes(prepareNeedle('CAFE', 'en')))).to.deep.equal(['cafe']);
    expect(memo(entries, 'en')).to.equal(first);
    expect(calls).to.equal(2);
    expect(memo(entries, 'tr')[1]).to.equal('ı');
    expect(calls).to.equal(4);
    expect(memo([...entries], 'tr')).not.to.equal(first);
  });
  it('normalizes accents, whitespace and malformed locale input', () => {
    expect(prepareNeedle('  ÉCOLE  ', 'en')).to.equal('ecole');
    expect(foldSearchText('İ', 'tr')).to.equal('i');
    expect(foldSearchText('I', 'tr-TR')).to.equal('ı');
    expect(foldSearchText('I', 'az')).to.equal('ı');
    expect(foldSearchText('I', 'trv')).to.equal('i');
    expect(foldSearchText('Service Node 42', 'en')).to.equal('service node 42');
    expect(foldSearchText('', 'en')).to.equal('');
    expect(foldSearchText('ABC', 'not_a_locale@')).to.equal('abc');
  });
  it('folds case without a locale, reads the Turkish i letters as one and keeps the length', () => {
    for (const [text, query] of [['İstanbul', 'istanbul'], ['Iğdır', 'ığdır'], ['INFO', 'info'], ['info', 'INFO'], ['Ankara', 'ankara']] as const) {
      expect(foldCase(text), text).to.equal(foldCase(query));
      expect(foldCase(text).length, text).to.equal(text.length);
    }
  });
  it('keeps codes with an I searchable by a plain i in Turkish and Azerbaijani', () => {
    for (const locale of ['tr', 'az', 'tr-TR']) {
      const text = foldCodeSearchText('INR Hindistan Rupisi ₹', locale);
      for (const query of ['inr', 'INR', 'ınr', 'rupisi']) expect(text.includes(prepareNeedle(query, locale)), query).to.equal(true);
      expect(foldCodeSearchText('USD', locale)).to.equal('usd');
    }
    expect(foldCodeSearchText('INR', 'en')).to.equal('inr');
    expect(foldCodeSearchText('', 'tr')).to.equal('');
  });
});

it('finds a part of a word that ends in a capital sigma, at the same offsets', () => {
  for (const [name, fold] of Object.entries({
    foldCase,
    foldSearchText: (text: string) => foldSearchText(text, 'el'),
    foldCodeSearchText: (text: string) => foldCodeSearchText(text, 'tr'),
  })) {
    expect(fold('ΟΣΟ').indexOf(fold('ΟΣ')), name).to.equal(0);
    expect(fold('Ο ΝΟΜΟΣ ΤΟΥ').indexOf(fold('νομος')), name).to.equal(2);
    expect(fold('ΝΟΜΟΣ').length, name).to.equal(5);
  }
});
