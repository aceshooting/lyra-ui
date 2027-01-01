import { expect } from '@open-wc/testing';
import { resolveIntlLocale } from './intl-cache.js';
import { formatFastPercentInteger, formatFastPlainInteger } from './intl-number-fast.js';
import { formatChartValue } from './chart-number-format.js';
import { formatProgressPercent } from './progress-value.js';

const FAST_LATIN_DIGIT_LANGUAGES = [
  'af', 'bg', 'ca', 'cs', 'cy', 'da', 'de', 'el', 'en', 'es', 'et', 'eu',
  'fi', 'fil', 'fr', 'ga', 'gl', 'he', 'hr', 'hu', 'id', 'is', 'it', 'ja',
  'ko', 'lb', 'lt', 'lv', 'mk', 'ms', 'mt', 'nb', 'nl', 'nn', 'no', 'pl',
  'pt', 'ro', 'ru', 'sk', 'sl', 'sq', 'sr', 'sv', 'sw', 'tl', 'tr', 'uk',
  'vi', 'zh',
];

const FAST_ENGLISH_PERCENT_LOCALES = [
  'en', 'en-US', 'en-GB', 'en-AU', 'en-CA', 'en-NZ', 'en-IE',
  'en-IN', 'en-SG', 'en-ZA', 'en-HK', 'en-PH', 'en-001',
];

const REGION_VARIANTS = [
  'en-US', 'en-GB', 'en-AU', 'en-CA', 'en-NZ', 'en-IE', 'en-IN', 'en-SG', 'en-ZA', 'en-HK', 'en-PH', 'en-001',
  'en-DE', 'en-AT', 'en-FI', 'en-SE', 'en-DK', 'en-NO', 'en-AE', 'en-SA', 'en-EG', 'en-150',
  'EN_us', 'en_GB', ' fr_CA ', 'de-CH', 'de-DE', 'de-AT', 'fr-FR', 'fr-CA', 'fr-MA', 'fr-DZ', 'fr-CH',
  'es-ES', 'es-419', 'es-MX', 'pt-BR', 'pt-PT', 'it-IT', 'it-CH', 'nl-NL', 'nl-BE',
  'sv-SE', 'sv-FI', 'da-DK', 'nb-NO', 'nn-NO', 'no-NO', 'fi-FI',
  'pl-PL', 'cs-CZ', 'sk-SK', 'hu-HU', 'ro-RO', 'tr-TR', 'tr-CY',
  'id-ID', 'ms-MY', 'ms-SG', 'ms-BN', 'vi-VN',
  'zh-CN', 'zh-TW', 'zh-HK', 'zh-SG', 'ja-JP', 'ko-KR',
  'ru-RU', 'uk-UA', 'bg-BG', 'hr-HR', 'sr-RS', 'sl-SI', 'et-EE', 'lv-LV', 'lt-LT',
  'el-GR', 'he-IL', 'ca-ES', 'eu-ES', 'gl-ES', 'is-IS', 'ga-IE', 'cy-GB', 'mt-MT', 'sq-AL',
  'af-ZA', 'sw-KE', 'sw-TZ', 'lb-LU', 'mk-MK', 'fil-PH', 'tl-PH',
  '', '  ', 'auto', 'AUTO', 'und', 'UND',
];

