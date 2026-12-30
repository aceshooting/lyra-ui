import { finiteCount } from '../../../internal/numbers.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import type {
  LyraVirtualList,
  LyraVirtualListIndexedSource,
} from '../../layout/virtual-list/virtual-list.class.js';
import { isInTranscript, messageRows } from './reading-row.js';

/** Where a message ends up in the view: `nearest` does not move one that is already in it. */
export type ChatViewportScrollBlock = 'start' | 'end' | 'nearest';

/** An element anywhere inside the transcript, a message id, or the index of a message. */
export type ChatViewportMessageTarget = Element | string | number;

export const virtualCount = (list: LyraVirtualList): number => {
  const source = list.source ?? list.items;
  return Array.isArray(source) ? source.length : finiteCount((source as LyraVirtualListIndexedSource | undefined)?.count ?? 0);
};

const isIndex = (value: number | undefined, count: number): value is number =>
  value !== undefined && Number.isInteger(value) && value >= 0 && value < count;

/** The slotted element that `target` stands for, if the transcript holds it. */
export function findMessage(rows: readonly HTMLElement[], target: ChatViewportMessageTarget): HTMLElement | undefined {
  if (typeof target === 'number') {
    const messages = messageRows(rows);
    return isIndex(target, messages.length) ? messages[target] : undefined;
  }
  const element = typeof target === 'string'
    ? (rows[0]?.getRootNode() as Partial<Document> | undefined)?.getElementById?.(target)
    : target;
  return element && isInTranscript(rows, element as HTMLElement) ? element as HTMLElement : undefined;
}

/** What `rowOfKey()` finds the row again by: its key, or without a `keyFunction` the object in `items`. */
export function keyOfRow(list: LyraVirtualList, index: number): unknown {
  const source = list.source ?? list.items;
  const { keyFunction } = list;
  if (!isIndex(index, virtualCount(list))) return undefined;
  if (Array.isArray(source)) {
    const item: unknown = source[index];
    // Equal texts or numbers are not the same row.
    return keyFunction ? String(keyFunction(item, index)) : item && typeof item === 'object' ? item : undefined;
  }
  const { keyAt, indexOfKey } = source as LyraVirtualListIndexedSource;
  return keyFunction || !keyAt || !indexOfKey ? undefined : keyAt.call(source, index);
}

/** The row with `key`, which a `keyFunction` for `items` has to give as text. */
export function rowOfKey(list: LyraVirtualList, key: unknown): number | undefined {
  const source = list.source ?? list.items;
  const { keyFunction } = list;
  const row = Array.isArray(source)
    ? keyFunction
      ? (source as readonly unknown[]).findIndex((item, index) => String(keyFunction(item, index)) === key)
      : typeof key === 'object' ? source.indexOf(key) : undefined
    // Like the list itself, no search through an indexed source, whatever its size.
    : keyFunction ? undefined : (source as LyraVirtualListIndexedSource).indexOfKey?.(key as string | number);
  return isIndex(row, virtualCount(list)) ? row : undefined;
}

/** The row of a virtual list that `target` stands for; an id is compared with the row keys. */
export function findVirtualRow(list: LyraVirtualList, target: ChatViewportMessageTarget): number | undefined {
  const count = virtualCount(list);
  const valid = (index: number | undefined): number | undefined => isIndex(index, count) ? index : undefined;
  if (typeof target === 'number') return valid(target);
  if (typeof target !== 'string') {
    const row = [...list.renderedRows, ...list.projectedRows].find(each => isInTranscript([each], target as HTMLElement));
    return row && valid(Number(row.getAttribute('data-row-index')));
  }
  // Array keys are compared as text. Only an indexed source can need a numeric lookup.
  const row = rowOfKey(list, target);
  if (row !== undefined || Array.isArray(list.source ?? list.items)) return row;
  const number = Number(target);
  return Number.isFinite(number) && String(number) === target ? rowOfKey(list, number) : undefined;
}

/** The scroll offset that puts `message` at the start or end edge of `scroller`. */
export function offsetOfMessage(
  scroller: HTMLElement, content: HTMLElement, message: DOMRect, block: ChatViewportScrollBlock,
): number {
  const top = scroller.scrollTop;
  const view = scroller.getBoundingClientRect();
  const { scale } = layoutAxisExtent(content, 'height');
  const start = (message.top - view.top) / scale - scroller.clientTop + top;
  const end = start + message.height / scale - scroller.clientHeight;
  if (block !== 'nearest') return block === 'end' ? end : start;
  // A message taller than the view is shown from its start.
  return top > start || end > start ? start : Math.max(top, end);
}
