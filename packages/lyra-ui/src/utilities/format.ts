/**
 * Pure, string-returning locale formatters over the library's own memoized `Intl` formatter
 * cache (`internal/intl-cache.ts`) and locale resolution -- the same cache and fallback-locale
 * behavior `<lr-format-number>`, `<lr-format-date>`, `<lr-format-bytes>`, and `<lr-relative-time>`
 * render through. Reach for these when a caller needs a formatted *string* rather than a rendered
 * element: interpolating into a message template, populating a text-only property on another
 * component (a stat tile's value, a chart tick label, a badge's cost text), building a search
 * predicate, or composing an accessibility announcement.
 *
 * Every call shares one instance per distinct locale + options pair across the whole page,
 * including with the elements above -- constructing an `Intl` formatter performs an ICU
 * locale-data lookup that is orders of magnitude slower than reusing an existing instance.
 */

import {
  byteFormat, formatByteAmount, safeByteUnitStep, type ByteFormatResult, type LyraFormatDisplay, type LyraFormatBytesPer, type LyraFormatBytesUnit, type LyraFormatBytesUnitNames,
} from '../internal/bytes.js';
import { getDateTimeFormat, getNumberFormat, getRelativeTimeFormat } from '../internal/intl-cache.js';
import { resolveActiveOrExplicitLocale } from '../internal/localization-runtime.js';
import { intlIntegerInput, numberFormatInput } from '../internal/number-format-input.js';
import { finiteInteger } from '../internal/numbers.js';
import {
  relativeTimeFormatOptions,
  resolveDateSource,
  resolveRelativeTimeState,
  type LyraRelativeTimeNumeric,
  type LyraRelativeTimeUnit,
} from '../internal/locale-date.js';

/** A number, `bigint`, or decimal/integer string. Passing a `bigint` or string preserves every
 * digit through formatting -- a plain `number` is IEEE-754 float64 and cannot exactly represent
 * an integer beyond `Number.MAX_SAFE_INTEGER` or most decimal fractions. */
export type LyraFormattableNumber = number | bigint | string;

/**
 * `Intl.NumberFormat.prototype.format` accepts a `bigint` or a decimal string without precision
 * loss per ECMA-402's Intl.NumberFormat v3 (`ToIntlMathematicalValue`), which every evergreen
 * engine this library targets implements. This project's `tsconfig` `lib` predates that overload
 * (it stops at the `es2020.bigint` one), so the call is typed through this narrow local interface
 * instead of widening the shared `lib` array for one call site.
 */
interface NumericStringFormat {
  format(value: number | bigint | string): string;
}

export interface LyraFormatNumberOptions extends Intl.NumberFormatOptions {
  /** Divide an integer amount by ten to this nonnegative integer power before formatting. */
  readonly minorUnits?: number | undefined;
}

/**
 * Locale-aware `Intl.NumberFormat` output, sharing the library's memoized formatter cache. `value`
 * may be a `bigint` or a decimal string for exact-precision input (large ids, monetary amounts) --
 * see {@link LyraFormattableNumber}. Invalid `options` (for example an unsupported currency code)
 * throw the same `RangeError`/`TypeError` `Intl.NumberFormat`'s own constructor would.
 *
 * An omitted `locale` (or `'auto'`) resolves to the page's active `setLyraLocale()` locale,
 * matching every rendered `<lr-*>` component -- see {@link resolveActiveOrExplicitLocale}. Falls
 * back to `'en'` only once no active locale has ever been set, so a caller that never calls
 * `setLyraLocale()` sees no change. An explicit tag always stays authoritative.
 */
export function formatNumber(
  value: LyraFormattableNumber,
  locale?: string,
  options?: LyraFormatNumberOptions,
): string {
  const formatter = getNumberFormat(resolveActiveOrExplicitLocale(locale), options) as unknown as NumericStringFormat;
  const minorUnits = options?.minorUnits ?? 0;
  return formatter.format(minorUnits === 0 ? intlIntegerInput(value) : numberFormatInput(value, minorUnits) ?? NaN);
}

