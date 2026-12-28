import { attributeOf, nodeTypeOf, parentNodeOf } from './safe-dom-read.js';

/** Whether a light-DOM root belongs to a control's unnamed label slot. */
export function isDefaultLabelNode(node: Node): boolean {
  if (nodeTypeOf(node) !== 1) return true;
  const slotName = attributeOf(node, 'slot');
  return slotName === null || slotName === '';
}

/** Forwarding slots below an unnamed light-DOM label root, in document order. */
export function defaultLabelForwardingSlots(host: Element): HTMLSlotElement[] {
  return Array.from(host.querySelectorAll<HTMLSlotElement>('slot')).filter((slot) => {
    let top: Node = slot;
    let parent = parentNodeOf(top);
    while (parent && parent !== host) parent = parentNodeOf((top = parent));
    return parent === host && isDefaultLabelNode(top);
  });
}

/** Whether a `slotchange` reaches its listener through one of `slots`: from it, or from a wrapper further out. */
export function changesForwardedSlot(event: Event, slots: readonly HTMLSlotElement[]): boolean {
  return slots.length > 0 && event.composedPath().some((node) => slots.includes(node as HTMLSlotElement));
}
