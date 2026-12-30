import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { boundingRectOf } from '../../../internal/safe-dom-read.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { messageRows, visibleRows } from './reading-row.js';
import { keyOfRow, rowOfKey, virtualCount, type ChatViewportScrollBlock } from './scroll-target.js';

/** How long a requested scroll waits for its message to get a height, in milliseconds. */
const MESSAGE_WAIT_MS = 2000;
/** How long the view rests before a scroll that a method started counts as finished, in milliseconds. */
const REST_MS = 500;

/** Reads how many layout pixels two edges of a row are below the top of the view; `undefined` once the
 *  transcript has it no more. */
type RowEdges = (el: HTMLElement) => readonly [start: number, end: number] | undefined;

/** The first row that starts inside the view, twice by its top. A row that fills the view alone is told
 *  by its top and its bottom, since it can grow above the reader. */
export function rowInView(list: LyraVirtualList | null, el: HTMLElement, slotted: readonly HTMLElement[]): RowEdges | undefined {
  if (list) {
    const top = el.scrollTop;
    let index: number | undefined = list.indexAtOffset(top);
    let alone = list.offsetForIndex(index) < top;
    if (alone && index + 1 < virtualCount(list) && list.offsetForIndex(index + 1) < top + el.clientHeight) {
      index++;
      alone = false;
    }
    const key = keyOfRow(list, index);
    return ({ scrollTop }) => {
      if (key !== undefined && (index === undefined || keyOfRow(list, index) !== key)) index = rowOfKey(list, key);
      if (index === undefined) return undefined;
      const start = list.offsetForIndex(index) - scrollTop;
      return [start, alone ? list.offsetForIndex(index + 1) - scrollTop : start];
    };
  }
  const rows = messageRows(slotted);
  const view = boundingRectOf(el);
  const range = visibleRows(rows, view);
  if (!range) return undefined;
  const first = rows[range.start]!;
  const next = boundingRectOf(first).top < view.top
    ? rows.slice(range.start + 1, range.end + 1).find(row => boundingRectOf(row).height > 0)
    : first;
  return (scroller) => {
    const { height, top, bottom } = boundingRectOf(next ?? first);
    if (height === 0) return undefined;
    const { scale } = layoutAxisExtent(scroller, 'height');
    const origin = boundingRectOf(scroller).top;
    return [(top - origin) / scale, ((next ? top : bottom) - origin) / scale];
  };
}

/** The place where a scroll method that released `follow` has put the view. Until the reader moves down
 *  from there, being near the end is no arrival. Content added above, whether the browser, the list or
 *  the page makes up for it, moves the scroll offset too, but not the row that was in view.
 *
 *  Two things look like the reader's own movement: content added above rows without an identity (an
 *  indexed source without `keyAt` and `indexOfKey`, or `items` that are no objects and have no
 *  `keyFunction`), and growth above the reader inside a row that fills the view alone when the page
 *  makes up for it only after a frame. The other way round, a jump to the new end before the
 *  growth of such a row is measured stays unnoticed until the next movement. */
export class ReleasedScroll {
  #top?: number | undefined;
  #row?: RowEdges | undefined;
  #edges?: ReturnType<RowEdges>;
  #waiting?: { readonly message: HTMLElement; readonly block: ChatViewportScrollBlock } | undefined;
  /** Pending while the method's own scroll may still move the view. */
  readonly #rest: OwnedTimeout;
  readonly #expiry: OwnedTimeout;

  constructor(host: Element, private readonly rowInView: (el: HTMLElement) => RowEdges | undefined) {
    this.#rest = new OwnedTimeout(host);
    this.#expiry = new OwnedTimeout(host);
  }

  hold(el: HTMLElement | null | undefined): void {
    this.#top = el?.scrollTop ?? 0;
    if (el) this.#noteRow(el);
  }

  #noteRow(el: HTMLElement): void {
    this.#row = this.rowInView(el);
    this.#edges = this.#row?.(el);
  }

  /** How far the noted row has gone up in the view. */
  #risen(el: HTMLElement, edges: ReturnType<RowEdges>): number {
    return edges && this.#edges ? this.#edges[1] - edges[1] : el.scrollTop - this.#top!;
  }

  scrollTo(el: HTMLElement, top: number, behavior: ScrollBehavior): void {
    el.scrollTo({ top, behavior });
    this.hold(el);
    const goal = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
    if (Math.abs(el.scrollTop - goal) >= 1) this.#awaitRest(el);
  }

  scrollToRow(list: LyraVirtualList, index: number, align: 'start' | 'end' | 'auto', behavior: ScrollBehavior): void {
    list.scrollToIndex(index, { align, behavior });
    const el = list.scrollContainer;
    if (!el) return;
    this.hold(el);
    // Even an instant jump of the list is corrected once it has measured the rows there.
    this.#awaitRest(el);
  }

  #awaitRest(el: HTMLElement): void {
    this.#rest.schedule(REST_MS, () => {
      // On a busy page the timer can come before the event of a movement.
      if (el.scrollTop === this.#top) return;
      this.hold(el);
      this.#awaitRest(el);
    });
  }

  /** Remembers a message that has no height yet. One that gets it much later, because it was hidden or
   *  removed, must not move the reader any more. */
  waitFor(message: HTMLElement, block: ChatViewportScrollBlock): void {
    this.#waiting = { message, block };
    this.ready();
  }

  /** The waiting message, once it has a height. */
  ready(): { readonly message: HTMLElement; readonly block: ChatViewportScrollBlock } | undefined {
    const waiting = this.#waiting;
    if (!waiting) return undefined;
    if (boundingRectOf(waiting.message).height > 0) return waiting;
    // Without a document, no timer runs yet.
    if (!this.#expiry.pending) this.#expiry.schedule(MESSAGE_WAIT_MS, () => this.stopWaiting());
    return undefined;
  }

  stopWaiting(): void {
    this.#waiting = undefined;
    this.#expiry.cancel();
  }

  /** The reader takes over: what a scroll method still wanted ends, and the reader moves from here. */
  end(el: HTMLElement | null | undefined): void {
    this.stopWaiting();
    this.#rest.cancel();
    if (el && this.#top !== undefined) this.#noteRow(el);
  }

  forget(): void {
    this.end(null);
    this.#top = this.#row = undefined;
  }

  resized(el: HTMLElement | null | undefined): void {
    if (!el || this.#top === undefined || Math.abs(el.scrollTop - this.#top) >= 1) return;
    const edges = this.#row?.(el);
    // Less content above moves the row up. More of it may still be made up for, unlike a row alone in
    // the view that has grown where it is: that is a message being written below the reader.
    const grown = edges && this.#edges && edges[1] - edges[0] - (this.#edges[1] - this.#edges[0]);
    if (this.#risen(el, edges) > 0 || (grown && grown > 0)) this.#noteRow(el);
  }

  /** Takes a scroll into account; `true` while the reader has not moved down from there. `corrected`:
   *  the viewport itself has kept the reading position. */
  holds(el: HTMLElement, corrected: boolean): boolean {
    if (this.#top === undefined) return false;
    const own = this.#rest.pending;
    if (own) this.#awaitRest(el);
    if (own || corrected || el.scrollTop < this.#top) this.hold(el);
    // One pixel, less what is lost to rounding in a scaled page.
    else if (el.scrollTop > this.#top) this.#top = this.#risen(el, this.#row?.(el)) > 0.9 ? undefined : el.scrollTop;
    return this.#top !== undefined;
  }
}
