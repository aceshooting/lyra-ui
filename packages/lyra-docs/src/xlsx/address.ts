import type { XlsxCellAddress } from './types.js';

/** The grid of the file format, larger than what a session accepts. */
export const GRID_ROWS = 1_048_576;
export const GRID_COLUMNS = 16_384;

/** Zero-based and inclusive, within one sheet. */
export interface Area {
  readonly startRow: number;
  readonly startColumn: number;
  readonly endRow: number;
  readonly endColumn: number;
}

/** `A` for 0, `Z` for 25, `AA` for 26. Empty for anything that is not a column of the format. */
export function xlsxColumnName(column: number): string {
  if (!Number.isInteger(column) || column < 0 || column >= GRID_COLUMNS) return '';
  let name = '';
  for (let rest = column + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + (rest - 1) % 26) + name;
  return name;
}
/** The zero-based column of one to three letters, or -1. */
export function columnIndex(letters: string): number {
  if (!/^[A-Za-z]{1,3}$/.test(letters)) return -1;
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + letter.charCodeAt(0) - 64;
  return index <= GRID_COLUMNS ? index - 1 : -1;
}
/** `B3` for row 2, column 1. */
export function xlsxCellName(cell: Pick<XlsxCellAddress, 'row' | 'column'>): string {
  const column = xlsxColumnName(cell.column);
  return column && Number.isInteger(cell.row) && cell.row >= 0 && cell.row < GRID_ROWS ? column + String(cell.row + 1) : '';
}

const cellPattern = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/;
/** The row and column of a name such as `B3` or `$B$3`, or null. */
export function parseXlsxCellName(name: string): Readonly<{ row: number; column: number }> | null {
  const match = cellPattern.exec(name);
  if (!match) return null;
  const column = columnIndex(match[1]!), row = Number(match[2]) - 1;
  return column < 0 || row >= GRID_ROWS ? null : { row, column };
}
/** An area such as `A1`, `A1:B2`, `A:C` or `1:3`, or null. */
export function parseArea(text: string): Area | null {
  const [from, to = from, ...rest] = text.split(':') as [string, ...string[]];
  if (rest.length) return null;
  const first = parseXlsxCellName(from), last = parseXlsxCellName(to);
  if (first && last) return ordered(first.row, first.column, last.row, last.column);
  if (!text.includes(':')) return null;
  const startColumn = columnIndex(from.replace('$', '')), endColumn = columnIndex(to.replace('$', ''));
  if (startColumn >= 0 && endColumn >= 0) return ordered(0, startColumn, GRID_ROWS - 1, endColumn);
  const startRow = wholeRow(from), endRow = wholeRow(to);
  return startRow < 0 || endRow < 0 ? null : ordered(startRow, 0, endRow, GRID_COLUMNS - 1);
}
const wholeRow = (text: string): number => /^\$?[1-9]\d{0,6}$/.test(text) && Number(text.replace('$', '')) <= GRID_ROWS ? Number(text.replace('$', '')) - 1 : -1;
export function ordered(rowA: number, columnA: number, rowB: number, columnB: number): Area {
  return { startRow: Math.min(rowA, rowB), startColumn: Math.min(columnA, columnB), endRow: Math.max(rowA, rowB), endColumn: Math.max(columnA, columnB) };
}
export function areaName(area: Area): string {
  const from = xlsxCellName({ row: area.startRow, column: area.startColumn }), to = xlsxCellName({ row: area.endRow, column: area.endColumn });
  return from === to ? from : `${from}:${to}`;
}
