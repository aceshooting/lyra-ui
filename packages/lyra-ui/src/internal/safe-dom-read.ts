/**
 * Brand-checked DOM reads for walking caller-supplied nodes.
 *
 * A `<form>` (or any element with named properties) can shadow `localName`, `getAttribute`,
 * `childNodes` and the other members a walker reads with its own controls. These helpers read
 * through the prototype getters and methods instead, which check their receiver natively, so they
 * also read nodes from another window. They are looked up on first use, so importing this module
 * needs no DOM (server rendering).
 */
const getter = <T>(proto: () => object, name: string): ((node: Node) => T) => {
  let get: (() => unknown) | undefined;
  return (node) => (get ??= Object.getOwnPropertyDescriptor(proto(), name)!.get!).call(node) as T;
};
const method = <A extends unknown[], R>(proto: () => object, name: string): ((node: Node, ...args: A) => R) => {
  let fn: ((...args: A) => R) | undefined;
  return (node, ...args) => (fn ??= Object.getOwnPropertyDescriptor(proto(), name)!.value as (...args: A) => R).apply(node, args);
};

export const nodeTypeOf = getter<number>(() => Node.prototype, 'nodeType');
export const firstChildOf = getter<ChildNode | null>(() => Node.prototype, 'firstChild');
export const nextSiblingOf = getter<ChildNode | null>(() => Node.prototype, 'nextSibling');
export const textContentOf = getter<string | null>(() => Node.prototype, 'textContent');
export const localNameOf = getter<string>(() => Element.prototype, 'localName');
export const shadowRootOf = getter<ShadowRoot | null>(() => Element.prototype, 'shadowRoot');
export const attributeOf = method<[string], string | null>(() => Element.prototype, 'getAttribute');
export const hasAttributeOf = method<[string], boolean>(() => Element.prototype, 'hasAttribute');
const namespaceOf = getter<string | null>(() => Element.prototype, 'namespaceURI');
const assignedNodesOf = method<[AssignedNodesOptions], Node[]>(() => HTMLSlotElement.prototype, 'assignedNodes');
/** `assignedNodes({ flatten: true })` of an HTML `<slot>`, or `null` for any other element (an SVG
 *  `<slot>`, say, which has no assignment). */
export const flattenedAssignedNodesOf = (slot: Element): Node[] | null => {
  if (namespaceOf(slot) !== 'http://www.w3.org/1999/xhtml' || localNameOf(slot) !== 'slot') return null;
  try {
    return assignedNodesOf(slot, { flatten: true });
  } catch {
    return null;
  }
};
