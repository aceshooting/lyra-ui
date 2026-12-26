import { hasSlotContent } from '../../../internal/slot-content.js';

export { chartDataTableVisible } from '../../../internal/chart-data-table.js';

export function hasSlottedChartDataTable(element: Element): boolean {
  return hasSlotContent(element, 'data-table');
}

/** @internal */
export function hasArraySeriesData(value: unknown): boolean {
  try {
    return typeof value === 'object' && value !== null && !Array.isArray(value) &&
      Array.isArray((value as { data?: unknown }).data);
  } catch {
    return false;
  }
}

/** The entries that carry a `data` array. `value` is a snapshotPublicCollection() result: a frozen plain
 *  array when it is an array. */
export function chartSeriesRows<T>(value: unknown): readonly T[] {
  return Object.freeze(Array.isArray(value) ? value.filter(hasArraySeriesData) as T[] : []);
}
