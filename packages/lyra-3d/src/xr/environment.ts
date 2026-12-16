/**
 * The window that owns `canvas`: its document's `defaultView`, `null` for a document without a
 * window (detached or inert), or the current global where the document exposes no `defaultView`.
 */
export function xrEnvironmentOf(canvas: { readonly ownerDocument?: unknown } | undefined): object | null {
  const owner: unknown = canvas?.ownerDocument;
  if (!isObject(owner) || !('defaultView' in owner)) return globalThis;
  const view: unknown = (owner as { readonly defaultView?: unknown }).defaultView;
  return isObject(view) ? view : null;
}

/** The `navigator.xr` object of `environment`, if it offers `requestSession`. */
export function xrSystemOf(environment: object | null): XRSystem | undefined {
  try {
    if (!environment) return undefined;
    const navigator: unknown = (environment as { readonly navigator?: unknown }).navigator;
    if (!isObject(navigator)) return undefined;
    const xr: unknown = (navigator as { readonly xr?: unknown }).xr;
    return isObject(xr) && typeof (xr as { readonly requestSession?: unknown }).requestSession === 'function' ? xr as XRSystem : undefined;
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is object {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}
