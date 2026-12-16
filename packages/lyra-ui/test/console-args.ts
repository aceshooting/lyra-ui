/** Formats one console argument without throwing for a value that has no string conversion, such as
 *  `Object.create(null)`, an object with a throwing `toString()`, or a revoked proxy. */
export function formatConsoleArg(value: unknown): string {
  try {
    return String(value);
  } catch {
    try {
      return Object.prototype.toString.call(value);
    } catch {
      return '[unprintable value]';
    }
  }
}
