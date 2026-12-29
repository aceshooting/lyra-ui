import { flattenedParentElement } from '../../../internal/composed-tree.js';
import {
  boundingRectOf, childNodesOf, childrenOf as elementChildrenOf, localNameOf, nodeTypeOf, ownerDocumentOf,
  querySelectorOf, shadowRootOf, textContentOf,
} from '../../../internal/safe-dom-read.js';
import { tag } from '../../../internal/prefix.js';

/** The part of the transcript that stands for the reader's position. */
export interface ReadingRow {
  readonly element: HTMLElement;
  /** Rows shown above it that are no messages, such as a date line or a "Show earlier" button. */
  readonly above: readonly HTMLElement[];
  readonly isMessage: boolean;
}

const MAX_DEPTH = 8;
/** Lists longer than this are rows, not wrappers, and are not inspected one by one. */
const MAX_WRAPPERS = 8;
/** A box with more element children than this is a wrapper whatever text it also holds. */
const MAX_TEXT_CHECK = 32;

const NON_RENDERED_TAGS = new Set(['style', 'link', 'script', 'template']);
/** Element children of a row, which can be a form whose fields hide its members, or of a shadow root. */
const elementsIn = (row: HTMLElement | ShadowRoot): HTMLCollection =>
  nodeTypeOf(row) === 1 ? elementChildrenOf(row) : row.children;
const childrenOf = (row: HTMLElement | ShadowRoot): HTMLElement[] =>
  (Array.from(elementsIn(row)) as HTMLElement[]).filter(child => !NON_RENDERED_TAGS.has(localNameOf(child)));
const styleOf = (row: Element): CSSStyleDeclaration | undefined => ownerDocumentOf(row)?.defaultView?.getComputedStyle(row);

/** Replaces wrappers without a box of their own (a slot, `display: contents`) by what they hold. */
function withBoxes(rows: readonly HTMLElement[], depth: number): readonly HTMLElement[] {
  if (rows.length > MAX_WRAPPERS || depth > MAX_DEPTH) return rows;
  return rows.flatMap(row => {
    if (localNameOf(row) === 'slot') return withBoxes((row as HTMLSlotElement).assignedElements({ flatten: true }) as HTMLElement[], depth + 1);
    return elementsIn(row).length > 0 && boundingRectOf(row).height === 0 && styleOf(row)?.display === 'contents'
      ? withBoxes(childrenOf(row), depth + 1)
      : row;
  });
}

/** Index of the first rendered row from `from` on whose bottom edge is below `edge`, by binary search. */
function firstRowBelow(rows: readonly HTMLElement[], edge: number, from: number): number {
  let low = from;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    // A hidden or empty row has no usable position; judge by the next one that has.
    let probe = middle;
    let rect = boundingRectOf(rows[probe]!);
    while (rect.height === 0 && probe + 1 < high) rect = boundingRectOf(rows[++probe]!);
    if (rect.height > 0 && rect.bottom > edge) high = middle;
    else low = probe + 1;
  }
  while (low < rows.length && boundingRectOf(rows[low]!).height === 0) low++;
  return low;
}

/** The rows that hold the messages: `rows`, or what is inside the one element that wraps them all,
 *  beside which there may be a "Show earlier" button. */
export function messageRows(rows: readonly HTMLElement[]): readonly HTMLElement[] {
  const message = tag('chat-message');
  let current = rows;
  for (let depth = 0; depth < MAX_DEPTH && current.length <= MAX_WRAPPERS; depth++) {
    const [only, ...others] = current.filter(row => !isAside(row));
    if (!only || others.length > 0 || localNameOf(only) === message) break;
    const inside = contentOf(only);
    if (!isWrapper(only, inside)) break;
    current = childrenOf(inside);
  }
  return current;
}

/** The rows that `view` shows at least partly, as first and last index. */
export function visibleRows(rows: readonly HTMLElement[], view: DOMRect): { start: number; end: number } | null {
  const start = firstRowBelow(rows, view.top + 1, 0);
  if (start >= rows.length || boundingRectOf(rows[start]!).top >= view.bottom) return null;
  let end = Math.min(firstRowBelow(rows, view.bottom - 1, start), rows.length - 1);
  // The view can end in the space between two rows, or before rows without a height.
  while (end > start && (boundingRectOf(rows[end]!).height === 0 || boundingRectOf(rows[end]!).top >= view.bottom)) end--;
  return { start, end };
}

