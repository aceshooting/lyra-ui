// Snapshots heatmap matrix input into one bounded, rectangular projection.
import { getOwnDataDescriptor, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteCount } from '../../../internal/numbers.js';

export interface HeatmapMatrixProjection {
  rowLabels: string[];
  colLabels: string[];
  values: number[][];
  truncated: boolean;
}

/** Invisible ragged outliers never reach scale/rank/count semantics, and later caller mutation cannot
 *  split paint from accessibility. A value that is not a number reads as `missing`. */
export function projectHeatmapMatrix(data: unknown, cellBudget: number, missing: number): HeatmapMatrixProjection {
  const own = (value: unknown, key: PropertyKey): unknown => {
    return value && typeof value === 'object' ? readOwnDataValue(value, key) : undefined;
  };
  const rows = own(data, 'rowLabels');
  const cols = own(data, 'colLabels');
  const source = own(data, 'values');
  const count = (value: unknown): number => { const length = own(value, 'length'); return finiteCount(typeof length === 'number' ? length : 0, 0); };
  const colCount = Math.min(count(cols), cellBudget);
  const rowLimit = colCount === 0 ? cellBudget : Math.floor(cellBudget / colCount);
  const rowCount = Math.min(count(rows), rowLimit);
  // A missing label (a hole, an accessor, or a nullish value) stays a hole so readers fall back
  // to the localized default row/column name; it is never stringified to 'null'/'undefined'.
  // Object labels read as blank text.
  const labels = (source: unknown, length: number): string[] => {
    const result = new Array<string>(length);
    if (!source || typeof source !== 'object') return result;
    for (let index = 0; index < length; index++) {
      const descriptor = getOwnDataDescriptor(source, String(index));
      if (typeof descriptor !== 'object') continue;
      const value = descriptor.value;
      if (value == null) continue;
      result[index] = typeof value !== 'object' && typeof value !== 'function' ? String(value) : '';
    }
    return result;
  };
  const rowLabels = labels(rows, rowCount);
  const colLabels = labels(cols, colCount);
  let truncated = rowCount !== count(rows) || colCount !== count(cols) || count(source) > rowCount;
  const values = Array.from({ length: rowCount }, (_, row) => {
    const input = own(source, String(row));
    if (count(input) > colCount) truncated = true;
    return Array.from({ length: colCount }, (_, col) => {
      const value = own(input, String(col));
      return typeof value === 'number' ? value : missing;
    });
  });
  return { rowLabels, colLabels, values, truncated };
}
