import { ownDataRecord } from '../shared/own-data-record.js';
import { INDEX_COLUMNS } from './area-index.js';
import { editableNumber, editableText, interpretText, storedErrors, type InputContext } from './cell-input.js';
import { checkFormula, readableFormula } from './formula-policy.js';
import { XLSX_LIMITS, type SessionLimits } from './limits.js';
import { dateToSerial, isoDateToSerial, NumberDisplay, serialHasTime, serialToDate, type NumberFormat } from './number-display.js';
import { findCell, firstFrom, formulaText, isSeparable, isSharedSource, type StoredValue } from './sheet-cells.js';
import type { CellRecord } from './sheet-scanner.js';
import type { PendingChanges, PendingWrite } from './workbook-patch.js';
import type { CellStyle, SheetModel, WorkbookModel } from './workbook-reader.js';
import type { XlsxCell, XlsxCellAddress, XlsxCellEdit, XlsxCellValue, XlsxRange, XlsxRefusalCode, XlsxResult, XlsxSheet } from './types.js';

/** One cell of an undoable step. Null stands for the cell as the file has it. */
interface CellChange { readonly sheet: number; readonly key: number; readonly before: PendingWrite | null; readonly after: PendingWrite | null }
export type HistoryStep = readonly CellChange[];

const general: NumberFormat = { kind: 'general' }, shortDate: NumberFormat = { kind: 'short-date' };
const defaultStyle: CellStyle = { format: general, locked: true, hidden: false };
const blank: StoredValue = { kind: 'blank' };
const keyOf = (row: number, column: number): number => row * INDEX_COLUMNS + column;
const refused = <T>(code: XlsxRefusalCode): XlsxResult<T> => ({ ok: false, code });

/**
 * The opened workbook and the cells that differ from it. The model is never changed: an edit is kept beside it,
 * so undoing everything leaves nothing to save. Sheets are numbered here as in the model, hidden ones included,
 * and in every public value among the visible ones.
 */
export class WorkbookState {
  private readonly writes: Map<number, PendingWrite>[];
  private readonly visible: readonly number[];
  private readonly publicIndex: ReadonlyMap<number, number>;
  private readonly sheetNames: ReadonlySet<string>;
  private addedCells = 0;
  private formulas = 0;
  private sheetList: readonly XlsxSheet[] | null = null;
  /** The visible sheets as last described. Only their size can change. */
  private readonly described: XlsxSheet[];
  /** The size of each sheet of the model, with the edits. */
  private readonly extents: { rowCount: number; columnCount: number }[];
  /** Visible sheets that lost a cell at their edge, so that their size has to be found again. */
  private readonly shrunk = new Set<number>();
  private input: InputContext;

  constructor(readonly model: WorkbookModel, private readonly limits: SessionLimits, locale: string) {
    this.writes = model.sheets.map(() => new Map());
    this.visible = model.sheets.flatMap((sheet, index) => sheet.visible ? [index] : []);
    this.publicIndex = new Map(this.visible.map((sheet, index) => [sheet, index]));
    this.sheetNames = new Set(model.sheets.map(sheet => sheet.name.toLowerCase()));
    this.extents = model.sheets.map(({ rowCount, columnCount }) => ({ rowCount, columnCount }));
    this.described = this.visible.map((position, index) => {
      const sheet = model.sheets[position]!;
      return Object.freeze({ index, name: sheet.name, rowCount: sheet.rowCount, columnCount: sheet.columnCount, frozenRows: sheet.frozenRows, frozenColumns: sheet.frozenColumns,
        protected: sheet.protected, readOnlyReason: model.readOnlyReason ?? sheet.reason,
        columns: Object.freeze(sheet.columns.map(({ start, end, width, hidden }) => Object.freeze({ start, end, width, hidden }))),
        hiddenRows: Object.freeze(sheet.hiddenRows.map(span => Object.freeze(span))),
        merges: Object.freeze(sheet.merges.map(area => Object.freeze({ sheet: index, ...area }))) });
    });
    this.input = this.inputFor(locale);
  }
  get hiddenSheets(): number { return this.model.sheets.length - this.visible.length; }
  setLocale(locale: string): void { if (locale !== this.input.display.locale) this.input = this.inputFor(locale); }
  private inputFor(locale: string): InputContext {
    return { display: new NumberDisplay(locale, this.model.date1904), date1904: this.model.date1904, hasSheet: name => this.sheetNames.has(name.toLowerCase()) };
  }

