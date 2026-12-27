import { TEXT_QUOTE_LIMITS } from './text-selection.js';

export function revealElement(target: Element | null): void {
  target?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
}

/** Scrolls the element around a text range into view. */
export function revealTextRange(range: Range): void {
  const container = range.commonAncestorContainer;
  revealElement(container.nodeType === Node.ELEMENT_NODE ? container as Element : container.parentElement);
}

/** The element with this id, or null when the bounded walk of `root` has none. */
export function fragmentTarget(root: Element, id: string): Element | null {
  const walker = root.ownerDocument.createTreeWalker(root, 0x1 /* NodeFilter.SHOW_ELEMENT */);
  let candidate: Element | null = root;
  for (let inspected = 0; candidate && candidate.id !== id; inspected++) {
    candidate = inspected < TEXT_QUOTE_LIMITS.maxTraversalNodes ? walker.nextNode() as Element | null : null;
  }
  return candidate;
}
