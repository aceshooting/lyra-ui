/** A half-open interval `[start, end)` on any numeric axis (minutes, days, instants). */
export interface SchedulerInterval {
  readonly start: number;
  readonly end: number;
}

/** Horizontal placement of one interval inside its overlap cluster. */
export interface SchedulerColumnPlacement {
  /** Zero-based column the interval starts in. */
  readonly column: number;
  /** Number of adjacent columns it may widen into (at least one). */
  readonly span: number;
  /** Columns of its overlap cluster: the width denominator. */
  readonly columns: number;
}

const overlaps = (a: SchedulerInterval, b: SchedulerInterval): boolean => a.start < b.end && b.start < a.end;

/** A zero-length or reversed interval still occupies a point on the axis. */
function extent(item: SchedulerInterval): SchedulerInterval {
  return item.end > item.start ? item : { start: item.start, end: item.start + Math.max(1e-9, Math.abs(item.start) * 1e-9) };
}

/** Indices ordered by start, then longer first, then input order. */
function chronological(items: readonly SchedulerInterval[]): number[] {
  return items.map((_, index) => index).sort((a, b) => {
    const left = items[a]!;
    const right = items[b]!;
    return left.start - right.start || right.end - left.end || a - b;
  });
}

/**
 * Side-by-side placement for overlapping intervals (the time-grid layout). Intervals that overlap
 * transitively form a cluster; each takes the first cluster column whose previous occupant has
 * ended, then widens into following columns no overlapping interval occupies. Returned in input
 * order.
 */
export function layoutOverlaps(input: readonly SchedulerInterval[]): SchedulerColumnPlacement[] {
  const items = input.map(extent);
  const placements: { column: number; span: number; columns: number }[] = items.map(() => ({ column: 0, span: 1, columns: 1 }));
  const order = chronological(items);
  let cluster: number[] = [];
  let columnEnds: number[] = [];
  let clusterEnd = -Infinity;
  const close = () => {
    const columns = columnEnds.length;
    for (const index of cluster) {
      const placement = placements[index]!;
      placement.columns = columns;
      let span = 1;
      for (let next = placement.column + 1; next < columns; next += 1) {
        const blocked = cluster.some(other => other !== index && placements[other]!.column === next && overlaps(items[other]!, items[index]!));
        if (blocked) break;
        span += 1;
      }
      placement.span = span;
    }
    cluster = [];
    columnEnds = [];
  };
  for (const index of order) {
    const item = items[index]!;
    if (cluster.length && item.start >= clusterEnd) close();
    let column = columnEnds.findIndex(end => end <= item.start);
    if (column < 0) {
      column = columnEnds.length;
      columnEnds.push(item.end);
    } else {
      columnEnds[column] = item.end;
    }
    placements[index]!.column = column;
    cluster.push(index);
    clusterEnd = cluster.length === 1 ? item.end : Math.max(clusterEnd, item.end);
  }
  if (cluster.length) close();
  return placements;
}

/**
 * Packs intervals into the fewest stacked lanes (the all-day row): each takes the first lane whose
 * previous occupant has ended. Returned in input order.
 */
export function packLanes(input: readonly SchedulerInterval[]): number[] {
  const items = input.map(extent);
  const lanes: number[] = items.map(() => 0);
  const laneEnds: number[] = [];
  for (const index of chronological(items)) {
    const item = items[index]!;
    let lane = laneEnds.findIndex(end => end <= item.start);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(item.end);
    } else {
      laneEnds[lane] = item.end;
    }
    lanes[index] = lane;
  }
  return lanes;
}
