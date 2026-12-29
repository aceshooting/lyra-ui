import { tag } from './prefix.js';
import { hasRealContent } from './a11y.js';
import { attributeOf, nodeTypeOf, textContentOf } from './safe-dom-read.js';

/** Realm-neutral slot check: constructor identity is not shared across iframe documents. */
export function isSlotElement(node: Node): node is HTMLSlotElement {
  return (
    node.nodeType === 1 &&
    (node as Element).localName === 'slot' &&
    typeof (node as Partial<HTMLSlotElement>).assignedNodes === 'function'
  );
}

/** Resolves only real assignments through forwarding slots. Native `flatten: true` substitutes an
 * unassigned nested slot's fallback, but that fallback is component chrome rather than consumer
 * content. The active-path set also makes malformed/crafted assignment cycles fail closed. */
export function assignedConsumerNodes(slot: HTMLSlotElement, active = new Set<Node>()): Node[] {
  if (active.has(slot)) return [];
  active.add(slot);
  const resolved: Node[] = [];
  for (const node of slot.assignedNodes()) {
    if (isSlotElement(node)) resolved.push(...assignedConsumerNodes(node, active));
    else resolved.push(node);
  }
  active.delete(slot);
  return resolved;
}

/**
 * Whether `host`'s light DOM carries real consumer content for the slot `name` (omit for the
 * default slot). A forwarding `<slot slot=name>` counts only for what is really assigned to it,
 * never for its own fallback children, so a wrapper that forwards an empty slot reads as empty.
 * The one presence predicate behind `SlotPresenceController`; components whose slotchange
 * handler carries other side effects call it directly.
 */
export function hasSlotContent(host: Element, name = ''): boolean {
  return hasRealContent(slotConsumerNodes(host, name));
}

/** No content, content that carries text, or content made only of textless elements (icons, images). */
export type SlotContentKind = 0 | 1 | 2;

/** `hasRealContent` semantics, also telling text-bearing content apart from graphic-only content. */
export function slotContentKindOf(nodes: Iterable<Node>): SlotContentKind {
  let content: SlotContentKind = 0;
  for (const node of nodes) {
    const type = nodeTypeOf(node);
    if (type !== 1 && type !== 3) continue;
    if ((textContentOf(node) ?? '').trim().length > 0) return 1;
    if (type === 1) content = 2;
  }
  return content;
}

/** Whether `elements` are exactly one icon or image, so that they still show something without a text beside them. */
export function isSingleGraphic(elements: readonly Element[]): boolean {
  return elements.length === 1 && [tag('icon'), 'svg', 'img'].includes(elements[0]!.localName);
}

/** The consumer nodes assigned to `name` (omit for the default slot), resolved through
 *  forwarding slots. Light-DOM only, so it also answers before the host's first render. */
export function slotConsumerNodes(host: Element, name = ''): Node[] {
  if (typeof Node === 'undefined' || !('childNodes' in host)) return [];
  const resolved: Node[] = [];
  for (const node of Array.from(host.childNodes)) {
    const assignedName =
      nodeTypeOf(node) === 1 ? (attributeOf(node, 'slot') ?? '') : '';
    if (assignedName !== name) continue;
    if (isSlotElement(node)) resolved.push(...assignedConsumerNodes(node));
    else resolved.push(node);
  }
  return resolved;
}