  sheets(): readonly XlsxSheet[] {
    if (this.sheetList) return this.sheetList;
    for (const position of this.shrunk) {
      const { rowCount, columnCount } = this.model.sheets[position]!, extent = this.extents[position] = { rowCount, columnCount };
      for (const { row, column, value } of this.writes[position]!.values()) if (value.kind !== 'blank') grow(extent, row, column);
    }
    this.shrunk.clear();
    for (const [index, position] of this.visible.entries()) {
      const { rowCount, columnCount } = this.extents[position]!, sheet = this.described[index]!;
      if (sheet.rowCount !== rowCount || sheet.columnCount !== columnCount) this.described[index] = Object.freeze({ ...sheet, rowCount, columnCount });
    }
    return this.sheetList = Object.freeze([...this.described]);
  }
  /** Keeps the size of a sheet right after one of its cells changed. */
  private resize(position: number, row: number, column: number, before: PendingWrite | null | undefined, after: PendingWrite | null): void {
    if (!this.publicIndex.has(position)) return;
    const extent = this.extents[position]!, own = this.model.sheets[position]!;
    if (after && after.value.kind !== 'blank') {
      if (grow(extent, row, column)) this.sheetList = null;
    } else if (before && before.value.kind !== 'blank' &&
      ((row + 1 === extent.rowCount && row >= own.rowCount) || (column + 1 === extent.columnCount && column >= own.columnCount))) {
      this.shrunk.add(position);
      this.sheetList = null;
    }
  }

  /** The model's sheet number for a public position within the session's grid, or -1. */
  locate(value: unknown): Readonly<{ sheet: number; row: number; column: number }> | null {
    const cell = ownDataRecord(value);
    if (!cell) return null;
    const { sheet, row, column } = cell as unknown as XlsxCellAddress, inside = (part: unknown, end: number) => Number.isSafeInteger(part) && (part as number) >= 0 && (part as number) < end;
    return inside(sheet, this.visible.length) && inside(row, this.limits.rows) && inside(column, this.limits.columns) ? { sheet: this.visible[sheet]!, row, column } : null;
  }

  readCells(range: XlsxRange, readOnly: boolean): XlsxCell[] | null {
    const first = this.locate({ sheet: range.sheet, row: range.startRow, column: range.startColumn }), last = this.locate({ sheet: range.sheet, row: range.endRow, column: range.endColumn });
    if (!first || !last || last.row < first.row || last.column < first.column) return null;
    const sheet = this.model.sheets[first.sheet]!, writes = this.writes[first.sheet]!, found: XlsxCell[] = [];
    const readRow = (row: SheetModel['rows'][number]) => {
      for (let index = firstFrom(row.cells, first.column); index < row.cells.length && row.cells[index]!.column <= last.column; index++) {
        found.push(this.cell(first.sheet, row.row, row.cells[index]!.column, readOnly));
      }
    };
    if (last.row - first.row < sheet.rows.length) for (let index = first.row; index <= last.row; index++) { const row = sheet.rowIndex.get(index); if (row) readRow(row); }
    else for (const row of sheet.rows) if (row.row >= first.row && row.row <= last.row) readRow(row);
    const known = found.length, area = (last.row - first.row + 1) * (last.column - first.column + 1);
    for (const write of area < writes.size ? this.writesIn(writes, first, last) : writes.values()) {
      if (write.row >= first.row && write.row <= last.row && write.column >= first.column && write.column <= last.column &&
        !findCell(sheet.rowIndex.get(write.row), write.column)) found.push(this.cell(first.sheet, write.row, write.column, readOnly));
    }
    return found.length === known ? found : found.sort((a, b) => a.row - b.row || a.column - b.column);
  }

