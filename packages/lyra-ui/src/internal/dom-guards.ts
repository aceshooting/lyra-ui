import { hasAttributeOf, localNameOf, nodeTypeOf } from './safe-dom-read.js';

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** Node ceiling for one image-map association lookup (the scan for the `<img usemap>`). */
export const DEFAULT_IMAGE_MAP_LOOKUP_MAX_NODES = 10_000;

const lazyGetter = <T>(proto: () => object, name: string): ((node: Node) => T) => {
  let get: (() => unknown) | undefined;
  return (node) => (get ??= Object.getOwnPropertyDescriptor(proto(), name)!.get!).call(node) as T;
};
let querySelectorFn: ((selector: string) => Element | null) | undefined;
const ownerDocumentOf = lazyGetter<Document | null>(() => Node.prototype, 'ownerDocument');
const parentElementOf = lazyGetter<HTMLElement | null>(() => Node.prototype, 'parentElement');
const firstElementChildOf = lazyGetter<Element | null>(() => Element.prototype, 'firstElementChild');
const childrenOf = lazyGetter<HTMLCollection>(() => Element.prototype, 'children');
const querySelectorOf = (element: Element, selector: string): Element | null =>
  (querySelectorFn ??= Object.getOwnPropertyDescriptor(Element.prototype, 'querySelector')!.value as (
    selector: string,
  ) => Element | null).call(element, selector);

function safeOwnerDocument(node: Node): Document | null {
  return typeof Node === 'undefined' ? node.ownerDocument : ownerDocumentOf(node);
}

/**
 * The `Element` interface object for a brand probe: the candidate's own realm, else this one. Web-IDL
 * members brand-check their receiver's internal slots across realms, so either works.
 */
function elementInterfaceFor(candidate: Element): typeof Element | undefined {
  return safeOwnerDocument(candidate)?.defaultView?.Element ??
    (typeof Element === 'undefined' ? undefined : Element);
}

/** The element brand plus its namespace, read through the native getter so an own property
 * shadowing `namespaceURI` cannot pass an element off as another namespace's. */
function hasElementBrand(value: unknown, namespace: string): value is Element {
  if (!isElementNode(value)) return false;
  try {
    const ElementConstructor = elementInterfaceFor(value)!;
    const getter = Object.getOwnPropertyDescriptor(ElementConstructor.prototype, 'namespaceURI')?.get;
    return (getter ? getter.call(value) : value.namespaceURI) === namespace;
  } catch {
    return false;
  }
}

/** Realm-neutral HTML-element brand check. Hostile and structural lookalikes fail closed. */
export function isHtmlElement(value: unknown): value is HTMLElement {
  return hasElementBrand(value, HTML_NAMESPACE);
}

/** Realm-neutral SVG-element brand check, including elements retained across document adoption. */
export function isSvgElement(value: unknown): value is SVGElement {
  return hasElementBrand(value, SVG_NAMESPACE);
}

function enclosingHtmlMap(element: Element, consume: () => boolean): HTMLMapElement | null {
  let map: Element | null = element;
  while (map && localNameOf(map) !== 'map') {
    if (!consume()) return null;
    map = parentElementOf(map);
  }
  return map && isHtmlElement(map) ? map as HTMLMapElement : null;
}

function imageForHtmlMap(map: HTMLMapElement, consume: () => boolean): HTMLImageElement | null {
  if (!consume()) return null;
  const name = map.name;
  if (name === '') return null;
  const root = map.getRootNode();
  const walker = map.ownerDocument.createTreeWalker(root, 0x1);
  let candidate = nodeTypeOf(root) === 1 ? root as Element : walker.nextNode() as Element | null;
  while (candidate) {
    if (!consume()) return null;
    if (
      localNameOf(candidate) === 'img' &&
      isHtmlElement(candidate) &&
      (candidate as HTMLImageElement).useMap === `#${name}`
    ) {
      return candidate as HTMLImageElement;
    }
    candidate = walker.nextNode() as Element | null;
  }
  return null;
}

/** Returns the rendered image that activates an HTML image-map container or area. */
export function imageMapImageFor(
  element: Element,
  options: { consume?: () => boolean; maxNodes?: number } = {},
): HTMLImageElement | null {
  const localName = localNameOf(element);
  if ((localName !== 'area' && localName !== 'map') || !isHtmlElement(element)) {
    return null;
  }
  let localWork = 0;
  const localLimit = Number.isFinite(options.maxNodes)
    ? Math.max(0, Math.floor(options.maxNodes!))
    : DEFAULT_IMAGE_MAP_LOOKUP_MAX_NODES;
  const consume = options.consume ?? (() => {
    if (localWork >= localLimit) return false;
    localWork += 1;
    return true;
  });
  const map = localName === 'map'
    ? element as HTMLMapElement
    : enclosingHtmlMap(element, consume);
  return map ? imageForHtmlMap(map, consume) : null;
}

const readonlyDateSnapshots = new WeakMap<object, number>();

/** Registers an immutable `Date` snapshot created by the collection boundary so realm-neutral
 *  date helpers recognize it without pulling collection-snapshot into small bundles. */
export function registerReadonlyDateSnapshot(snapshot: object, time: number): void {
  readonlyDateSnapshots.set(snapshot, time);
}

/** Reads epoch milliseconds from a native `Date` or readonly collection `Date` snapshot without
 *  invoking caller methods. Returns `NaN` for an invalid `Date`, or `undefined` otherwise. */
