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