  /** The changes in a small range, without a look at all others. */
  private *writesIn(writes: ReadonlyMap<number, PendingWrite>, first: { row: number; column: number }, last: { row: number; column: number }): Generator<PendingWrite> {
    for (let row = first.row; row <= last.row; row++) for (let column = first.column; column <= last.column; column++) {
      const write = writes.get(keyOf(row, column));
      if (write) yield write;
    }
  }

  /** One cell as the session shows it. Takes a position from `locate()`. */
  cell(sheetIndex: number, row: number, column: number, readOnly = false): XlsxCell {
    const sheet = this.model.sheets[sheetIndex]!, record = findCell(sheet.rowIndex.get(row), column), write = this.writes[sheetIndex]!.get(keyOf(row, column));
    const style = this.style(this.styleIndex(sheet, row, column, record));
    const refusal = readOnly ? 'read-only' : this.refusal(sheetIndex, row, column);
    const address = { sheet: this.publicIndex.get(sheetIndex)!, row, column };
    const stored = write ? write.value : this.original(record);
    // A formula written here never has a result; one from the file keeps its result until a precedent changes.
    const stale = write ? stored.kind === 'formula' : !!record && this.model.dependencies.isStale(record);
    if (stored.kind === 'formula') {
      const formulaHidden = style.hidden && sheet.protected, text = formulaHidden || !stored.text ? '' : `=${readableFormula(stored.text)}`;
      // Some writers store an empty value for a formula they did not calculate, which is no result either.
      const found = stale ? blank : this.result(record!), result = found.kind === 'blank' ? null : found;
      const format = this.cellFormat(record, write, style, result ?? blank);
      return Object.freeze({ ...address, kind: 'formula', value: formulaHidden ? null : Object.freeze({ formula: text.slice(1) }),
        display: result ? this.display(result, format) : text,
        editText: text, stale: !result, formulaHidden, numeric: result?.kind === 'number', refusal });
    }
    // The other cells of an array lose their values together with the formula's.
    const shown = stale ? blank : stored, format = this.cellFormat(record, write, style, shown), value = this.publicValue(shown, format);
    return Object.freeze({ ...address, kind: shown.kind === 'number' && typeof value === 'object' ? 'date' : shown.kind, value,
      display: this.display(shown, format), editText: this.editText(shown, format), stale, formulaHidden: false, numeric: shown.kind === 'number', refusal });
  }
  private cellFormat(record: CellRecord | undefined, write: PendingWrite | undefined, style: CellStyle, stored: StoredValue): NumberFormat {
    if (write?.dated) return shortDate;
    const styleShowsDate = style.format.kind === 'short-date' || (style.format.kind === 'date' && style.format.hasDate);
    if (!write && record?.type === 'd' && stored.kind === 'number' && !styleShowsDate) {
      return { kind: 'short-date', time: serialHasTime(stored.number, this.model.date1904) };
    }
    return style.format;
  }
  private publicValue(value: StoredValue, format: NumberFormat): XlsxCellValue {
    switch (value.kind) {
      case 'blank': return null;
      case 'boolean': return value.boolean;
      case 'text': return value.text;
      case 'error': return Object.freeze({ error: value.text });
      case 'formula': return Object.freeze({ formula: value.text });
      case 'number': {
        const date = format.kind === 'short-date' || (format.kind === 'date' && format.hasDate) ? serialToDate(value.number, this.model.date1904) : null;
        return date === null ? value.number : Object.freeze({ date });
      }
    }
  }
  private display(value: StoredValue, format: NumberFormat): string {
    if (value.kind === 'number') return this.input.display.show(value.number, format);
    return value.kind === 'blank' ? '' : value.kind === 'boolean' ? String(value.boolean).toUpperCase() : value.text;
  }
  private editText(value: StoredValue, format: NumberFormat): string {
    return value.kind === 'number' ? editableNumber(value.number, format, this.input) :
      value.kind === 'text' ? editableText(value.text, format, this.input) : this.display(value, format);
  }

