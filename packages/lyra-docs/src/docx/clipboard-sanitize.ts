import { admitDocx } from './admission.js';
import { DOCX_LIMITS } from './commands.js';
import { isSafeDocxHyperlink } from './hyperlink-policy.js';
import { inspectDocxImage } from './image-bytes.js';

/** Matches the engine's clipboard HTML ceiling (64 MiB characters). */
const MAX_CLIPBOARD_HTML_CHARS = 64 * 1024 * 1024;
/** Matches the engine's per-image clipboard ceiling (2 MiB decoded bytes). */
const MAX_CLIPBOARD_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_DATA_IMAGE = /^data:image\/(?:png|jpeg|jpg|gif);base64,([A-Za-z0-9+/=]+)$/i;
const FRAGMENT_TOKEN = /data-docx-fragment/i;
const FRAGMENT_ATTR = /data-docx-fragment\s*=\s*(?:\x22([^\x22]*)\x22|\x27([^\x27]*)\x27)/gi;
const FRAGMENT_ATTRIBUTES = [
  'data-docx-fragment',
  'data-docx-fragment-end',
  'data-docx-fragment-rows',
  'data-docx-cut',
] as const;

export type ClipboardHtmlParser = (html: string) => Document;

const BASE64_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < alphabet.length; i++) table[alphabet.charCodeAt(i)] = i;
  return table;
})();

/** Decode strict RFC 4648 base64 into a bounded `Uint8Array` without over-allocating. */
function decodeBoundedBase64(encoded: string, maxBytes: number): Uint8Array | null {
  if (!encoded || encoded.length % 4 !== 0) return null;
  let padding = 0;
  if (encoded.endsWith('==')) padding = 2;
  else if (encoded.endsWith('=')) padding = 1;
  const outputLength = (encoded.length / 4) * 3 - padding;
  if (outputLength <= 0 || outputLength > maxBytes) return null;
  const output = new Uint8Array(outputLength);
  let out = 0;
  for (let i = 0; i < encoded.length; i += 4) {
    const c0 = encoded.charCodeAt(i);
    const c1 = encoded.charCodeAt(i + 1);
    const c2 = encoded.charCodeAt(i + 2);
    const c3 = encoded.charCodeAt(i + 3);
    const last = i + 4 === encoded.length;
    const v0 = c0 < 128 ? BASE64_LOOKUP[c0]! : -1;
    const v1 = c1 < 128 ? BASE64_LOOKUP[c1]! : -1;
    const pad2 = last && padding === 2 && c2 === 61;
    const pad3 = last && padding >= 1 && c3 === 61;
    const v2 = pad2 ? 0 : c2 < 128 ? BASE64_LOOKUP[c2]! : -1;
    const v3 = pad3 ? 0 : c3 < 128 ? BASE64_LOOKUP[c3]! : -1;
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return null;
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    output[out++] = (triple >>> 16) & 0xff;
    if (!pad2) output[out++] = (triple >>> 8) & 0xff;
    if (!pad3) output[out++] = triple & 0xff;
  }
  return output;
}

/** True when clipboard HTML mentions a serialized OOXML fragment attribute. */
export function hasDocxFragmentAttribute(html: string): boolean {
  return FRAGMENT_TOKEN.test(html);
}

/** Extract a single unambiguous `data-docx-fragment` payload; returns null on ambiguity or absence. */
function extractSingleFragmentPayload(html: string): string | null {
  FRAGMENT_ATTR.lastIndex = 0;
  let found: string | null = null;
  let match: RegExpExecArray | null;
  while ((match = FRAGMENT_ATTR.exec(html)) !== null) {
    if (found !== null) return null;
    found = match[1] ?? match[2] ?? '';
  }
  return found && found.length > 0 ? found : null;
}

function defaultParseHtml(html: string): Document | null {
  if (typeof DOMParser !== 'function') return null;
  return new DOMParser().parseFromString(html, 'text/html');
}

function isAdmittedClipboardImageSrc(src: string): boolean {
  if (src.length > MAX_CLIPBOARD_IMAGE_BYTES * 2) return false;
  const match = ALLOWED_DATA_IMAGE.exec(src);
  if (!match) return false;
  const bytes = decodeBoundedBase64(match[1]!, MAX_CLIPBOARD_IMAGE_BYTES);
  if (!bytes) return false;
  return inspectDocxImage(bytes).ok;
}

