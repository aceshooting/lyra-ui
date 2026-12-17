// Writes heatmap data as CSV: one header row plus one row per real cell.
import { csvLines, csvRow, type LyraResolvedCsvTextOptions } from '../../../internal/csv.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteCount } from '../../../internal/numbers.js';
import { parseIsoDate as parseIsoDateParts } from '../../../internal/calendar-date.js';

/** Reads `data` directly rather than any bounded render cache. `isNoData` cells are skipped. */
export function heatmapCsv(
  data: unknown,
  isNoData: (value: number) => boolean,
  options: LyraResolvedCsvTextOptions,
): string {
  // Unbounded by the render cap, but read through the same guarded own-data descriptors as the
  // render path, so a malformed record (a null day, a non-array row) is skipped instead of throwing.
  const own = (value: unknown, key: PropertyKey): unknown => {
    return value && typeof value === 'object' ? readOwnDataValue(value, key) : undefined;
  };
  // The populated indices below `length`, ascending. Enumerating own keys keeps the work
  // proportional to the entries that exist, so a sparse array or a hostile `length` cannot turn
  // the export into a loop over billions of holes.
  const indices = (value: unknown): number[] => {
    if (!value || typeof value !== 'object') return [];
    const count = own(value, 'length');
    const length = finiteCount(typeof count === 'number' ? count : 0, 0);
    let keys: string[];
    try { keys = Object.keys(value); } catch { return []; }
    const result: number[] = [];
    for (const key of keys) {
      const index = Number(key);
      if (Number.isInteger(index) && index >= 0 && index < length && String(index) === key) result.push(index);
    }
    return result.sort((a, b) => a - b);
  };
  const text = (value: unknown): string =>
    value != null && typeof value !== 'object' && typeof value !== 'function' ? String(value) : '';
  if (own(data, 'kind') === 'calendar') {
    const header = csvRow(['date', 'value'], options);
    const days = own(data, 'days');
    const rows: string[] = [];
    // First numeric record per date owns it, as in the painted calendar; a later duplicate is
    // not exported a second time.
    const seen = new Set<string>();
    for (const index of indices(days)) {
      const day = own(days, String(index));
      const date = own(day, 'date');
      const value = own(day, 'value');
      if (typeof date !== 'string' || typeof value !== 'number' || seen.has(date)) continue;
      if (!parseIsoDateParts(date)) continue;
      seen.add(date);
      if (!isNoData(value)) rows.push(csvRow([date, value], options));
    }
    return csvLines([header, ...rows], options);
  }
  const header = csvRow(['row', 'column', 'value'], options);
  const rows: string[] = [];
  const rowLabels = own(data, 'rowLabels');
  const colLabels = own(data, 'colLabels');
  const values = own(data, 'values');
  for (const rowIndex of indices(values)) {
    const rowValues = own(values, String(rowIndex));
    const rowLabel = text(own(rowLabels, String(rowIndex)));
    for (const colIndex of indices(rowValues)) {
      const value = own(rowValues, String(colIndex));
      if (typeof value !== 'number' || isNoData(value)) continue;
      rows.push(csvRow([rowLabel, text(own(colLabels, String(colIndex))), value], options));
    }
  }
  return csvLines([header, ...rows], options);
}