  /** The value or formula that the file has for a cell. */
  private original(record: CellRecord | undefined): StoredValue {
    if (!record) return blank;
    if (record.formula) return record.formula.dataTable ? { kind: 'formula', text: '' } : { kind: 'formula', text: formulaText(record) ?? '' };
    return this.result(record);
  }
  private result({ type, value }: CellRecord): StoredValue {
    if (value === null || (value === '' && type !== 'str' && type !== 'inlineStr')) return blank;
    if (type === 'n') return { kind: 'number', number: Number(value) || 0 };
    if (type === 'd') {
      const serial = isoDateToSerial(value, this.model.date1904);
      return serial === null ? { kind: 'text', text: value } : { kind: 'number', number: serial };
    }
    if (type === 's') return { kind: 'text', text: this.model.strings[Number(value)]! };
    if (type === 'b') return { kind: 'boolean', boolean: value === '1' || value === 'true' };
    if (type === 'e') return { kind: 'error', text: value };
    return { kind: 'text', text: value };
  }
  private style(index: number): CellStyle { return this.model.styles[index] ?? defaultStyle; }
  /** A new cell takes the style of its row, else of its column, as a spreadsheet program gives it. */
  private styleIndex(sheet: SheetModel, row: number, column: number, record: CellRecord | undefined): number {
    if (record) return record.style;
    const own = sheet.rowIndex.get(row)?.style ?? -1;
    let index = own;
    if (own < 0) {
      let low = 0, high = sheet.columns.length;
      while (low < high) { const middle = (low + high) >> 1; if (sheet.columns[middle]!.end < column) low = middle + 1; else high = middle; }
      const span = sheet.columns[low];
      index = span && span.start <= column ? span.style : -1;
    }
    return index >= 0 && index < this.model.styles.length ? index : 0;
  }
  /** Why the workbook refuses an edit of one cell, or null. */
  refusal(sheetIndex: number, row: number, column: number): XlsxRefusalCode | null {
    const sheet = this.model.sheets[sheetIndex]!, reason = this.model.readOnlyReason ?? sheet.reason;
    if (reason) return reason;
    const merge = sheet.merges[sheet.mergeIndex.first(row, column)];
    if (merge && (merge.startRow !== row || merge.startColumn !== column)) return 'merged-cell';
    const region = sheet.regions[sheet.regionIndex.first(row, column)];
    if (region) return region.code;
    const record = findCell(sheet.rowIndex.get(row), column);
    if (sheet.protected && this.style(this.styleIndex(sheet, row, column, record)).locked) return 'locked-cell';
    // Overwriting a hidden formula would destroy something the reader was never shown.
    if (sheet.protected && record?.formula && this.style(record.style).hidden) return 'locked-cell';
    // The other cells need this text, and one of them could not have it.
    if (record && isSharedSource(record) && !isSeparable(record.formula!.shared!)) return 'unsupported';
    return null;
  }

  interpret(sheetIndex: number, row: number, column: number, text: string): XlsxResult<XlsxCellValue> {
    const cell = this.cell(sheetIndex, row, column), write = this.writes[sheetIndex]!.get(keyOf(row, column));
    // Text nobody changed keeps its value, even one that could not be typed.
    if (text === cell.editText && !cell.formulaHidden) return { ok: true, value: cell.value };
    const sheet = this.model.sheets[sheetIndex]!, record = findCell(sheet.rowIndex.get(row), column);
    const style = this.style(this.styleIndex(sheet, row, column, record));
    const format = this.cellFormat(record, write, style, write ? write.value : this.original(record));
    return interpretText(text, format, this.input);
  }