const SI_PREFIXES = ['', 'k', 'M', 'G', 'T'] as const;
export type LyraSiPrefix = typeof SI_PREFIXES[number];

export interface LyraScaledUnitOptions extends Pick<Intl.NumberFormatOptions,
  'minimumIntegerDigits' | 'minimumFractionDigits' | 'maximumFractionDigits' |
  'minimumSignificantDigits' | 'maximumSignificantDigits' | 'useGrouping' | 'signDisplay'> {
  readonly unit: string;
  readonly locale?: string | undefined;
  readonly minPrefix?: LyraSiPrefix | undefined;
  readonly maxPrefix?: LyraSiPrefix | undefined;
  readonly unitSeparator?: string | undefined;
}

// Intl's decimal-string overload converts out-of-range magnitudes to infinity. Its bigint
// overload has no such limit. Format the rounded whole and fractional parts separately there.
function formatLargeScaledDecimal(formatter: Intl.NumberFormat, numerator: bigint, places: number): string {
  const resolved = formatter.resolvedOptions();
  if (resolved.maximumSignificantDigits !== undefined) {
    return formatter.format(numerator / 10n ** BigInt(places));
  }
  const rounded = divideExact(numerator, places, 1n, resolved.maximumFractionDigits ?? 0);
  const [whole = '0', fraction = ''] = rounded.split('.');
  const parts = formatter.formatToParts(BigInt(whole));
  if (!fraction) return parts.map(part => part.value).join('');
  const fractionParts = (formatter as unknown as { formatToParts(value: string): Intl.NumberFormatPart[] })
    .formatToParts('0.' + fraction).filter(part => part.type === 'decimal' || part.type === 'fraction');
  const lastInteger = parts.map(part => part.type).lastIndexOf('integer');
  return parts.slice(0, lastInteger + 1).concat(fractionParts,
    parts.slice(lastInteger + 1).filter(part => part.type !== 'decimal' && part.type !== 'fraction'))
    .map(part => part.value).join('');
}

/** Scale a base-unit quantity by decimal powers of 1000, retaining its exact decimal digits.
 * Rounding can promote a quantity to the next permitted prefix. Invalid values, blank units
 * and invalid prefix intervals return undefined. A non-string separator uses the default narrow
 * no-break space. Invalid Intl digit options throw a RangeError.
 */
export function formatScaledUnit(value: LyraFormattableNumber, options: LyraScaledUnitOptions): string | undefined {
  const { unit, locale, minPrefix = '', maxPrefix = 'T', unitSeparator: separator, ...digits } = options;
  const unitSeparator = typeof separator === 'string' ? separator : '\u202f';
  const lower = SI_PREFIXES.indexOf(minPrefix);
  const upper = SI_PREFIXES.indexOf(maxPrefix);
  if (typeof unit !== 'string' || !unit.trim() || lower < 0 || upper < lower) return undefined;
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') return undefined;
  const source = Object.is(value, -0) ? '-0' : String(value).trim();
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(source);
  if (!match || !(match[2] || match[3])) return undefined;
  // A positive exponent beyond the float range would expand without bound. A non-positive one
  // only places the decimal point within the literal's own digits, as scaled minor units do.
  if (typeof value === 'string' && Number(match[4] ?? 0) > 0 && !Number.isFinite(Number(source))) return undefined;
  const fraction = match[3] ?? '';
  // The integer-digit group is not optional, so it always captures (possibly empty) text.
  const coefficient = (match[2]! + fraction).replace(/^0+/, '') || '0';
  const exponent = Number(match[4] ?? 0) - fraction.length;
  if (!Number.isSafeInteger(exponent)) return undefined;
  const order = coefficient === '0' ? 0 : coefficient.length - 1 + exponent;
  const index = Math.max(lower, Math.min(upper, Math.floor(order / 3)));
  const formatter = getNumberFormat(resolveActiveOrExplicitLocale(locale),
    { ...digits, style: 'decimal', notation: 'standard' });
  if (order - 3 * index >= 308) {
    const shift = exponent - 3 * index;
    const numerator = BigInt((match[1] || '') + coefficient) * 10n ** BigInt(Math.max(0, shift));
    return formatLargeScaledDecimal(formatter, numerator, Math.max(0, -shift)) + unitSeparator + SI_PREFIXES[index] + unit;
  }
  const exactFormatter = formatter as unknown as NumericStringFormat;
  const amount = (rung: number) => exactFormatter.format(`${match[1]}${coefficient}e${exponent - 3 * rung}`);
  const formatted = amount(index);
  // Compare rendered values to honor the active fraction/significant digit rounding, grouping
  // and localized digits without parsing display text back into a floating-point number.
  if (index < upper && order === index * 3 + 2 && formatted === formatter.format(match[1] === '-' ? -1000 : 1000)) {
    return amount(index + 1) + unitSeparator + SI_PREFIXES[index + 1] + unit;
  }
  return formatted + unitSeparator + SI_PREFIXES[index] + unit;
}

