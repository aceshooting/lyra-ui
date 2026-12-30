import { asciiWhitespaceTokens } from './ascii-whitespace.js';
import { domParentElement } from './composed-tree.js';
import {
  attributeOf, getRootNodeOf, hasAttributeOf, matchesOf, ownerDocumentOf, safeNodeType,
} from './safe-dom-read.js';

/**
 * Declarative overlay actions: markup-only open and close triggers driven by a `data-<kind>`
 * attribute, so a page can wire an overlay without script.
 *
 * - `data-<kind>="open <id>"` on any element opens the registered overlay of that kind whose `id`
 *   matches, looked up in the trigger's own tree (its shadow root or document) first and then in
 *   its document.
 * - `data-<kind>="close"` on an element inside a registered overlay of that kind closes the
 *   nearest such overlay in the composed event path, so a nested overlay consumes its own action.
 *
 * Overlays register themselves while connected, so lookups never depend on a tag name and a
 * renamed or scoped definition behaves like the default one. One delegated `click` listener
 * per phase is installed per document when its first overlay connects and removed when its last
 * one disconnects. The shadow root of an overlay gets one that only notes the event path: a document
 * does not see into a closed root. A click, not a pointer event, is observed, so keyboard activation of a native or
 * custom button triggers the action too.
 */

/** The `data-*` attribute vocabulary: `'dialog'` reads `data-dialog`, `'drawer'` reads `data-drawer`. */
type DeclarativeOverlayKind = 'dialog' | 'drawer';

/** What a registered overlay does when one of its declarative actions is activated. */
export interface DeclarativeOverlayTarget {
  /** Which `data-*` attribute addresses this overlay. Read on every activation. */
  readonly kind: () => DeclarativeOverlayKind;
  /** Opens the overlay. `source` is the activated trigger element. */
  open(source: Element): void;
  /** Closes the overlay. `source` is the activated action element. */
  close(source: Element): void;
}

const KINDS: readonly DeclarativeOverlayKind[] = ['dialog', 'drawer'];
const targets = new WeakMap<Element, DeclarativeOverlayTarget>();
const registrations = new WeakMap<Node, number>();
/** The longest path that a shadow root with an overlay saw of a click, for as long as its document has
 *  the listener that forgets the path of an earlier dispatch. */
const innerPaths = new WeakMap<Node, WeakMap<Event, EventTarget[]>>();

type DisableableElement = Element & { disabled?: unknown; effectiveDisabled?: unknown };

/**
 * Whether a declarative action element must not act: it (or a custom element's resolved state) is
 * disabled, it is `aria-disabled="true"`, or it sits inside an inert subtree.
 */
export function isDeclarativeActionInert(element: Element): boolean {
  const state = element as DisableableElement;
  return state.effectiveDisabled === true
    || state.disabled === true
    || hasAttributeOf(element, 'disabled')
    || matchesOf(element, ':disabled')
    || attributeOf(element, 'aria-disabled')?.trim().toLowerCase() === 'true'
    || hasInertComposedAncestor(element);
}

/** An inert ancestor in the element's own tree or above any shadow host it lives in. Slot
 *  assignment is not followed: the owning component's internal state (a popover panel kept inert
 *  until positioned) is that owner's to gate, never a veto on its own declarative action. */
function hasInertComposedAncestor(element: Element): boolean {
  for (let node: Element | null = element; node; node = domParentElement(node)) {
    if (hasAttributeOf(node, 'inert')) return true;
  }
  return false;
}

/**
 * The nearest element in `path[0..end)` that carries `attribute` and, when given, satisfies
 * `accept` for its value. Non-element targets (text, shadow roots, document, window) are skipped.
 */
export function findDeclarativeAction(
  path: readonly EventTarget[],
  attribute: string,
  end = path.length,
  accept?: (value: string) => boolean,
): Element | undefined {
  for (let index = 0; index < end; index += 1) {
    const target = path[index] as Partial<Element> | undefined;
    if (safeNodeType(target) !== 1) continue;
    const value = attributeOf(target as Element, attribute);
    if (value === null) continue;
    if (!accept || accept(value)) return target as Element;
  }
  return undefined;
}

function lookupById(trigger: Element, id: string): Element | null {
  const root = getRootNodeOf(trigger) as Partial<DocumentOrShadowRoot> & Partial<Document>;
  const scoped = typeof root.getElementById === 'function' ? root.getElementById(id) : null;
  return scoped ?? ownerDocumentOf(trigger)!.getElementById(id);
}

function runAction(path: readonly EventTarget[], kind: DeclarativeOverlayKind): void {
  const attribute = `data-${kind}`;
  const action = findDeclarativeAction(path, attribute);
  if (!action) return;
  const [command, id] = asciiWhitespaceTokens(attributeOf(action, attribute));
  const verb = command?.toLowerCase();
  if ((verb !== 'open' && verb !== 'close') || isDeclarativeActionInert(action)) return;
  if (verb === 'open') {
    if (!id) return;
    const element = lookupById(action, id);
    const target = element ? targets.get(element) : undefined;
    if (target && target.kind() === kind) target.open(action);
    return;
  }
  for (let index = path.indexOf(action) + 1; index < path.length; index += 1) {
    const target = targets.get(path[index] as Element);
    if (target && target.kind() === kind) {
      target.close(action);
      return;
    }
  }
}

function onDocumentClick(event: Event): void {
  const path = innerPaths.get(event.currentTarget as Document)?.get(event) ?? event.composedPath();
  if (event.defaultPrevented) return;
  for (const kind of KINDS) runAction(path, kind);
}

/** Starts every dispatch afresh: the same event may have been dispatched before, on another
 *  element, and stopped on its way to the document. */
function forgetInnerPath(event: Event): void {
  innerPaths.get(event.currentTarget as Document)?.delete(event);
}

function noteInnerPath(event: Event): void {
  const path = event.composedPath();
  const doc = ownerDocumentOf(event.currentTarget as Node)!;
  const paths = innerPaths.get(doc) ?? new WeakMap<Event, EventTarget[]>();
  innerPaths.set(doc, paths);
  if (path.length > (paths.get(event)?.length ?? 0)) paths.set(event, path);
}

function retainClickListener(
  node: Node, listener: (event: Event) => void, captureListener?: (event: Event) => void,
): () => void {
  const count = registrations.get(node) ?? 0;
  if (count === 0) {
    node.addEventListener('click', listener);
    if (captureListener) node.addEventListener('click', captureListener, true);
  }
  registrations.set(node, count + 1);
  return () => {
    const remaining = registrations.get(node)! - 1;
    if (remaining > 0) {
      registrations.set(node, remaining);
      return;
    }
    registrations.delete(node);
    innerPaths.delete(node);
    node.removeEventListener('click', listener);
    if (captureListener) node.removeEventListener('click', captureListener, true);
  };
}

/**
 * Registers `host` for declarative actions on its current document and returns the release
 * function. Call it from `connectedCallback()` and the release from `disconnectedCallback()`; the
 * shared listener lives exactly as long as at least one registered host in that document.
 */
export function registerDeclarativeOverlay(
  host: Element,
  target: DeclarativeOverlayTarget,
): () => void {
  const doc = host.ownerDocument;
  targets.set(host, target);
  const root = host.getRootNode();
  const releaseDocument = retainClickListener(doc, onDocumentClick, forgetInnerPath);
  const releaseRoot = root.nodeType === 11 ? retainClickListener(root, noteInnerPath) : undefined;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (targets.get(host) === target) targets.delete(host);
    releaseDocument();
    releaseRoot?.();
  };
}

