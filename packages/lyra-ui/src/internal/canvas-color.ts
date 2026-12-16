const TRANSPARENT_COLOR = 'rgba(0, 0, 0, 0)';
const IACVT_SENTINEL = 'rgb(1, 2, 3)';

/** Concrete fallback shared by canvas consumers when a live accent token cannot be resolved. */
export const DEFAULT_CANVAS_COLOR = '#0969da';

const HEX_OPAQUE = /^#([\da-f]{3}|[\da-f]{6})$/i;
// Comma-separated or space-separated, never mixed: CSS rejects `rgb(1, 2 3)`, which the probe
// then reports as invalid.
const RGB_INTEGER = /^rgb\(\s*(\d{1,3})(?:\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})|\s+(\d{1,3})\s+(\d{1,3}))\s*\)$/i;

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
  const literal = opaqueLiteralColor(normalized);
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

/** An sRGB colour as `[r, g, b, a]`: channels 0-255, alpha 0-1. */
export type CanvasRgba = readonly [number, number, number, number];

const READBACK_BASES = ['#010203', '#040506'] as const;

const readbackCanvases = new WeakMap<Document, HTMLCanvasElement>();

/** Reuses one 1px canvas per document. The context is re-acquired on every read (a canvas hands
 *  back the same context object), so a document that loses canvas support fails closed instead of
 *  reading through a context cached while it still had one. */
function readbackContext(doc: Document): CanvasRenderingContext2D | null {
  let canvas = readbackCanvases.get(doc);
  if (!canvas) {
    canvas = doc.createElementNS('http://www.w3.org/1999/xhtml', 'canvas') as HTMLCanvasElement;
    canvas.width = 1;
    canvas.height = 1;
    readbackCanvases.set(doc, canvas);
  }
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * Reads any CSS colour the canvas understands (named, hex, `hsl()`, `color-mix()`, `oklch()`, ...)
 * back as sRGB `[r, g, b, a]` by painting one pixel. Returns `undefined` for an invalid value, an
 * unresolved `var()`, or a document without a canvas. Canvas silently keeps its previous fill on
 * an invalid assignment, so the colour is painted over two different base fills; differing
 * results mean the assignment was rejected. Reuses one 1px context per document, or `context`
 * (an owner-document scratch context) whose drawing state is saved and restored around the read.
 */
export function readCanvasRgba(
  doc: Document,
  css: string,
  context?: CanvasRenderingContext2D | null
): CanvasRgba | undefined {
  // One guard covers a missing canvas and a tainted or privacy-restricted one whose getImageData
  // throws (SecurityError): both mean "colour unavailable", never an exception for the caller.
  let ctx: CanvasRenderingContext2D | null | undefined;
  try {
    ctx = context ?? readbackContext(doc);
    if (!ctx) return undefined;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    const target = ctx;
    const [first, second] = READBACK_BASES.map((base) => {
      target.clearRect(0, 0, 1, 1);
      target.fillStyle = base;
      target.fillStyle = css;
      target.fillRect(0, 0, 1, 1);
      return target.getImageData(0, 0, 1, 1).data;
    }) as [Uint8ClampedArray, Uint8ClampedArray];
    for (let i = 0; i < 4; i++) if ((first[i] ?? 0) !== (second[i] ?? 0)) return undefined;
    return [first[0] ?? 0, first[1] ?? 0, first[2] ?? 0, (first[3] ?? 0) / 255];
  } catch {
    // A canvas keeps returning the same context, even when its pixels can no longer be read.
    if (!context) readbackCanvases.delete(doc);
    return undefined;
  } finally {
    ctx?.restore();
  }
}

/** Serializes a colour as a comma-form `rgb()`/`rgba()` string (alpha omitted when opaque). */
export function toRgbaString(color: CanvasRgba): string {
  const [r, g, b, a] = color;
  const channel = (v: number): number => Math.min(255, Math.max(0, Math.round(Number.isFinite(v) ? v : 0)));
  const alpha = Math.min(1, Math.max(0, Number.isFinite(a) ? a : 1));
  return alpha >= 1
    ? `rgb(${channel(r)}, ${channel(g)}, ${channel(b)})`
    : `rgba(${channel(r)}, ${channel(g)}, ${channel(b)}, ${Number(alpha.toFixed(3))})`;
}
