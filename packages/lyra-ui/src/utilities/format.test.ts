import '../translations/fr/utility.js';
import { expect } from '@open-wc/testing';
import { formatBytes, formatDate, formatNumber, formatRelativeTime, formatScaledUnit } from './format.js';
import { getNumberFormat } from '../internal/intl-cache.js';
import { getLyraLocale, setLyraLocale } from '../internal/localization-runtime.js';

it('rejects invalid native Dates and reads Date subclasses without caller conversion hooks', () => {
  let calls = 0;
  class NativeDate extends Date {
    override getTime(): number { calls++; throw new Error('getTime must not be invoked'); }
    override [Symbol.toPrimitive](): never { calls++; throw new Error('conversion must not be invoked'); }
  }
  expect(formatDate(new NativeDate(NaN), 'en-US')).to.equal(undefined);
  expect(formatRelativeTime(new NativeDate(NaN), 'en-US', { now: 0 })).to.equal(undefined);
  expect(formatDate(new NativeDate(0), 'en-US', { timeZone: 'UTC' })).to.equal('1/1/1970');
  expect(formatRelativeTime(new NativeDate(60_000), 'en-US', { now: 0, unit: 'minute', numeric: 'always' })).to.equal('in 1 minute');
  expect(calls).to.equal(0);
});

/** Restores the module-global active locale after each case -- shared by the whole file. */
function withActiveLocale(body: () => void): void {
  const previous = getLyraLocale();
  try {
    body();
  } finally {
    setLyraLocale(previous);
  }
}

it('formats plain numbers exactly like a direct Intl.NumberFormat call', () => {
  expect(formatNumber(1234.5, 'en-US')).to.equal('1,234.5');
  expect(formatNumber(0.25, 'en-US', { style: 'percent' })).to.equal('25%');
});

it('honors inherited and non-enumerable options through public formatting helpers', () => {
  formatNumber(0.5, 'en-US', {});
  expect(formatNumber(0.5, 'en-US', Object.create({ style: 'percent' }))).to.equal('50%');
  const date = new Date('2020-01-15T12:00:00Z');
  formatDate(date, 'en-US', {});
  const options = Object.defineProperty({ timeZone: 'UTC' }, 'year', { value: 'numeric' });
  expect(formatDate(date, 'en-US', options)).to.equal('2020');
  const proxy = new Proxy({}, {
    get(target, key, receiver) {
      return key === 'style' ? 'percent' : Reflect.get(target, key, receiver);
    },
  });
  expect(formatNumber(0.5, 'en-US', proxy)).to.equal('50%');
});

it('reads current options even when the proxy target is frozen', () => {
  let style = 'percent';
  const options = new Proxy(Object.freeze({}), {
    get(target, key, receiver) {
      return key === 'style' ? style : Reflect.get(target, key, receiver);
    },
  });
  expect(formatNumber(0.5, 'en-US', options)).to.equal('50%');
  style = 'decimal';
  expect(formatNumber(0.5, 'en-US', options)).to.equal('0.5');
});

it('formats readable options without requiring an extensibility check', () => {
  const options = new Proxy({ style: 'percent' } as const, {
    isExtensible() { throw new Error('Unsupported reflection'); },
  });
  expect(formatNumber(0.5, 'en-US', options)).to.equal('50%');
});

it('formatNumber shares the memoized Intl.NumberFormat instance across identical calls instead of constructing a new one', () => {
  const locale = 'en-US';
  const options = { style: 'decimal', maximumFractionDigits: 4 } as const;
  const OriginalNumberFormat = Intl.NumberFormat;
  let constructions = 0;
  class CountingNumberFormat extends OriginalNumberFormat {
    constructor(...args: ConstructorParameters<typeof Intl.NumberFormat>) {
      super(...args);
      constructions += 1;
    }
  }
  (Intl as unknown as { NumberFormat: typeof Intl.NumberFormat }).NumberFormat =
    CountingNumberFormat as unknown as typeof Intl.NumberFormat;
  try {
    const first = formatNumber(1234.5, locale, options);
    const constructionsAfterFirstCall = constructions;
    expect(constructionsAfterFirstCall, 'the first call must go through the shared cache too').to.be.greaterThan(0);

    const second = formatNumber(1234.5, locale, options);
    expect(
      constructions,
      'a second call with an identical locale/options pair must reuse the cached Intl.NumberFormat instance, not construct a new one',
    ).to.equal(constructionsAfterFirstCall);
    expect(second).to.equal(first);

    // The module's own cache accessor resolves to that same reused instance -- not merely
    // matching output, but the identical object identity check `intl-cache.test.ts` uses.
    expect(getNumberFormat(locale, options) === getNumberFormat(locale, options)).to.be.true;
    expect(constructions).to.equal(constructionsAfterFirstCall);
  } finally {
    Intl.NumberFormat = OriginalNumberFormat;
  }
});

