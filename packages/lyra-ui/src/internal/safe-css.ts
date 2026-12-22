import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from './data-descriptors.js';

// Declaration/block breakout, C0/DEL control characters (preserving CSS whitespace \t, \n, \r),
// brackets, escapes and comment delimiters. Escapes and comments are banned because they can
// disguise any other token (for example a url() function) from the checks below.
const UNSAFE_CSS_STRUCTURE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f;{}[\]\\]|\/\*|\*\//;
const URL_FUNCTION = /url\s*\(/i;
// Functions that produce an image -- and so a fetch or a paint -- without spelling url(), for
// example `image-set("https://…" 1x)` inside a var() fallback, which CSS.supports() accepts for any
// property because var() is only resolved at computed-value time. A caller value never needs them.
export const CSS_IMAGE_FUNCTION =
  /(?:^|[^\w-])(?:-webkit-|-moz-)?(?:image-set|cross-fade|image|element|src|paint|attr)\s*\(/i;
const IMAGE_FUNCTION = CSS_IMAGE_FUNCTION;
// Colors, lengths and insets have no string syntax; a quoted string is only ever an image or attr() argument here.
const CSS_STRING = /["']/;
const CSS_PROPERTY_NAME = /^-?[_a-zA-Z][\w-]*$|^--[\w-]+$/;
const SAFE_COLOR_ATOM = /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/;
const SAFE_COLOR_FUNCTION = /^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)$/;
const SAFE_VAR_FUNCTION = /^var$/;
const SAFE_VAR_BODY = /^--[\w-]+(?:\s*,[\s\S]+)?$/;
const SAFE_MATH_FUNCTION = /^(?:calc|min|max|clamp)$/;
const SAFE_LENGTH_ATOM =
  /^[-+]?(?:0+(?:\.0+)?|\.0+|(?:\d+|\d*\.\d+)(?:px|em|rem|%|ch|ex|cap|ic|lh|rlh|vw|vh|vi|vb|vmin|vmax|svw|svh|lvw|lvh|dvw|dvh|cm|mm|q|in|pt|pc))$/;
const SAFE_LENGTH_KEYWORDS: ReadonlySet<string> = new Set([
  'auto',
  'none',
  'fit-content',
  'max-content',
  'min-content',
  'stretch',
]);
const SAFE_INSET_KEYWORDS: ReadonlySet<string> = new Set(['auto']);

/** Splits a parenthesis-balanced CSS value on top-level whitespace only. */
function splitTopLevelTokens(value: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let start = -1;
  for (let index = 0; index < value.length; index += 1) {
    const ch = value[index]!;
    if (ch === '(') {
      if (start === -1) start = index;
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
    } else if (depth === 0 && (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r')) {
      if (start !== -1) {
        tokens.push(value.slice(start, index));
        start = -1;
      }
    } else if (start === -1) {
      start = index;
    }
  }
  if (start !== -1) tokens.push(value.slice(start));
  return tokens;
}

/** Returns the argument body when `token` is one balanced `name(...)` call with no trailing text. */
function singleCallBody(token: string, namePattern: RegExp): string | undefined {
  const open = token.indexOf('(');
  if (open <= 0 || !token.endsWith(')')) return undefined;
  if (!namePattern.test(token.slice(0, open))) return undefined;
  let depth = 0;
  for (let index = open; index < token.length; index += 1) {
    const ch = token[index]!;
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return index === token.length - 1 ? token.slice(open + 1, -1) : undefined;
    }
  }
  return undefined;
}

function isSafeVarToken(token: string): boolean {
  const body = singleCallBody(token, SAFE_VAR_FUNCTION);
  return body !== undefined && SAFE_VAR_BODY.test(body);
}

function isSafeColorFallback(trimmed: string): boolean {
  const tokens = splitTopLevelTokens(trimmed);
  if (tokens.length !== 1) return false;
  const token = tokens[0]!;
  if (SAFE_COLOR_ATOM.test(token) || isSafeVarToken(token)) return true;
  const body = singleCallBody(token, SAFE_COLOR_FUNCTION);
  return body !== undefined && body.trim() !== '';
}

function isSafeLengthToken(token: string, keywords: ReadonlySet<string>): boolean {
  if (keywords.has(token) || SAFE_LENGTH_ATOM.test(token) || isSafeVarToken(token)) return true;
  const body = singleCallBody(token, SAFE_MATH_FUNCTION);
  return body !== undefined && body.trim() !== '';
}

function isSafeLengthFallback(trimmed: string): boolean {
  const tokens = splitTopLevelTokens(trimmed);
  return tokens.length === 1 && isSafeLengthToken(tokens[0]!, SAFE_LENGTH_KEYWORDS);
}

function isSafeInsetFallback(trimmed: string): boolean {
  const tokens = splitTopLevelTokens(trimmed);
  if (tokens.length < 1 || tokens.length > 4) return false;
  for (const token of tokens) {
    if (!isSafeLengthToken(token, SAFE_INSET_KEYWORDS)) return false;
  }
  return true;
}

/**
 * Parentheses and quotes balance; nothing is interpreted inside a quoted string. A local copy of the
 * theme runtime's scan (component bundles must not pull in the theme runtime): backslashes, and so
 * escapes, are already rejected by `UNSAFE_CSS_STRUCTURE`.
 */
function isBalancedCssValue(value: string): boolean {
  let depth = 0;
  let quote = '';
  for (const character of value) {
    if (quote) {
      if (character === '\n' || character === '\r' || character === '\f') return false;
      if (character === quote) quote = '';
      continue;
    }
    if (character === '\'' || character === '"') quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')' && (depth -= 1) < 0) return false;
  }
  return quote === '' && depth === 0;
}

function structurallySafe(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    !UNSAFE_CSS_STRUCTURE.test(value) &&
    !URL_FUNCTION.test(value) &&
    !IMAGE_FUNCTION.test(value) &&
    isBalancedCssValue(value)
  );
}

