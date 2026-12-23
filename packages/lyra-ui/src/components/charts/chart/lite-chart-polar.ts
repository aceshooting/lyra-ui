import type { LyraLiteChartNumericData } from './lite-chart-host.js';

/** Cumulative shares in source order, including categories omitted by a bounded render sample.
 * Scale by the largest finite positive value first so the denominator cannot overflow. */
export function polarBoundaries(values: LyraLiteChartNumericData): number[] {
  let maximum = 0;
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > maximum) maximum = value;
  }
  const boundaries = [0];
  let total = 0;
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) total += value / maximum;
    boundaries.push(total);
  }
  return total ? boundaries.map(value => value / total) : boundaries;
}

/** One clockwise sector, starting at twelve o'clock. Two arcs also describe a full disk or ring. */
export function polarSector(start: number, end: number, cx: number, cy: number, outer: number, inner: number) {
  const angle = (turn: number) => (turn - 0.25) * 2 * Math.PI;
  const middle = (start + end) / 2;
  const point = (turn: number, radius: number) =>
    `${cx + radius * Math.cos(angle(turn))} ${cy + radius * Math.sin(angle(turn))}`;
  const rim = (from: number, to: number, radius: number, sweep: number) => {
    const arc = `A${radius} ${radius} 0 0 ${sweep}`;
    return `${point(from, radius)} ${arc} ${point(middle, radius)} ${arc} ${point(to, radius)}`;
  };
  const outside = rim(start, end, outer, 1);
  const inside = inner ? rim(end, start, inner, 0) : `${cx} ${cy}`;
  return { d: `M${outside} L${inside} Z`, x: cx + (inner + outer) / 2 * Math.cos(angle(middle)) };
}

/** When extrema sampling missed every positive category, reserve one sampled row for the
 * largest representable slice. The table and the plot keep the same ordered source indexes. */
export function polarSampleRows(rows: readonly number[], boundaries: readonly number[]): readonly number[] {
  if (!rows.length || !boundaries.at(-1) || rows.some(index => boundaries[index + 1]! > boundaries[index]!)) return rows;
  let largest = 0;
  let largestShare = 0;
  for (let index = 0; index + 1 < boundaries.length; index++) {
    const share = boundaries[index + 1]! - boundaries[index]!;
    if (share > largestShare) {
      largest = index;
      largestShare = share;
    }
  }
  return [...rows.slice(0, -1), largest].sort((a, b) => a - b);
}
