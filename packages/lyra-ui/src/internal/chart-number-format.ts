import { callerFormatterText } from './caller-format.js';
import { getNumberFormat } from './intl-cache.js';
import { formatFastPlainInteger } from './intl-number-fast.js';
import { finiteNumber } from './numbers.js';

/**
 * Fraction digits (0-20) that show `significant` significant digits of a positive `magnitude`:
 * two significant digits of 0.0004 need five, of 5 need one, of 10 need none.
 */
export function significantFractionDigits(magnitude: number, significant: number): number {
  return Math.min(20, Math.max(0, significant - 1 - Math.floor(Math.log10(magnitude)))) || 0;
}

/**
 * Fraction digits keeping `significant` significant digits below one (three significant digits of
 * 0.0004 need six), never fewer than `base`; `base` for zero and magnitudes of one or more.
 */
export function chartValueFractionDigits(value: number, base = 3, significant = 3): number {
  const magnitude = Math.abs(value);
  return magnitude > 0 && magnitude < 1
    ? Math.max(base, significantFractionDigits(magnitude, significant))
    : base;
}

/**
 * Keep the usual decimal precision, adding fraction digits for small values up to the
 * 20-digit cap. Below that range, scientific notation retains three significant digits.
 * A callback passed as `format` must resolve a plain decimal formatter for `locale` so plain
 * non-negative integers below `1000` can bypass `Intl.NumberFormat` construction cleanly.
 */
export function formatChartValue(
  value: number,
  locale: string,
  format?: Intl.NumberFormat | (() => Intl.NumberFormat),
  base = 3,
): string {
  const safe = finiteNumber(value, 0) + 0;
  if ((!format || typeof format === 'function') && Number.isInteger(base) && base >= 0 && base <= 20) {
    const fast = formatFastPlainInteger(locale, safe);
    if (fast !== undefined) return fast;
  }
  const magnitude = Math.abs(safe);
  if (magnitude > 0 && magnitude < 1e-18) {
    return getNumberFormat(locale, { notation: 'scientific', maximumSignificantDigits: 3 }).format(safe);
  }
  const digits = chartValueFractionDigits(safe, base);
  if (digits > base) {
    return getNumberFormat(locale, { maximumFractionDigits: digits }).format(safe);
  }
  const resolved = typeof format === 'function'
    ? format()
    : format ?? getNumberFormat(locale, base === 3 ? undefined : { maximumFractionDigits: base });
  return resolved.format(safe);
}

/** Categorical chart palette token cycling over the 8-slot `--lr-color-chart-*` ramp. */
export function chartPaletteColor(index: number): string {
  return `var(--lr-color-chart-${(index % 8) + 1})`;
}

/**
 * The text of a caller's value formatter, or the locale-aware default when the formatter is
 * absent, throws, or returns nothing. A non-string result is converted to a string.
 */
export function formatCallerChartValue(formatter: unknown, value: number, locale: string): string {
  const call = typeof formatter === 'function' ? (formatter as (value: number) => unknown) : undefined;
  return callerFormatterText(call, value) ?? formatChartValue(value, locale);
}
