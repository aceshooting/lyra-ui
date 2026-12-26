import { shiftFormula, tokenizeFormula } from './formula-tokens.js';
import type { CellRecord, RowRecord, SharedFormula } from './sheet-scanner.js';

/** A value as the file stores it. A date is a number whose cell has a date format. */
export type StoredValue =
  | Readonly<{ kind: 'blank' }>
  | Readonly<{ kind: 'number'; number: number }>
  | Readonly<{ kind: 'text' | 'error' | 'formula'; text: string }>
  | Readonly<{ kind: 'boolean'; boolean: boolean }>;

/** The cell at a column of a row, by binary search. */
export function findCell(row: RowRecord | undefined, column: number): CellRecord | undefined {
  if (!row) return undefined;
  const index = firstFrom(row.cells, column);
  return row.cells[index]?.column === column ? row.cells[index] : undefined;
}

/** The position of the first cell at or after a column. */
export function firstFrom(cells: readonly CellRecord[], column: number): number {
  let low = 0, high = cells.length;
  while (low < high) { const middle = (low + high) >> 1; if (cells[middle]!.column < column) low = middle + 1; else high = middle; }
  return low;
}

/** True for the cell that holds the text the rest of its group follows. */
export function isSharedSource(cell: CellRecord): boolean {
  const group = cell.formula?.shared;
  return !!group && group.text !== null && group.row === cell.row && group.column === cell.column;
}

/** The formula of a cell, worked out for one that follows a shared formula. Null when it cannot be. */
export function formulaText(cell: CellRecord): string | null {
  const { text, shared } = cell.formula!;
  if (text || !shared) return text;
  if (shared.text === null) return null;
  shared.tokens ??= tokenizeFormula(shared.text);
  return shiftFormula(shared.text, cell.row - shared.row, cell.column - shared.column, shared.tokens);
}

/** Whether every cell that shares this formula could be given its own text. */
export function isSeparable(group: SharedFormula): boolean {
  return group.separable ??= group.members.every(member => formulaText(member) !== null);
}