it('formatNumber accepts a bigint or decimal string without first collapsing through a JS number', () => {
  // 2**53 + 1 -- one past Number.MAX_SAFE_INTEGER, not exactly representable as a float64.
  expect(formatNumber(9_007_199_254_740_993n, 'en-US')).to.equal('9,007,199,254,740,993');
  expect(Number(9_007_199_254_740_993n)).to.equal(9_007_199_254_740_992); // the float64 collapse this avoids
  expect(formatNumber('9007199254740993', 'en-US')).to.equal('9,007,199,254,740,993');
  expect(formatNumber('0.12345678901234567890', 'en-US', { maximumFractionDigits: 20 })).to.equal(
    '0.1234567890123456789',
  );
});

it('formats byte counts and picks a unit exactly like <lr-format-bytes>', () => {
  expect(formatBytes(1024, 'en-US')).to.match(/1\s?kB/i);
  expect(formatBytes(0, 'en-US')).to.match(/^0\s?B$/);
});

it('switches byte units exactly at numeric powers of the step', () => {
  expect(formatBytes(1000, 'en-US', { unitStep: 10, display: 'long' })).to.equal('1 gigabyte');
  expect(formatBytes(999, 'en-US', { display: 'long' })).to.equal('999 bytes');
  expect(formatBytes(999.9999999999999, 'en-US', { display: 'long' })).to.equal('1 kilobyte');
  expect(formatBytes(999_960, 'en-US', { display: 'long' })).to.equal('1 megabyte');
  expect(formatBytes(999_940, 'en-US', { display: 'long' })).to.equal('999.9 kilobytes');
  expect(formatBytes(1_048_575, 'en-US', { unitStep: 1024 })).to.match(/^1\s?MB$/i);
});

it('formatBytes accepts a bigint input and scales it to exact digits a JS number cannot represent', () => {
  // 30 significant digits: `Number(value)` only carries ~17 of them, so the naive float path and
  // the exact bigint path visibly diverge once formatted at high decimal precision.
  const value = 123_456_789_012_345_678_901_234_567_890n;
  const options = { decimals: 10 } as const;

  const exact = formatBytes(value, 'en-US', options);
  const naiveFloatEquivalent = formatBytes(Number(value), 'en-US', options);
  expect(exact, 'exact bigint scaling must preserve every digit up to the requested decimals').to.equal(
    '123,456,789,012,345.6789012346 PB',
  );
  expect(exact).to.not.equal(naiveFloatEquivalent);
});

it('formats IEC byte names across locales, exact inputs and rates independently of unitStep', () => {
  expect(formatBytes(1536n, 'en', { unitNames: 'iec', unitStep: 10 })).to.match(/^1\.5\s?KiB$/);
  expect(formatBytes('1572864', 'fr', { unitNames: 'iec' })).to.match(/^1,5\s?Mio$/);
  expect(formatBytes(1048576, 'en', { unitNames: 'iec', per: 'second' })).to.match(/^1\s?MiB\/s$/);
  expect(formatBytes(1536, 'en', { unitStep: 1024 })).to.match(/^1\.5\s?kB$/);
});

it('preserves bit units and localized rate wording when applying binary prefixes', () => {
  const options = { unit: 'bit', unitNames: 'iec', per: 'hour', display: 'long' } as const;
  expect(formatBytes(1536n, 'en', options)).to.match(/^1\.5\s+Kibit per hour$/);
  expect(formatBytes('-1536', 'fr', options)).to.match(/^-1,5\s+Kibit par heure$/);
});

it('formatBytes accepts a decimal string input and preserves its fractional digits exactly', () => {
  const value = '123456789012345678901234567890.25';
  const exact = formatBytes(value, 'en-US', { unitStep: 1e35, decimals: 2 });
  // unitStep is large enough that no unit scaling occurs (index 0): the exact source digits
  // reach the formatter completely unscaled.
  expect(exact).to.equal('123,456,789,012,345,678,901,234,567,890.25 B');
});

it('formats a bounded value with a decimal fraction longer than the numeric exponent range', () => {
  const fraction = '1'.repeat(320);
  expect(formatBytes(`1.${fraction}`, 'en-US', { decimals: 10 })).to.equal('1.1111111111 B');
  expect(formatBytes(`1234.${fraction}`, 'en-US', { decimals: 2 })).to.equal('1.23 kB');
});

