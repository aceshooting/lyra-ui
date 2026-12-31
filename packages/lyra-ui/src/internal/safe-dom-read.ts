/**
 * Brand-checked DOM reads for walking caller-supplied nodes.
 *
 * A `<form>` (or any element with named properties) can shadow `localName`, `getAttribute`,
 * `childNodes` and the other members a walker reads with its own controls. These helpers read
 * through the prototype getters and methods instead, which check their receiver natively, so they
 * also read nodes from another window. They are looked up on first use, so importing this module
 * needs no DOM (server rendering).
 */
function resolveGetter(proto: () => object | undefined, name: string): (() => unknown) | undefined {
  const target = proto();
  return target ? Object.getOwnPropertyDescriptor(target, name)?.get : undefined;
}

function resolveMethod<F extends Function>(proto: () => object | undefined, name: string): F | undefined {
  const target = proto();
  const value: unknown = target ? Object.getOwnPropertyDescriptor(target, name)?.value : undefined;
  return typeof value === 'function' ? (value as F) : undefined;
}

const getter = <T>(proto: () => object | undefined, name: string, absent?: T): ((node: Node) => T) => {
  let get: (() => unknown) | undefined;
  return (node) => {
    if (get === undefined) {
      const resolved = resolveGetter(proto, name);
      if (resolved === undefined) return ((node as unknown as Record<string, unknown>)[name] ?? absent) as T;
      get = resolved;
    }
    return get.call(node) as T;
  };
};

const method0 = <R>(proto: () => object | undefined, name: string): ((node: Node) => R) => {
  let fn: (() => R) | undefined;
  return (node) => {
    if (fn === undefined) {
      const resolved = resolveMethod<() => R>(proto, name);
      if (resolved === undefined) {
        const direct = (node as unknown as Record<string, unknown>)[name];
        return (typeof direct === 'function' ? (direct as () => R).call(node) : undefined) as R;
      }
      fn = resolved;
    }
    return fn.call(node);
  };
};

const method1 = <A, R>(
  proto: () => object | undefined,
  name: string,
): (undefined extends A ? (node: Node, a?: A) => R : (node: Node, a: A) => R) => {
  let fn: ((a: A) => R) | undefined;
  return ((node: Node, a: A) => {
    if (fn === undefined) {
      const resolved = resolveMethod<(a: A) => R>(proto, name);
      if (resolved === undefined) {
        const direct = (node as unknown as Record<string, unknown>)[name];
        return (typeof direct === 'function' ? (direct as (a: A) => R).call(node, a) : undefined) as R;
      }
      fn = resolved;
    }
    return fn.call(node, a);
  }) as undefined extends A ? (node: Node, a?: A) => R : (node: Node, a: A) => R;
};

const method2 = <A, B, R>(proto: () => object | undefined, name: string): ((node: Node, a: A, b?: B) => R) => {
  let fn: ((a: A, b?: B) => R) | undefined;
  return (node, a, b) => {
    if (fn === undefined) {
      const resolved = resolveMethod<(a: A, b?: B) => R>(proto, name);
      if (resolved === undefined) {
        const direct = (node as unknown as Record<string, unknown>)[name];
        return (
          typeof direct === 'function'
            ? b === undefined
              ? (direct as (a: A) => R).call(node, a)
              : (direct as (a: A, b: B) => R).call(node, a, b)
            : undefined
        ) as R;
      }
      fn = resolved;
    }
    return b === undefined ? (fn as (a: A) => R).call(node, a) : fn.call(node, a, b);
  };
};

/** What an element without a DOM contains, so that a walk over it ends at once. */
const NONE: unknown = Object.freeze([]);

const nodeProto = () => (typeof Node === 'undefined' ? undefined : Node.prototype);
const elementProto = () => (typeof Element === 'undefined' ? undefined : Element.prototype);
const textProto = () => (typeof Text === 'undefined' ? undefined : Text.prototype);
const shadowRootProto = () => (typeof ShadowRoot === 'undefined' ? undefined : ShadowRoot.prototype);
const slotProto = () => (typeof HTMLSlotElement === 'undefined' ? undefined : HTMLSlotElement.prototype);
const htmlProto = () => (typeof HTMLElement === 'undefined' ? undefined : HTMLElement.prototype);
const formProto = () => (typeof HTMLFormElement === 'undefined' ? undefined : HTMLFormElement.prototype);

