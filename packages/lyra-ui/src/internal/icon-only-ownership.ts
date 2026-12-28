import { matchesOf, nodeTypeOf, querySelectorOf } from './safe-dom-read.js';

/**
 * One owner per node for the forwarded `icon-only` presentation attribute.
 *
 * A rail marks its top-level items and groups, a group marks the items and groups it directly
 * holds, and an item marks the items in its `children` slot. When a node moves between owners,
 * the old owner's release and the new owner's claim can run in either order (a mutation observer
 * callback runs before a `slotchange` event in the same checkpoint). Recording the current owner
 * lets a late release from the previous owner leave the new owner's value alone, while a node that
 * leaves every owner still loses the attribute it no longer reflects.
 */
const owners = new WeakMap<Element, Element>();

/** Whether a child-list change added or removed an element matching `selector`, itself or inside what moved. */
export function movesMatchingElement(record: MutationRecord, selector: string): boolean {
  return [...record.addedNodes, ...record.removedNodes].some((node) =>
    nodeTypeOf(node) === 1 && (matchesOf(node as Element, selector) || querySelectorOf(node as Element, selector) !== null));
}

/** Records `owner` as the node's owner and applies its presentation. */
export function claimIconOnly(node: Element, owner: Element, iconOnly: boolean): void {
  owners.set(node, owner);
  node.toggleAttribute('icon-only', iconOnly);
}

/** Removes the attribute only while `owner` still owns the node. */
export function releaseIconOnly(node: Element, owner: Element): void {
  if (owners.get(node) !== owner) return;
  owners.delete(node);
  node.removeAttribute('icon-only');
}
