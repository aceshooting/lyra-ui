import { attributeOf } from './safe-dom-read.js';

/** The links `@lit-labs/ssr-dom-shim` keeps between elements for server-side event dispatch. */
interface ServerNode extends Element {
  readonly __eventTargetParent?: ServerNode;
  readonly __host?: ServerNode;
}

/** What the tabs and panels of a tab group record on it while a server renders them in order. */
export interface ServerTabGroup extends Element {
  active: string;
  readonly staticFallback: boolean;
  serverTabs?: {
    readonly panel: string;
    /** The group's `active` key, or else the tab's own `active`, asks for this tab. */
    readonly wanted: boolean;
    readonly selectable: boolean;
    readonly navigable: boolean;
    /** A panel came before this tab, so the panels do not know all tabs. */
    readonly late: boolean;
  }[];
  serverPanels?: string[];
}

/**
 * The `localName` element that `element` is being server-rendered into as an unslotted child, with no
 * other custom element in between, or `null`; `slotName` admits one named slot too. For an owner that
 * takes its direct children only. A plain element in between is not visible here, and neither is the
 * slot of that owner: Lit gives a child from a nested template the slot name of an element further out.
 * Always `null` in a browser.
 */
export function serverParentOwner(element: Element, localName: string, slotName?: string): Element | null {
  const parent = (element as ServerNode).__eventTargetParent;
  // The event path leads to the owner itself while it renders no slot for the child.
  const owner = parent?.localName === 'slot' ? parent.__host : parent;
  if (owner?.localName !== localName) return null;
  const slot = attributeOf(element, 'slot');
  return slot && slot !== slotName ? null : owner;
}

/** `serverParentOwner()`, but not when the event path enters a named slot of the owner, as it does
 *  inside a plain element with a `slot`. */
export function isServerChildOf(element: Element, localName: string): boolean {
  return !!serverParentOwner(element, localName) &&
    !((element as ServerNode).__eventTargetParent as Partial<HTMLSlotElement>).name;
}

/**
 * The nearest `localName` element whose default slot `element` is being server-rendered into, also
 * through other elements, or `null`. Lit's server DOM has no `closest()` or `parentNode`; the event path is the one link from
 * an element to the elements around it. Plain elements in between are not part of that path. Always
 * `null` in a browser.
 */
export function serverSlotOwner(element: Element, localName: string): Element | null {
  let child = element as ServerNode;
  // A shim that linked a node to itself must not hang the render.
  for (let depth = 0; depth < 1000; depth++) {
    const parent = child.__eventTargetParent;
    // Assigned content dispatches through the slot; the slot's host is the element around it.
    const owner = parent?.localName === 'slot' ? parent.__host : parent;
    if (!owner?.localName) return null;
    if (owner.localName === localName) {
      return attributeOf(child, 'slot') ? null : owner;
    }
    child = owner;
  }
  return null;
}
