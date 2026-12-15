/**
 * The shared addressing scheme every anchor-capable lyra-ui viewer (and every KG/RAG component
 * that points into one) uses to locate a passage inside a document, independent of that document's
 * format. A W3C Web-Annotation-inspired discriminated union: which fields are meaningful depends
 * entirely on `kind`.
 */
export type LyraAnchor =
  | { readonly kind: 'page'; readonly page: number } // pdf page, pptx slide
  | {
      readonly kind: 'text-quote';
      readonly quote: string;
      readonly prefix?: string;
      readonly suffix?: string;
      readonly page?: number;
    }
  | { readonly kind: 'fragment'; readonly id: string } // heading/element id (markdown, html, docx)
  | { readonly kind: 'line-range'; readonly start: number; readonly end?: number } // code, terminal, text
  | { readonly kind: 'cell-range'; readonly sheet?: string; readonly range: string } // 'A1:C3' (spreadsheet, csv, dataset)
  | { readonly kind: 'cfi'; readonly cfi: string } // epub
  | { readonly kind: 'time-range'; readonly start: number; readonly end?: number } // seconds (audio/video)
  | {
      readonly kind: 'region';
      readonly page?: number;
      /** Percent coordinates from the physical top-left of the target page or content box.
       * x/width use its width and y/height use its height. For example, x: 25 is a quarter
       * of the way from the left. */
      readonly rect: Readonly<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>;
    }
  | { readonly kind: 'node-path'; readonly path: readonly (string | number)[] }; // json/xml tree

/** Every possible `LyraAnchor['kind']` value, e.g. for a viewer's `anchorKinds` capability list. */
export type LyraAnchorKind = LyraAnchor['kind'];

/** Token-mapped highlight color; `accent` is the default when a `LyraHighlight` omits `tone`. */
export type LyraHighlightTone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral';

/** One host-supplied highlight: an anchor plus optional display metadata.
 *
 * Highlight collections use a nonempty `id` as their business identity. Consumers trim IDs,
 * retain the first occurrence, and ignore blank or later duplicate records.
 */
export interface LyraHighlight {
  readonly id: string;
  readonly anchor: LyraAnchor;
  readonly label?: string;
  /** Host-attached commentary. Carried by every anchor-capable viewer but never rendered by them --
   *  only a provenance-style surface (e.g. a future `lr-provenance-panel`) renders `note` text. */
  readonly note?: string;
  readonly tone?: LyraHighlightTone;
}

/** Characters of normalized context captured before/after a selection when building a `text-quote`
 *  anchor's `prefix`/`suffix` (see `internal/text-quote.ts`'s `buildQuoteAnchor`). */
export const TEXT_QUOTE_CONTEXT_CHARS = 32;

const foldQuoteContext = (value: string): string => value.replace(/\s+/g, ' ').trim().toLowerCase();

const NON_ASCII_WHITESPACE = /\s/;
const GREEK_CAPITAL_SIGMA = '\u03a3';