/**
 * Synchronously sanitize external clipboard HTML against Lyra's DOCX admission policy:
 * removes `<svg>` elements, rejects any `<img>` whose `src` is not a valid static PNG, JPEG or GIF
 * passing `inspectDocxImage()`, strips unsafe `<a href>` / `<area href>` values failing
 * `isSafeDocxHyperlink()`, and optionally strips all `data-docx-fragment*` / `data-docx-cut`
 * attributes. Rewritten HTML keeps a fragment only when it is `admittedFragment`, the one payload that
 * passed admission. Returns `null` when nothing safe remains or HTML parsing is unavailable. `leftOut` runs when a
 * picture, or HTML beyond the size limit, does not reach the document.
 */
export function sanitizeClipboardHtmlSync(
  html: string,
  stripFragments = false,
  parseHtml?: ClipboardHtmlParser,
  admittedFragment: string | null = null,
  leftOut?: () => void,
): string | null {
  if (html.length > MAX_CLIPBOARD_HTML_CHARS) leftOut?.();
  if (!html || html.length > MAX_CLIPBOARD_HTML_CHARS) return null;
  const doc = parseHtml ? parseHtml(html) : defaultParseHtml(html);
  if (!doc?.body) return null;
  let mutated = false;

  if (stripFragments) {
    for (const element of doc.querySelectorAll('*')) {
      for (const attr of FRAGMENT_ATTRIBUTES) {
        if (element.hasAttribute(attr)) {
          element.removeAttribute(attr);
          mutated = true;
        }
      }
    }
  }

  let pictures = false;
  for (const svg of [...doc.querySelectorAll('svg')]) {
    svg.remove();
    mutated = pictures = true;
  }

  for (const img of [...doc.querySelectorAll('img')]) {
    const src = img.getAttribute('src');
    if (src !== null && !isAdmittedClipboardImageSrc(src)) {
      img.remove();
      mutated = pictures = true;
    }
  }
  // An admitted payload brings its own pictures.
  if (pictures && admittedFragment === null) leftOut?.();

  for (const link of doc.querySelectorAll('a[href], area[href]')) {
    const href = link.getAttribute('href') ?? '';
    const cleaned = href.replace(/[\t\n\r]/g, '').replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '');
    if (!isSafeDocxHyperlink(cleaned)) {
      link.removeAttribute('href');
      mutated = true;
    }
  }

  if (!mutated && !stripFragments) return html;

  const hasContent = (doc.body.textContent ?? '').trim().length > 0
    || doc.body.querySelector('img[src], table, [data-docx-editor-chart], [data-docx-fragment]') !== null;
  if (!hasContent) return null;

  let serialized = doc.head && doc.head.children.length > 0
    ? doc.documentElement.outerHTML
    : doc.body.innerHTML;
  // The engine scans the HTML string for the first quoted fragment instead of walking attributes, and
  // serialization can create one: it decodes escaped text, leaves its quotes bare, and quotes bare values.
  // So unless the admitted payload is the only one left, the hyphen of every such name becomes a character reference:
  // the scan finds none, and the parser still reads the same words. Without an admitted payload nothing is compared:
  // `null` also stands for several fragments.
  if (stripFragments || admittedFragment === null || extractSingleFragmentPayload(serialized) !== admittedFragment) {
    serialized = serialized.replace(/data-(?=docx-(?:fragment|cut))/gi, match => `${match.slice(0, -1)}&#45;`);
  }
  return serialized;
}

/**
 * Validate any embedded `data-docx-fragment` ZIP with `admitDocx()` and sanitize the HTML payload
 * before it reaches the document engine's paste and drop handlers.
 */
export async function sanitizeClipboardHtml(
  html: string,
  signal?: AbortSignal,
  parseHtml?: ClipboardHtmlParser,
  leftOut?: () => void,
): Promise<string | null> {
  if (html.length > MAX_CLIPBOARD_HTML_CHARS || !hasDocxFragmentAttribute(html))
    return sanitizeClipboardHtmlSync(html, false, parseHtml, null, leftOut);
  const encoded = extractSingleFragmentPayload(html);
  let admittedFragment: string | null = null;
  if (encoded !== null) {
    const bytes = decodeBoundedBase64(encoded, DOCX_LIMITS.inputBytes);
    if (bytes !== null) {
      const admitted = await admitDocx(bytes, signal);
      if (admitted.ok) admittedFragment = encoded;
    }
  }
  return sanitizeClipboardHtmlSync(html, admittedFragment === null, parseHtml, admittedFragment, leftOut);
}