/** Where the rows inside `row` are: its open shadow root when it is given no content of its own. */
const contentOf = (row: HTMLElement): HTMLElement | ShadowRoot =>
  shadowRootOf(row) && elementsIn(row).length === 0 && !textContentOf(row)?.trim() ? shadowRootOf(row)! : row;

/** Whether the row only groups others: it neither scrolls by itself nor has text of its own. */
function isWrapper(row: HTMLElement, content: HTMLElement | ShadowRoot = row): boolean {
  if (elementsIn(content).length === 0 || /auto|scroll/.test(styleOf(row)?.overflowY ?? '')) return false;
  return elementsIn(content).length > MAX_TEXT_CHECK ||
    !Array.from(childNodesOf(content)).some(node => node.nodeType === Node.TEXT_NODE && (node as Text).data.trim() !== '');
}

/** A row that never is what the reader reads: a button, also alone in a box, or one the scrolling
 *  does not move. */
function isAside(row: HTMLElement): boolean {
  if (localNameOf(row) === 'button' || localNameOf(row) === tag('button')) return true;
  const position = styleOf(row)?.position;
  if (position === 'sticky' || position === 'fixed' || position === 'absolute') return true;
  return elementsIn(row).length === 1 && isWrapper(row) && isAside(elementsIn(row)[0] as HTMLElement);
}

/**
 * Finds the row at the top of `view` whose place has to be kept. A message wins over other rows while
 * it starts in the upper half of the view; a row filling more than that is being read itself. Wrappers
 * are searched, since their own top edge stays where it is when messages are added inside them.
 * Reads geometry only, by binary search, so a long transcript costs a few reads in one layout.
 */
export function findReadingRow(rows: readonly HTMLElement[], view: DOMRect, depth = 0): ReadingRow | undefined {
  const message = tag('chat-message');
  const list = withBoxes(rows, depth);
  const edge = view.top + 1;
  const middle = view.top + view.height / 2;
  const above: HTMLElement[] = [];
  let content: ReadingRow | undefined;
  const first = firstRowBelow(list, edge, 0);
  for (let index = first; index < list.length; index = firstRowBelow(list, edge, index + 1)) {
    const row = list[index]!;
    if (index > first && boundingRectOf(row).top >= middle) break;
    if (localNameOf(row) === message) return { element: row, above, isMessage: true };
    if (depth < MAX_DEPTH && querySelectorOf(row, message)) {
      const inner = findReadingRow(childrenOf(row), view, depth + 1);
      if (inner?.isMessage) return { ...inner, above: [...above, ...inner.above] };
    }
    if (!content && !isAside(row)) content = { element: row, above: [...above], isMessage: false };
    above.push(row);
  }
  if (!content) return list[first] && { element: list[first], above: [], isMessage: false };
  const { element } = content;
  let alone = list.length === content.above.length + 1;
  if (!alone && list.length <= MAX_WRAPPERS) {
    // Ignore hidden or zero-height siblings (such as an empty slot wrapper or hidden banner) so a
    // single rendered transcript wrapper still descends cleanly.
    alone = true;
    for (const row of list) {
      if (row === element || content.above.includes(row)) continue;
      if (boundingRectOf(row).height > 0) {
        alone = false;
        break;
      }
    }
  }
  const inside = contentOf(element);
  if (depth < MAX_DEPTH && (alone || boundingRectOf(element).height > view.height) && isWrapper(element, inside)) {
    const inner = findReadingRow(childrenOf(inside), view, depth + 1);
    if (inner && boundingRectOf(inner.element).top < view.bottom) {
      return { ...inner, above: [...content.above, ...inner.above] };
    }
  }
  return content;
}

/** Whether `element` still has a place in the transcript made of `rows`. */
export function isInTranscript(rows: readonly HTMLElement[], element: HTMLElement): boolean {
  if (rows.includes(element)) return true;
  const known: ReadonlySet<Element> = new Set(rows);
  for (let node: Element | null = element; node; node = flattenedParentElement(node)) if (known.has(node)) return true;
  return false;
}
