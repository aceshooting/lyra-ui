import { areaName, xlsxCellName, type Area } from './address.js';
import { shiftFormula, tokenizeFormula } from './formula-tokens.js';
import type { CellRecord, RowRecord, SharedFormula, SheetScan } from './sheet-scanner.js';
import { encodeCellText, refuse } from './xml-scan.js';

/** A value as the file stores it. A date is a number whose cell has a date format. */
export type StoredValue =
  | Readonly<{ kind: 'blank' }>
  | Readonly<{ kind: 'number'; number: number }>
  | Readonly<{ kind: 'text' | 'error' | 'formula'; text: string }>
  | Readonly<{ kind: 'boolean'; boolean: boolean }>;
/** One changed cell. `style` is the style it gets, which differs from the original only when a date needed a format. */
export interface CellWrite { readonly row: number; readonly column: number; readonly value: StoredValue; readonly style: number }
/** The changes to one worksheet part. */
export interface SheetChanges {
  /** In row order, and in column order within a row. */
  readonly writes: readonly CellWrite[];
  /** Cells whose stored result is no longer known, apart from written ones. */
  readonly stale: readonly CellRecord[];
}
/** Replaces `start`..`end` of a text; an insertion has both equal. */
export interface Splice { readonly start: number; readonly end: number; readonly text: string }

/** Applies splices that do not overlap. Insertions go before a replacement at the same place, in the order given. */
export function applySplices(text: string, splices: readonly Splice[]): string {
  const parts: string[] = [];
  let copied = 0;
  for (const splice of [...splices].sort((a, b) => a.start - b.start || a.end - b.end)) {
    // An overlap would mean the recorded positions are wrong, and saving would damage the file.
    if (splice.start < copied) refuse('save-failed');
    parts.push(text.slice(copied, splice.start), splice.text);
    copied = splice.end;
  }
  parts.push(text.slice(copied));
  return parts.join('');
}

/** A start tag with some attributes left out and others set; everything else keeps its spelling and order. */
export function rewriteTag(tag: string, drop: readonly string[], set: Readonly<Record<string, string>> = {}): string {
  const added = Object.entries(set).map(([name, value]) => ` ${name}="${value}"`).join('');
  const kept = tag.replace(/\s+([^\s=/>]+)\s*=\s*(?:\x22[^\x22]*\x22|\x27[^\x27]*\x27)/g, (own, name: string) => drop.includes(name) || name in set ? '' : own);
  return kept.replace(/\s*(\/?>)$/, `${added}$1`);
}

/** Rewrites only the changed cells of a worksheet part. */
export function patchSheet(text: string, sheet: SheetScan, { writes, stale }: SheetChanges): string {
  const splices: Splice[] = [], p = sheet.prefix;
  if (!sheet.data) refuse('save-failed');
  const rows = new Map(sheet.rows.map(row => [row.row, row]));
  const written = new Set<CellRecord>(), fresh = new Map<number, CellWrite[]>();
  for (const write of writes) {
    const cell = findCell(rows.get(write.row), write.column);
    if (cell) {
      written.add(cell);
      splices.push({ start: cell.start, end: cell.end, text: writeCell(p, rewriteTag(text.slice(cell.start, cell.open), ['t', 'cm', 'vm', 's']), write) });
    } else if (fresh.has(write.row)) fresh.get(write.row)!.push(write);
    else fresh.set(write.row, [write]);
  }
  const plain = ungroupedFormulas(written), outdated = new Set(stale);
  for (const cell of new Set([...stale, ...plain.keys()])) {
    if (!written.has(cell)) splices.push(...patchResult(text, p, cell, outdated.has(cell), plain.get(cell)));
  }
  addRows(text, sheet, fresh, rows, splices);
  if (fresh.size && sheet.dimension?.area) {
    const { start, end, area } = sheet.dimension, wider = [...fresh.values()].flat().reduce<Area>((sum, { row, column }) => ({
      startRow: Math.min(sum.startRow, row), startColumn: Math.min(sum.startColumn, column),
      endRow: Math.max(sum.endRow, row), endColumn: Math.max(sum.endColumn, column) }), area);
    if (areaName(wider) !== areaName(area)) splices.push({ start, end, text: rewriteTag(text.slice(start, end), [], { ref: areaName(wider) }) });
  }
  return applySplices(text, splices);
}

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

