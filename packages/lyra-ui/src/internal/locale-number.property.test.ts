import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { formatAdaptiveShare, formatLocaleNumber, pluralCategory } from './locale-number.js';

const locales = fc.constantFrom('en', 'de', 'fr', 'ar', 'ja', 'hi');

describe('locale-number properties', () => {
  it('never prints NaN/Infinity text and never throws', async () => {
    await fc.assert(
      fc.property(locales, fc.double(), (locale, value) => {
        expect(formatLocaleNumber(locale, value)).to.not.match(/NaN|Infinity|∞/);
      }),
      propertyRuns(),
    );
  });
  it('a nonzero share below 100% never formats as a plain zero percent and preserves sign', async () => {
    await fc.assert(
      fc.property(fc.double({ min: 1e-9, max: 1, noNaN: true }), (fraction) => {
        const positive = formatAdaptiveShare('en', fraction);
        expect(positive, String(fraction)).to.not.equal('0%');
        expect(positive, String(fraction)).to.not.equal('0.0%');
        const negative = formatAdaptiveShare('en', -fraction);
        expect(negative, String(-fraction)).to.not.equal('0%');
        expect(negative, String(-fraction)).to.not.equal('-0%');
        expect(negative.startsWith('<'), String(-fraction)).to.equal(false);
      }),
      propertyRuns(),
    );
  });
  it('plural category is always one of the CLDR categories', async () => {
    await fc.assert(
      fc.property(locales, fc.double(), (locale, n) => {
        expect(['zero', 'one', 'two', 'few', 'many', 'other']).to.include(pluralCategory(locale, n));
      }),
      propertyRuns(),
    );
  });
});