  /** Checks every edit and returns the step that makes them, without changing anything. */
  prepare(edits: readonly XlsxCellEdit[]): Readonly<{ ok: true; step: HistoryStep }> | Readonly<{ ok: false; code: XlsxRefusalCode; index: number | null }> {
    const step: CellChange[] = [], seen = new Map<number, Set<number>>();
    let added = this.addedCells, formulas = this.formulas;
    for (const [index, edit] of edits.entries()) {
      const fail = (code: XlsxRefusalCode) => ({ ok: false, code, index }) as const;
      const record = ownDataRecord(edit), place = record && this.locate(record);
      if (!record || !place || !('value' in record)) return fail('invalid-option');
      const { sheet, row, column } = place, key = keyOf(row, column), used = seen.get(sheet) ?? new Set<number>();
      if (used.has(key)) return fail('invalid-option');
      seen.set(sheet, used.add(key));
      const refusal = this.refusal(sheet, row, column);
      if (refusal) return fail(refusal);
      const value = this.store(record['value']);
      if (!value.ok) return fail(value.code);
      const next = this.change(sheet, row, column, value.value.stored, value.value.date);
      if (!next.ok) return fail(next.code);
      if (!next.value) continue;
      const { before, after, fresh } = next.value;
      if (fresh) added += Number(!!after) - Number(!!before);
      formulas += Number(after?.value.kind === 'formula') - Number(before?.value.kind === 'formula');
      if (this.model.cells + added > this.limits.cells || this.model.formulas.length + formulas > XLSX_LIMITS.formulas) return fail('resource-limit');
      step.push({ sheet, key, before, after });
    }
    return { ok: true, step };
  }
  private change(sheetIndex: number, row: number, column: number, value: StoredValue, date: boolean): XlsxResult<{ before: PendingWrite | null; after: PendingWrite | null; fresh: boolean } | null> {
    const sheet = this.model.sheets[sheetIndex]!, record = findCell(sheet.rowIndex.get(row), column), before = this.writes[sheetIndex]!.get(keyOf(row, column)) ?? null;
    const style = this.styleIndex(sheet, row, column, record), { format } = this.style(style);
    const showsDate = format.kind === 'short-date' || (format.kind === 'date' && format.hasDate);
    const original = this.original(record), originalIsoDate = record?.type === 'd' && original.kind === 'number';
    const same = (stored: StoredValue, asDate: boolean) => sameValue(stored, value) || this.readsAs(stored, value, date && asDate);
    const sameOriginal = (!originalIsoDate || date) && same(original, showsDate || originalIsoDate);
    if (!before && originalIsoDate && sameOriginal) return { ok: true, value: null };
    if (date && !showsDate && !sameOriginal && (this.model.stylesPart === null || !this.model.styles.length)) return refused('unsupported');
    // A cell that got a date format keeps it, as it would in a spreadsheet program.
    const dated = (date && !showsDate) || !!before?.dated;
    if (before ? same(before.value, showsDate || before.dated) && dated === before.dated : sameOriginal && !dated) return { ok: true, value: null };
    const untouched = (originalIsoDate && sameOriginal) || (!dated && sameOriginal);
    return { ok: true, value: { before, after: untouched ? null : { row, column, value, style, dated }, fresh: !record } };
  }
  /**
   * Whether a value is what a reader gets for a stored one that says more: a date text stops at seconds, and a text
   * field has no carriage returns. Writing it back must not cost the difference, or the formatting of rich text.
   */
  private readsAs(stored: StoredValue, value: StoredValue, date: boolean): boolean {
    if (stored.kind === 'text' && value.kind === 'text') return stored.text.replace(/\r\n?/g, '\n') === value.text;
    if (!date || stored.kind !== 'number' || value.kind !== 'number') return false;
    const shown = serialToDate(stored.number, this.model.date1904);
    return shown !== null && shown === serialToDate(value.number, this.model.date1904);
  }
  private store(value: unknown): XlsxResult<{ stored: StoredValue; date: boolean }> {
    const stored = (own: StoredValue, date = false) => ({ ok: true, value: { stored: own, date } }) as const;
    if (value === null) return stored(blank);
    if (typeof value === 'boolean') return stored({ kind: 'boolean', boolean: value });
    if (typeof value === 'number') return Number.isFinite(value) ? stored({ kind: 'number', number: value || 0 }) : refused('invalid-option');
    if (typeof value === 'string') return value.length > XLSX_LIMITS.text ? refused('resource-limit') : stored({ kind: 'text', text: value.replace(/\r\n?/g, '\n') });
    const record = ownDataRecord(value), keys = record ? Object.keys(record) : [], own = record?.[keys[0]!];
    if (keys.length !== 1 || typeof own !== 'string') return refused('invalid-option');
    if (keys[0] === 'formula') {
      if (own.length > XLSX_LIMITS.formula) return refused('resource-limit');
      const checked = checkFormula(own, this.input.hasSheet);
      return checked.ok ? stored({ kind: 'formula', text: checked.formula }) : checked;
    }
    if (keys[0] === 'error') return storedErrors.has(own) ? stored({ kind: 'error', text: own }) : refused('invalid-option');
    const serial = keys[0] === 'date' ? dateToSerial(own, this.model.date1904) : null;
    return serial === null ? refused('invalid-option') : stored({ kind: 'number', number: serial }, true);
  }