it('uses the fractional unit step consistently for integer and fractional input', () => {
  const options = { unitStep: 1.5, decimals: 2 };
  for (const value of [5, 5n, '5', 5.000001]) {
    expect(formatBytes(value, 'en-US', options)).to.equal('1.48 GB');
  }
});

it('formatBytes returns undefined for a non-finite or unparseable value instead of throwing', () => {
  expect(formatBytes('not-a-number', 'en-US')).to.equal(undefined);
  expect(formatBytes(NaN, 'en-US')).to.equal(undefined);
  expect(formatBytes(Infinity, 'en-US')).to.equal(undefined);
  for (const invalid of ['', '   ', null, undefined, false, true, {}, [], Symbol('bytes')]) {
    expect(formatBytes(invalid as never, 'en-US')).to.equal(undefined);
  }
});

it('formatBytes preserves huge bigints, leading plus signs, and signed zero', () => {
  const huge = 10n ** 400n;
  const si = formatBytes(huge, 'en-US');
  expect(si).to.be.a('string');
  expect(si).to.not.include('∞');
  expect(si).to.match(/^10,000[\d,]+\s+PB$/);

  expect(formatBytes(huge, 'en-US', { decimals: 0 })).to.match(/^10,000[\d,]+\s+PB$/);

  const negativeWithFraction = formatBytes(-(huge + 555_000_000_000_000n), 'de', { decimals: 2 });
  expect(negativeWithFraction).to.be.a('string');
  expect(negativeWithFraction).to.not.include('∞');
  expect(negativeWithFraction).to.match(/^-10\.000[\d.]+,56\s+PB$/);

  const iecRate = formatBytes(huge, 'en-US', { unitNames: 'iec', per: 'second', decimals: 2 });
  expect(iecRate).to.be.a('string');
  expect(iecRate).to.not.include('∞');
  expect(iecRate).to.match(/PiB\/s$/);

  expect(formatBytes('+1500', 'en-US')).to.match(/^1\.5\s?kB$/);
  expect(formatBytes('+123456789012345678901234567890.25', 'en-US', { unitStep: 1e35, decimals: 2 }))
    .to.equal('123,456,789,012,345,678,901,234,567,890.25 B');

  expect(formatBytes(-0, 'en-US')).to.equal('-0 B');
  expect(formatBytes('-0', 'en-US')).to.equal('-0 B');
  expect(formatBytes('-0.00', 'en-US')).to.equal('-0 B');
});

describe('formatBytes exact scaling of negative and whole-number results', () => {
  const kilobytes = (value: number, maximumFractionDigits: number): string =>
    new Intl.NumberFormat('en-US', { style: 'unit', unit: 'kilobyte', unitDisplay: 'short', maximumFractionDigits }).format(value);

  it('keeps the sign of a negative bigint or decimal string and scales by its magnitude', () => {
    expect(formatBytes(1500n, 'en-US')).to.equal(kilobytes(1.5, 1));
    expect(formatBytes(-1500n, 'en-US')).to.equal(kilobytes(-1.5, 1));
    expect(formatBytes('-1500', 'en-US')).to.equal(kilobytes(-1.5, 1));
  });

  it('omits the fraction at zero decimals and rounds half away from zero in both directions', () => {
    expect(formatBytes(1500n, 'en-US', { decimals: 0 })).to.equal(kilobytes(2, 0));
    expect(formatBytes(-1500n, 'en-US', { decimals: 0 })).to.equal(kilobytes(-2, 0));
    expect(formatBytes(1499n, 'en-US', { decimals: 0 })).to.equal(kilobytes(1, 0));
    expect(formatBytes(-1499n, 'en-US', { decimals: 0 })).to.equal(kilobytes(-1, 0));
  });
});

it('formatRelativeTime measures from the current instant and defaults to numeric "auto"', () => {
  const tomorrow = Date.now() + 86_400_000 + 5 * 60_000;
  expect(formatRelativeTime(tomorrow, 'en-US', { unit: 'day' })).to.equal('tomorrow');
  expect(formatRelativeTime(tomorrow, 'en-US', { unit: 'day', numeric: 'always' })).to.equal('in 1 day');
});

it('formats dates like a direct Intl.DateTimeFormat call and resolves the same date sources <lr-format-date> accepts', () => {
  const date = new Date(2020, 0, 15);
  expect(formatDate(date, 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })).to.equal('January 15, 2020');
  expect(formatDate(date.getTime(), 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })).to.equal(
    'January 15, 2020',
  );
});

