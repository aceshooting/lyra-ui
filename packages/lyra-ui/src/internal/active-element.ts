import { flattenedParentElement } from './composed-tree.js';
import { isShadowRootNode } from './dom-guards.js';
import { getRootNodeOf, isConnectedOf, nodeTypeOf, ownerDocumentOf } from './safe-dom-read.js';

/**
 * Reads `activeElement` off a shadow root (or document) without letting a throwing getter escape.
 *
 * Why this exists: `ShadowRoot.activeElement` is not universally safe to read. Under happy-dom
 * 20.11.1 -- the DOM a large share of consumers get by default from Vitest -- that getter *itself*
 * throws `TypeError: Cannot read properties of undefined (reading 'getRootNode')` whenever the
 * document has no active element. Optional chaining is no defence: `root?.activeElement` only
 * guards `root` being nullish, and the throw happens *inside* the getter, after `?.` has already
 * decided to proceed.
 *
 * The consumer-visible symptom is not a failed assertion. The reads live in `willUpdate()` and in
 * keydown handlers, so the throw surfaces as an *unhandled rejection* on each affected re-render.
 * Assertions can still pass while the runner exits non-zero, and the failure points at library
 * internals rather than anything the consumer wrote.
 *
 * Returning `null` is the honest answer in every case this catches: a DOM that cannot say what is
 * focused is indistinguishable, for our purposes, from one where nothing is. Every call site
 * already handles "nothing is focused" -- that is the ordinary state -- so the guard degrades to
 * skipping focus restoration rather than changing behavior. In a real browser the getter does not
 * throw, so this is transparent there.
 *
 * @param root The shadow root or document to read. Nullish is tolerated (returns `null`), so this
 *   drops straight into the optional-chained `shadowRoot` positions it replaces.
 */
export function activeElementIn(root: DocumentOrShadowRoot | null | undefined): Element | null {
  if (!root) return null;
  try {
    return root.activeElement;
  } catch {
    return null;
  }
}

/**
 * Returns the element focused inside `host`'s own shadow root, or `null` when the host is
 * disconnected (a detached host cannot hold focus, and some DOMs throw on that read) or has no root.
 */
export function shadowFocusTarget(host: Element): Element | null {
  return host.isConnected ? activeElementIn(host.shadowRoot) : null;
}

/**
 * Walks the `activeElement` chain down through nested shadow roots to the innermost focused node.
 *
 * `document.activeElement` (and any given root's) reports only the outermost element in *its* tree
 * -- for a focused control inside a custom element's shadow root it collapses to the host tag,
 * answering "which of my children contains focus" rather than "what is focused". Descending until
 * a root reports no inner active element yields the real target.
 *
 * Every hop reads through {@link activeElementIn}, so a throwing getter anywhere along the chain
 * stops the walk at the last node that answered rather than propagating out.
 *
 * @param root Where to start. Defaults are the caller's business -- pass `document` for a global
 *   walk, or a specific shadow root to stay inside one component.
 */
export function deepActiveElementIn(
  root: DocumentOrShadowRoot | null | undefined,
): Element | null {
  let active = activeElementIn(root);
  while (active?.shadowRoot) {
    const inner = activeElementIn(active.shadowRoot);
    if (!inner) break;
    active = inner;
  }
  return active;
}

/** Browser active-element getters are typed as Element but partial DOMs can return structural
 * lookalikes. Brand-check before focus repair or composed containment traverses a candidate. */
function isUsableActiveElement(value: unknown): value is Element {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null)
    return false;
  try {
    const candidate = value as Node;
    if (nodeTypeOf(candidate) !== 1) return false;
    const NodeConstructor = candidate.ownerDocument?.defaultView?.Node ?? globalThis.Node;
    NodeConstructor.prototype.getRootNode.call(candidate);
    return true;
  } catch {
    return false;
  }
}

/** Descends only across genuine active-element values; an invalid nested answer makes focus
 * ownership unknowable, so cluster repair fails closed instead of forwarding it to shared walks. */
export function safeDeepActiveElement(
  root: Document | ShadowRoot | null | undefined,
): Element | null {
  const initial: unknown = activeElementIn(root);
  if (!isUsableActiveElement(initial)) return null;
  let active: Element = initial;
  while (true) {
    let shadowRoot: ShadowRoot | null;
    try {
      const own = active.shadowRoot;
      // A focused form with a field of that name has no shadow root.
      shadowRoot = isShadowRootNode(own) ? own : null;
    } catch {
      return null;
    }
    if (!shadowRoot) return active;
    const nested: unknown = activeElementIn(shadowRoot);
    if (nested === null) return active;
    if (!isUsableActiveElement(nested)) return null;
    active = nested;
  }
}

