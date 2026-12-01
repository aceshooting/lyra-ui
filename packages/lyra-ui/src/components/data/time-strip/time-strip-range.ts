/** Fractional position on a finite increasing axis. Halving first handles a span beyond
 * Number.MAX_VALUE while preserving the precision of small, finite spans. */
export function timeStripFraction(value: number, min: number, max: number): number {
  const span = max - min;
  return Number.isFinite(span) ? (value - min) / span : (value / 2 - min / 2) / (max / 2 - min / 2);
}

/** Intersects an interval with the axis and yields its logical inline geometry. */
export function clipTimeStripRange(start: number, end: number, min: number, max: number) {
  if (![start, end, min, max].every(Number.isFinite) || min >= max) return null;
  start = Math.max(start, min);
  end = Math.min(end, max);
  if (start >= end) return null;
  const offset = timeStripFraction(start, min, max);
  return { start, end, offset, width: timeStripFraction(end, min, max) - offset };
}

/** Packs chronological, clipped rows into the lowest available lanes in O(n log n) time. */
export function packTimeStripLanes(rows: readonly { range: { start: number; end: number } }[]) {
  // Leaves represent lanes in display order. Each internal node holds the earliest
  // end in its subtree, so a busy group can be skipped without visiting each lane.
  let firstLeaf = 1;
  while (firstLeaf < rows.length) firstLeaf *= 2;
  const earliest = new Float64Array(2 * firstLeaf).fill(-Infinity);
  let count = 1;
  const lanes = rows.map(({ range }) => {
    let node = 1;
    while (node < firstLeaf) {
      const left = 2 * node;
      node = earliest[left]! <= range.start ? left : left + 1;
    }
    const lane = node - firstLeaf;
    earliest[node] = range.end;
    while (node > 1) {
      node = Math.floor(node / 2);
      earliest[node] = Math.min(earliest[2 * node]!, earliest[2 * node + 1]!);
    }
    count = Math.max(count, lane + 1);
    return lane;
  });
  return { lanes, count };
}