it('formatDate returns undefined for an unresolvable source instead of throwing', () => {
  expect(formatDate('not a real date', 'en-US')).to.equal(undefined);
  expect(formatDate({} as unknown as string, 'en-US')).to.equal(undefined);
});

it('formats relative time using the same auto-unit selection as <lr-relative-time>', () => {
  const now = Date.UTC(2024, 0, 15, 12, 0, 0);
  const threeDaysAgo = now - 3 * 86_400_000;
  expect(formatRelativeTime(threeDaysAgo, 'en-US', { now, numeric: 'always' })).to.equal('3 days ago');
  expect(formatRelativeTime(threeDaysAgo, 'en-US', { now, unit: 'hour', numeric: 'always' })).to.equal(
    '72 hours ago',
  );
});

it('formatRelativeTime returns undefined for an unresolvable source or non-finite now instead of throwing', () => {
  expect(formatRelativeTime('not a real date', 'en-US')).to.equal(undefined);
  for (const now of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect(formatRelativeTime(0, 'en-US', { now })).to.equal(undefined);
  }
  expect(formatRelativeTime(0, 'en-US', { now: 100, unit: 'second', numeric: 'always' })).to.equal('0 seconds ago');
  expect(formatRelativeTime(100, 'en-US', { now: 0, unit: 'second', numeric: 'always' })).to.equal('in 0 seconds');
});

describe('omitted locale resolves to the active setLyraLocale() locale, not a hardcoded English default', () => {
  it('formatNumber: an app that never calls setLyraLocale() keeps exactly today\'s English default', () => {
    withActiveLocale(() => {
      setLyraLocale('');
      expect(getLyraLocale(), 'precondition: no active locale set').to.equal('');
      // Pinned against the still-unmodified `resolveIntlLocale(undefined)` path in
      // `internal/intl-cache.ts`, which this change does not touch -- proves byte-identical output.
      expect(formatNumber(1234.5)).to.equal(getNumberFormat(undefined).format(1234.5));
      expect(formatNumber(1234.5)).to.equal('1,234.5');
    });
  });

  it('formatNumber: an omitted locale follows setLyraLocale() once one is set', () => {
    withActiveLocale(() => {
      setLyraLocale('fr');
      const expected = new Intl.NumberFormat('fr').format(1234.5);
      expect(formatNumber(1234.5)).to.equal(expected);
      expect(formatNumber(1234.5)).to.not.equal('1,234.5');
    });
  });

  it('formatNumber: an explicit locale argument stays authoritative over the active locale', () => {
    withActiveLocale(() => {
      setLyraLocale('fr');
      expect(formatNumber(1234.5, 'en-US')).to.equal('1,234.5');
    });
  });

  it("formatNumber: an explicit 'auto' opts into the active locale, same as an omitted argument", () => {
    withActiveLocale(() => {
      setLyraLocale('fr');
      const expected = new Intl.NumberFormat('fr').format(1234.5);
      expect(formatNumber(1234.5, 'auto')).to.equal(expected);
    });
  });

  it('formatDate: unset stays English; an omitted locale follows setLyraLocale(); an explicit locale wins', () => {
    withActiveLocale(() => {
      const date = new Date(2020, 0, 15);
      const options = { year: 'numeric', month: 'long', day: 'numeric' } as const;

      setLyraLocale('');
      expect(formatDate(date, undefined, options)).to.equal('January 15, 2020');

      setLyraLocale('fr');
      expect(formatDate(date, undefined, options)).to.equal(new Intl.DateTimeFormat('fr', options).format(date));
      expect(formatDate(date, 'en-US', options)).to.equal('January 15, 2020');
    });
  });

  it('formatRelativeTime: unset stays English; an omitted locale follows setLyraLocale(); an explicit locale wins', () => {
    withActiveLocale(() => {
      const now = Date.UTC(2024, 0, 15, 12, 0, 0);
      const threeDaysAgo = now - 3 * 86_400_000;

      setLyraLocale('');
      expect(formatRelativeTime(threeDaysAgo, undefined, { now, numeric: 'always' })).to.equal('3 days ago');

      setLyraLocale('fr');
      const expected = new Intl.RelativeTimeFormat('fr', { numeric: 'always' }).format(-3, 'day');
      expect(formatRelativeTime(threeDaysAgo, undefined, { now, numeric: 'always' })).to.equal(expected);
      expect(formatRelativeTime(threeDaysAgo, 'en-US', { now, numeric: 'always' })).to.equal('3 days ago');
    });
  });

  it('formatBytes: an omitted locale follows setLyraLocale() (it delegates through formatNumber)', () => {
    withActiveLocale(() => {
      setLyraLocale('');
      const englishUnset = formatBytes(1234.5);

      setLyraLocale('fr');
      const french = formatBytes(1234.5);
      const englishExplicit = formatBytes(1234.5, 'en-US');

      expect(englishUnset, 'unset app keeps the deterministic English default').to.equal(englishExplicit);
      expect(french, 'French uses a comma decimal separator, unlike the English period').to.contain(',');
      expect(french).to.not.contain('.');
      expect(french).to.not.equal(englishExplicit);
    });
  });
});

