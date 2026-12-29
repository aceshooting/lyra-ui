// URL safety is sink-specific. A `data:` URL is inert when used as media or
// fetched as data, but navigating an anchor to `data:text/html,...` creates an
// active document. Keep the anchor allowlists deliberately narrower.
//
// The two anchor allowlists differ on `mailto:` because they answer different
// questions. A navigation anchor asks "may the user go here?" -- handing off to
// the mail client is a legitimate destination. A download anchor asks "does this
// name a retrievable resource?" -- `mailto:` names no bytes, so a `download`
// attribute pointed at one is meaningless and the affordance should degrade to
// its inert state instead. Download is therefore a strict subset of resource,
// which is what lets a media component treat "failed the media-src check" as
// "necessarily fails the download-href check too".
const SAFE_RESOURCE_SCHEMES = new Set(['http:', 'https:', 'blob:', 'data:']);
const SAFE_DOWNLOAD_SCHEMES = new Set(['http:', 'https:', 'blob:']);
const SAFE_LINK_SCHEMES = new Set(['http:', 'https:', 'blob:', 'mailto:']);

// Fixed web bases on both web schemes let relative and scheme-relative inputs parse through the
// WHATWG URL algorithm while rejecting malformed hostless `https:`/`https:?a=1`/`https:#x` inputs
// that would otherwise borrow a same-scheme base's authority as special-relative URLs.
const PARSE_BASE = 'https://lyra.invalid/';
const ALTERNATE_PARSE_BASE = 'http://lyra.invalid/';

/** Strips what the URL parser strips around an address: C0 controls and space. `trim()` also takes
 *  characters that are part of the address, so it must not decide on one that stays as written. */
export function trimUrl(value: string): string {
  return value.replace(/^[\x00-\x20]+/, '').replace(/[\x00-\x20]+$/, '');
}

function safeUrlOrNull(
  url: unknown,
  allowedSchemes: ReadonlySet<string>,
  URLCtor: typeof URL,
): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (trimmed === '') return null;

  try {
    const protocol = new URLCtor(trimmed).protocol;
    return allowedSchemes.has(protocol) ? trimmed : null;
  } catch {
    try {
      const protocol = new URLCtor(trimmed, PARSE_BASE).protocol;
      new URLCtor(trimmed, ALTERNATE_PARSE_BASE);
      return allowedSchemes.has(protocol) ? trimmed : null;
    } catch {
      return null;
    }
  }
}

/** The parts of the current document's `location` the same-origin resource rule reads. */
export interface SafeUrlDocumentLocation {
  readonly protocol: string;
  readonly host: string;
  readonly origin: string;
}

// A document served from its own non-web scheme (a desktop shell's privileged `app://host/`) builds
// absolute asset URLs on that scheme, which the fixed resource allowlist would refuse. Such a URL
// is admitted only when it names the document's own origin exactly. Script-executing schemes never
// qualify, nor do `file:` (one file document would unlock the whole local filesystem) and `about:`.
const NEVER_SAME_ORIGIN_SCHEMES = new Set(['javascript:', 'vbscript:', 'file:', 'about:']);

function currentDocumentLocation(): SafeUrlDocumentLocation | null {
  return (globalThis as { location?: SafeUrlDocumentLocation }).location ?? null;
}

/** The location a caller passed, or the current document's when it passed none. Only an omitted
 *  argument falls back: an explicit `undefined` (a windowless document's `view?.location`) means no
 *  location, so a custom-scheme parent page never vouches for another document.
 *
 *  A wrapper that takes its own optional `documentLocation` must resolve it here, with its own
 *  `arguments.length`, before forwarding it: forwarding an omitted one passes an explicit
 *  `undefined`. `given` is that length and `index` the argument's position. */
export function passedLocation(
  given: number,
  index: number,
  documentLocation: SafeUrlDocumentLocation | null | undefined,
): SafeUrlDocumentLocation | null {
  return given > index ? documentLocation ?? null : currentDocumentLocation();
}

/** `passedLocation()` for an options object: only an absent `documentLocation` key (or no object at
 *  all) falls back to the current document's location. */
