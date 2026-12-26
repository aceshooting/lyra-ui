import { areaName, xlsxCellName, type Area } from './address.js';
import { findCell, firstFrom, formulaText, isSharedSource, type StoredValue } from './sheet-cells.js';
import type { CellRecord, RowRecord, SharedFormula, SheetScan } from './sheet-scanner.js';
import { encodeCellText, refuse } from './xml-scan.js';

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
  const kept = tag.replace(/\s+([^\s=/>]+)\s*=\s*(?:\x22[^\x22]*\x22|\x27[^\x27]*\x27)/g, (own, name: string) => drop.includes(name) || Object.hasOwn(set, name) ? '' : own);
  return kept.replace(/\s*(\/?>)$/, `${added}$1`);
}

/**
 * The prefix a tag is written with, with its colon, or empty. A part may bind several prefixes to one namespace, so an end
 * tag, and every new element inside, repeats the one of the element it belongs to.
 */
const prefixOf = (tag: string): string => /^<([^\s/>:]+:)/.exec(tag)?.[1] ?? '';

/** A rewritten worksheet part. `excerpt` is the same part without the rows that no change touches, to check it at the cost of the change. */
export interface PatchedSheet { readonly text: string; readonly excerpt: string }

/** Rewrites only the changed cells of a worksheet part. */
export function patchSheet(text: string, sheet: SheetScan, { writes, stale }: SheetChanges): PatchedSheet {
  const splices: Splice[] = [];
  if (!sheet.data) refuse('save-failed');
  const rows = new Map(sheet.rows.map(row => [row.row, row]));
  const written = new Set<CellRecord>(), fresh = new Map<number, CellWrite[]>();
  for (const write of writes) {
    const cell = findCell(rows.get(write.row), write.column);
    if (cell) {
      written.add(cell);
      splices.push({ start: cell.start, end: cell.end, text: writeCell(rewriteTag(text.slice(cell.start, cell.open), ['t', 'cm', 'vm', 's']), write) });
    } else if (fresh.has(write.row)) fresh.get(write.row)!.push(write);
    else fresh.set(write.row, [write]);
  }
  const plain = ungroupedFormulas(written), outdated = new Set(stale);
  for (const cell of new Set([...stale, ...plain.keys()])) {
    if (!written.has(cell)) splices.push(...patchResult(text, cell, outdated.has(cell), plain.get(cell)));
  }
  addRows(text, sheet, fresh, rows, splices);
  if (fresh.size && sheet.dimension?.area) {
    const { start, end, area } = sheet.dimension, wider = [...fresh.values()].flat().reduce<Area>((sum, { row, column }) => ({
      startRow: Math.min(sum.startRow, row), startColumn: Math.min(sum.startColumn, column),
      endRow: Math.max(sum.endRow, row), endColumn: Math.max(sum.endColumn, column) }), area);
    if (areaName(wider) !== areaName(area)) splices.push({ start, end, text: rewriteTag(text.slice(start, end), [], { ref: areaName(wider) }) });
  }
  return { text: applySplices(text, splices), excerpt: applySplices(text, [...splices, ...untouchedRows(sheet, splices)]) };
}
/** Removes every row without a change, up to the start of the next one. The last row stays, because what follows it is not recorded. */
function untouchedRows({ rows, reason }: SheetScan, splices: readonly Splice[]): Splice[] {
  // The rows of such a sheet are not in the order of the text.
  if (reason) return [];
  const removed: { start: number; end: number; text: string }[] = [], ordered = [...splices].sort((a, b) => a.start - b.start || a.end - b.end);
  let next = 0;
  for (let index = 0; index + 1 < rows.length; index++) {
    const { start } = rows[index]!, end = rows[index + 1]!.start;
    // An insertion at the start of a row is a new row before it.
    while (next < ordered.length && (ordered[next]!.start < start || ordered[next]!.end === start)) next++;
    if (next < ordered.length && ordered[next]!.start < end) continue;
    const last = removed.at(-1);
    if (last?.end === start && ordered[next - 1]?.start !== start) last.end = end;
    else removed.push({ start, end, text: '' });
  }
  return removed;
}

function writeCell(tag: string, { value, style }: CellWrite): string {
  const p = prefixOf(tag);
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
function patchResult(text: string, cell: CellRecord, dropValue: boolean, formula: string | undefined): Splice[] {
  const splices: Splice[] = [], tag = text.slice(cell.start, cell.open), p = prefixOf(tag);
  if (dropValue && cell.valueStart >= 0) {
    const bare = rewriteTag(tag, ['t', 'vm']);
    if (bare !== tag) splices.push({ start: cell.start, end: cell.open, text: bare });
    splices.push({ start: cell.valueStart, end: cell.valueEnd, text: '' });
  }
  if (formula !== undefined) {
    splices.push({ start: cell.formula!.start, end: cell.formula!.end, text: `<${p}f${cell.formula!.always ? ' ca="1"' : ''}>${encodeCellText(formula)}</${p}f>` });
  }
  return splices;
}

/** When the source of a shared formula is overwritten, every other cell of its group needs its own text. */
function ungroupedFormulas(written: ReadonlySet<CellRecord>): Map<CellRecord, string> {
  const plain = new Map<CellRecord, string>(), groups = new Set<SharedFormula>();
  for (const cell of written) if (isSharedSource(cell)) groups.add(cell.formula!.shared!);
  for (const group of groups) for (const member of group.members) if (!written.has(member)) plain.set(member, formulaText(member) ?? refuse('save-failed'));
  return plain;
}

/** Adds cells that the part does not have yet, to their row or in a new row. */
function addRows(text: string, sheet: SheetScan, fresh: ReadonlyMap<number, readonly CellWrite[]>, rows: ReadonlyMap<number, RowRecord>, splices: Splice[]): void {
  const created: string[] = [], dataTag = text.slice(sheet.data!.start, sheet.data!.open), dataPrefix = prefixOf(dataTag);
  const cellsXml = (p: string, writes: readonly CellWrite[]) => writes.map(write => writeCell(`<${p}c r="${xlsxCellName(write)}">`, write)).join('');
  let next = 0;
  for (const [index, writes] of [...fresh].sort((a, b) => a[0] - b[0])) {
    const row = rows.get(index);
    if (!row) {
      const xml = `<${dataPrefix}row r="${index + 1}">${cellsXml(dataPrefix, writes)}</${dataPrefix}row>`;
      while (next < sheet.rows.length && sheet.rows[next]!.row < index) next++;
      const place = sheet.rows[next]?.start ?? sheet.tail;
      if (place < 0) created.push(xml); else splices.push({ start: place, end: place, text: xml });
      continue;
    }
    // `spans` is an optional hint that would now be wrong.
    const tag = text.slice(row.start, row.open), open = rewriteTag(tag, ['spans']), p = prefixOf(tag);
    if (row.close < 0) {
      splices.push({ start: row.start, end: row.open, text: `${open.replace(/\s*\/>$/, '>')}${cellsXml(p, writes)}</${p}row>` });
      continue;
    }
    if (open !== tag) splices.push({ start: row.start, end: row.open, text: open });
    for (const write of writes) {
      const place = row.cells[firstFrom(row.cells, write.column)]?.start ?? row.tail;
      splices.push({ start: place, end: place, text: cellsXml(p, [write]) });
    }
  }
  if (created.length) splices.push({ start: sheet.data!.start, end: sheet.data!.end, text: `${dataTag.replace(/\s*\/>$/, '>')}${created.join('')}</${dataPrefix}sheetData>` });
}
