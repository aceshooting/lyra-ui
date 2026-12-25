import { tag } from './prefix.js';

export { composedParentElement } from './active-element.js';
export {
  isAccessibilitySubtreeExcluded,
  isAccessibilityVisible,
  isAccessibilityVisibilityHidden,
} from './accessibility-exposure.js';

const NEXT_ID_STATE = Symbol.for('@aceshooting/lyra-ui.next-id-state.v1');

interface NextIdState {
  counter: number;
}

const fallbackNextIdState: NextIdState = { counter: 0 };

/** Finds the highest same-origin window without discarding a parent reached before a boundary. */
export function highestReachableWindow(start: Window): Window {
  let candidate = start;
  while (candidate.parent !== candidate) {
    const parent = candidate.parent;
    try {
      // Reading `document` is the capability check; reading only `parent` succeeds cross-origin.
      void parent.document;
    } catch {
      break;
    }
    candidate = parent;
  }
  return candidate;
}

/**
 * The registry stored under `key` on the highest reachable same-origin window (`globalThis` without
 * a window), created on first use. Same-origin frame realms can exchange and adopt nodes, so every
 * package copy loaded into them must share one registry; a cross-origin boundary is intentionally
 * the stopping point, since script on either side cannot adopt the other's nodes without first
 * crossing that same boundary. An existing value `isValid` rejects is never trusted, and a frozen
 * host (unusual, but it must not make construction throw) falls back to this copy's `fallback`.
 */
export function sharedRealmRegistry<T>(
  key: symbol,
  create: () => T,
  fallback: T,
  isValid: (value: unknown) => boolean = (value) => value !== undefined && value !== null,
): T {
  const host = (typeof window === 'undefined'
    ? globalThis
    : highestReachableWindow(window)) as typeof globalThis & Record<symbol, unknown>;
  const existing = host[key];
  if (isValid(existing)) return existing as T;
  const created = create();
  try {
    Object.defineProperty(host, key, {
      configurable: false,
      enumerable: false,
      value: created,
      writable: false,
    });
    return (host[key] as T | undefined) ?? created;
  } catch {
    return fallback;
  }
}

const isNextIdState = (value: unknown): boolean =>
  typeof value === 'object' && value !== null &&
  Number.isSafeInteger((value as NextIdState).counter) && (value as NextIdState).counter >= 0;

function sharedNextIdState(): NextIdState {
  return sharedRealmRegistry(NEXT_ID_STATE, () => ({ counter: 0 }), fallbackNextIdState, isNextIdState);
}

/** Monotonic unique id, scoped by a short label (e.g. `nextId('listbox')`). */
export const nextId = (scope: string): string => {
  const state = sharedNextIdState();
  if (state.counter >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError('The Lyra generated-id sequence is exhausted.');
  }
  state.counter += 1;
  return `${tag(scope)}-${state.counter}`;
};

/** Returns the host's authored `aria-label`, including a public programmatic `accessibleLabel`
 * binding. Attribute presence wins and an empty attribute is the explicit opt-out, preserved as
 * `''`. A whitespace-only attribute or property is not an opt-out: it counts as absent. A
 * non-blank own or Lit-reactive compatibility property is the fallback; private computed getters
 * are deliberately not invoked. `null` means neither path supplies a name and the caller may
 * compute one. */
export function hostAriaLabel(host: Element): string | null {
  if (host.hasAttribute('aria-label')) {
    const attribute = host.getAttribute('aria-label')!;
    if (attribute === '' || attribute.trim() !== '') return attribute;
  }
  const hasOwnProperty = Object.prototype.hasOwnProperty.call(host, 'accessibleLabel');
  const reactiveProperties = (host.constructor as typeof Element & {
    elementProperties?: ReadonlyMap<PropertyKey, unknown>;
  }).elementProperties;
  if (!hasOwnProperty && !reactiveProperties?.has('accessibleLabel')) return null;
  const propertyValue = (host as Element & { accessibleLabel?: unknown }).accessibleLabel;
  return typeof propertyValue === 'string' && propertyValue.trim().length > 0 ? propertyValue : null;
}

// The one "is there real content" predicate for a set of light-DOM/assigned
// nodes -- reused by the initial synchronous seed (reading light-DOM
// childNodes) and the runtime slotchange handler (reading assignedNodes()) of
// any component that swaps its rendering based on whether a default slot
// carries meaningful content. Using two different predicates for the same
// question can let them disagree: a text-only check would seed correctly for
// whitespace-only text but (wrongly) treat a content-less icon element as
// empty, and a node-count-only check would treat *any* assigned node --
// including a whitespace-only text node -- as real content. Counting every
// element node as real content (regardless of its own text) while requiring
// non-whitespace text from text nodes gets both cases right in one place.
/** Whether `nodes` contains an element node, or a text node with non-
 *  whitespace content -- i.e. whether a default slot should be treated as
 *  carrying "real" content rather than being effectively empty. */
export function hasRealContent(nodes: Iterable<Node>): boolean {
  // Numeric node types: comments (template markers included) are never content, and the global
  // `Node` is absent during server rendering.
  for (const n of nodes) {
    if (n.nodeType === 1 || (n.nodeType === 3 && (n.textContent ?? '').trim().length > 0)) return true;
  }
  return false;
}

export { srOnly, visuallyHidden } from './a11y.styles.js';

