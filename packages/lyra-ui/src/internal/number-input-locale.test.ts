import { expect } from '@open-wc/testing';
import { formatLocaleNumber, formatUngroupedNumber, localeNumberSymbols, parseLocaleNumber } from './number-input-locale.js';

describe('number-input-locale astral-digit numbering systems', () => {
  it('computes code-point group sizes instead of UTF-16 code unit lengths for astral digits', () => {
    for (const locale of ['ff-Adlm', 'en-u-nu-adlm']) {
      const symbols = localeNumberSymbols(locale);
      expect(symbols.primaryGroup, `${locale} primaryGroup`).to.equal(3);
      expect(symbols.secondaryGroup, `${locale} secondaryGroup`).to.equal(3);
    }
  });

  it('round-trips grouped and negative decimal values in astral-digit locales', () => {
    for (const locale of ['ff-Adlm', 'en-u-nu-adlm']) {
      for (const value of ['0', '42', '1234', '25000.5', '-1234567.89']) {
        const formatted = formatLocaleNumber(value, locale);
        expect(parseLocaleNumber(formatted, locale), `${locale} ${value}`).to.equal(value);
      }
    }
  });

  it('rejects misgrouped astral-digit strings', () => {
    const group = [...localeNumberSymbols('ff-Adlm').groups][0]!;
    const formattedFourDigits = formatLocaleNumber('1234', 'ff-Adlm');
    expect(parseLocaleNumber(formattedFourDigits, 'ff-Adlm')).to.equal('1234');
    const digits = localeNumberSymbols('ff-Adlm').localDigits;
    const badGroup = `${digits.get('1')}${group}${digits.get('2')}${digits.get('3')}`;
    expect(parseLocaleNumber(badGroup, 'ff-Adlm')).to.equal(null);
  });
});

it('reads the two group sizes of Indian grouping', () => {
  const symbols = localeNumberSymbols('en-IN');
  expect([symbols.primaryGroup, symbols.secondaryGroup]).to.deep.equal([3, 2]);
});

it('falls back to plain symbols when the runtime formats a locale without them', () => {
  const prototype = Intl.NumberFormat.prototype;
  const original = prototype.formatToParts;
  try {
    prototype.formatToParts = () => [{ type: 'integer', value: '1' }];
    const bare = localeNumberSymbols('mi-NZ');
    expect([bare.decimal, [...bare.groups], bare.primaryGroup, bare.secondaryGroup, bare.negativePrefix])
      .to.deep.equal(['.', [','], 3, 3, '-']);
    prototype.formatToParts = () => [
      { type: 'integer', value: '12' }, { type: 'group', value: ',' }, { type: 'integer', value: '3456' },
    ];
    const myriad = localeNumberSymbols('sm-WS');
    expect([myriad.primaryGroup, myriad.secondaryGroup]).to.deep.equal([4, 4]);
  } finally {
    prototype.formatToParts = original;
  }
});

it('reads all number symbols in one probe and reuses them for grouped and ungrouped text', () => {
  const native = Intl.NumberFormat.prototype.formatToParts;
  let probes = 0;
  Intl.NumberFormat.prototype.formatToParts = function (this: Intl.NumberFormat, value?: number | bigint) {
    probes += 1;
    return native.call(this, value);
  };
  try {
    for (const locale of ['ar-EG-u-nu-arab-x-probe', 'en-IN-x-probe', 'en-u-nu-adlm-x-probe']) {
      const value = '-1234567890.125';
      probes = 0;
      const grouped = formatLocaleNumber(value, locale);
      expect(grouped, locale).to.equal(new Intl.NumberFormat(locale, { useGrouping: true }).format(Number(value)));
      expect(parseLocaleNumber(grouped, locale), locale).to.equal(value);
      expect(formatUngroupedNumber(value, locale), locale)
        .to.equal(new Intl.NumberFormat(locale, { useGrouping: false }).format(Number(value)));
      expect(probes, locale).to.equal(1);
    }
  } finally {
    Intl.NumberFormat.prototype.formatToParts = native;
  }
});
