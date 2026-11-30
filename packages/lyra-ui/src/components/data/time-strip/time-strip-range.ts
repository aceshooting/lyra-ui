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
