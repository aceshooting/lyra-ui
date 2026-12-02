/** Which axes in a cartesian chart have grid lines or labels. */
export type LyraChartGrid = 'x' | 'y' | 'both' | 'none';

export function normalizeChartGrid(value: unknown, fallback: LyraChartGrid = 'both'): LyraChartGrid {
  return value === 'x' || value === 'y' || value === 'none' || value === 'both' ? value : fallback;
}