describe('intl-number-fast exact Intl.NumberFormat parity', () => {
  it('matches Intl.NumberFormat identically for every listed Latin-digit language and 0..999', () => {
    const allLocales = [...FAST_LATIN_DIGIT_LANGUAGES, ...REGION_VARIANTS];
    const integers = Array.from({ length: 1000 }, (_, n) => n);
    const digits = integers.map(String);
    for (const locale of allLocales) {
      const safeLocale = resolveIntlLocale(locale);
      const plain = new Intl.NumberFormat(safeLocale);
      const max6 = new Intl.NumberFormat(safeLocale, { maximumFractionDigits: 6 });
      const max20 = new Intl.NumberFormat(safeLocale, { maximumFractionDigits: 20 });
      const message = new Intl.NumberFormat(safeLocale, { maximumFractionDigits: 20, useGrouping: false });
      // One assertion per locale and format keeps the exhaustive comparison fast.
      const fast = integers.map(n => formatFastPlainInteger(locale, n));
      expect(fast, `${locale} must take fast path`).to.deep.equal(digits);
      for (const [name, formatter] of Object.entries({ plain, max6, max20, message })) {
        expect(fast, `${locale} ${name}`).to.deep.equal(integers.map(n => formatter.format(n)));
      }
    }
    expect(formatFastPlainInteger(undefined, 42)).to.equal(new Intl.NumberFormat('en').format(42));
  });

  it('matches Intl.NumberFormat percent identically for every listed English percent locale and 0..999', () => {
    const tags = [
      ...FAST_ENGLISH_PERCENT_LOCALES,
      'en-us', 'en-gb', 'EN_us', ' en_GB ', 'en_001', '', '  ', 'auto', 'AUTO', 'und', 'UND',
    ];
    for (const locale of tags) {
      const safeLocale = resolveIntlLocale(locale);
      const pct = new Intl.NumberFormat(safeLocale, { style: 'percent', maximumFractionDigits: 0 });
      for (let n = 0; n < 1000; n += 1) {
        const fast = formatFastPercentInteger(locale, n);
        expect(fast, `${locale} (${n}%) must take fast path`).to.equal(`${n}%`);
        expect(fast, `${locale} percent (${n}%)`).to.equal(pct.format(n / 100));
      }
    }
    expect(formatFastPercentInteger(undefined, 42)).to.equal(
      new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0 }).format(0.42),
    );
  });

  it('falls back (returns undefined) for out-of-range numbers, negative zero, fractions, and non-finite inputs', () => {
    for (const bad of [-0, -1, -42, 1000, 10_000, 1.5, 0.001, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(formatFastPlainInteger('en', bad), `plain ${Object.is(bad, -0) ? '-0' : String(bad)}`).to.equal(undefined);
      expect(formatFastPercentInteger('en', bad), `percent ${Object.is(bad, -0) ? '-0' : String(bad)}`).to.equal(undefined);
    }
    // Negative zero in formatProgressPercent must match Intl.NumberFormat directly.
    expect(formatProgressPercent('en', -0)).to.equal(
      new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0 }).format(-0 / 100),
    );
  });

  it('falls back for Unicode extensions, non-Latin digit locales, scripts, variants, and malformed tags', () => {
    const plainFallbackLocales = [
      'en-u-nu-arab', 'en-US-u-nu-arab', 'en-u-nu-latn', 'fr-u-nu-deva', 'de-DE-u-ca-gregory',
      'en-x-private', 'en-US-posix', 'zh-Hans', 'zh-Hant-TW', 'sr-Latn', 'und-u-nu-arab', 'und-US',
      'ar', 'ar-EG', 'ar-SA', 'fa', 'fa-AF', 'bn', 'mr', 'ne', 'ps', 'ur', 'ur-IN', 'pa', 'pa-PK',
      'uz', 'uz-AF', 'sd', 'my', 'bho', 'dz', 'km', 'lo', 'th', 'hi', 'not_a_locale@', 'en__US',
    ];
    for (const locale of plainFallbackLocales) {
      expect(formatFastPlainInteger(locale, 42), `plain fallback ${locale}`).to.equal(undefined);
      const safeLocale = resolveIntlLocale(locale);
      expect(formatChartValue(42, locale), `formatChartValue ${locale}`).to.equal(
        new Intl.NumberFormat(safeLocale).format(42),
      );
    }

    const percentFallbackLocales = [
      'fr', 'fr-FR', 'de', 'de-DE', 'tr', 'tr-TR', 'ar', 'ar-EG', 'fa', 'es', 'sv', 'fi', 'da',
      'en-DE', 'en-AT', 'en-FI', 'en-SE', 'en-DK', 'en-NO', 'en-DD', 'en-150', 'en-040', 'en-276',
      'en-u-nu-arab', 'en-US-u-nu-arab', 'en-u-nu-latn', 'en-x-test', 'not_a_locale@', 'en__US',
    ];
    for (const locale of percentFallbackLocales) {
      expect(formatFastPercentInteger(locale, 42), `percent fallback ${locale}`).to.equal(undefined);
      const safeLocale = resolveIntlLocale(locale);
      expect(formatProgressPercent(locale, 42), `formatProgressPercent ${locale}`).to.equal(
        new Intl.NumberFormat(safeLocale, { style: 'percent', maximumFractionDigits: 0 }).format(0.42),
      );
    }
  });
});
