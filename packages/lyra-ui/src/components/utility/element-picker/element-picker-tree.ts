import { composedParentElement } from '../../../utilities/element-from-point.js';
import { childrenOf, localNameOf, ownerDocumentOf, shadowRootOf } from '../../../internal/safe-dom-read.js';

/** Bounds every composed-tree walk so a hostile structure cannot stall keyboard navigation. */
const MAX_WALK = 2_048;

/** Whether `element` generates at least one layout box a user could see highlighted. */
export function hasLayoutBox(element: Element): boolean {
  // A form's own controls can shadow its members, so every read goes through the prototype.
  return Element.prototype.getClientRects.call(element).length > 0;
}

function isDisplayContents(element: Element): boolean {
  const view = ownerDocumentOf(element)?.defaultView;
  return view?.getComputedStyle(element).display === 'contents';
}

/** Closed shadow roots that the caller itself lives in, by their host. */
export type KnownRoots = ReadonlyMap<Element, ShadowRoot>;

/** The children of `element` in the composed tree: its open or known shadow root's children, a slot's
 * assigned elements (or fallback content), or its own children. */
function composedChildElements(element: Element, roots?: KnownRoots): Element[] {
  const root = shadowRootOf(element) ?? roots?.get(element);
  if (root) return [...root.children];
  if (localNameOf(element) === 'slot' && typeof (element as Partial<HTMLSlotElement>).assignedElements === 'function') {
    const assigned = (element as HTMLSlotElement).assignedElements();
    return assigned.length > 0 ? assigned : [...childrenOf(element)];
  }
  return [...childrenOf(element)];
}

/**
 * The boxed composed children of `element`, in order. A boxless `display: contents` child (a slot,
 * typically) is replaced by its own boxed children; boxless and excluded ones are skipped.
 */
export function pickableChildren(element: Element, excluded: (element: Element) => boolean, roots?: KnownRoots): Element[] {
  const result: Element[] = [];
  // A reversed stack visits children in document order without shifting the whole array per node.
  const stack = composedChildElements(element, roots).reverse();
  let budget = MAX_WALK;
  while (stack.length > 0 && budget-- > 0) {
    const child = stack.pop()!;
    if (excluded(child)) continue;
    if (hasLayoutBox(child)) {
      result.push(child);
    } else if (isDisplayContents(child)) {
      stack.push(...composedChildElements(child, roots).reverse());
    }
  }
  return result;
}

/**
 * The nearest boxed, non-excluded composed ancestor of `element`, stopping below the body: `null`
 * once the walk would leave the page content.
 */
export function pickableParent(element: Element, excluded: (element: Element) => boolean): Element | null {
  const doc = ownerDocumentOf(element);
  let budget = MAX_WALK;
  for (let current = composedParentElement(element); current && budget-- > 0; current = composedParentElement(current)) {
    if (current === doc?.documentElement) return null;
    if (!excluded(current) && hasLayoutBox(current)) return current;
  }
  return null;
}

/** The boxed sibling `offset` places away from `element` among its pickable parent's children. */
export function pickableSibling(
  element: Element,
  offset: -1 | 1,
  excluded: (element: Element) => boolean,
  roots?: KnownRoots,
): Element | null {
  const parent = pickableParent(element, excluded);
  if (!parent) return null;
  const siblings = pickableChildren(parent, excluded, roots);
  const index = siblings.indexOf(element);
  if (index < 0) return null;
  return siblings[index + offset] ?? null;
}
