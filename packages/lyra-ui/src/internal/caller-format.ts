/**
 * Guards around caller-supplied formatter callbacks, so a formatter that throws (or is not a
 * function) never breaks the host's render.
 */

const FAILED = Symbol('caller-format-failed');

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
 * function, throws, or returns `null`/`undefined`. Any other non-string result is converted with
 * `String()`.
 */
export function callerFormattedText<A extends readonly unknown[]>(
  formatter: ((...args: A) => unknown) | null | undefined,
  args: A,
  fallback: () => string,
): string {
  const text: unknown = callerFormatted(formatter, args, () => undefined);
  return text === undefined || text === null ? fallback() : String(text);
}

/**
 * Like {@link callerFormatted}, but a non-nullish result is converted to text; `null`/`undefined`
 * stays nullish so a caller can still omit an optional attribute.
 */
export function callerFormattedOptionalText<A extends readonly unknown[], F>(
  formatter: ((...args: A) => unknown) | null | undefined,
  args: A,
  fallback: () => F,
): string | null | undefined | F {
  const text: unknown = callerFormatted(formatter, args, () => FAILED);
  if (text === FAILED) return fallback();
  return text === undefined || text === null ? text : String(text);
}
