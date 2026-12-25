import {
  assignedSlotOf as safeAssignedSlotOf,
  getRootNodeOf,
  ownerDocumentOf,
  parentElementOf,
  safeNodeType,
  shadowRootHostOf,
} from './safe-dom-read.js';

/**
 * The two parent walks of the composed tree, shared by locale, direction and theme observation.
 * Reads go through prototype getters rather than `instanceof` or bare property access, so a host
 * adopted into an iframe keeps working across realms and `<form>` named-property shadowing cannot
 * form a cycle or throw.
 */

function isElementLike(candidate: unknown): candidate is Element {
  return safeNodeType(candidate) === 1;
}

/** The host of a shadow root (a host-bearing document fragment), or null for any other root. */
function shadowRootHost(root: Node | null | undefined): Element | null {
  const candidate = shadowRootHostOf(root);
  return isElementLike(candidate) ? candidate : null;
}

/** The slot an element or text node is assigned to, when its shadow root exposes one. Closed roots
 * hide it. */
export function assignedSlotOf(element: Node): Element | null {
  try {
    const candidate = safeAssignedSlotOf(element);
    return isElementLike(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

/** The DOM-tree parent, continuing at the host of a shadow root. `lang`/`locale` inherit this way. */
export function domParentElement(element: Element): Element | null {
  return parentElementOf(element) ?? shadowRootHost(getRootNodeOf(element));
}

/** The flattened-tree parent: an assigned slot first. CSS properties (direction, theme tokens)
 * inherit this way. */
export function flattenedParentElement(element: Element): Element | null {
  return assignedSlotOf(element) ?? domParentElement(element);
}

/** Visits each element once, including the common portion of intersecting ancestry walks. */
export function visitAncestorChain(
  first: Element | null,
  parent: (element: Element) => Element | null,
  visited: Set<Element>,
  visit: (element: Element) => void,
): void {
  for (let element = first; element && !visited.has(element); element = parent(element)) {
    visited.add(element);
    visit(element);
  }
}

export function sameNodes(left: readonly Node[], right: readonly Node[]): boolean {
  return left.length === right.length && left.every((node, index) => node === right[index]);
}

/** Whether `candidate` is `container` or inside it along the flattened tree. */
export function composedContains(container: Element, candidate: Element | null): boolean {
  let current = candidate;
  while (current) {
    if (current === container) return true;
    current = flattenedParentElement(current);
  }
  return false;
}

/** The element's owner window: `null` for a document without a browsing context, `undefined` when
 * reading it throws (a discarded or hostile owner document). */
export function ownerView(host: Element): (Window & typeof globalThis) | null | undefined {
  try {
    return (ownerDocumentOf(host)?.defaultView ?? null) as (Window & typeof globalThis) | null;
  } catch {
    return undefined;
  }
}
