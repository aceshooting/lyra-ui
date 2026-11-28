/**
 * Validation for sprite-sheet icon libraries (`registerIconLibrary(name, { spriteSheet: true })`).
 *
 * A sprite sheet is referenced, never fetched or sanitized, so the only thing standing between a
 * resolver result and `<use href>` is this check: an `http(s)` URL (or a relative one) that
 * resolves to the document's own origin and names a non-empty fragment. A document served from its
 * own custom scheme (`app://host/`) may reference a sheet on that same origin.
 */

import { isFetchableProtocolUrl, safeFetchUrl, type SafeUrlDocumentLocation } from '../../../internal/safe-url.js';

/** Returns the absolute same-origin `sheet.svg#id` URL for `source`, or `null` when it must not be
 *  rendered. `blob:` and `data:` URLs, other origins, and fragment-less URLs are all rejected.
 *  `documentLocation` (default `globalThis.location`) vouches for a same-origin custom scheme. */
export function resolveSpriteSheetHref(
  source: unknown,
  baseUrl: string,
  documentLocation?: SafeUrlDocumentLocation | null,
): string | null {
  const safe = safeFetchUrl(source, URL, documentLocation);
  if (!safe) return null;
  let url: URL;
  let base: URL;
  try {
    base = new URL(baseUrl);
    url = new URL(safe, base);
  } catch {
    return null;
  }
  if (!isFetchableProtocolUrl(url, documentLocation)) return null;
  if (url.origin !== base.origin) return null;
  if (url.hash.length < 2) return null;
  return url.href;
}
