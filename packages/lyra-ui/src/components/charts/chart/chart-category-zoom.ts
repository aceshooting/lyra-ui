import { sampleChartTableIndexes } from './chart-table-sampling.js';

export interface LyraChartCategoryRange {
  readonly startIndex: number;
  readonly endIndex: number;
}

/** Keep adjacent context on both sides so the peer can also zoom back out. */
export function sampleCategoryWindow(
  range: LyraChartCategoryRange, rowCount: number, rowBudget: number, seriesIndexes: readonly number[],
  valueAt: (row: number, series: number) => number | null | undefined,
) {
  const end = Math.min(rowCount - 1, range.endIndex);
  const start = Math.min(end, range.startIndex);
  const length = end - start + 1;
  const left = start > 0;
  const right = end < rowCount - 1;
  // At tiny record budgets the reset control remains available even without room for context.
  const reserve = rowBudget - Math.min(2, length) >= Number(left) + Number(right);
  const capacity = rowBudget - (reserve ? Number(left) + Number(right) : 0);
  const sample = sampleChartTableIndexes(length, seriesIndexes.length, {
    maxRecords: capacity * seriesIndexes.length, width: capacity,
    valueAt: (row, series) => valueAt(start + row, seriesIndexes[series]!),
  }).rowIndexes.map(index => start + index);
  const rows = [...sample];
  if (reserve && left) rows.unshift(Math.max(0, start - length));
  if (reserve && right) rows.push(Math.min(rowCount - 1, end + length));
  return { rows, sample, min: reserve && left ? 1 : 0, max: rows.length - 1 - (reserve && right ? 1 : 0) };
}
