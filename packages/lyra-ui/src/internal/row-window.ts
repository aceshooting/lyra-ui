/** The mounted slice of a fixed-height row list. */
export interface RowWindow {
  /** First mounted row index. */
  readonly start: number;
  /** One past the last mounted row index. */
  readonly endExclusive: number;
  /** A requested row outside the slice that stays mounted (the focused row), if any. */
  readonly pinned?: number;
}

export interface RowWindowOptions {
  readonly scrollTop: number;
  /** Visible block size of the scroll container, in the same unit as `rowSize`. */
  readonly viewport: number;
  readonly rowSize: number;
  readonly count: number;
  /** Rows mounted beyond each edge of the viewport. Defaults to 5. */
  readonly overscan?: number;
  /** Row kept mounted wherever it is. */
  readonly pinned?: number;
}

const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

/** Where the rows of a list lie, in the unit of the scroll offset. */
export interface RowOffsets {
  readonly count: number;
  readonly total: number;
  /** The row at an offset. */
  indexAt(offset: number): number;
  /** The last row that begins before an offset. */
  indexBefore(offset: number): number;
}

/**
 * Rows intersecting the viewport plus `overscan` rows on each side, clamped to the list. The
 * scroll offset is clamped to the scrollable range first, so an overscrolled or stale offset
 * never yields an empty slice.
 */
export function offsetWindow(rows: RowOffsets, scrollTop: number, viewport: number, overscan: number, pinned?: number): RowWindow {
  const { count } = rows;
  if (count <= 0) return { start: 0, endExclusive: 0 };
  const top = Math.min(Math.max(scrollTop, 0), Math.max(0, rows.total - viewport));
  const first = rows.indexAt(top);
  const start = Math.max(0, first - overscan);
  const endExclusive = Math.min(count, Math.max(first, rows.indexBefore(top + viewport)) + 1 + overscan);
  return pinned !== undefined && Number.isInteger(pinned) && pinned >= 0 && pinned < count && (pinned < start || pinned >= endExclusive)
    ? { start, endExclusive, pinned }
    : { start, endExclusive };
}

/** The window of a list whose rows all have the same height. */
export function rowWindow(options: RowWindowOptions): RowWindow {
  const count = Math.max(0, Math.floor(finite(options.count, 0)));
  const rowSize = finite(options.rowSize, 0);
  if (rowSize <= 0) return { start: 0, endExclusive: 0 };
  return offsetWindow({
    count,
    total: count * rowSize,
    indexAt: (offset) => Math.min(Math.floor(offset / rowSize), count - 1),
    indexBefore: (offset) => Math.min(Math.ceil(offset / rowSize), count) - 1,
  },
  finite(options.scrollTop, 0),
  Math.max(0, finite(options.viewport, 0)),
  Math.max(0, Math.floor(finite(options.overscan ?? 5, 5))),
  options.pinned);
}
