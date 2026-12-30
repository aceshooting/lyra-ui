export { readCanvasRgba, toRgbaString, type CanvasRgba } from './canvas-rgba.js';

const TRANSPARENT_COLOR = 'rgba(0, 0, 0, 0)';
const IACVT_SENTINEL = 'rgb(1, 2, 3)';

/** Concrete fallback shared by canvas consumers when a live accent token cannot be resolved. */
export const DEFAULT_CANVAS_COLOR = '#0969da';

const HEX_OPAQUE = /^#([\da-f]{3}|[\da-f]{6})$/i;
// Comma-separated or space-separated, never mixed: CSS rejects `rgb(1, 2 3)`, which the probe
// then reports as invalid.
const RGB_INTEGER = /^rgb\(\s*(\d{1,3})(?:\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})|\s+(\d{1,3})\s+(\d{1,3}))\s*\)$/i;

// `var(--a)`, or variables that are each other's only fallback: `var(--a, var(--b))`.
const VARIABLE_CHAIN = /^(?:var\(\s*--[\w-]+\s*,\s*)*var\(\s*--[\w-]+(?:\s*\))+$/i;

/** The names in a chain of variables, outermost first; `undefined` for any other text. */
function variableChain(color: string): string[] | undefined {
  if (!VARIABLE_CHAIN.test(color)) return undefined;
  const names = color.match(/--[\w-]+/g)!;
  return color.split(')').length - 1 === names.length ? names : undefined;
}

/** An empty computed value and a missing variable serialize identically. Only a missing
 *  variable lets the literal shortcut advance to the next arm of a var() chain. */
function hasVariable(scope: Element, style: CSSStyleDeclaration, name: string): boolean {
  if (typeof scope.computedStyleMap === 'function') return scope.computedStyleMap().has(name);
  for (let index = style.length - 1; index >= 0; index--) {
    if (style.item(index) === name) return true;
  }
  return false;
}

/** The computed form of an opaque hex or integer `rgb()` literal, which needs no DOM probe:
 *  neither the theme nor forced colors (the probe opts out of them) can change it. */
function opaqueLiteralColor(color: string): string | undefined {
  const hex = HEX_OPAQUE.exec(color);
  if (hex) {
    const digits = hex[1]!.length === 3 ? [...hex[1]!].map((digit) => digit + digit).join('') : hex[1]!;
    const channel = (index: number): number => Number.parseInt(digits.slice(index * 2, index * 2 + 2), 16);
    return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
  }
  const rgb = RGB_INTEGER.exec(color);
  if (!rgb) return undefined;
  const channels = [rgb[1], rgb[2] ?? rgb[4], rgb[3] ?? rgb[5]].map(Number);
  return channels.every((value) => value <= 255) ? `rgb(${channels.join(', ')})` : undefined;
}

/**
 * Resolves a CSS color expression in an element's live theme scope. Canvas APIs silently retain
 * their previous paint when assigned an unresolved variable, `currentColor`, or an invalid value,
 * so every canvas-bound color must cross this concrete DOM color probe first.
 */
export function resolveCanvasColor(scope: Element, color: string, fallback: string): string {
  const ownerDocument = scope.ownerDocument;
  const view = ownerDocument.defaultView;
  if (!view || typeof view.getComputedStyle !== 'function') return fallback;

  const normalized = color.trim().toLowerCase();
  // Reading the value of a variable costs far less than a probe, and most tokens hold a literal.
  const variables = variableChain(color.trim());
  let text = normalized;
  if (variables) {
    const style = view.getComputedStyle(scope);
    text = '';
    for (let index = 0; index < variables.length; index++) {
      const name = variables[index]!;
      const value = style.getPropertyValue(name);
      if (value) {
        text = value.trim().toLowerCase();
        break;
      }
      // Let the browser resolve a defined empty value through the normal color probe.
      if (index + 1 < variables.length && hasVariable(scope, style, name)) break;
    }
  }
  const literal = opaqueLiteralColor(text);
  if (literal) return literal;
  if (normalized === 'currentcolor' || normalized === 'inherit' || normalized === 'unset') {
    return view.getComputedStyle(scope).color || fallback;
  }

  const probe = ownerDocument.createElement('span');
  probe.hidden = true;
  probe.setAttribute('aria-hidden', 'true');
  probe.style.color = 'inherit';
  // Forced colors replace a computed `background-color` with a system color, which would hand
  // every canvas consumer `Canvas` instead of the token it asked for; the probe opts out so the
  // read reports the authored value (consumers apply their own forced-color palette).
  probe.style.setProperty('forced-color-adjust', 'none');
  probe.style.backgroundColor = color;
  if (!probe.style.backgroundColor) return fallback;
  (scope.shadowRoot ?? scope).append(probe);
  try {
    const computed = view.getComputedStyle(probe);
    const first = computed.backgroundColor;
    if (!first) return fallback;
    if (first !== TRANSPARENT_COLOR && first !== 'transparent') return first;

    // Both a legitimate transparent color and an invalid-at-computed-value-time expression
    // (`var(--missing)`) resolve `background-color` to `rgba(0, 0, 0, 0)`. Probe the same
    // expression on `border-top-color` (whose initial value is `currentColor`) under a sentinel
    // `color`: an IACVT expression keeps `background-color` transparent and resets
    // `border-top-color` to the sentinel, whereas a true transparent color makes
    // `border-top-color` transparent and a `currentColor`-dependent expression shifts
    // `background-color` away from transparent.
    probe.style.color = IACVT_SENTINEL;
    probe.style.borderTopColor = color;
    const sentinelStyle = view.getComputedStyle(probe);
    if (sentinelStyle.backgroundColor !== first) return first;
    return !sentinelStyle.borderTopColor || sentinelStyle.borderTopColor === IACVT_SENTINEL
      ? fallback
      : first;
  } finally {
    probe.remove();
  }
}

/**
 * Array form of `resolveCanvasColor`, memoized across the batch.
 *
 * Each individual resolution inserts a probe element into the scope and reads
 * `getComputedStyle`, forcing a synchronous style recalculation -- twice for a color that hits the
 * first sentinel. That is a fine price once per chart, and a punishing one per *data point*: a
 * series carrying a per-point `color` array paid it for every row, so a 600-point series meant 600
 * probe insertions and at least 600 forced recalcs before a single pixel was drawn. On WebKit that
 * alone overran the test suite's 6s per-test timeout.
 *
 * Authored color arrays are overwhelmingly a handful of distinct strings repeated across many
 * points (a two-tone threshold ramp, one highlight against one base), so memoizing by string
 * collapses the work to the number of *distinct* colors. The cache lives exactly as long as this
 * call, so a later draw still re-reads the live theme and picks up `--lr-*` changes.
 */
export function resolveCanvasColors(
  scope: Element,
  colors: Iterable<string>,
  fallback: string
): string[] {
  const memo = new Map<string, string>();
  const resolved: string[] = [];
  for (const color of colors) {
    let value = memo.get(color);
    if (value === undefined) {
      value = resolveCanvasColor(scope, color, fallback);
      memo.set(color, value);
    }
    resolved.push(value);
  }
  return resolved;
}
