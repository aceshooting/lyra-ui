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

/**
 * Rows intersecting the viewport plus `overscan` rows on each side, clamped to the list. The
 * scroll offset is clamped to the scrollable range first, so an overscrolled or stale offset
 * never yields an empty slice.
 */
export function rowWindow(options: RowWindowOptions): RowWindow {
  const count = Math.max(0, Math.floor(finite(options.count, 0)));
  const rowSize = finite(options.rowSize, 0);
  if (!count || rowSize <= 0) return { start: 0, endExclusive: 0 };
  const viewport = Math.max(0, finite(options.viewport, 0));
  const overscan = Math.max(0, Math.floor(finite(options.overscan ?? 5, 5)));
  const top = Math.min(Math.max(finite(options.scrollTop, 0), 0), Math.max(0, count * rowSize - viewport));
  const first = Math.min(Math.floor(top / rowSize), count - 1);
  const last = Math.max(Math.min(Math.ceil((top + viewport) / rowSize), count), first + 1);
  const start = Math.max(0, first - overscan);
  const endExclusive = Math.min(count, last + overscan);
  const pinned = options.pinned;
  return pinned !== undefined && Number.isInteger(pinned) && pinned >= 0 && pinned < count && (pinned < start || pinned >= endExclusive)
    ? { start, endExclusive, pinned }
    : { start, endExclusive };
}