export function optionLocation(
  options: { readonly documentLocation?: SafeUrlDocumentLocation | null | undefined } | null | undefined,
): SafeUrlDocumentLocation | null {
  return options && 'documentLocation' in options ? options.documentLocation ?? null : currentDocumentLocation();
}

function isSameOriginCustomScheme(
  url: string,
  documentLocation: SafeUrlDocumentLocation | null | undefined,
  URLCtor: typeof URL,
): boolean {
  if (!documentLocation) return false;
  let protocol: unknown, host: unknown, origin: unknown;
  try {
    ({ protocol, host, origin } = documentLocation);
  } catch {
    // A location whose getters throw vouches for nothing.
    return false;
  }
  if (typeof protocol !== 'string' || typeof host !== 'string' || typeof origin !== 'string') return false;
  // The document must hold a real tuple origin on that scheme and host: an opaque (`null`) origin
  // or one that disagrees with its own scheme and host never vouches for anything.
  if (host === '' || origin === 'null' || origin !== `${protocol}//${host}`) return false;
  if (NEVER_SAME_ORIGIN_SCHEMES.has(protocol)) return false;
  let parsed: URL;
  try {
    // No base: only an absolute URL can name a scheme of its own.
    parsed = new URLCtor(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== protocol || parsed.host !== host) return false;
  // Credentials never ride along on a same-origin custom-scheme request.
  if (parsed.username !== '' || parsed.password !== '') return false;
  // Engines report `null` for a non-special scheme's origin unless the scheme is registered as
  // standard; when an origin is reported it must match too.
  return parsed.origin === 'null' || parsed.origin === origin;
}

/** True when an already-resolved absolute `url` may be requested by a loader that only talks to
 * web origins: an `http:`/`https:` URL, or one that names exactly the current document's own
 * non-opaque custom-scheme origin under the rule `safeMediaSrc()` applies (so an app served from
 * `app://host/` can load its own assets). A custom-scheme URL carrying credentials, on another
 * origin, on an opaque-origin document, or on `javascript:`, `vbscript:`, `file:` or `about:` is
 * refused. Credentials on an `http:`/`https:` URL are left to the caller's own check.
 * `documentLocation` defaults to `globalThis.location` only when omitted; an explicit `undefined` or
 * `null` is no location, and then only `http:`/`https:` pass. */
export function isFetchableProtocolUrl(
  url: URL,
  documentLocation?: SafeUrlDocumentLocation | null,
  URLCtor: typeof URL = URL,
): boolean {
  if (url.protocol === 'http:' || url.protocol === 'https:') return true;
  if (url.username !== '' || url.password !== '') return false;
  return isSameOriginCustomScheme(url.href, passedLocation(arguments.length, 1, documentLocation), URLCtor);
}

function safeResourceUrlOrNull(
  url: unknown,
  URLCtor: typeof URL,
  documentLocation: SafeUrlDocumentLocation | null | undefined,
): string | null {
  const safe = safeUrlOrNull(url, SAFE_RESOURCE_SCHEMES, URLCtor);
  if (safe !== null || typeof url !== 'string') return safe;
  const trimmed = url.trim();
  return trimmed !== '' && isSameOriginCustomScheme(trimmed, documentLocation, URLCtor) ? trimmed : null;
}

/** Returns a trimmed URL safe for an `<img>`/`<video>` `src`, or `null`.
 * Relative URLs and `http:`, `https:`, `blob:`, and `data:` are allowed. The
 * platform parser performs the same control-character normalization as DOM
 * URL sinks, preventing obfuscated schemes such as `java\tscript:`.
 * An absolute URL on another scheme is also allowed when it names exactly the
 * current document's own non-opaque origin (scheme, host and port), so an app
 * served from a custom scheme such as `app://host/` can load its own assets;
 * `javascript:`, `vbscript:`, `file:` and `about:` never qualify. Without a
 * document location (SSR, `null`) only the fixed allowlist applies.
 * `documentLocation` defaults to `globalThis.location` only when omitted; an explicit `undefined` or
 * `null` is no location. */
export function safeMediaSrc(
  url: unknown,
  URLCtor: typeof URL = URL,
  documentLocation?: SafeUrlDocumentLocation | null,
): string | null {
  return safeResourceUrlOrNull(url, URLCtor, passedLocation(arguments.length, 2, documentLocation));
}

/** Returns a trimmed URL safe to pass to `fetch()`, or `null`. This shares the
 * resource allowlist with media sources so text/image `data:` URLs remain
 * usable, while navigation-only and executable schemes are rejected. It also
 * shares `safeMediaSrc()`'s same-origin custom-scheme rule. */
export function safeFetchUrl(
  url: unknown,
  URLCtor: typeof URL = URL,
  documentLocation?: SafeUrlDocumentLocation | null,
): string | null {
  return safeResourceUrlOrNull(url, URLCtor, passedLocation(arguments.length, 2, documentLocation));
}

/** What names the document a URL will load in: an element (its `ownerDocument`) or the document. */
export type UrlOwner = Document | { readonly ownerDocument?: Document | null };

function ownerWindow(owner: UrlOwner): (Window & typeof globalThis) | null {
  return ('defaultView' in owner ? owner.defaultView : owner.ownerDocument?.defaultView) ?? null;
}

/** `safeMediaSrc()` judged by the document `owner` lives in, which is where the URL will load. Use
 * this in components: after adoption into an iframe or popup the global `location` names another
 * origin. A document with no window (server rendering, an inert document) has no location, so only
 * the fixed scheme allowlist applies there. */
export function safeMediaSrcFor(owner: UrlOwner, url: unknown): string | null {
  const view = ownerWindow(owner);
  return safeMediaSrc(url, view?.URL ?? URL, view?.location ?? null);
}

/** `safeFetchUrl()` judged by the document `owner` lives in; see `safeMediaSrcFor()`. */
export function safeFetchUrlFor(owner: UrlOwner, url: unknown): string | null {
  const view = ownerWindow(owner);
  return safeFetchUrl(url, view?.URL ?? URL, view?.location ?? null);
}

/** Returns a trimmed URL safe for a *navigation* `<a href>`, or `null`.
 * `http:`, `https:`, `blob:`, `mailto:`, and relative URLs are allowed.
 * `data:` is intentionally excluded because following it can open an active
 * document; `mailto:` is allowed because it hands off to the mail client
 * rather than navigating a document. Use `safeDownloadHref()` instead for an
 * anchor that retrieves a resource (one carrying a `download` attribute). */
export function safeLinkHref(url: unknown, URLCtor: typeof URL = URL): string | null {
  return safeUrlOrNull(url, SAFE_LINK_SCHEMES, URLCtor);
}

/** Returns a trimmed URL safe for a *download/open* `<a href>` pointing at a
 * resource, or `null`. `http:`, `https:`, `blob:`, and relative URLs are
 * allowed. This is `safeLinkHref()` minus `mailto:`: a mail handoff names no
 * retrievable bytes, so pairing it with a `download` attribute is meaningless.
 * The allowlist is a strict subset of `safeMediaSrc()`'s, so a URL that fails
 * the media-src check necessarily fails this one too. */
export function safeDownloadHref(url: unknown, URLCtor: typeof URL = URL): string | null {
  return safeUrlOrNull(url, SAFE_DOWNLOAD_SCHEMES, URLCtor);
}

// An action link is an anchor the page author writes on a button-like control (`lr-button`,
// `lr-icon-button`), never one projected from rendered content. Besides `safeLinkHref()`'s schemes
// it may hand off to the phone dialer (`tel:`) or the messaging app (`sms:`): like `mailto:`, both
// leave the page for a system handler, name no web origin and execute nothing. They stay out of
// `SAFE_LINK_SCHEMES` because that allowlist also guards untrusted rendered content (Markdown
// links), where admitting a new handoff scheme would change what such content can produce.
const SAFE_ACTION_LINK_SCHEMES = new Set([...SAFE_LINK_SCHEMES, 'tel:', 'sms:']);

/** Returns a trimmed URL safe for an author-written action anchor (a link styled as a button), or
 * `null`. This is `safeLinkHref()` plus the `tel:` and `sms:` handoff schemes. Use it only for an
 * `href` the page author sets directly on a control; content-derived links keep `safeLinkHref()`.
 * A `download` anchor keeps `safeDownloadHref()`, which names neither scheme. */
export function safeActionLinkHref(url: unknown, URLCtor: typeof URL = URL): string | null {
  return safeUrlOrNull(url, SAFE_ACTION_LINK_SCHEMES, URLCtor);
}

// A document-navigation sink (an `<iframe src>`, a full page navigation) becomes an active,
// executable document once loaded, unlike a resource sink that only ever renders/fetches bytes.
// `data:` and `blob:` are therefore excluded even though both are allowed for `safeMediaSrc()`/
// `safeFetchUrl()`: either can carry a complete attacker-controlled HTML document just as readily
// as `data:text/html,...` can. `mailto:` is also excluded, unlike `safeLinkHref()`: it hands off
// to the mail client instead of loading a document, so it names no navigable target here.
const SAFE_DOCUMENT_NAVIGATION_SCHEMES = new Set(['http:', 'https:']);

/** Returns a trimmed URL safe to navigate an active document to -- an `<iframe src>` or a full
 * page navigation -- or `null`. Only `http:`, `https:`, and relative URLs are allowed; this is
 * the narrowest allowlist in this module; see the scheme-set comment above for why `data:`,
 * `blob:`, and `mailto:` are each excluded here even though one or more of the other sinks in
 * this module allow them. */
export function safeDocumentNavigationUrl(url: unknown, URLCtor: typeof URL = URL): string | null {
  return safeUrlOrNull(url, SAFE_DOCUMENT_NAVIGATION_SCHEMES, URLCtor);
}

/** Returns a trimmed URL safe for an `<iframe src>`, or `null`. An alias of
 * `safeDocumentNavigationUrl()` named for its most common caller (`<lr-mcp-app>`'s sandboxed
 * frame); the two names share one implementation because the underlying question -- "may this
 * become an actively-navigated document?" -- is identical for both callers. */
export function safeFrameSrc(url: unknown, URLCtor: typeof URL = URL): string | null {
  return safeDocumentNavigationUrl(url, URLCtor);
}

/** Token that admits URLs without their own scheme in a `parseLinkSchemes()` set. */
const RELATIVE_LINK_TOKEN = 'relative';

/** Parses a space- or comma-separated scheme list (`'https mailto'`, `'https: relative'`) into an
 * allowlist for `safeLinkHrefWithin()`. Tokens are case-insensitive and may end in `:`. Only
 * `safeLinkHref()`'s own schemes and `relative` are kept; any other token (`data`, `javascript`,
 * a typo) is ignored, so the result can only narrow the default allowlist, never widen it.
 * `null`/`undefined` means "not configured" and returns `null`; any string, including an empty
 * one or one with no recognised token, returns a set, which may be empty and then admits no URL. */
export function parseLinkSchemes(value: unknown): ReadonlySet<string> | null {
  if (value === null || value === undefined) return null;
  const allowed = new Set<string>();
  for (const raw of String(value).split(/[\s,]+/)) {
    const token = raw.trim().toLowerCase().replace(/:$/, '');
    if (token === RELATIVE_LINK_TOKEN) allowed.add(RELATIVE_LINK_TOKEN);
    else if (token !== '' && SAFE_LINK_SCHEMES.has(`${token}:`)) allowed.add(`${token}:`);
  }
  return allowed;
}

/** Returns a trimmed URL safe for a navigation `<a href>` under a narrowed allowlist from
 * `parseLinkSchemes()`, or `null`. The URL must first pass `safeLinkHref()`; then an absolute URL
 * must use a listed scheme, and a URL with no scheme of its own (a path, query, fragment or
 * scheme-relative `//host` URL, all of which inherit the document's scheme) needs `relative`. */
export function safeLinkHrefWithin(
  url: unknown,
  allowed: ReadonlySet<string>,
  URLCtor: typeof URL = URL,
): string | null {
  const safe = safeUrlOrNull(url, SAFE_LINK_SCHEMES, URLCtor);
  if (safe === null) return null;
  let protocol: string | null;
  try {
    protocol = new URLCtor(safe).protocol;
  } catch {
    protocol = null;
  }
  if (protocol === null) return allowed.has(RELATIVE_LINK_TOKEN) ? safe : null;
  return allowed.has(protocol) ? safe : null;
}