// Marked pure, so that a bundle keeps only the reads it uses.
export const nodeTypeOf = /* @__PURE__ */ getter<number>(nodeProto, 'nodeType');
export const parentNodeOf = /* @__PURE__ */ getter<ParentNode | null>(nodeProto, 'parentNode');
export const parentElementOf = /* @__PURE__ */ getter<HTMLElement | null>(nodeProto, 'parentElement');
export const isConnectedOf = /* @__PURE__ */ getter<boolean>(nodeProto, 'isConnected');
export const ownerDocumentOf = /* @__PURE__ */ getter<Document | null>(nodeProto, 'ownerDocument');
export const childNodesOf = /* @__PURE__ */ getter(nodeProto, 'childNodes', NONE as NodeListOf<ChildNode>);
export const firstChildOf = /* @__PURE__ */ getter<ChildNode | null>(nodeProto, 'firstChild');
export const nextSiblingOf = /* @__PURE__ */ getter<ChildNode | null>(nodeProto, 'nextSibling');
export const nextElementSiblingOf = /* @__PURE__ */ getter<Element | null>(elementProto, 'nextElementSibling');
export const previousElementSiblingOf = /* @__PURE__ */ getter<Element | null>(elementProto, 'previousElementSibling');
// happy-dom answers `Node.prototype.textContent` with an empty string and overrides it on `Element`.
const nodeTextOf = /* @__PURE__ */ getter<string | null>(
  () => (elementProto() && Object.hasOwn(elementProto()!, 'textContent') ? elementProto() : nodeProto()), 'textContent',
);
export const textDataOf = /* @__PURE__ */ getter<string>(
  () => (typeof CharacterData === 'undefined' ? undefined : CharacterData.prototype), 'data',
);
/** The text of an element or a text node. */
export const textContentOf = (node: Node): string | null => nodeTypeOf(node) === 3 ? textDataOf(node) : nodeTextOf(node);
export const getRootNodeOf = /* @__PURE__ */ method1<GetRootNodeOptions | undefined, Node>(nodeProto, 'getRootNode');
export const containsOf = /* @__PURE__ */ method1<Node | null, boolean>(nodeProto, 'contains');
export const childrenOf = /* @__PURE__ */ getter(elementProto, 'children', NONE as HTMLCollection);
export const firstElementChildOf = /* @__PURE__ */ getter<Element | null>(elementProto, 'firstElementChild');
export const localNameOf = /* @__PURE__ */ getter<string>(elementProto, 'localName');
export const namespaceOf = /* @__PURE__ */ getter<string | null>(elementProto, 'namespaceURI');
export const shadowRootOf = /* @__PURE__ */ getter<ShadowRoot | null>(elementProto, 'shadowRoot');
export const idOf = /* @__PURE__ */ getter<string>(elementProto, 'id');
export const attributeOf = /* @__PURE__ */ method1<string, string | null>(elementProto, 'getAttribute');
export const hasAttributeOf = /* @__PURE__ */ method1<string, boolean>(elementProto, 'hasAttribute');
export const closestOf = /* @__PURE__ */ method1<string, Element | null>(elementProto, 'closest');
export const matchesOf = /* @__PURE__ */ method1<string, boolean>(elementProto, 'matches');
export const querySelectorOf = /* @__PURE__ */ method1<string, Element | null>(elementProto, 'querySelector');
export const querySelectorAllOf = /* @__PURE__ */ method1<string, NodeListOf<Element>>(elementProto, 'querySelectorAll');
export const elementsByTagNameOf = /* @__PURE__ */ method1<string, HTMLCollectionOf<Element>>(elementProto, 'getElementsByTagName');
export const toggleAttributeOf = /* @__PURE__ */ method2<string, boolean, boolean>(elementProto, 'toggleAttribute');
export const appendOf = /* @__PURE__ */ method1<Node | string, void>(elementProto, 'append');
export const scrollLeftOf = /* @__PURE__ */ getter<number>(elementProto, 'scrollLeft');
export const scrollTopOf = /* @__PURE__ */ getter<number>(elementProto, 'scrollTop');
export const clientLeftOf = /* @__PURE__ */ getter<number>(elementProto, 'clientLeft');
export const clientTopOf = /* @__PURE__ */ getter<number>(elementProto, 'clientTop');
export const clientWidthOf = /* @__PURE__ */ getter<number>(elementProto, 'clientWidth');
export const clientHeightOf = /* @__PURE__ */ getter<number>(elementProto, 'clientHeight');
/** The border box of an HTML element; an SVG or MathML element has none and the read throws. */
export const offsetWidthOf = /* @__PURE__ */ getter<number>(htmlProto, 'offsetWidth');
export const offsetHeightOf = /* @__PURE__ */ getter<number>(htmlProto, 'offsetHeight');
export const scrollElementTo = /* @__PURE__ */ method1<ScrollToOptions, void>(elementProto, 'scrollTo');
const elementAssignedSlotOf = /* @__PURE__ */ getter<HTMLSlotElement | null>(elementProto, 'assignedSlot');
const textAssignedSlotOf = /* @__PURE__ */ getter<HTMLSlotElement | null>(textProto, 'assignedSlot');
const rawShadowRootHostOf = /* @__PURE__ */ getter<Element>(shadowRootProto, 'host');
const assignedNodesOf = /* @__PURE__ */ method1<AssignedNodesOptions, Node[]>(slotProto, 'assignedNodes');
/** The inline style of an HTML element. */
export const htmlStyleOf = /* @__PURE__ */ getter<CSSStyleDeclaration | undefined>(htmlProto, 'style');
export const formElementsOf = /* @__PURE__ */ getter<HTMLFormControlsCollection>(formProto, 'elements');
const nativeRequestSubmit = /* @__PURE__ */ method1<HTMLElement | undefined, void>(formProto, 'requestSubmit');
export const resetForm = /* @__PURE__ */ method0<void>(formProto, 'reset');

/** `Node.prototype.nodeType` for a real DOM node, or `undefined` for non-nodes. */
export const safeNodeType = (value: unknown): number | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    // Callers often ask about a list of nodes, for which the native read throws. Only this test
    // spares it: reading `value.nodeType` would run getters and can take a real node for none.
    if (Array.isArray(value)) return undefined;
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

/** The box of an element, for a `<form>` with a control named `getBoundingClientRect`. */
export const boundingRectOf = (element: Element): DOMRect => Element.prototype.getBoundingClientRect.call(element);

/** Scrolls an element into view, for a `<form>` with a control named `scrollIntoView`. */
export const scrollElementIntoView = (element: Element, options: ScrollIntoViewOptions): void => {
  const own: unknown = element.scrollIntoView;
  (typeof own === 'function' ? own : Element.prototype.scrollIntoView).call(element, options);
};

/** A member of an element that a custom element may override, such as `focus`. For a `<form>` it comes
 *  from the prototype, where no control can shadow it. */
export const memberOf = <K extends keyof HTMLElement>(element: HTMLElement, name: K): HTMLElement[K] =>
  Reflect.get(localNameOf(element) === 'form' ? Object.getPrototypeOf(element) : element, name, element);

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