export function readDateEpochMs(value: unknown): number | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const registered = readonlyDateSnapshots.get(value);
  if (registered !== undefined) return registered;
  try {
    return Date.prototype.getTime.call(value);
  } catch {
    return undefined;
  }
}

/** Realm-neutral Date brand check (native or readonly collection snapshot). Invalid Dates are still
 *  Dates; callers validate time or read it via {@link readDateEpochMs}. */
export function isDateObject(value: unknown): value is Date {
  return readDateEpochMs(value) !== undefined;
}

/** ISO 8601 text of a native or readonly snapshot Date, an empty string for an invalid one,
 *  undefined for any other value. */
export function isoDateText(value: unknown): string | undefined {
  const time = readDateEpochMs(value);
  if (time === undefined) return undefined;
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
}

/** Realm-neutral Element brand check (any namespace). Hostile and structural lookalikes fail closed. */
export function isElementNode(value: unknown): value is Element {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false;
  try {
    const candidate = value as Element;
    const type = typeof Node === 'undefined' ? candidate.nodeType : nodeTypeOf(candidate);
    if (type !== 1) return false;
    const ElementConstructor = elementInterfaceFor(candidate);
    if (!ElementConstructor) return false;
    // Unlike an `instanceof ownerDocument.defaultView.Element` check, this remains true after
    // adoption: adoption changes `ownerDocument` but does not rewrite the node's prototype.
    ElementConstructor.prototype.getAttribute.call(candidate, 'data-lyra-brand-probe');
    return true;
  } catch {
    return false;
  }
}

/** Realm-neutral ShadowRoot check: the native `ShadowRoot` `host` getter brand-checks the node, so
 * a plain fragment carrying an expando `host` fails closed. */
export function isShadowRoot(value: unknown): value is ShadowRoot {
  if (typeof value !== 'object' || value === null) return false;
  try {
    const candidate = value as ShadowRoot;
    const type = typeof Node === 'undefined' ? candidate.nodeType : nodeTypeOf(candidate);
    if (type !== 11) return false;
    const ShadowRootConstructor = safeOwnerDocument(candidate)?.defaultView?.ShadowRoot ??
      (typeof ShadowRoot === 'undefined' ? undefined : ShadowRoot);
    const host = ShadowRootConstructor &&
      Object.getOwnPropertyDescriptor(ShadowRootConstructor.prototype, 'host')?.get;
    if (!host) return false;
    return isElementNode(host.call(candidate));
  } catch {
    return false;
  }
}

/** A bounded traversal's node budget: units spent, the ceiling, and why the walk stopped early. */
export interface BoundedNodeWork {
  workUnits: number;
  readonly maxNodes: number;
  readonly reasons: { add(reason: 'nodes'): unknown };
}

/** Charges one unit of traversal work; at the ceiling, records the `nodes` truncation and refuses. */
export function consumeBoundedNodeWork(context: BoundedNodeWork): boolean {
  if (context.workUnits >= context.maxNodes) {
    context.reasons.add('nodes');
    return false;
  }
  context.workUnits += 1;
  return true;
}

/** Whether `branch` is a child of a closed `<details>` other than its first `<summary>`, charging
 * `consume` per child read; an exhausted budget answers closed. */
export function isClosedDetailsBranchBounded(
  details: Element,
  branch: Element | null,
  consume: () => boolean,
): boolean {
  if (localNameOf(details) !== 'details' || hasAttributeOf(details, 'open') || branch === null) return false;
  for (const child of childrenOf(details)) {
    if (!consume()) return true;
    if (localNameOf(child) === 'summary') return child !== branch;
  }
  return true;
}

/** {@link imageMapImageFor} memoized in a per-traversal `cache`, charging `consume` for lookup work. */
export function cachedImageMapImageFor(
  cache: Map<Element, HTMLImageElement | null>,
  element: Element,
  consume: () => boolean,
): HTMLImageElement | null {
  const localName = localNameOf(element);
  if (localName !== 'area' && localName !== 'map') return null;
  if (cache.has(element)) return cache.get(element)!;
  if (!isHtmlElement(element)) return null;
  const map = localName === 'map'
    ? element as HTMLMapElement
    : enclosingHtmlMap(element, consume);
  if (!map) return null;
  if (cache.has(map)) {
    const image = cache.get(map)!;
    cache.set(element, image);
    return image;
  }
  const image = imageForHtmlMap(map, consume);
  cache.set(map, image);
  if (element !== map) cache.set(element, image);
  return image;
}

/** Structural shadow-root test for a node already known to come from the DOM (a traversal step or
 * `getRootNode()` result); use {@link isShadowRoot} for untrusted values. */
export function isShadowRootNode(node: Node | ParentNode | null | undefined): node is ShadowRoot {
  return node?.nodeType === 11 && 'host' in node;
}

/** True when `node` is a `<slot>` or an element whose light-DOM subtree contains one. */
export function nodeContainsSlot(node: Node): boolean {
  if (typeof Node === 'undefined' || typeof Element === 'undefined') return false;
  try {
    if (nodeTypeOf(node) !== 1) return false;
    const element = node as Element;
    // A childless element cannot contain one, so most removed leaves skip the query.
    return localNameOf(element) === 'slot' ||
      (firstElementChildOf(element) !== null && querySelectorOf(element, 'slot') !== null);
  } catch {
    return false;
  }
}

/** True when `predicate` accepts any node of a `NodeList`/array (the roots only, not descendants). */
export function someListedNode(nodes: ArrayLike<Node>, predicate: (node: Node) => boolean): boolean {
  for (let index = 0; index < nodes.length; index += 1) if (predicate(nodes[index]!)) return true;
  return false;
}
