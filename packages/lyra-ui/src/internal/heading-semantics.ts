import { isServer } from 'lit';
import { attributeOf, localNameOf } from './safe-dom-read.js';

/**
 * Whether an element carries its own heading semantics: a native `h1`-`h6`, or an explicit
 * `role="heading"` as the first (effective) role token.
 */
export function hasHeadingSemantics(element: Element): boolean {
  if (/^h[1-6]$/.test(localNameOf(element))) return true;
  return (attributeOf(element, 'role') ?? '').trim().split(/\s+/)[0]?.toLowerCase() === 'heading';
}

/**
 * The elements assigned to the host's named slot, flattened through forwarding slots. Before the
 * first render the slot does not exist yet, so the host's own direct children carrying that `slot`
 * attribute stand in; a server render has no light DOM to read and reports none.
 */
export function slottedElements(host: HTMLElement, slotName: string): Element[] {
  if (isServer) return [];
  const slot = host.shadowRoot?.querySelector<HTMLSlotElement>(`slot[name="${slotName}"]`);
  if (slot) return slot.assignedElements({ flatten: true });
  return Array.from(host.children).filter((child) => attributeOf(child, 'slot') === slotName);
}

/**
 * Whether the host's named slot holds an element with its own heading semantics. A component that
 * wraps that slot in a `role="heading"` element drops the wrapper's role and level while this is
 * true, so a slotted heading is never nested inside a second heading.
 */
export function slotHoldsHeading(host: HTMLElement, slotName: string): boolean {
  return slottedElements(host, slotName).some(hasHeadingSemantics);
}
