import { jsonEqual } from './json-admission.js';
import type { JsonValue, LyraGenComponent, LyraGenNode } from './types.js';

/** The element that shows one generated node, with what the renderer knows about its properties. */
export interface RenderedNode {
  node: LyraGenNode;
  definition: LyraGenComponent;
  element: HTMLElement;
  childMount?: HTMLElement;
  ready: boolean;
  /** Value each property had before the renderer first assigned it. */
  defaults: Map<string, unknown>;
  assigned: Set<string>;
  /** Last authored value of each `initialProperties` entry, so the control keeps its own later changes. */
  initialApplied?: Map<string, unknown>;
  /** Properties the reader changed through a binding the node leaves unbound, with the authored value each one replaced. */
  readerChanged?: Map<string, { readonly binding: string; readonly authored: unknown }>;
  preparedInputs?: { readonly locale: string; readonly values: Readonly<Record<string, JsonValue>> };
  prepared?: Readonly<Record<string, unknown>>;
  text?: Text;
  /** Whether the node's `visible` condition currently hides it. */
  hidden?: boolean;
}

// A field can also share the name of a reflected property such as ariaLabel.
function propertyOf({ element, definition }: RenderedNode, name: string): unknown {
  return definition.tag === 'form'
    ? memberOf(element, name as keyof HTMLElement)
    : (element as unknown as Record<string, unknown>)[name];
}

function setProperty({ element, definition }: RenderedNode, name: string, value: unknown): void {
  if (definition.tag === 'form') Reflect.set(HTMLFormElement.prototype, name, value, element);
  else (element as unknown as Record<string, unknown>)[name] = value;
}

/** The element's own name for a schema property. */
export const elementProperty = (definition: LyraGenComponent, name: string): string =>
  definition.elementProperties && Object.hasOwn(definition.elementProperties, name) ? definition.elementProperties[name]! : name;

/**
 * Remember that the reader changed a control through `binding`, which its node does not bind. View
 * state does not hold the new value, so later renders must leave it on the element. A role may write
 * the bound value under another name (a number field's text), which is then a host property.
 */
export function keepReaderChange(record: RenderedNode, binding: string): void {
  const { definition, prepared = {} } = record;
  for (const name of [binding, ...(definition.hostProperties ?? [])]) {
    if (!Object.hasOwn(prepared, name) || Object.is(propertyOf(record, elementProperty(definition, name)), prepared[name]) || definition.initialProperties?.includes(name)) continue;
    (record.readerChanged ??= new Map()).set(name, { binding, authored: prepared[name] });
  }
}

/**
 * Write the prepared values of a node to its element, and restore the default of every property it no
 * longer has. Two kinds of property stay as the reader left them until the authored value changes:
 * the role's `initialProperties` and whatever `keepReaderChange()` recorded. Each kind is applied
 * together again on such a change, so related values (a sort key and direction, both ends of a range)
 * never mix an authored half with the reader's.
 */
export function assignProperties(record: RenderedNode): void {
  const { node, definition, element, defaults, assigned } = record;
  const values = record.prepared ?? {};
  const initial = definition.initialProperties;
  // Capture the whole group before a setter or a reader can change an omitted member.
  if (initial) for (const name of initial) {
    if (!defaults.has(name)) defaults.set(name, propertyOf(record, elementProperty(definition, name)));
  }
  // A generated panel's span is a place on the board, not a property of its card.
  const card = node.type === 'panel' && definition.tag === 'lr-widget';
  if (card) {
    const span = values['span'];
    if (span === 2 || span === 'full') {
      const nextSpan = String(span);
      if (element.dataset['genPanelSpan'] !== nextSpan) element.dataset['genPanelSpan'] = nextSpan;
    } else if ('genPanelSpan' in element.dataset) {
      delete element.dataset['genPanelSpan'];
    }
  }
  const initialChanged = initial?.some(name => Object.hasOwn(values, name)
    ? !(record.initialApplied?.has(name) && jsonEqual(record.initialApplied.get(name), values[name]))
    : assigned.has(name));
  if (initialChanged && initial) for (const name of initial) {
    if (assigned.has(name) || Object.hasOwn(values, name)) continue;
    const member = elementProperty(definition, name);
    const value = defaults.get(name);
    if (!Object.is(propertyOf(record, member), value)) setProperty(record, member, value);
  }
  for (const name of assigned) if (!Object.hasOwn(values, name)) {
    setProperty(record, elementProperty(definition, name), defaults.get(name));
    assigned.delete(name);
    record.initialApplied?.delete(name);
  }
  const kept = record.readerChanged;
  if (kept?.size && [...kept].some(([name, { binding, authored }]) => Object.hasOwn(node.bindings ?? {}, binding) || !Object.hasOwn(values, name) || !jsonEqual(authored, values[name]))) kept.clear();
  for (const [name, value] of Object.entries(values)) {
    if (!Object.hasOwn(definition.properties, name) && !definition.hostProperties?.includes(name)) continue;
    if (card && name === 'span') continue;
    const member = elementProperty(definition, name);
    if (!defaults.has(name)) defaults.set(name, propertyOf(record, member));
    const once = initial?.includes(name);
    const held = once ? !initialChanged : kept?.has(name);
    if (once && !held) (record.initialApplied ??= new Map()).set(name, value);
    if (!held && !Object.is(propertyOf(record, member), value)) setProperty(record, member, value);
    assigned.add(name);
  }
}

/** Restore a node's authored text content when its DOM Text node has drifted. */
export function syncNodeText(record: RenderedNode): void {
  if (record.text && record.node.text !== undefined && record.text.data !== record.node.text) {
    record.text.data = record.node.text;
  }
}

/** A member of a node. For a form it comes from the prototype, where no control can hide it. */
export function memberOf<T extends Node, K extends keyof T>(node: T, name: K): T[K] {
  const form = Object.prototype.toString.call(node) === '[object HTMLFormElement]';
  return form ? Reflect.get(Object.getPrototypeOf(node) as T, name, node) as T[K] : node[name];
}

/**
 * Give `parent` exactly `children`, in order. Children that go are removed first, so those that stay
 * in their relative order are never taken out of the document: a frame does not reload, an open list
 * stays open and a selection survives.
 */
export function placeChildren(parent: Node, children: readonly Node[]): void {
  let cursor = memberOf(parent, 'firstChild');
  let index = 0;
  while (cursor && cursor === children[index]) { cursor = memberOf(cursor, 'nextSibling'); index++; }
  if (!cursor && index === children.length) return;
  if (cursor) {
    const staying = new Set(children);
    const current = memberOf(parent, 'childNodes');
    for (const child of [...current].slice(index)) if (!staying.has(child)) Node.prototype.removeChild.call(parent, child);
    cursor = current[index] ?? null;
  }
  for (const child of children.slice(index)) {
    if (cursor === child) cursor = memberOf(cursor, 'nextSibling');
    else Node.prototype.insertBefore.call(parent, child, cursor);
  }
}
