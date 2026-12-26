import { scrollToHeadingAnchor, scrollToResolvedRange } from '../../../internal/heading-anchor.js';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import type { MarkdownHeadingItem } from './markdown-shared.js';
import { buildQuoteAnchor, IncrementalTextQuoteScope, rangeFromTextQuoteMatch, scopeFromElement } from '../../../internal/text-quote.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { createTextQuoteIndex, type TextQuoteIndex } from '../../../internal/text-quote-index.js';
import {
  acquireHighlightHandle,
  hitTestHighlightRanges,
  paintResolvedHighlights,
  supportsCustomHighlights,
} from '../../../internal/text-highlights.js';
import { markdownFenceOutputFor } from './markdown-fence.js';

export {
  acquireHighlightHandle,
  buildQuoteAnchor,
  createTextQuoteIndex,
  hitTestHighlightRanges,
  IncrementalTextQuoteScope,
  paintResolvedHighlights,
  scopeFromElement,
  supportsCustomHighlights,
  TEXT_QUOTE_LIMITS,
};

/** Scrolls a `fragment` anchor to its rendered heading, falling back to positional matching. */
export function applyMarkdownFragmentAnchor(
  root: Element,
  anchor: Extract<LyraAnchor, { kind: 'fragment' }>,
  headingTree: readonly MarkdownHeadingItem[],
): boolean {
  return scrollToHeadingAnchor(root, headingTree, anchor.id);
}

/** Scrolls a `text-quote` anchor's resolved range into view, centered. */
export function applyMarkdownTextQuoteAnchor(
  root: Element,
  anchor: Extract<LyraAnchor, { kind: 'text-quote' }>,
  index: TextQuoteIndex,
): boolean {
  const match = index.resolve(anchor);
  const range = match ? rangeFromTextQuoteMatch(index.scope, match) : null;
  if (!range) return false;
  // A fence shown through a host renderer hides its source; its output stands at the same place.
  const output = markdownFenceOutputFor(range.startContainer);
  if (output) range.setStart(output, 0);
  scrollToResolvedRange(root, range);
  return true;
}
