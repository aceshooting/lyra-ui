import { flattenedParentElement } from '../internal/composed-tree.js';

/**
 * What {@link deepElementFromPoint} skips: a list of elements, or a predicate. An excluded element
 * removes its whole composed subtree (its light-DOM children, its open shadow root and anything
 * slotted into it) from hit testing, so the element painted underneath is reported instead.
 */
export type LyraDeepHitExclude =
  | Iterable<Element | null | undefined>
  | ((element: Element) => boolean);

/** Options for {@link deepElementFromPoint}. */
export interface LyraDeepElementFromPointOptions {
  /** Elements, or a predicate, whose composed subtrees are transparent to the hit test. */
  readonly exclude?: LyraDeepHitExclude | undefined;
  /** The document or shadow root to start from. Defaults to the global `document`. */
  readonly root?: DocumentOrShadowRoot | undefined;
}

/** Bounds the descent so a hostile or cyclic structure cannot loop. */
const MAX_SHADOW_DEPTH = 64;

/**
 * The parent of `element` in the composed (flattened) tree: the slot it is assigned to when it is
 * slotted, otherwise its parent element, otherwise the host of the shadow root it sits in. Walking
 * it repeatedly from any node reaches the document element, crossing every open shadow boundary
 * the way CSS inheritance and event retargeting do. Returns `null` at the top.
 */
export function composedParentElement(element: Element): Element | null {
  return flattenedParentElement(element);
}

function exclusionTest(exclude: LyraDeepHitExclude | undefined): (element: Element) => boolean {
  if (!exclude) return () => false;
  if (typeof exclude === 'function') return exclude;
  const excluded = new Set<Element>();
  for (const element of exclude) if (element) excluded.add(element);
  return (element) => excluded.has(element);
}

/** Whether `element` or one of its composed ancestors is excluded, memoized per call. */
function excludedBy(
  element: Element,
  test: (element: Element) => boolean,
  memo: Map<Element, boolean>,
): boolean {
  const chain: Element[] = [];
  let result = false;
  for (let current: Element | null = element; current; current = composedParentElement(current)) {
    const known = memo.get(current);
    if (known !== undefined) {
      result = known;
      break;
    }
    chain.push(current);
    if (test(current)) {
      result = true;
      break;
    }
  }
  for (const visited of chain) memo.set(visited, result);
  return result;
}

function hitsIn(root: DocumentOrShadowRoot, x: number, y: number): Element[] {
  if (typeof root.elementsFromPoint === 'function') return root.elementsFromPoint(x, y);
  const single = typeof root.elementFromPoint === 'function' ? root.elementFromPoint(x, y) : null;
  return single ? [single] : [];
}

/** Whether `candidate` lies strictly inside `host` along the composed tree. */
function insideHost(host: Element, candidate: Element): boolean {
  for (let current = composedParentElement(candidate); current; current = composedParentElement(current)) {
    if (current === host) return true;
  }
  return false;
}

/**
 * Resolves the topmost non-excluded element painted at `(x, y)` inside `host`'s open shadow root,
 * descending further through nested open roots. `undefined` means nothing inside the host qualified.
 */
function deepestWithin(
  host: Element,
  x: number,
  y: number,
  excluded: (element: Element) => boolean,
  depth: number,
): Element | undefined {
  const shadow = host.shadowRoot;
  if (!shadow || depth >= MAX_SHADOW_DEPTH) return undefined;
  for (const hit of hitsIn(shadow, x, y)) {
    // Elements stacked above the host (such as excluded overlays) precede the host's own
    // shadow children in paint order; stop once the walk reaches the host itself.
    if (hit === host) break;
    if (excluded(hit) || !insideHost(host, hit)) continue;
    return deepest(hit, x, y, excluded, depth + 1);
  }
  return undefined;
}

/**
 * Whether the topmost non-excluded element painted at `(x, y)` in the tree that contains
 * `scopeHost` is the host or part of it, checked outward up to the document. A shadow root's own
 * hit list cannot answer this: engines disagree on whether it includes the occluding elements of
 * the outer trees, so an overlay painted above the host is checked where it lives.
 */
function scopeUncovered(
  scopeHost: Element,
  x: number,
  y: number,
  excluded: (element: Element) => boolean,
  depth: number,
): boolean {
  if (depth >= MAX_SHADOW_DEPTH) return false;
  const outer = scopeHost.getRootNode() as Node & Partial<DocumentOrShadowRoot>;
  if (outer === scopeHost || typeof outer.elementFromPoint !== 'function') return true;
  const outerHost = (outer as { host?: Element }).host;
  if (outerHost && !scopeUncovered(outerHost, x, y, excluded, depth + 1)) return false;
  for (const hit of hitsIn(outer as DocumentOrShadowRoot, x, y)) {
    if (excluded(hit)) continue;
    return hit === scopeHost || insideHost(scopeHost, hit);
  }
  return false;
}

function deepest(
  element: Element,
  x: number,
  y: number,
  excluded: (element: Element) => boolean,
  depth: number,
): Element {
  return deepestWithin(element, x, y, excluded, depth) ?? element;
}

/**
 * The deepest element painted at viewport coordinates `(x, y)`, looking through open shadow roots.
 *
 * `document.elementFromPoint()` stops at the outermost shadow host, because hit results are
 * retargeted to the caller's tree. This walks the stacked hit list of each tree from the top down
 * and enters every open shadow root it meets, so the result is the element a user actually sees
 * under the pointer: an internal part of a component, or light-DOM content slotted into one (slotted
 * nodes are hit tested where they are rendered, and their composed parent is their slot).
 * Closed shadow roots stay opaque and report their host.
 *
 * Excluded elements, and everything composed inside them, are skipped as if they were transparent:
 * the next element painted underneath is considered instead. Pass the overlays of a picking tool
 * here. Elements with `pointer-events: none` are never hit, as with the native API.
 *
 * Returns `null` outside the viewport, when no element qualifies, or without a DOM.
 */
export function deepElementFromPoint(
  x: number,
  y: number,
  options: LyraDeepElementFromPointOptions = {},
): Element | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const root = options.root ?? (typeof document === 'undefined' ? undefined : document);
  if (!root) return null;
  const test = exclusionTest(options.exclude);
  const memo = new Map<Element, boolean>();
  const excluded = (element: Element): boolean => excludedBy(element, test, memo);
  const scopeHost = (root as { host?: Element }).host;
  if (scopeHost && !scopeUncovered(scopeHost, x, y, excluded, 0)) return null;
  for (const hit of hitsIn(root, x, y)) {
    if (excluded(hit)) continue;
    if (scopeHost && (hit === scopeHost || !insideHost(scopeHost, hit))) break;
    return deepest(hit, x, y, excluded, 0);
  }
  return null;
}
