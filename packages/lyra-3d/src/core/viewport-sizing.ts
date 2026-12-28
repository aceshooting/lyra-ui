/** Largest backing store edge a WebGL surface requests, whatever the GPU reports. */
export const LYRA_3D_MAX_BACKING_AXIS = 8192;
/** Largest backing store area, in device pixels, a WebGL surface requests (8192 by 4096). */
export const LYRA_3D_MAX_BACKING_PIXELS = 33_554_432;
// WebGL 2 guarantees at least 2048 for every one of these limits.
const WEBGL2_MIN_LIMIT = 2048;

export function backingStoreAxisLimit(gl: WebGL2RenderingContext): number {
  let limit = LYRA_3D_MAX_BACKING_AXIS;
  const take = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) limit = Math.min(limit, Math.max(WEBGL2_MIN_LIMIT, Math.floor(value)));
  };
  try {
    const dims: unknown = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if (dims && typeof dims === 'object' && 'length' in dims) {
      const pair = dims as ArrayLike<unknown>;
      take(pair[0]);
      take(pair[1]);
    }
    take(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    take(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  } catch {
    return 4096;
  }
  return limit;
}

/**
 * The device pixel ratio actually used for a `width` by `height` CSS-pixel viewport: `requested`
 * lowered until neither backing store edge exceeds `maxAxis` and the area stays within
 * {@link LYRA_3D_MAX_BACKING_PIXELS}. Logical (CSS) coordinates are unaffected.
 */
export function cappedPixelRatio(width: number, height: number, requested: number, maxAxis = LYRA_3D_MAX_BACKING_AXIS): number {
  const w = Math.min(Number.MAX_VALUE, Math.max(1, width));
  const h = Math.min(Number.MAX_VALUE, Math.max(1, height));
  // Separate roots: the product of two large finite sizes would overflow.
  const ratio = Math.min(requested, maxAxis / w, maxAxis / h, Math.sqrt(LYRA_3D_MAX_BACKING_PIXELS) / Math.sqrt(w) / Math.sqrt(h));
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** Shrinks the height before the width can grow, so that turning a canvas never requests more than both caps allow. */
export function shrinkBackingHeight(canvas: { height: number }, height: number): void {
  if (height < canvas.height) canvas.height = height;
}

/**
 * The factors that turn client (transformed) pixel distances into the viewport's layout pixels.
 * Pickers, projection and panning work in the size the host passed to `resize()`, so a CSS
 * transform such as `scale()` is divided out.
 */
export function clientLayoutScale(
  rect: { readonly width: number; readonly height: number },
  size: { readonly width: number; readonly height: number },
): { scaleX: number; scaleY: number } {
  const factor = (layout: number, client: number) => {
    const value = client > 0 && Number.isFinite(client) ? layout / client : 1;
    return Number.isFinite(value) && value > 0 ? value : 1;
  };
  return { scaleX: factor(size.width, rect.width), scaleY: factor(size.height, rect.height) };
}