/**
 * Locale-aware `Intl.DateTimeFormat` output, sharing the library's memoized formatter cache. `value`
 * accepts the same sources as `<lr-format-date>`'s `date` property: an ISO/date string, epoch
 * milliseconds, or a `Date`. Returns `undefined` for an unresolvable source (an invalid string, a
 * non-finite epoch, or a non-`Date` object) instead of throwing -- mirroring `resolveCssLength()`'s
 * "unsupported input returns `undefined`" convention for a pure helper. Invalid `options` still
 * throw, matching `Intl.DateTimeFormat`'s own constructor.
 *
 * An omitted `locale` (or `'auto'`) resolves the same way {@link formatNumber} does: to the page's
 * active `setLyraLocale()` locale, falling back to `'en'` only once none has been set; an explicit
 * tag always stays authoritative. See {@link resolveActiveOrExplicitLocale}.
 */
export function formatDate(
  value: string | number | Date,
  locale?: string,
  options?: Intl.DateTimeFormatOptions,
): string | undefined {
  const resolved = resolveDateSource(value);
  return resolved ? getDateTimeFormat(resolveActiveOrExplicitLocale(locale), options).format(resolved) : undefined;
}

export interface LyraFormatRelativeTimeOptions {
  /** An explicit unit, or `'auto'` (default) to pick the largest unit the magnitude clears --
   * the same heuristic `<lr-relative-time unit="auto">` uses. */
  readonly unit?: LyraRelativeTimeUnit | 'auto' | undefined;
  readonly format?: LyraFormatDisplay | undefined;
  readonly numeric?: LyraRelativeTimeNumeric | undefined;
  /** The reference instant (epoch milliseconds) `value` is relative to. Defaults to `Date.now()`;
   * pass a fixed instant for a deterministic test or an "as of" report. */
  readonly now?: number | undefined;
}

/**
 * Locale-aware relative-time text (`"3 days ago"`, `"in 2 hours"`) for a target date, sharing the
 * library's memoized `Intl.RelativeTimeFormat` cache and the same auto-unit selection
 * `<lr-relative-time>` renders with. `value` accepts the same sources as `formatDate()`. Returns
 * `undefined` for an unresolvable source. This is a one-shot computation against `options.now` (or
 * the current instant); it does not schedule a refresh -- pair it with your own timer, or use
 * `<lr-relative-time sync>`, for text that must stay current while displayed.
 *
 * An omitted `locale` (or `'auto'`) resolves the same way {@link formatNumber} does: to the page's
 * active `setLyraLocale()` locale, falling back to `'en'` only once none has been set; an explicit
 * tag always stays authoritative. See {@link resolveActiveOrExplicitLocale}.
 */
