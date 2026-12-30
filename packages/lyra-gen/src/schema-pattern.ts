/**
 * Bounded `pattern` support for string schemas. A pattern is an ECMAScript regular expression source
 * of at most `SCHEMA_PATTERN_MAX_LENGTH` UTF-16 code units, compiled with the `u` flag only and
 * matched as an unanchored search, as in JSON Schema (write `^...$` to match the whole string).
 *
 * Validation runs a pattern against model output, so a pattern that can backtrack exponentially is
 * refused by a conservative screen instead of being timed: no backreferences, and no group repeated
 * more than once (`*`, `+`, `{n,}`, `{n,m}` with `m > 1`) may contain a variable quantifier or an
 * alternation. `(a+)+`, `(a|ab)+` and `(?:-[a-z]+)*` are therefore refused while `^[a-z-]{2,40}$`
 * and `(?:,[A-Z]{3})*` pass; prefer a character class with length bounds. A pattern that passes runs
 * on a matcher whose cost is proportional to the string, so chains such as `a+a+a+` or `(a|aa)?(a|aa)?`
 * stay cheap too, also with lookarounds. A counted group too large for that matcher, such as
 * `(?:ab){3000}`, is refused.
 */
import { compileSafePattern } from '@aceshooting/lyra-ui/utils/safe-pattern.js';

/** Longest accepted pattern source, in UTF-16 code units. */
export const SCHEMA_PATTERN_MAX_LENGTH = 256;

/**
 * One token of a pattern that compiled under `u`: an escape (a whole `\p{...}` or `\u{...}`),
 * a character class, a group opening with its prefix, `)`, `|`, a quantifier with its lazy `?`
 * (braces capture min, comma and max), or any other character.
 */
const TOKEN = /\\(?:[pPu]\{[^}]*\}|[^])|\[(?:\\[^]|[^\]\\])*\]|\((?:\?(?:<(?![=!])[^>]*>|<?[^]))?|[*+?]\??|\{(\d+)(,(\d*))?\}\??|[^]/gu;

/** Whether a source that compiled under `u` passes the backtracking screen described above. */
function screened(source: string): boolean {
  // One entry per open group: whether it holds a variable quantifier or an alternation so far.
  const open = [false];
  let closed: boolean | undefined;
  for (const [token, low, comma, high] of source.matchAll(TOKEN)) {
    const head = token[0];
    if (/^\\[1-9k]/u.test(token)) return false;
    if (low !== undefined || /^[*+?]/u.test(token)) {
      const min = low !== undefined ? Number(low) : head === '+' ? 1 : 0;
      const max = low !== undefined ? (comma ? (high ? Number(high) : Infinity) : min) : head === '?' ? 1 : Infinity;
      if (closed && max > 1) return false;
      if (min !== max) open[open.length - 1] = true;
    } else if (head === ')') {
      closed = open.pop();
      if (closed) open[open.length - 1] = true;
      continue;
    } else if (head === '(') open.push(false);
    else if (head === '|') open[open.length - 1] = true;
    closed = undefined;
  }
  return true;
}

/**
 * Compile a schema `pattern` with the `u` flag, or return `undefined` when it is not a string, is
 * longer than `SCHEMA_PATTERN_MAX_LENGTH`, does not compile, or fails the backtracking screen. The
 * `test()` of the result has a bounded cost; its other methods are the native ones.
 */
export function compileSchemaPattern(source: unknown): RegExp | undefined {
  if (typeof source !== 'string' || source.length > SCHEMA_PATTERN_MAX_LENGTH) return undefined;
  const safe = compileSafePattern(source);
  if (!safe || !screened(source)) return undefined;
  safe.native.test = safe.test;
  return safe.native;
}

/**
 * Throw a `TypeError` naming `owner` when any `pattern` inside a plain schema is unusable. Catalog
 * creation calls it so a bad pattern fails when the catalog is built instead of on first validation.
 */
export function assertSchemaPatterns(schema: unknown, owner: string, seen: WeakSet<object> = new WeakSet()): void {
  if (schema === null || typeof schema !== 'object' || seen.has(schema)) return;
  seen.add(schema);
  if (!Array.isArray(schema) && Object.hasOwn(schema, 'pattern') && (schema as { readonly type?: unknown }).type === 'string'
    && !compileSchemaPattern((schema as { readonly pattern?: unknown }).pattern)) throw new TypeError(`Invalid pattern ${owner}`);
  for (const [key, child] of Object.entries(schema)) {
    if (key === 'enum' || key === 'default') continue;
    // The keys of a property map are names, so a property may be called `enum` or `default`.
    const children = key === 'properties' && child !== null && typeof child === 'object' ? Object.values(child) : [child];
    for (const nested of children) assertSchemaPatterns(nested, owner, seen);
  }
}
