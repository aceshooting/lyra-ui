/**
 * Brand-checked DOM reads for walking caller-supplied nodes.
 *
 * A `<form>` (or any element with named properties) can shadow `localName`, `getAttribute`,
 * `childNodes` and the other members a walker reads with its own controls. These helpers read
 * through the prototype getters and methods instead, which check their receiver natively, so they
 * also read nodes from another window. They are looked up on first use, so importing this module
 * needs no DOM (server rendering).
 */
const getter = <T>(proto: () => object | undefined, name: string, absent?: T): ((node: Node) => T) => {
  let get: (() => unknown) | undefined;
  return (node) => {
    if (!get) {
      const target = proto();
      const desc = target ? Object.getOwnPropertyDescriptor(target, name) : undefined;
      if (!desc?.get) return ((node as unknown as Record<string, unknown>)[name] ?? absent) as T;
      get = desc.get;
    }
    return get.call(node) as T;
  };
};
const method = <A extends unknown[], R>(
  proto: () => object | undefined,
  name: string,
): ((node: Node, ...args: A) => R) => {
  let fn: ((...args: A) => R) | undefined;
  return (node, ...args) => {
    if (!fn) {
      const target = proto();
      const desc = target ? Object.getOwnPropertyDescriptor(target, name) : undefined;
      if (typeof desc?.value !== 'function') {
        const direct = (node as unknown as Record<string, unknown>)[name];
        return (typeof direct === 'function' ? direct.apply(node, args) : undefined) as R;
      }
      fn = desc.value as (...args: A) => R;
    }
    return fn.apply(node, args);
  };
};

/** What an element without a DOM contains, so that a walk over it ends at once. */
const NONE: unknown = Object.freeze([]);

const nodeProto = () => (typeof Node === 'undefined' ? undefined : Node.prototype);
const elementProto = () => (typeof Element === 'undefined' ? undefined : Element.prototype);
const textProto = () => (typeof Text === 'undefined' ? undefined : Text.prototype);
const shadowRootProto = () => (typeof ShadowRoot === 'undefined' ? undefined : ShadowRoot.prototype);
const slotProto = () => (typeof HTMLSlotElement === 'undefined' ? undefined : HTMLSlotElement.prototype);
const formProto = () => (typeof HTMLFormElement === 'undefined' ? undefined : HTMLFormElement.prototype);

export const nodeTypeOf = getter<number>(nodeProto, 'nodeType');
export const parentNodeOf = getter<ParentNode | null>(nodeProto, 'parentNode');
export const parentElementOf = getter<HTMLElement | null>(nodeProto, 'parentElement');
export const isConnectedOf = getter<boolean>(nodeProto, 'isConnected');
export const ownerDocumentOf = getter<Document | null>(nodeProto, 'ownerDocument');
export const childNodesOf = getter(nodeProto, 'childNodes', NONE as NodeListOf<ChildNode>);
export const firstChildOf = getter<ChildNode | null>(nodeProto, 'firstChild');
export const nextSiblingOf = getter<ChildNode | null>(nodeProto, 'nextSibling');
export const textContentOf = getter<string | null>(nodeProto, 'textContent');
export const getRootNodeOf = method<[GetRootNodeOptions?], Node>(nodeProto, 'getRootNode');
export const childrenOf = getter(elementProto, 'children', NONE as HTMLCollection);
export const localNameOf = getter<string>(elementProto, 'localName');
export const namespaceOf = getter<string | null>(elementProto, 'namespaceURI');
export const shadowRootOf = getter<ShadowRoot | null>(elementProto, 'shadowRoot');
export const attributeOf = method<[string], string | null>(elementProto, 'getAttribute');
export const hasAttributeOf = method<[string], boolean>(elementProto, 'hasAttribute');
export const closestOf = method<[string], Element | null>(elementProto, 'closest');
export const matchesOf = method<[string], boolean>(elementProto, 'matches');
export const querySelectorOf = method<[string], Element | null>(elementProto, 'querySelector');
export const querySelectorAllOf = method<[string], NodeListOf<Element>>(elementProto, 'querySelectorAll');
export const toggleAttributeOf = method<[string, boolean?], boolean>(elementProto, 'toggleAttribute');
export const appendOf = method<Array<Node | string>, void>(elementProto, 'append');
const elementAssignedSlotOf = getter<HTMLSlotElement | null>(elementProto, 'assignedSlot');
const textAssignedSlotOf = getter<HTMLSlotElement | null>(textProto, 'assignedSlot');
const rawShadowRootHostOf = getter<Element>(shadowRootProto, 'host');
const assignedNodesOf = method<[AssignedNodesOptions], Node[]>(slotProto, 'assignedNodes');
export const formElementsOf = getter<HTMLFormControlsCollection>(formProto, 'elements');
const nativeRequestSubmit = method<[HTMLElement?], void>(formProto, 'requestSubmit');
export const resetForm = method<[], void>(formProto, 'reset');

/** `Node.prototype.nodeType` for a real DOM node, or `undefined` for non-nodes. */
export const safeNodeType = (value: unknown): number | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    return nodeTypeOf(value as Node);
  } catch {
    return undefined;
  }
};

/** The host of a `ShadowRoot`, or `null` for any other node (including a plain `DocumentFragment`). */
export const shadowRootHostOf = (node: Node | null | undefined): Element | null => {
  if (!node || safeNodeType(node) !== 11) return null;
  try {
    return rawShadowRootHostOf(node) ?? null;
  } catch {
    return null;
  }
};

/** The slot an element or text node is assigned to, read through the prototype getter so a
 *  `<form>` control named `assignedSlot` cannot shadow it. */
export const assignedSlotOf = (node: Node): HTMLSlotElement | null => {
  const type = safeNodeType(node);
  if (type === 1) return elementAssignedSlotOf(node) ?? null;
  if (type === 3) return textAssignedSlotOf(node) ?? null;
  return null;
};

/** Invokes `form.requestSubmit()`, preserving an explicit non-node function spy while bypassing
 *  named-control shadowing (such as `<input name="requestSubmit">`). */
export const requestFormSubmit = (form: HTMLFormElement, submitter?: HTMLElement): void => {
  const own = Object.getOwnPropertyDescriptor(form, 'requestSubmit')?.value;
  if (typeof own === 'function' && safeNodeType(own) === undefined) {
    if (submitter === undefined) (own as () => void).call(form);
    else (own as (target: HTMLElement) => void).call(form, submitter);
    return;
  }
  if (submitter === undefined) nativeRequestSubmit(form);
  else nativeRequestSubmit(form, submitter);
};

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

/** Whether `host` has an element child for its default slot. A server-only adapter without
 *  `children` answers `false`. */
export const hasDefaultSlotElementChild = (host: Element): boolean =>
  Array.from((host as unknown as { children?: ArrayLike<Element> }).children ?? []).some((child) => !attributeOf(child, 'slot'));