export function formatRelativeTime(
  value: string | number | Date,
  locale?: string,
  options: LyraFormatRelativeTimeOptions = {},
): string | undefined {
  const target = resolveDateSource(value)?.getTime();
  if (target === undefined) return undefined;
  if (options.now !== undefined && !Number.isFinite(options.now)) return undefined;
  const now = options.now ?? Date.now();
  const state = resolveRelativeTimeState((target - now) / 1000, options.unit ?? 'auto');
  const formatOptions = relativeTimeFormatOptions(options.format ?? 'long', options.numeric ?? 'auto');
  return getRelativeTimeFormat(resolveActiveOrExplicitLocale(locale), formatOptions).format(
    state.value,
    state.selected,
  );
}

export interface LyraFormatBytesOptions {
  /** IEC names use binary steps and localized symbols (for example KiB or Kio). */
  readonly unitNames?: LyraFormatBytesUnitNames | undefined;
  /** Time unit of an input rate. Omit for a plain quantity. */
  readonly per?: LyraFormatBytesPer | undefined;
  readonly unit?: LyraFormatBytesUnit | undefined;
  readonly display?: LyraFormatDisplay | undefined;
  /** The magnitude ladder step between units (`kilobyte` = 1000 bytes; pass `1024` for the binary
   * ladder). Default `1000`, matching `<lr-format-bytes>`. */
  readonly unitStep?: number | undefined;
  readonly decimals?: number | undefined;
}

const DEFAULT_BYTES_UNIT_STEP = 1000;
const DEFAULT_BYTES_DECIMALS = 1;
const DECIMAL_STRING_PATTERN = /^\s*([+-]?)(\d+)(?:\.(\d+))?\s*$/;

interface ExactDecimal {
  /** The value's digits with the decimal point removed: `numerator / 10n ** BigInt(scale)` is
   * the exact source value. */
  readonly numerator: bigint;
  readonly scale: number;
  readonly negative: boolean;
}

/** Parses a finite `number`, `bigint`, or decimal string into an exact `numerator / 10**scale`
 * pair with no float rounding. Returns `undefined` for a non-finite/non-integer `number` or a
 * malformed string -- those fall back to {@link byteFormat}'s existing float-based scaling. */
function exactDecimal(value: LyraFormattableNumber): ExactDecimal | undefined {
  if (typeof value === 'bigint') {
    return { numerator: value, scale: 0, negative: value < 0n };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) return undefined;
    return { numerator: BigInt(value), scale: 0, negative: Object.is(value, -0) || value < 0 };
  }
  const match = DECIMAL_STRING_PATTERN.exec(value);
  if (!match) return undefined;
  const [, sign = '', whole = '', fraction = ''] = match;
  const negative = sign === '-';
  return {
    numerator: BigInt(`${negative ? '-' : ''}${whole}${fraction}`),
    scale: fraction.length,
    negative,
  };
}

/**
 * Divides an exact `numerator / 10**scale` value by `divisor`, rounding half away from zero to
 * `decimals` fraction digits -- entirely in `bigint` arithmetic, so the requested display rounding
 * is the only precision ever lost, never the source magnitude.
 */
function divideExact(
  numerator: bigint,
  scale: number,
  divisor: bigint,
  decimals: number,
  negative: boolean = numerator < 0n,
): string {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const roundScale = 10n ** BigInt(decimals);
  const denominator = 10n ** BigInt(scale) * divisor;
  const scaledNumerator = magnitude * roundScale;
  const quotient = scaledNumerator / denominator;
  const remainder = scaledNumerator % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  const digits = rounded.toString().padStart(decimals + 1, '0');
  const integerPart = digits.slice(0, digits.length - decimals) || '0';
  const fractionPart = decimals > 0 ? digits.slice(digits.length - decimals) : '';
  // A negative source that rounds to zero still formats as "-0" -- matching what
  // `Intl.NumberFormat` itself does for a negative `number`/`bigint` input (`format(-0.04)` with
  // `maximumFractionDigits: 1` prints "-0", not "0"), so the exact and float scaling paths agree.
  const sign = negative ? '-' : '';
  return fractionPart ? `${sign}${integerPart}.${fractionPart}` : `${sign}${integerPart}`;
}

