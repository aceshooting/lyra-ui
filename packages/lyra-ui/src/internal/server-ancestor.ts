import { attributeOf } from './safe-dom-read.js';

/** The links `@lit-labs/ssr-dom-shim` keeps between elements for server-side event dispatch. */
interface ServerNode extends Element {
  readonly __eventTargetParent?: ServerNode;
  readonly __host?: ServerNode;
}

/**
 * The nearest `localName` element whose default slot `element` is being server-rendered into, or
 * `null`. Lit's server DOM has no `closest()` or `parentNode`; the event path is the one link from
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
    if (owner.localName === localName) return attributeOf(child, 'slot') ? null : owner;
    child = owner;
  }
  return null;
}
