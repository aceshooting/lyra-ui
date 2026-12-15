/**
 * Guards around caller-supplied formatter callbacks, so a formatter that throws (or is not a
 * function) or returns a value that cannot be coerced to text never breaks the host's render.
 */

/**
 * The result of `formatter(...args)`, or `fallback()` when the formatter is absent, is not a
 * function, or throws. A returned value, including `null`/`undefined`, is passed through as is.
 */
export function callerFormatted<A extends readonly unknown[], R, F>(
  formatter: ((...args: A) => R) | null | undefined,
  args: A,
  fallback: () => F,
): R | F {
  if (typeof formatter === 'function') {
    try {
      return formatter(...args);
    } catch {
      // A failing formatter falls back to the default presentation.
    }
  }
  return fallback();
}

/**
 * The text of `formatter(...args)`, or `fallback()` when the formatter is absent, is not a
 * function, throws, returns `null`/`undefined`, or returns a value whose `String()` conversion
 * throws. Any other non-string result is converted with `String()`.
 */
export function callerFormattedText<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | null | undefined,
  args: A,
  fallback: () => string,
): string {
  if (typeof formatter === 'function') {
    try {
      const text = formatter(...args);
      if (text !== undefined && text !== null) return String(text);
    } catch {
      // A failing formatter or string conversion falls back to the default presentation.
    }
  }
  return fallback();
}

/**
 * Like {@link callerFormatted}, but a non-nullish result is converted to text inside the guard;
 * `null`/`undefined` stays nullish so a caller can still omit an optional attribute, and a
 * throwing `String()` conversion falls back to `fallback()`.
 */
export function callerFormattedOptionalText<A extends readonly unknown[], F>(
  formatter: ((...args: A) => unknown) | null | undefined,
  args: A,
  fallback: () => F,
): string | null | undefined | F {
  if (typeof formatter === 'function') {
    try {
      const text = formatter(...args);
      return text === undefined || text === null ? text : String(text);
    } catch {
      // A failing formatter or string conversion falls back to the default presentation.
    }
  }
  return fallback();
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
  return callerFormatted(formatter, args, () => undefined);
}

/**
 * A caller formatter's CSV cell: a returned number stays a numeric cell (so a negative number is
 * not text-guarded as a formula), anything else non-nullish becomes text; `undefined` when the
 * formatter is absent, throws, returns `null`/`undefined`, or returns a value whose `String()`
 * conversion throws.
 */
export function callerFormatterCell<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | undefined,
  ...args: A
): string | number | undefined {
  if (typeof formatter !== 'function') return undefined;
  try {
    const result = formatter(...args);
    if (result === undefined || result === null) return undefined;
    return typeof result === 'number' ? result : String(result);
  } catch {
    return undefined;
  }
}

/**
 * The text a caller-supplied formatter returns, or `undefined` when it is absent, throws,
 * returns nothing (`null`/`undefined`), or returns a value whose `String()` conversion throws;
 * a non-string result is converted to a string. A chained caller formatter falls through to the
 * next one (or the default) instead of breaking the render.
 */
export function callerFormatterText<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | undefined,
  ...args: A
): string | undefined {
  return callerFormattedOptionalText(formatter, args, () => undefined) ?? undefined;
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