/** Formats a byte amount whose integer part reaches 308+ digits via `BigInt` formatting and
 *  spliced fractional parts, avoiding Intl's decimal-string overflow to infinity. */
function formatLargeByteAmount(
  locale: string | undefined,
  whole: string,
  fraction: string,
  result: ByteFormatResult,
): string {
  const wholeBigInt = BigInt(whole);
  const wholeText = formatByteAmount(locale, wholeBigInt as unknown as string, result);
  if (!fraction) return wholeText;
  const formatter = getNumberFormat(resolveActiveOrExplicitLocale(locale), result.options);
  const fractionText = (formatter as unknown as { formatToParts(value: string): Intl.NumberFormatPart[] })
    .formatToParts('0.' + fraction)
    .filter((part) => part.type === 'decimal' || part.type === 'fraction')
    .map((part) => part.value)
    .join('');
  if (!fractionText) return wholeText;
  const parts = formatter.formatToParts(wholeBigInt);
  const firstInteger = parts.findIndex((part) => part.type === 'integer');
  const lastInteger = parts.map((part) => part.type).lastIndexOf('integer');
  if (firstInteger < 0 || lastInteger < firstInteger) return wholeText;
  const integerText = parts.slice(firstInteger, lastInteger + 1).map((part) => part.value).join('');
  const index = wholeText.indexOf(integerText);
  if (index < 0) return wholeText;
  return wholeText.slice(0, index + integerText.length) + fractionText + wholeText.slice(index + integerText.length);
}

/**
 * Locale-aware byte/bit-size output (`"1.5 MB"`), sharing the library's memoized formatter cache
 * and the same unit-ladder selection `<lr-format-bytes>` renders with. The ladder is selected
 * from the numeric approximation. For integer unit steps, exact `bigint` division preserves
 * the displayed amount of high-precision `bigint` or decimal-string inputs. Fractional unit steps
 * use numeric scaling. Returns `undefined` when the input cannot be resolved by the selected path.
 *
 * An omitted `locale` (or `'auto'`) resolves the same way {@link formatNumber} does (this function
 * delegates the actual number formatting to it): to the page's active `setLyraLocale()` locale,
 * falling back to `'en'` only once none has been set; an explicit tag always stays authoritative.
 */
export function formatBytes(
  value: LyraFormattableNumber,
  locale?: string,
  options: LyraFormatBytesOptions = {},
): string | undefined {
  if (typeof value !== 'number' && typeof value !== 'bigint' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && !value.trim()) return undefined;
  const unit = options.unit ?? 'byte';
  const display = options.display ?? 'short';
  const unitStep = options.unitNames === 'iec' ? 1024 : safeByteUnitStep(options.unitStep ?? DEFAULT_BYTES_UNIT_STEP);
  const decimals = finiteInteger(options.decimals ?? DEFAULT_BYTES_DECIMALS, 1, 0, 10);

  const exact = Number.isInteger(unitStep) ? exactDecimal(value) : undefined;
  // Convert the original value, keeping its decimal point intact. Converting the numerator
  // and its scale separately would divide Infinity by Infinity for long, bounded fractions.
  const numeric = Number(value);
  if (!exact && !Number.isFinite(numeric)) return undefined;
  const result = byteFormat(numeric, unit, display, unitStep, decimals, options.per, options.unitNames);
  if (exact) {
    const scaled = divideExact(exact.numerator, exact.scale, BigInt(unitStep) ** BigInt(result.index), decimals, exact.negative);
    const [whole = '0', fraction = ''] = scaled.split('.');
    const integerDigits = whole.startsWith('-') ? whole.length - 1 : whole.length;
    if (integerDigits >= 308) return formatLargeByteAmount(locale, whole, fraction, result);
    return formatByteAmount(locale, scaled, result);
  }
  return formatByteAmount(locale, result.amount, result);
}

export { formatDuration, type LyraDurationUnit, type LyraFormatDurationOptions } from '../internal/elapsed-duration.js';