function isQuoteWhitespace(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  if (code <= 0x7f) return code === 0x20 || (code >= 0x09 && code <= 0x0d);
  return code === 0xa0 || (code >= 0x1680 && NON_ASCII_WHITESPACE.test(text[index]!));
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function clampSliceIndex(length: number, index: number): number {
  const value = Number.isNaN(index) ? 0 : Math.trunc(index);
  return value < 0 ? Math.max(length + value, 0) : Math.min(value, length);
}

function matchesFoldedTail(text: string, limit: number, before: string): boolean {
  let index = limit - 1;
  while (index >= 0 && isQuoteWhitespace(text, index)) index -= 1;
  if (index < 0) return false;

  const targetLength = before.length;
  const parts: string[] = [];
  let foldedLength = 0;

  while (index >= 0 && foldedLength < targetLength) {
    if (isQuoteWhitespace(text, index)) {
      while (index >= 0 && isQuoteWhitespace(text, index)) index -= 1;
      if (index < 0) break;
      parts.push(' ');
      foldedLength += 1;
      continue;
    }
    const segEnd = index + 1;
    const minStart = Math.max(0, segEnd - (targetLength - foldedLength));
    while (index >= minStart && !isQuoteWhitespace(text, index)) index -= 1;
    let segStart = index + 1;
    if (
      segStart > 0 &&
      segStart < segEnd &&
      isLowSurrogate(text.charCodeAt(segStart)) &&
      isHighSurrogate(text.charCodeAt(segStart - 1))
    ) {
      segStart -= 1;
      index -= 1;
    }
    let raw = text.slice(segStart, segEnd);
    if (segStart > 0 && !isQuoteWhitespace(text, segStart - 1) && raw.includes(GREEK_CAPITAL_SIGMA)) {
      const contextFloor = Math.max(0, segStart - TEXT_QUOTE_CONTEXT_CHARS);
      while (index >= contextFloor && !isQuoteWhitespace(text, index)) index -= 1;
      segStart = index + 1;
      if (
        segStart > 0 &&
        isLowSurrogate(text.charCodeAt(segStart)) &&
        isHighSurrogate(text.charCodeAt(segStart - 1))
      ) {
        segStart -= 1;
        index -= 1;
      }
      raw = text.slice(segStart, segEnd);
    }
    const folded = raw.toLowerCase();
    parts.push(folded);
    foldedLength += folded.length;
  }

  return parts.reverse().join('').endsWith(before);
}

function matchesFoldedHead(text: string, offset: number, after: string): boolean {
  const length = text.length;
  let index = offset;
  while (index < length && isQuoteWhitespace(text, index)) index += 1;
  if (index >= length) return false;

  const targetLength = after.length;
  const parts: string[] = [];
  let foldedLength = 0;

  while (index < length && foldedLength < targetLength) {
    if (isQuoteWhitespace(text, index)) {
      while (index < length && isQuoteWhitespace(text, index)) index += 1;
      if (index >= length) break;
      parts.push(' ');
      foldedLength += 1;
      continue;
    }
    const segStart = index;
    const maxEnd = Math.min(length, segStart + (targetLength - foldedLength));
    while (index < maxEnd && !isQuoteWhitespace(text, index)) index += 1;
    if (
      index < length &&
      index > segStart &&
      isHighSurrogate(text.charCodeAt(index - 1)) &&
      isLowSurrogate(text.charCodeAt(index))
    ) {
      index += 1;
    }
    let raw = text.slice(segStart, index);
    if (index < length && !isQuoteWhitespace(text, index) && raw.includes(GREEK_CAPITAL_SIGMA)) {
      const contextCeil = Math.min(length, index + TEXT_QUOTE_CONTEXT_CHARS);
      while (index < contextCeil && !isQuoteWhitespace(text, index)) index += 1;
      if (
        index < length &&
        isHighSurrogate(text.charCodeAt(index - 1)) &&
        isLowSurrogate(text.charCodeAt(index))
      ) {
        index += 1;
      }
      raw = text.slice(segStart, index);
    }
    const folded = raw.toLowerCase();
    parts.push(folded);
    foldedLength += folded.length;
  }

  return parts.join('').startsWith(after);
}

/**
 * How many provided `prefix`/`suffix` sides (0-2) surround `text.slice(start, end)`.
 * @internal
 */
export function textQuoteContextScore(text: string, start: number, end: number, prefix = '', suffix = ''): number {
  const before = foldQuoteContext(prefix).slice(-TEXT_QUOTE_CONTEXT_CHARS).trim();
  const after = foldQuoteContext(suffix).slice(0, TEXT_QUOTE_CONTEXT_CHARS).trim();
  const startIndex = before ? clampSliceIndex(text.length, start) : 0;
  const endIndex = after ? clampSliceIndex(text.length, end) : 0;
  return (before && matchesFoldedTail(text, startIndex, before) ? 1 : 0)
    + (after && matchesFoldedHead(text, endIndex, after) ? 1 : 0);
}

/** A renderer's/viewer's anchor-related capability declaration, so a host can feature-detect before
 *  relying on anchor/highlight/search/text-select support. */
export interface AnchorTargetCapabilities {
  anchors?: LyraAnchorKind[];
  /** Uniform in-document search (see the `search()`/`searchNext()`/`searchPrevious()`/
   *  `clearSearch()` contract implemented per-viewer) -- this flag lets a registry entry declare
   *  it once a given viewer supports it. */
  search?: boolean;
  /** Whether the viewer emits `lr-text-select` on selection end. */
  textSelect?: boolean;
}

/** `lr-highlight-activate` event detail. */
export interface HighlightActivateDetail {
  highlightId: string;
}

/** One detached, finite selection rectangle in an `lr-text-select` event. */
export interface TextSelectRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** `lr-text-select` event detail. `anchor` is `null` when the selection couldn't be anchored. */
export interface TextSelectDetail {
  readonly text: string;
  readonly anchor: LyraAnchor | null;
  readonly rects: readonly TextSelectRect[];
}

/** `lr-anchor-result` event detail. */
export interface AnchorResultDetail {
  found: boolean;
}
