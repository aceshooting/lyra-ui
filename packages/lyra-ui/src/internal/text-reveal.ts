import { flattenedParentElement } from './composed-tree.js';
import { revealOffsets, scrolls } from './reveal-row.js';
import {
  boundingRectOf,
  idOf,
  nodeTypeOf,
  ownerDocumentOf,
  parentElementOf,
  scrollElementIntoView,
  scrollElementTo,
  scrollLeftOf,
  scrollTopOf,
} from './safe-dom-read.js';
import { TEXT_QUOTE_LIMITS } from './text-selection.js';

export function revealElement(target: Element | null): void {
  if (target) scrollElementIntoView(target, { block: 'nearest', behavior: 'auto' });
}

/** The scrollers that move `element`, innermost first and across shadow roots, ending with the page. */
function scrollersAround(element: Element): HTMLElement[] {
  const scrollers: HTMLElement[] = [];
  const { documentElement, scrollingElement, defaultView } = ownerDocumentOf(element)!;
  for (let node: Element | null = element; node && node !== documentElement; node = flattenedParentElement(node)) {
    const style = defaultView!.getComputedStyle(node);
    // Hidden overflow still scrolls programmatically, unlike clip.
    if (scrolls(style.overflowX) || scrolls(style.overflowY) ||
        style.overflowX === 'hidden' || style.overflowY === 'hidden') scrollers.push(node as HTMLElement);
    if (style.position === 'fixed') return scrollers;
  }
  if (scrollingElement) scrollers.push(scrollingElement as HTMLElement);
  return scrollers;
}

function isHidden(rect: DOMRect, scrollers: readonly HTMLElement[], startsOnRight = false): boolean {
  return scrollers.some((scroller) => {
    const { left, top } = revealOffsets(scroller, rect, 'nearest', startsOnRight);
    return Math.abs(left - scrollLeftOf(scroller)) >= 1 || Math.abs(top - scrollTopOf(scroller)) >= 1;
  });
}

/** Scrolls the start of a text range into view, also inside the element that holds the text. Text
 *  that already shows stays where it is. */
export function revealTextRange(range: Range): void {
  const container = range.commonAncestorContainer;
  const element = nodeTypeOf(container) === Node.ELEMENT_NODE ? container as Element : parentElementOf(container);
  const { startContainer, startOffset } = range;
  const start = nodeTypeOf(startContainer) === Node.TEXT_NODE ? parentElementOf(startContainer) : null;
  // Fragments on a right-to-left line can arrive in visual order. Keep a single
  // line together, including the opening word even when it is the last fragment.
  const textRect = (): DOMRect | undefined => {
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    const first = rects[0];
    if (first && rects.length > 1 && startContainer === range.endContainer) {
      const bounds = range.getBoundingClientRect();
      if (bounds.height <= first.height + 1) return bounds;
    }
    return first;
  };
  const rect = textRect();
  if (!element || !rect) {
    revealElement(element);
    return;
  }
  // The text may start in a scroller that ends before the text does.
  const scrollers = scrollersAround(start ?? element);
  // The text run and the surrounding element can read in different directions.
  let startsOnRight = false;
  if (start && startOffset < (startContainer as Text).length) {
    const first = range.cloneRange();
    first.setEnd(startContainer, startOffset + 1);
    startsOnRight = first.getBoundingClientRect().left > rect.left + rect.width / 2;
  }
  // Revealing an element that shows only in part would move text that shows already.
  if (!isHidden(rect, scrollers, startsOnRight) && isHidden(boundingRectOf(element), scrollers)) return;
  revealElement(element);
  for (const scroller of scrollers) {
    const current = textRect();
    if (!current) return;
    scrollElementTo(scroller, { ...revealOffsets(scroller, current, 'nearest', startsOnRight), behavior: 'instant' });
  }
}

/** The element with this id, or null when the bounded walk of `root` has none. */
export function fragmentTarget(root: Element, id: string): Element | null {
  const walker = ownerDocumentOf(root)!.createTreeWalker(root, 0x1 /* NodeFilter.SHOW_ELEMENT */);
  let candidate: Element | null = root;
  for (let inspected = 0; candidate && idOf(candidate) !== id; inspected++) {
    candidate = inspected < TEXT_QUOTE_LIMITS.maxTraversalNodes ? walker.nextNode() as Element | null : null;
  }
  return candidate;
}