function writeCell(p: string, tag: string, { value, style }: CellWrite): string {
  const open = rewriteTag(tag.replace(/\s*\/?>$/, '>'), [], style ? { s: String(style) } : {});
  const typed = (type: string) => rewriteTag(open, [], { t: type }), end = `</${p}c>`;
  switch (value.kind) {
    case 'blank': return open.replace(/>$/, '/>');
    case 'number': return `${open}<${p}v>${value.number}</${p}v>${end}`;
    case 'boolean': return `${typed('b')}<${p}v>${Number(value.boolean)}</${p}v>${end}`;
    case 'error': return `${typed('e')}<${p}v>${value.text}</${p}v>${end}`;
    case 'formula': return `${open}<${p}f>${encodeCellText(value.text)}</${p}f>${end}`;
    case 'text': return `${typed('inlineStr')}<${p}is><${p}t xml:space="preserve">${encodeCellText(value.text)}</${p}t></${p}is>${end}`;
  }
}
/** Drops a stored result, writes the cell's own formula text, or both, and keeps the rest of the element. */
function patchResult(text: string, p: string, cell: CellRecord, dropValue: boolean, formula: string | undefined): Splice[] {
  const splices: Splice[] = [];
  if (dropValue && cell.valueStart >= 0) {
    const tag = text.slice(cell.start, cell.open), bare = rewriteTag(tag, ['t', 'vm']);
    if (bare !== tag) splices.push({ start: cell.start, end: cell.open, text: bare });
    splices.push({ start: cell.valueStart, end: cell.valueEnd, text: '' });
  }
  if (formula !== undefined) {
    splices.push({ start: cell.formula!.start, end: cell.formula!.end, text: `<${p}f${cell.formula!.always ? ' ca="1"' : ''}>${encodeCellText(formula)}</${p}f>` });
  }
  return splices;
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
export function isSeparable(group: SharedFormula): boolean { return group.separable ??= group.members.every(member => formulaText(member) !== null); }
/** When the source of a shared formula is overwritten, every other cell of its group needs its own text. */
function ungroupedFormulas(written: ReadonlySet<CellRecord>): Map<CellRecord, string> {
  const plain = new Map<CellRecord, string>(), groups = new Set<SharedFormula>();
  for (const cell of written) if (isSharedSource(cell)) groups.add(cell.formula!.shared!);
  for (const group of groups) for (const member of group.members) if (!written.has(member)) plain.set(member, formulaText(member) ?? refuse('save-failed'));
  return plain;
}

/** Adds cells that the part does not have yet, to their row or in a new row. */
function addRows(text: string, sheet: SheetScan, fresh: ReadonlyMap<number, readonly CellWrite[]>, rows: ReadonlyMap<number, RowRecord>, splices: Splice[]): void {
  const p = sheet.prefix, created: string[] = [];
  const cellXml = (write: CellWrite) => writeCell(p, `<${p}c r="${xlsxCellName(write)}">`, write);
  let next = 0;
  for (const [index, writes] of [...fresh].sort((a, b) => a[0] - b[0])) {
    const row = rows.get(index);
    if (!row) {
      const xml = `<${p}row r="${index + 1}">${writes.map(cellXml).join('')}</${p}row>`;
      while (next < sheet.rows.length && sheet.rows[next]!.row < index) next++;
      const place = sheet.rows[next]?.start ?? sheet.tail;
      if (place < 0) created.push(xml); else splices.push({ start: place, end: place, text: xml });
      continue;
    }
    // `spans` is an optional hint that would now be wrong.
    const tag = text.slice(row.start, row.open), open = rewriteTag(tag, ['spans']);
    if (row.close < 0) {
      splices.push({ start: row.start, end: row.open, text: `${open.replace(/\s*\/>$/, '>')}${writes.map(cellXml).join('')}</${p}row>` });
      continue;
    }
    if (open !== tag) splices.push({ start: row.start, end: row.open, text: open });
    for (const write of writes) {
      const place = row.cells[firstFrom(row.cells, write.column)]?.start ?? row.tail;
      splices.push({ start: place, end: place, text: cellXml(write) });
    }
  }
  if (created.length) splices.push({ start: sheet.data!.start, end: sheet.data!.end, text: `<${p}sheetData>${created.join('')}</${p}sheetData>` });
}
