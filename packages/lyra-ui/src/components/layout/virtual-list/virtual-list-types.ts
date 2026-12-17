// Public source, group and range types of `lr-virtual-list`.

/** `lr-visible-range-change` detail -- the current visible (non-overscanned) item index range. */
export interface LyraVirtualListRange {
  start: number;
  end: number;
}

/** A visible group label anchored to the first row in its group. */
export interface LyraVirtualListGroup {
  key: string | number;
  label?: string | undefined;
  startIndex: number;
}

/** The ARIA role pairing each rendered row participates in -- see `itemRole`'s own doc for what
 *  each value maps to. */
export type LyraVirtualListItemRole = 'listitem' | 'row';

/**
 * Where `renderItem`'s output is instantiated.
 *
 * - `'shadow'` (the default) stamps it inside this component's shadow root, where only inherited
 *   custom properties and an explicitly exported part reach it.
 * - `'light'` stamps it into the HOST'S OWN light DOM, assigned back into the windowed row wrapper
 *   through an internal named slot, so an ordinary document stylesheet styles a virtualized row.
 *   Windowing, measurement, spacer sizing, `scrollToIndex()`, the external-scroller mode and the
 *   ARIA contract all stay with this component either way.
 */
export type LyraVirtualListRowProjection = 'shadow' | 'light';

/** A fixed positive pixel height, or live per-row measurement. */
export type LyraVirtualListRowHeight = number | 'auto';

/** A random-access collection that does not have to materialize one JavaScript value per row. */
export interface LyraVirtualListIndexedSource<T = unknown> {
  /** Number of addressable rows. Fractional, negative, and non-finite values normalize safely. */
  readonly count: number;
  /** Returns the value at `index`. The component calls this only for rows it needs to render. */
  itemAt(index: number): T;
  /** Returns a stable identity without first allocating or reading the row value. */
  keyAt?(index: number): string | number;
  /**
   * Resolves a stable key back to its row index without a count-sized scan. Use this alongside
   * `keyAt` whenever `active-item-id` should target an indexed collection. Indexed sources deliberately
   * do not fall back to a count-sized scan when this is absent. Invalid and out-of-range results
   * are treated as a missing key.
   */
  indexOfKey?(key: string | number): number;
}

/** Either an ordinary readonly array or a count/index-backed random-access collection. */
export type LyraVirtualListSource<T = unknown> =
  | readonly T[]
  | LyraVirtualListIndexedSource<T>;

/** `lr-virtual-scroll` detail -- the scroll position and height after a coalesced tick. */
export interface LyraVirtualListScroll {
  scrollTop: number;
  viewportHeight: number;
}
