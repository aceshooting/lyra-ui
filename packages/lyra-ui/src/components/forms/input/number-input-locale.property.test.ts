import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  formatLocaleNumber, formatUngroupedNumber, parseLocaleNumber, parseUngroupedDecimal,
} from '../../../internal/number-input-locale.js';

const locale = fc.constantFrom('de', 'en', 'fr', 'ro', 'en-IN', 'ar-EG', 'de-CH', 'es', 'pl');
const canonical = fc
  .tuple(fc.boolean(), fc.stringMatching(/^[1-9][0-9]{0,14}$|^0$/), fc.option(fc.stringMatching(/^[0-9]{1,6}$/), { nil: undefined }))
  .map(([negative, integer, fraction]) => `${negative ? '-' : ''}${integer}${fraction === undefined ? '' : `.${fraction}`}`);

it('parses every formatted canonical value back to itself', async () => {
  await fc.assert(fc.property(locale, canonical, (tag, value) => {
    expect(parseLocaleNumber(formatLocaleNumber(value, tag), tag)).to.equal(value);
  }), propertyRuns());
});

it('only ever yields blank, null or a canonical decimal string', async () => {
  await fc.assert(fc.property(locale, fc.string(), (tag, text) => {
    const parsed = parseLocaleNumber(text, tag);
    if (parsed === null || parsed === '') return;
    expect(/^-?\d+(\.\d+)?$/.test(parsed), parsed).to.equal(true);
  }), propertyRuns());
});

describe('ungrouped decimal entry (comma or period in any locale)', () => {
  const integer = fc.stringMatching(/^[0-9]{1,15}$/);
  const fraction = fc.stringMatching(/^[0-9]{1,6}$/);
  const separator = fc.constantFrom('.', ',');
  const canonicalOf = (negative: boolean, whole: string, part?: string): string => {
    return `${negative ? '-' : ''}${whole}${part === undefined ? '' : `.${part}`}`;
  };

  it('reads exactly one comma or period as the fractional separator in every locale', async () => {
    await fc.assert(fc.property(locale, fc.boolean(), integer, fraction, separator, (tag, negative, whole, part, mark) => {
      const parsed = parseUngroupedDecimal(`${negative ? '-' : ''}${whole}${mark}${part}`, tag);
      expect(parsed).to.equal(canonicalOf(negative, whole, part));
    }), propertyRuns());
  });

  it('reads separator-free integers unchanged', async () => {
    await fc.assert(fc.property(locale, fc.boolean(), integer, (tag, negative, whole) => {
      expect(parseUngroupedDecimal(`${negative ? '-' : ''}${whole}`, tag)).to.equal(canonicalOf(negative, whole));
    }), propertyRuns());
  });

  it('rejects a second separator, mixed or repeated', async () => {
    await fc.assert(fc.property(locale, integer, integer, fraction, separator, separator, (tag, a, b, c, first, second) => {
      expect(parseUngroupedDecimal(`${a}${first}${b}${second}${c}`, tag)).to.equal(null);
    }), propertyRuns());
  });

  it('rejects every group separator', async () => {
    const group = fc.constantFrom(' ', '\u00a0', '\u202f', "'", '\u2019', '_');
    await fc.assert(fc.property(locale, integer, integer, group, (tag, a, b, mark) => {
      expect(parseUngroupedDecimal(`${a}${mark}${b}`, tag)).to.equal(null);
    }), propertyRuns());
  });

  it('parses every ungrouped display back to the canonical value', async () => {
    await fc.assert(fc.property(locale, canonical, (tag, value) => {
      const text = formatUngroupedNumber(value, tag);
      expect(parseUngroupedDecimal(text, tag)).to.equal(value);
      // Ungrouped: a value under 1000 reads exactly as the grouped locale format does.
      if (!/^-?\d{4}/.test(value)) expect(text).to.equal(formatLocaleNumber(value, tag));
    }), propertyRuns());
  });

  it('only ever yields blank, null or a canonical decimal string', async () => {
    await fc.assert(fc.property(locale, fc.string(), (tag, text) => {
      const parsed = parseUngroupedDecimal(text, tag);
      if (parsed === null || parsed === '') return;
      expect(/^-?\d+(\.\d+)?$/.test(parsed), parsed).to.equal(true);
    }), propertyRuns());
  });

  it('leaves locale-strict parsing unchanged', () => {
    expect(parseLocaleNumber('12.34', 'fr')).to.equal(null);
    expect(parseLocaleNumber('12,34', 'en')).to.equal(null);
    expect(parseUngroupedDecimal('12.34', 'fr')).to.equal('12.34');
    expect(parseUngroupedDecimal('12,34', 'en')).to.equal('12.34');
    expect(parseUngroupedDecimal('1,234.5', 'en')).to.equal(null);
    expect(parseUngroupedDecimal('', 'en')).to.equal('');
    expect(parseUngroupedDecimal(',', 'en')).to.equal(null);
    expect(parseUngroupedDecimal('-', 'en')).to.equal(null);
    expect(parseUngroupedDecimal(',5', 'de')).to.equal('0.5');
  });
});
