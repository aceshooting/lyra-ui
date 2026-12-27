import { scrollToHeadingAnchor, scrollToResolvedRange } from '../../../internal/heading-anchor.js';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import { markdownAnchorFromTarget, type MarkdownHeadingItem } from './markdown-shared.js';
import { buildQuoteAnchor, IncrementalTextQuoteScope, rangeFromTextQuoteMatch, scopeFromElement } from '../../../internal/text-quote.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { createTextQuoteIndex, type TextQuoteIndex } from '../../../internal/text-quote-index.js';
import {
  acquireHighlightHandle,
  hitTestHighlightRanges,
  paintResolvedHighlights,
  supportsCustomHighlights,
  type ResolvedHighlightRange,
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

/** The highlight that a link activated by keyboard belongs to, or `null` for a pointer click. */
export function keyboardHighlightIdFrom(
  ranges: readonly ResolvedHighlightRange[],
  event: MouseEvent
): string | null {
  const coordinateLess =
    event.clientX === 0 &&
    event.clientY === 0 &&
    event.screenX === 0 &&
    event.screenY === 0;
  // A keyboard-originated activation carries no pointing-device coordinates. Some engines retain
  // a nonzero click count for it, so recognize both the conventional detail=0 and coordinate-less
  // forms rather than treating keyboard activation as an ordinary off-highlight click.
  if (event.detail !== 0 && !coordinateLess) return null;
  const anchor = event.composedPath().find(
    (target): target is HTMLAnchorElement => markdownAnchorFromTarget(target) !== undefined,
  );
  if (!anchor) return null;
  for (let index = ranges.length - 1; index >= 0; index--) {
    const range = ranges[index]!;
    if (range.range.intersectsNode(anchor)) return range.id;
  }
  return null;
}