  /** Makes or takes back a step, and lists every visible cell whose content may differ now. */
  apply(step: HistoryStep, direction: 'forward' | 'back'): readonly XlsxCellAddress[] {
    const { dependencies, formulas } = this.model, touched: { sheet: number; row: number; column: number }[] = [];
    let removed = false;
    for (const { sheet, key, before, after } of step) {
      const next = direction === 'forward' ? after : before, writes = this.writes[sheet]!, previous = writes.get(key);
      const row = Math.floor(key / INDEX_COLUMNS), column = key % INDEX_COLUMNS;
      if (next) writes.set(key, next); else { writes.delete(key); removed = true; }
      if (!findCell(this.model.sheets[sheet]!.rowIndex.get(row), column)) this.addedCells += Number(!!next) - Number(!!previous);
      this.formulas += Number(next?.value.kind === 'formula') - Number(previous?.value.kind === 'formula');
      this.resize(sheet, row, column, previous, next);
      touched.push({ sheet, row, column });
    }
    let affected: Iterable<number>;
    if (removed) {
      // A result that was lost may be current again, so follow the remaining changes from the start.
      const all = new Set(dependencies.staleFormulas());
      dependencies.reset();
      for (const id of dependencies.change(this.changedCells())) if (!all.delete(id)) all.add(id);
      affected = all;
    } else affected = dependencies.change(touched);
    const cells = new Map<string, XlsxCellAddress>();
    const add = (sheet: number, row: number, column: number): void => {
      const index = this.publicIndex.get(sheet);
      if (index !== undefined) cells.set(`${index}:${row}:${column}`, Object.freeze({ sheet: index, row, column }));
    };
    for (const { sheet, row, column } of touched) add(sheet, row, column);
    for (const id of affected) {
      const { sheet, cell } = formulas[id]!;
      add(sheet, cell.row, cell.column);
      for (const filled of dependencies.spill(id)) add(sheet, filled.row, filled.column);
    }
    return Object.freeze([...cells.values()]);
  }
  private *changedCells(): Generator<{ sheet: number; row: number; column: number }> {
    for (const [sheet, writes] of this.writes.entries()) for (const { row, column } of writes.values()) yield { sheet, row, column };
  }

  /** What has to be written, copied so that it stays as it is now. */
  pending(): PendingChanges {
    const stale: CellRecord[][] = this.model.sheets.map(() => []);
    for (const id of this.model.dependencies.staleFormulas()) {
      const { sheet, cell } = this.model.formulas[id]!;
      stale[sheet]!.push(cell);
      for (const filled of this.model.dependencies.spill(id)) stale[sheet]!.push(filled);
    }
    return { writes: this.writes.map(writes => [...writes.values()]), stale };
  }
}

/** Widens a size to a cell. False when the cell was inside. */
function grow(extent: { rowCount: number; columnCount: number }, row: number, column: number): boolean {
  if (row < extent.rowCount && column < extent.columnCount) return false;
  extent.rowCount = Math.max(extent.rowCount, row + 1); extent.columnCount = Math.max(extent.columnCount, column + 1);
  return true;
}

function sameValue(a: StoredValue, b: StoredValue): boolean {
  if (a.kind === 'number') return b.kind === 'number' && a.number === b.number;
  if (a.kind === 'boolean') return b.kind === 'boolean' && a.boolean === b.boolean;
  return a.kind === b.kind && (a.kind === 'blank' || a.text === (b as { readonly text: string }).text);
}