it('scales engineering quantities using the active locale and the requested display precision', () => {
  withActiveLocale(() => {
    setLyraLocale('fr');
    const options = { unit: 'Wh', maximumFractionDigits: 1 };
    expect(formatScaledUnit(1_500_000, options)).to.equal('1,5\u202fMWh');
    expect(formatScaledUnit('-999950', options)).to.equal('-1\u202fMWh');
    expect(formatScaledUnit('999949.99999999999999', options)).to.equal('999,9\u202fkWh');
    expect(formatScaledUnit(-0, options)).to.equal('-0\u202fWh');
    expect(formatScaledUnit('+.5', { ...options, signDisplay: 'always' })).to.equal('+0,5\u202fWh');
    expect(formatScaledUnit('999.9', { ...options, maximumSignificantDigits: 2 })).to.equal('1\u202fkWh');
    expect(formatScaledUnit(0, { ...options, minPrefix: 'k' })).to.equal('0\u202fkWh');
    expect(formatScaledUnit(1000, { ...options, minPrefix: 'G', maxPrefix: 'M' })).to.equal(undefined);
    for (const invalid of [NaN, Infinity, '0x10', '.', '1.2.3', '']) {
      expect(formatScaledUnit(invalid, options)).to.equal(undefined);
    }
  });
});

it('retains the fractional remainder of bigint quantities beyond the finite Number range', () => {
  const large = 10n ** 400n;
  const options = { unit: 'W', locale: 'de', maximumFractionDigits: 2, useGrouping: false };
  expect(formatScaledUnit(-(large * 10n ** 12n + 555_000_000_000n), options))
    .to.equal('-' + large.toString() + ',56\u202fTW');
  expect(formatScaledUnit(large, { ...options, maximumSignificantDigits: 2 }))
    .to.equal((10n ** 388n).toString() + '\u202fTW');
});

it('formats minor units with locale currency placement and native rounding', () => {
  for (const locale of ['en-US', 'ro', 'ar-EG']) {
    const options = { style: 'currency', currency: 'RON', minorUnits: 2 } as const;
    expect(formatNumber('-5', locale, options)).to.equal(new Intl.NumberFormat(locale, options).format(-0.05));
    expect(formatNumber(-0, locale, options)).to.equal(new Intl.NumberFormat(locale, options).format(-0));
    for (const value of ['not money', '1.2', 0.1, Infinity]) {
      expect(formatNumber(value, locale, options)).to.equal(new Intl.NumberFormat(locale, options).format(NaN));
    }
  }
  expect(formatNumber(1995, 'en', { minorUnits: 3, maximumFractionDigits: 2 })).to.equal('2');
  for (const minorUnits of [-1, 0.5, Infinity]) expect(formatNumber(1n, 'en', { minorUnits })).to.equal('NaN');
});

it('uses the bigint exponent range for integral output and preserves signed zero', () => {
  const magnitude = '9'.repeat(320);
  const options = { useGrouping: false };
  expect(formatNumber(magnitude, 'en', options)).to.equal(magnitude);
  expect(formatNumber(BigInt(magnitude + '00'), 'en', { ...options, minorUnits: 2 })).to.equal(magnitude);
  expect(formatNumber('-' + '0'.repeat(310), 'en', options)).to.equal('-0');
});

it('keeps padded decimals on the native decimal path and distinguishes blank minor units from signed zero', () => {
  const padded = '-' + '0'.repeat(310) + '9007199254740993.125';
  expect(formatNumber(padded, 'de-DE')).to.equal('-9.007.199.254.740.993,125');
  expect(formatNumber(padded + 'x', 'de-DE')).to.equal(new Intl.NumberFormat('de-DE').format(NaN));
  const options = { minorUnits: 2, minimumFractionDigits: 2 };
  expect(formatNumber('  ', 'en', options)).to.equal('0.00');
  expect(formatNumber(' -000 ', 'en', options)).to.equal('-0.00');
});
