import { getNumberFormat } from './intl-cache.js';

/**
 * Fraction digits (0-20) that show `significant` significant digits of a positive `magnitude`:
 * two significant digits of 0.0004 need four, of 5 need one, of 10 need none.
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
 */
export function formatChartValue(
  value: number,
  locale: string,
  format?: Intl.NumberFormat,
  base = 3,
): string {
  const magnitude = Math.abs(value);
  if (magnitude > 0 && magnitude < 1e-18) {
    return getNumberFormat(locale, { notation: 'scientific', maximumSignificantDigits: 3 }).format(value);
  }
  const digits = chartValueFractionDigits(value, base);
  return digits > base
    ? getNumberFormat(locale, { maximumFractionDigits: digits }).format(value)
    : (format ?? getNumberFormat(locale, base === 3 ? undefined : { maximumFractionDigits: base })).format(value);
}

/**
 * What a caller-supplied formatter returns, unchanged, or `undefined` when it is absent or throws.
 * For a call site that branches on the raw result (a value returned as is, a number) before
 * converting it; {@link callerFormatterText} is the plain-text form.
 */
export function callerFormatterResult<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | undefined,
  ...args: A
): unknown {
  if (typeof formatter !== 'function') return undefined;
  try {
    return formatter(...args);
  } catch {
    // A failing formatter falls back to the caller's next choice.
    return undefined;
  }
}

/**
 * A caller formatter's CSV cell: a returned number stays a numeric cell (so a negative number is
 * not text-guarded as a formula), anything else non-nullish becomes text; `undefined` when the
 * formatter is absent, throws, or returns `null`/`undefined`.
 */
export function callerFormatterCell<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | undefined,
  ...args: A
): string | number | undefined {
  const result = callerFormatterResult(formatter, ...args);
  if (result === undefined || result === null) return undefined;
  return typeof result === 'number' ? result : String(result);
}

/**
 * The text a caller-supplied formatter returns, or `undefined` when it is absent, throws, or
 * returns nothing (`null`/`undefined`); a non-string result is converted to a string. A chained
 * caller formatter falls through to the next one (or the default) instead of breaking the render.
 */
export function callerFormatterText<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | undefined,
  ...args: A
): string | undefined {
  const text = callerFormatterResult(formatter, ...args);
  return text === undefined || text === null ? undefined : String(text);
}

/**
 * The string a caller-supplied formatter returns, or `undefined` when it is absent, throws, or
 * returns a non-string value (for callers that fall back to locale formatting on non-strings).
 */
export function callerFormatterString<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | undefined,
  ...args: A
): string | undefined {
  const result = callerFormatterResult(formatter, ...args);
  return typeof result === 'string' ? result : undefined;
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
