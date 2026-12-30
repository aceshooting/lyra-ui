import type { LyraVirtualList, LyraVirtualListRange } from '../../layout/virtual-list/virtual-list.class.js';
import { messageRows, visibleRows } from './reading-row.js';

export function rangeInView(
  list: LyraVirtualList | null, scroller: HTMLElement | null, slotted: readonly HTMLElement[],
): LyraVirtualListRange | null {
  const el = list ? list.scrollContainer : scroller;
  const rows = list ? list.renderedRows : messageRows(slotted);
  const range = el ? visibleRows(rows, el.getBoundingClientRect()) : null;
  const indexOf = (at: number): number => list ? Number(rows[at]!.getAttribute('data-row-index')) : at;
  return range && { start: indexOf(range.start), end: indexOf(range.end) };
}

/** Tells observers which messages are in view. Nothing is looked up while there are none. */
export class VisibleRange {
  readonly #observers = new Set<() => void>();
  readonly #read: () => LyraVirtualListRange | null;
  #current: LyraVirtualListRange | null = null;

  constructor(read: () => LyraVirtualListRange | null) {
    this.#read = read;
  }

  observe(callback: (range: LyraVirtualListRange | null) => void): () => void {
    // A live Set skips stopped observers. New or nested subscriptions may already have
    // seen the current range by the time the loop reaches them.
    let seen: LyraVirtualListRange | null | undefined;
    const observer = (): void => {
      if (seen === this.#current) return;
      seen = this.#current;
      callback(seen && { ...seen });
    };
    this.#observers.add(observer);
    const stop = (): void => void this.#observers.delete(observer);
    try {
      this.update();
      observer();
      return stop;
    } catch (error) {
      stop();
      throw error;
    }
  }

  update(): void {
    if (this.#observers.size > 0) this.set(this.#read());
  }

  set(range: LyraVirtualListRange | null): void {
    const { start, end } = range ?? {};
    if (start === this.#current?.start && end === this.#current?.end) return;
    this.#current = range && { start: range.start, end: range.end };
    for (const observer of this.#observers) observer();
  }
}
