/**
 * Validation for sprite-sheet icon libraries (`registerIconLibrary(name, { spriteSheet: true })`).
 *
 * A sprite sheet is referenced, never fetched or sanitized, so the only thing standing between a
 * resolver result and `<use href>` is this check: an `http(s)` URL (or a relative one) that
 * resolves to the document's own origin and names a non-empty fragment. A document served from its
 * own custom scheme (`app://host/`) may reference a sheet on that same origin.
 */

import { isFetchableProtocolUrl, passedLocation, safeFetchUrl, type SafeUrlDocumentLocation } from '../../../internal/safe-url.js';

/** Returns the absolute same-origin `sheet.svg#id` URL for `source`, or `null` when it must not be
 *  rendered. `blob:` and `data:` URLs, other origins, and fragment-less URLs are all rejected.
 *  A passed `http(s)` `documentLocation` is the origin to match, so a page whose `<base>` points
 *  elsewhere keeps its own sheets; otherwise the base URL is.
 *  `documentLocation` also vouches for a same-origin custom scheme. It defaults to
 *  `globalThis.location` only when omitted; `undefined` or `null` is no location. */
export function resolveSpriteSheetHref(
  source: unknown,
  baseUrl: string,
  documentLocation?: SafeUrlDocumentLocation | null,
): string | null {
  const place = passedLocation(arguments.length, 2, documentLocation);
  const safe = safeFetchUrl(source, URL, place);
  if (!safe) return null;
  let url: URL;
  let base: URL;
  try {
    base = new URL(baseUrl);
    url = new URL(safe, base);
  } catch {
    return null;
  }
  if (!isFetchableProtocolUrl(url, place)) return null;
  const own = documentLocation?.protocol === 'http:' || documentLocation?.protocol === 'https:' ? documentLocation : base;
  if (url.origin !== own.origin) return null;
  if (url.hash.length < 2) return null;
  return url.href;
}
