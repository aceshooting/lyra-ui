import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import { parseLinkSchemes, safeLinkHrefWithin, safeMediaSrc } from '../../../internal/safe-url.js';

/**
 * HTML ingress policy of `<lr-rich-text-editor>`: every HTML string that can become editor content
 * (a `value` write, a paste, a drop, `insertContent(..., { as: 'html' })`) passes through
 * {@link sanitizeRichTextHtml} before the editor's schema parses it. The schema is the second
 * allowlist; this module is the first, and it never has a bypass.
 */

/** Whether `<img>` survives ingress: never, or with an absolute `https:` source only. */
export type RichTextImagePolicy = 'none' | 'remote';

/** Input longer than this many UTF-16 code units (512 KB) is reduced to its plain text. */
export const RICH_TEXT_MAX_HTML_LENGTH = 262_144;

/** Link schemes admitted when `link-schemes` is not set. */
const RICH_TEXT_DEFAULT_LINK_SCHEMES = 'https http mailto relative';

const BLOCK_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre', 'hr', 'br'];
// `b`, `i`, `del` and `strike` are common paste spellings the schema maps onto its own marks.
const MARK_TAGS = ['strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'code', 'a'];
// Other blocks. The editor has no node for them, but each starts a line of its own.
const BLOCK_WRAPPERS = ['address', 'article', 'aside', 'center', 'dd', 'details', 'dialog', 'div', 'dl', 'dt', 'fieldset',
  'figcaption', 'figure', 'footer', 'header', 'hgroup', 'legend', 'main', 'nav', 'section', 'summary'];
const TABLE_WRAPPERS = ['table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'];
const ALLOWED_ATTR = ['href', 'start', 'src', 'alt'];

// Wrappers whose removal only unwraps their content, and attributes that only carried presentation
// or identity. Dropping them changes nothing a user wrote, so they are not reported as filtered.
const UNREPORTED_ELEMENTS = new Set([
  'body', 'html', 'head', 'meta', 'div', 'span', 'font', 'section', 'article', 'header', 'footer',
  'main', 'aside', 'nav', 'figure', 'figcaption', 'small', 'big', 'sub', 'sup', 'mark', 'abbr', 'cite',
  'q', 'dfn', 'time', 'label', 'center', 'o:p', '#comment',
]);
const UNREPORTED_ATTRIBUTE = /^(?:style|class|id|dir|lang|title|width|height|align|color|face|size|data-.*|aria-.*|role|start|type|target|rel|name)$/i;

/** Tags that pass DOMPurify only to become plain lines in {@link flattenBlockWrappers}. */
export const blockWrappers = (table: boolean): readonly string[] =>
  table ? BLOCK_WRAPPERS : [...BLOCK_WRAPPERS, ...TABLE_WRAPPERS];

/** What stands beside `node` in `root`, also when an inline element around `node` ends between them. */
function siblingWithin(root: Node, node: Node, side: 'previousSibling' | 'nextSibling'): Node | null {
  let current = node;
  while (!current[side] && current.parentNode !== root) current = current.parentNode!;
  return current[side];
}

/**
 * Turns every block the editor has no node for into a `<div>` without attributes, which the editor
 * reads as a separate paragraph, and into a line of its own inside `<pre>`. `removed` counts the
 * ones that are reported as filtered.
 */
export function flattenBlockWrappers(
  sanitized: string,
  document: Document,
  table: boolean,
): { readonly markup: string; readonly removed: number } {
  const { content } = inertTemplate(document, sanitized);
  const wrappers = [...content.querySelectorAll(blockWrappers(table).join())];
  if (wrappers.length === 0) return { markup: sanitized, removed: 0 };
  let removed = 0;
  // Line breaks in one form, so that a `<br>` that ends a block is not counted beside the block's end.
  for (const br of content.querySelectorAll('pre br')) br.replaceWith('\n');
  for (const wrapper of wrappers) {
    if (!UNREPORTED_ELEMENTS.has(wrapper.localName)) removed++;
    const pre = wrapper.closest('pre');
    if (pre) {
      const { textContent } = wrapper;
      const previous = siblingWithin(pre, wrapper, 'previousSibling');
      const next = siblingWithin(pre, wrapper, 'nextSibling');
      if (previous && !previous.textContent!.endsWith('\n')) wrapper.before('\n');
      if (next && textContent && !textContent.endsWith('\n') && !next.textContent!.startsWith('\n')) wrapper.after('\n');
      while (wrapper.firstChild) wrapper.before(wrapper.firstChild);
      wrapper.remove();
    } else {
      const line = content.ownerDocument.createElement('div');
      while (wrapper.firstChild) line.append(wrapper.firstChild);
      wrapper.replaceWith(line);
    }
  }
  for (const { firstChild } of content.querySelectorAll('pre')) {
    // HTML drops a line break that directly follows `<pre>`.
    if (firstChild?.nodeType !== 3 || !firstChild.nodeValue!.startsWith('\n')) continue;
    (firstChild as Text).before(content.ownerDocument.createElement('br'));
    (firstChild as Text).deleteData(0, 1);
  }
  return { markup: richTextFragmentHtml(content), removed };
}

/** DOMPurify configuration for one image policy. */
function richTextSanitizerConfig(images: RichTextImagePolicy): Record<string, unknown> {
  return {
    ALLOWED_TAGS: [...BLOCK_TAGS, ...blockWrappers(false), ...MARK_TAGS, ...(images === 'remote' ? ['img'] : [])],
    ALLOWED_ATTR,
    FORBID_ATTR: ['style', 'srcset', 'srcdoc', 'formaction', 'action', 'xlink:href'],
    FORBID_TAGS: ['style', 'script', 'form', 'input', 'button', 'select', 'textarea', 'option', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'link', 'base', 'meta'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    KEEP_CONTENT: true,
    WHOLE_DOCUMENT: false,
  };
}

/** Options of one ingress. */
export interface RichTextSanitizeOptions {
  readonly images: RichTextImagePolicy;
  /** `link-schemes` as authored; `null`/`undefined` admits {@link RICH_TEXT_DEFAULT_LINK_SCHEMES}. */
  readonly linkSchemes?: string | null;
  /** Document that owns the inert `<template>` the result is parsed into. */
  readonly document: Document;
}

/** Sanitized content, parsed into an inert template so nothing in it loads or runs. */
export interface RichTextSanitizeResult {
  readonly content: DocumentFragment;
  /** Elements and unsafe attributes or URLs that were dropped. */
  readonly removed: number;
  /** The input exceeded {@link RICH_TEXT_MAX_HTML_LENGTH} and only its text was kept. */
  readonly degraded: boolean;
}

/** The link scheme allowlist `link-schemes` resolves to (`blob:` is never admitted). */
export function richTextLinkSchemes(value: string | null | undefined): ReadonlySet<string> {
  const parsed = parseLinkSchemes(value ?? RICH_TEXT_DEFAULT_LINK_SCHEMES);
  if (!parsed) return new Set<string>();
  const allowed = new Set<string>();
  for (const scheme of parsed) {
    if (scheme !== 'blob:') allowed.add(scheme);
  }
  return allowed;
}

/** Whether `src` is an absolute `https:` URL that also passes the shared media-source guard. */
export function safeRichTextImageSrc(src: unknown): string | null {
  const safe = safeMediaSrc(src, URL, null);
  if (safe === null) return null;
  try {
    return new URL(safe).protocol === 'https:' ? safe : null;
  } catch {
    return null;
  }
}

function inertTemplate(document: Document, markup: string): HTMLTemplateElement {
  const template = document.createElement('template');
  // The template's content document has no browsing context: images do not load and nothing runs.
  template.innerHTML = markup;
  return template;
}

/** What DOMPurify dropped and a user may miss. The attributes of a wrapper go with the wrapper. */
export function countReportedRemovals(purify: HtmlSanitizer, table: boolean): number {
  const wrappers = blockWrappers(table);
  const removed = (purify as { removed?: unknown }).removed;
  if (!Array.isArray(removed)) return 0;
  let count = 0;
  for (const entry of removed as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as { element?: Node; attribute?: Attr | null; from?: Node };
    if (record.attribute) {
      if (!UNREPORTED_ATTRIBUTE.test(record.attribute.name) &&
          !wrappers.includes(record.from?.nodeName.toLowerCase() ?? '')) count++;
    } else if (record.element) {
      const name = record.element.nodeName.toLowerCase();
      if (record.element.nodeType === 1 && !UNREPORTED_ELEMENTS.has(name)) count++;
    }
  }
  return count;
}

/**
 * Sanitizes `input` with DOMPurify under the editor's allowlist, then applies the link and image URL
 * guards. Input over the size cap keeps only its text. Always returns inert content.
 */
export function sanitizeRichTextHtml(
  purify: HtmlSanitizer,
  input: string,
  options: RichTextSanitizeOptions,
): RichTextSanitizeResult {
  const source = typeof input === 'string' ? input : '';
  if (source.length > RICH_TEXT_MAX_HTML_LENGTH) {
    // Markup this large is reduced to its text; DOMPurify still strips it, and the text is only
    // ever placed into text nodes inside the inert template.
    const sanitized = purify.sanitize(source, { ALLOWED_TAGS: [], ALLOWED_ATTR: [], KEEP_CONTENT: true });
    const template = inertTemplate(options.document, typeof sanitized === 'string' ? sanitized : '');
    const text = template.content.textContent ?? '';
    template.content.replaceChildren();
    for (const line of text.split(/\r?\n/)) {
      const paragraph = template.content.ownerDocument.createElement('p');
      paragraph.textContent = line;
      template.content.append(paragraph);
    }
    const fragment = template.content;
    return { content: fragment, removed: 1, degraded: true };
  }
  const sanitized = purify.sanitize(source, richTextSanitizerConfig(options.images));
  if (typeof sanitized !== 'string') {
    // A sanitizer that does not return a string is not the DOMPurify this policy was written for.
    throw new TypeError('The HTML sanitizer returned an unexpected result.');
  }
  const flat = flattenBlockWrappers(sanitized, options.document, false);
  let removed = countReportedRemovals(purify, false) + flat.removed;
  const template = inertTemplate(options.document, flat.markup);
  const schemes = richTextLinkSchemes(options.linkSchemes);
  for (const anchor of [...template.content.querySelectorAll('a')]) {
    const href = anchor.getAttribute('href');
    if (href === null) continue;
    const safe = safeLinkHrefWithin(href, schemes);
    if (safe === null) {
      anchor.removeAttribute('href');
      removed++;
    } else if (safe !== href) {
      anchor.setAttribute('href', safe);
    }
  }
  for (const image of [...template.content.querySelectorAll('img')]) {
    const safe = options.images === 'remote' ? safeRichTextImageSrc(image.getAttribute('src')) : null;
    if (safe === null) {
      image.remove();
      removed++;
    } else {
      image.setAttribute('src', safe);
    }
  }
  return { content: template.content, removed, degraded: false };
}

/** Consumes the inert sanitized fragment to return paste markup to the editor. */
export function richTextFragmentHtml(content: DocumentFragment): string {
  const holder = content.ownerDocument.createElement('div');
  holder.append(content);
  return holder.innerHTML;
}
