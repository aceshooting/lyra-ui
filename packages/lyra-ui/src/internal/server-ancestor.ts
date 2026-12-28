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
 * The nearest `localName` element whose default slot `element` is being server-rendered into, or
 * `null`; `slotName` admits one named slot too. Lit's server DOM has no `closest()` or `parentNode`; the event path is the one link from
 * an element to the elements around it. Plain elements in between are not part of that path. Always
 * `null` in a browser.
 */
export function serverSlotOwner(element: Element, localName: string, slotName?: string): Element | null {
  let child = element as ServerNode;
  // A shim that linked a node to itself must not hang the render.
  for (let depth = 0; depth < 1000; depth++) {
    const parent = child.__eventTargetParent;
    // Assigned content dispatches through the slot; the slot's host is the element around it.
    const owner = parent?.localName === 'slot' ? parent.__host : parent;
    if (!owner?.localName) return null;
    if (owner.localName === localName) {
      const slot = attributeOf(child, 'slot');
      return slot && slot !== slotName ? null : owner;
    }
    child = owner;
  }
  return null;
}