function propertyAccepts(property: string, value: string, fallback: (trimmed: string) => boolean): boolean {
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports(property, value.trim());
  }
  return fallback(value.trim());
}

/**
 * Returns a CSS color only when the browser parses it as the `color` property.
 *
 * This is also the swatch guard. A caller-supplied swatch color has to be rejected unless it is
 * recognizable CSS color syntax -- both to stop it breaking out of the single declaration it is
 * assigned to (`;`, `{`, `}` terminate/reopen a declaration) and to stop non-color values such as
 * `url(...)` from being accepted, which `background` also parses and would fetch as soon as the
 * swatch renders. `CSS.supports()` alone is not enough for the first half: it accepts an unclosed
 * construct such as `rgb(0 0 0` (the parser closes it implicitly), yet the value is written, and in
 * Chromium and WebKit serialized, verbatim, so re-parsing the `style` attribute folds every later
 * declaration into the unclosed one. Every guard here therefore also requires balanced parentheses
 * and quotes, and rejects brackets, escapes and comment delimiters, before asking the browser.
 * That matters even when the value is applied through Lit's `styleMap` directive
 * rather than raw string interpolation: `styleMap`'s FIRST commit for a given attribute part
 * serializes the whole `style` value as one string (only later updates take the safe
 * `CSSStyleDeclaration.setProperty()` path), so an unsanitized value could still inject on that
 * first render.
 */
export function sanitizeCssColor(color: unknown): string | undefined {
  if (!structurallySafe(color) || CSS_STRING.test(color)) return undefined;
  return propertyAccepts('color', color, isSafeColorFallback) ? color : undefined;
}

/**
 * Returns `value` only when it is safe to apply to the CSS `property` (a kebab-case or custom
 * property name) from untrusted data: the structural guard of {@link sanitizeCssColor} (no
 * declaration breakout, brackets, escapes or comments; balanced parentheses and quotes), no `url()`
 * and no image-producing function -- so the value cannot fetch even through a `var()` fallback --
 * and, for a standard property, a value the browser parses for it. A custom property accepts any
 * value that passes the guard. Quoted strings stay allowed (`font-family`, `content`).
 */
export function sanitizeCssDeclarationValue(property: string, value: unknown): string | undefined {
  if (!CSS_PROPERTY_NAME.test(property) || !structurallySafe(value)) {
    return undefined;
  }
  if (property.startsWith('--') || typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    return value;
  }
  return CSS.supports(property, value.trim()) ? value : undefined;
}

/** Returns a CSS length only when it is valid for the named sizing property. */
export function sanitizeCssLength(
  value: unknown,
  property: 'height' | 'max-height' = 'max-height',
): string | undefined {
  if (!structurallySafe(value) || CSS_STRING.test(value)) return undefined;
  return propertyAccepts(property, value, isSafeLengthFallback) ? value : undefined;
}

/** Returns a one-to-four-value inset shorthand only when the browser accepts it. */
export function sanitizeCssInset(value: unknown): string | undefined {
  if (!structurallySafe(value) || CSS_STRING.test(value)) return undefined;
  return propertyAccepts('inset', value, isSafeInsetFallback) ? value : undefined;
}

export type SafeCssResize = 'none' | 'both' | 'horizontal' | 'vertical';

/** Resize vocabulary of a resizable text surface: the native CSS values plus `auto` (grow to content). */
export type LyraTextResize = SafeCssResize | 'auto';

/** Narrows an untrusted runtime value to the native CSS `resize` vocabulary. */
export function sanitizeCssResize(
  value: unknown,
  fallback: SafeCssResize,
): SafeCssResize {
  return value === 'none' ||
    value === 'both' ||
    value === 'horizontal' ||
    value === 'vertical'
    ? value
    : fallback;
}

export interface SafePercentRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Validates public percentage geometry before it reaches an inline style. */
export function sanitizePercentRect(value: unknown): SafePercentRect | undefined {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
    const read = (key: keyof SafePercentRect): unknown => {
      const descriptor = getOwnDataDescriptor(value, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
      )
        return undefined;
      return descriptor.value;
    };
    const x = read('x');
    const y = read('y');
    const width = read('width');
    const height = read('height');
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < 0 ||
      height < 0
    )
      return undefined;
    return { x, y, width, height };
  } catch {
    return undefined;
  }
}