/** Returns an element's composed parent, crossing assigned slots and shadow-root hosts. */
export function composedParentElement(element: Element): Element | null {
  return flattenedParentElement(element);
}

/** Reads from the host's own tree first, then from each tree around it, so a closed shadow root on
 *  the way does not hide the focused element. Callers handling partial DOMs can validate each
 *  hop with safeDeepActiveElement, or request the retargeted element with activeElementIn. */
export function activeFocusFromHost(host: Element, read: typeof safeDeepActiveElement = deepActiveElementIn): Element | null {
  for (let node: Element | undefined = host; node; ) {
    const root = getRootNodeOf(node) as Document | ShadowRoot;
    const active = read(root);
    if (active || root === ownerDocumentOf(host)) return active;
    // Only a shadow root leads on: a removed link is a root too, and its `host` is a string.
    node = root.nodeType === 11 ? (root as ShadowRoot).host : undefined;
  }
  return read(ownerDocumentOf(host));
}

/** Whether another element than `origin` took the focus since: a newer intent, never to be undone. */
export function focusMovedFrom(host: Element, origin: Element | null | undefined): boolean {
  const active = activeFocusFromHost(host);
  return active !== origin && active !== null && active !== host.ownerDocument.body;
}

/** True while focus is still on `origin` (inside `host`), or has dropped to no target / `body` /
 *  `documentElement` / `host` without moving to a different control — works inside nested shadow roots. */
export function mayRestoreHostFocus(host: Element, origin?: Element | null): boolean {
  const internalActive = shadowFocusTarget(host);
  if (internalActive !== null) return origin === undefined ? true : internalActive === origin;
  const doc = host.ownerDocument;
  const active = activeFocusFromHost(host);
  return (
    active === null ||
    active === doc.body ||
    active === doc.documentElement ||
    active === host
  );
}

/** True while a delayed focus move still starts from the same control, or its removal left
 * the document with no focused control. A later intentional focus destination wins. */
export function captureFocusContinuity(host: Element): () => boolean {
  const document = host.ownerDocument;
  const origin = activeFocusFromHost(host);
  return () => {
    if (!host.isConnected || host.ownerDocument !== document) return false;
    const active = activeFocusFromHost(host);
    return active === origin || active === document.body || active === document.documentElement;
  };
}

/** When the overlay stack last moved the focus to an element, counted in moves. */
const overlayFocusMoves = /* @__PURE__ */ new WeakMap<Element, number>();
let overlayFocusMove = 0;

export function recordOverlayFocus(target: Element): void {
  overlayFocusMoves.set(target, ++overlayFocusMove);
}

/** {@link captureFocusContinuity} for a popup that is opening. A focus move that another overlay makes
 *  meanwhile, for its own autofocus or its return, is no choice of the user and does not count. */
export function captureOpeningFocus(host: Element): () => boolean {
  const unchanged = captureFocusContinuity(host);
  const start = overlayFocusMove;
  return () => {
    if (unchanged()) return true;
    const active = host.isConnected ? activeFocusFromHost(host) : null;
    return active !== null && (overlayFocusMoves.get(active) ?? 0) > start;
  };
}

/**
 * True when some prototype between `host`'s own class and `HTMLElement.prototype` already declares
 * its own `autofocus` accessor -- i.e. the component already manages the attribute itself (a
 * `@property() override autofocus` forwarded onto an internal native control, or a bespoke
 * scheduling mechanism such as `<lr-slider>`'s) rather than relying on `LyraElement`'s
 * central handling. Walking the chain, instead of a fixed list of component classes, means a
 * future component that adds its own handling is recognized automatically with no change here.
 */
export function hasOwnAutofocusAccessor(host: HTMLElement): boolean {
  let prototype: object | null = Object.getPrototypeOf(host);
  while (prototype && prototype !== HTMLElement.prototype) {
    if (Object.getOwnPropertyDescriptor(prototype, 'autofocus')) return true;
    prototype = Object.getPrototypeOf(prototype);
  }
  return false;
}

/** Whether `active` holds no focus worth keeping: nothing, the page itself, or a removed element. */
export function isFocusLost(active: Element | null, doc: Document): boolean {
  return !active || active === doc.body || active === doc.documentElement || !isConnectedOf(active);
}
