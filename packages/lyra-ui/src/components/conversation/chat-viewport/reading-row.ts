import { flattenedParentElement } from '../../../internal/composed-tree.js';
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
const childrenOf = (row: ParentNode): HTMLElement[] =>
  (Array.from(row.children) as HTMLElement[]).filter(child => !NON_RENDERED_TAGS.has(child.localName));
const styleOf = (row: Element): CSSStyleDeclaration | undefined => row.ownerDocument.defaultView?.getComputedStyle(row);

/** Replaces wrappers without a box of their own (a slot, `display: contents`) by what they hold. */
function withBoxes(rows: readonly HTMLElement[], depth: number): readonly HTMLElement[] {
  if (rows.length > MAX_WRAPPERS || depth > MAX_DEPTH) return rows;
  return rows.flatMap(row => {
    if (row.localName === 'slot') return withBoxes((row as HTMLSlotElement).assignedElements({ flatten: true }) as HTMLElement[], depth + 1);
    return row.childElementCount > 0 && row.getBoundingClientRect().height === 0 && styleOf(row)?.display === 'contents'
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
    let rect = rows[probe]!.getBoundingClientRect();
    while (rect.height === 0 && probe + 1 < high) rect = rows[++probe]!.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > edge) high = middle;
    else low = probe + 1;
  }
  while (rows[low]?.getBoundingClientRect().height === 0) low++;
  return low;
}

/** Where the rows inside `row` are: its open shadow root when it is given no content of its own. */
const contentOf = (row: HTMLElement): HTMLElement | ShadowRoot =>
  row.shadowRoot && row.childElementCount === 0 && !row.textContent?.trim() ? row.shadowRoot : row;

/** Whether the row only groups others: it neither scrolls by itself nor has text of its own. */
function isWrapper(row: HTMLElement, content: HTMLElement | ShadowRoot = row): boolean {
  if (content.childElementCount === 0 || /auto|scroll/.test(styleOf(row)?.overflowY ?? '')) return false;
  return content.childElementCount > MAX_TEXT_CHECK ||
    !Array.from(content.childNodes).some(node => node.nodeType === Node.TEXT_NODE && (node as Text).data.trim() !== '');
}

/** A row that never is what the reader reads: a button, also alone in a box, or one the scrolling
 *  does not move. */
function isAside(row: HTMLElement): boolean {
  if (row.localName === 'button' || row.localName === tag('button')) return true;
  const position = styleOf(row)?.position;
  if (position === 'sticky' || position === 'fixed' || position === 'absolute') return true;
  return row.childElementCount === 1 && isWrapper(row) && isAside(row.firstElementChild as HTMLElement);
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
    if (index > first && row.getBoundingClientRect().top >= middle) break;
    if (row.localName === message) return { element: row, above, isMessage: true };
    if (depth < MAX_DEPTH && row.querySelector(message)) {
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
      if (row.getBoundingClientRect().height > 0) {
        alone = false;
        break;
      }
    }
  }
  const inside = contentOf(element);
  if (depth < MAX_DEPTH && (alone || element.getBoundingClientRect().height > view.height) && isWrapper(element, inside)) {
    const inner = findReadingRow(childrenOf(inside), view, depth + 1);
    if (inner && inner.element.getBoundingClientRect().top < view.bottom) {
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
