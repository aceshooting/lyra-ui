import { finiteCount } from '../../../internal/numbers.js';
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

/** The row of a virtual list that `target` stands for; an id is compared with the row keys. */
export function findVirtualRow(list: LyraVirtualList, target: ChatViewportMessageTarget): number | undefined {
  const count = virtualCount(list);
  const valid = (index: number | undefined): number | undefined => isIndex(index, count) ? index : undefined;
  if (typeof target === 'number') return valid(target);
  if (typeof target !== 'string') {
    const row = [...list.renderedRows, ...list.projectedRows].find(each => isInTranscript([each], target as HTMLElement));
    return row && valid(Number(row.getAttribute('data-row-index')));
  }
  const source = list.source ?? list.items;
  const { keyFunction } = list;
  // Like the list itself, no search through an indexed source, whatever its size.
  if (!Array.isArray(source)) return keyFunction ? undefined : valid((source as LyraVirtualListIndexedSource).indexOfKey?.(target));
  return keyFunction && valid((source as readonly unknown[]).findIndex((item, index) => String(keyFunction(item, index)) === target));
}

/** The scroll offset that puts `message` at the start or end edge of `scroller`. */
export function offsetOfMessage(scroller: HTMLElement, message: DOMRect, block: ChatViewportScrollBlock): number {
  const top = scroller.scrollTop;
  const start = message.top - scroller.getBoundingClientRect().top - scroller.clientTop + top;
  const end = start + message.height - scroller.clientHeight;
  if (block !== 'nearest') return block === 'end' ? end : start;
  // A message taller than the view is shown from its start.
  return top > start || end > start ? start : Math.max(top, end);
}
