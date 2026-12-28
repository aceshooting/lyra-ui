import type { Area } from './address.js';
import { AreaIndex } from './area-index.js';
import { isFixed, referenceArea, tokenizeFormula, type FormulaReference, type FormulaToken } from './formula-tokens.js';
import type { CellRecord } from './sheet-scanner.js';

/** One defined name. `sheet` is the worksheet it belongs to, or null for the whole workbook. */
export interface DefinedName { readonly name: string; readonly sheet: number | null; readonly text: string }
export interface FormulaSource { readonly sheet: number; readonly cell: CellRecord }
interface Read { readonly sheet: number; readonly reference: FormulaReference }

/** Functions whose precedents cannot be read from their text. */
const opaque = new Set(['OFFSET', 'INDIRECT', 'CELL', 'INFO']);
/** Functions that read as many cells from their third argument as from the first, whatever its size is. */
const resizing = new Set(['SUMIF', 'AVERAGEIF']);
const maxNameDepth = 8, maxNameReads = 256;
/** Work ceilings for one workbook. A formula beyond them counts as dependent on everything. */
const maxReads = 4_000_000, maxEntries = 3_000_000;

/** Reads what formulas refer to. Null always means that something was not understood. */
class ReferenceReader {
  private readonly names = new Map<string, DefinedName>();
  private readonly resolved = new Map<DefinedName, readonly Read[] | null>();
  private readonly sheets: ReadonlyMap<string, number>;

  constructor(sheetNames: readonly string[], names: readonly DefinedName[]) {
    this.sheets = new Map(sheetNames.map((name, index) => [name.toLowerCase(), index] as const));
    for (const name of names) this.names.set(nameKey(name.sheet, name.name), name);
  }
  read(text: string, home: number, depth = 0): readonly Read[] | null {
    const reads: Read[] = [], tokens = tokenizeFormula(text);
    for (const [index, token] of tokens.entries()) {
      const sheet = token.sheet === undefined ? home : this.sheets.get(token.sheet.toLowerCase());
      if (sheet === undefined) return null;
      if (token.kind === 'reference') reads.push({ sheet, reference: token.reference! });
      else if (token.kind === 'function') {
        if (token.sheet !== undefined || opaque.has(token.name!.toUpperCase()) || this.names.has(nameKey(null, token.name!)) || this.names.has(nameKey(home, token.name!))) return null;
        if (resizing.has(token.name!.toUpperCase()) && !this.sameSize(tokens, index, home, depth)) return null;
      } else if (token.kind === 'name') {
        const name = this.names.get(nameKey(sheet, token.name!)) ?? this.names.get(nameKey(null, token.name!));
        const inner = name && this.resolve(name, sheet, depth);
        if (!inner) return null;
        reads.push(...inner);
      // `:` left over after the references were read joins two computed ends.
      } else if (token.kind === 'bracket' || token.kind === 'unknown' || (token.kind === 'operator' && text[token.start] === ':')) return null;
      if (depth > 0 && reads.length > maxNameReads) return null;
    }
    return reads;
  }
  /** Whether the first and third argument of the function at `index` are ranges of one size, or there is no third. */
  private sameSize(tokens: readonly FormulaToken[], index: number, home: number, depth: number): boolean {
    const parts: FormulaToken[][] = [[]];
    let nesting = 0;
    for (let at = index + 1; at < tokens.length; at++) {
      const token = tokens[at]!;
      if (token.kind === 'close' || token.kind === 'close-array') { if (--nesting === 0) break; }
      if (token.kind === 'comma' && nesting === 1) parts.push([]);
      else if (token.kind !== 'space' && nesting) parts.at(-1)!.push(token);
      if (token.kind === 'open' || token.kind === 'open-array') nesting++;
    }
    const size = (part: readonly FormulaToken[]): string | null => {
      const [token] = part;
      if (part.length !== 1 || !token) return null;
      let { reference } = token;
      if (token.kind === 'name') {
        const sheet = token.sheet === undefined ? home : this.sheets.get(token.sheet.toLowerCase()) ?? null;
        const name = this.names.get(nameKey(sheet, token.name!)) ?? this.names.get(nameKey(null, token.name!));
        const reads = name && this.resolve(name, home, depth);
        reference = reads?.length === 1 ? reads[0]!.reference : undefined;
      }
      if (!reference) return null;
      const { from, to } = reference, last = to ?? from;
      // Moving the formula resizes a range with one fixed end.
      if (from.fixedRow !== last.fixedRow || from.fixedColumn !== last.fixedColumn) return null;
      return `${Math.abs(last.row - from.row)}:${Math.abs(last.column - from.column)}`;
    };
    if (parts.length < 3) return true;
    const first = size(parts[0]!);
    return first !== null && first === size(parts[2]!);
  }
  private resolve(name: DefinedName, home: number, depth: number): readonly Read[] | null {
    const known = this.resolved.get(name);
    if (known !== undefined) return known;
    if (depth >= maxNameDepth) return null;
    // A name that refers to itself finds this entry.
    this.resolved.set(name, null);
    const reads = this.read(name.text, name.sheet ?? home, depth + 1);
    // A relative reference in a name depends on where the name is used, and so does one without a sheet.
    const usable = reads && reads.every(read => isFixed(read.reference)) && !(name.sheet === null && usesHome(name.text)) ? reads : null;
    this.resolved.set(name, usable);
    return usable;
  }
}
const nameKey = (sheet: number | null, name: string): string => `${sheet ?? ''}:${name.toLowerCase()}`;
const usesHome = (text: string): boolean => tokenizeFormula(text).some(token => (token.kind === 'reference' || token.kind === 'name') && token.sheet === undefined);

/**
 * Knows which formulas may give another result after some cells change. Built once from the workbook as opened:
 * a formula the user writes has no result of its own yet, so it is always one of the changed cells and what it
 * reads never matters here.
 */
export class DependencyGraph {
  private readonly indexes: AreaIndex[];
  private readonly areas = new Map<string, number>();
  private readonly dependents: number[][] = [];
  private readonly unknown: number[] = [];
  private readonly reader: ReferenceReader;
  private readonly shared = new Map<object, readonly Read[] | null>();
  private readonly spilled = new Map<number, CellRecord[]>();
  private readonly spillOwner = new Map<CellRecord, number>();
  private stamps = new Int32Array(0);
  private run = 0;
  private reads = 0;
  private totalEntries = 0;

  /** `sheetNames` has worksheets only, so a formula that names another kind of sheet is not understood. */
  constructor(sheetNames: readonly string[], names: readonly DefinedName[], readonly formulas: readonly FormulaSource[], private readonly entryLimit = maxEntries) {
    this.reader = new ReferenceReader(sheetNames, names);
    this.indexes = sheetNames.map(() => new AreaIndex());
  }
  /** Records one formula. Call it once for each, in order. */
  addFormula(id: number): void {
    const { sheet, cell } = this.formulas[id]!, formula = cell.formula!, group = formula.text ? null : formula.shared;
    let reads: readonly Read[] | null | undefined;
    if (formula.dataTable) reads = null;
    else if (group) {
      reads = this.shared.get(group);
      if (reads === undefined) this.shared.set(group, reads = group.text === null ? null : this.reader.read(group.text, sheet));
    } else reads = this.reader.read(formula.text, sheet);
    if (!reads || (this.reads += reads.length) > maxReads || this.totalEntries >= this.entryLimit) { this.unknown.push(id); return; }
    const rows = group ? cell.row - group.row : 0, columns = group ? cell.column - group.column : 0;
    const areas = reads.map(read => ({ sheet: read.sheet, area: referenceArea(read.reference, rows, columns) }));
    if (areas.some(read => read.area === null)) { this.unknown.push(id); return; }
    for (const { sheet: target, area } of areas) {
      if (!this.dependOn(id, target, area!)) { this.unknown.push(id); return; }
    }
  }
  private dependOn(id: number, sheet: number, area: Area): boolean {
    const key = `${sheet}:${area.startRow}:${area.startColumn}:${area.endRow}:${area.endColumn}`;
    const known = this.areas.get(key);
    if (known !== undefined) { this.dependents[known]!.push(id); return true; }
    if (this.totalEntries >= this.entryLimit) return false;
    this.areas.set(key, this.dependents.length);
    const index = this.indexes[sheet]!, before = index.entries;
    index.add(area, this.dependents.length, true);
    this.totalEntries += index.entries - before;
    this.dependents.push([id]);
    return true;
  }
  /** Records a cell that an array formula or data table fills, so its value goes together with the formula's. */
  addSpill(id: number, cell: CellRecord): void {
    const cells = this.spilled.get(id);
    if (cells) cells.push(cell); else this.spilled.set(id, [cell]);
    this.spillOwner.set(cell, id);
  }
  /** The filled cells of one formula, without its own cell. */
  spill(id: number): readonly CellRecord[] { return this.spilled.get(id) ?? []; }

  /** Starts over with nothing changed: every stored result is current. */
  reset(): void { this.run++; if (this.stamps.length !== this.formulas.length) this.stamps = new Int32Array(this.formulas.length); }
  /** Whether a cell shows a result that is no longer known, as a formula or as part of an array. */
  isStale(cell: CellRecord): boolean {
    const id = cell.formula ? cell.formula.id : this.spillOwner.get(cell);
    return id !== undefined && this.stamps[id] === this.run;
  }
  staleFormulas(): number[] {
    const stale: number[] = [];
    for (let id = 0; id < this.stamps.length; id++) if (this.stamps[id] === this.run) stale.push(id);
    return stale;
  }
  /**
   * Follows changes from the given cells, adding to what earlier calls since `reset()` found. Returns the formulas
   * that became stale. Each stored area is read once per reset, so any number of calls stays linear.
   */
  change(cells: Iterable<Readonly<{ sheet: number; row: number; column: number }>>): number[] {
    const stale: number[] = [], sheets: number[] = [], rows: number[] = [], columns: number[] = [];
    const follow = (sheet: number, row: number, column: number) => { sheets.push(sheet); rows.push(row); columns.push(column); };
    const mark = (id: number): void => {
      if (this.stamps[id] === this.run) return;
      this.stamps[id] = this.run;
      stale.push(id);
      const { sheet, cell } = this.formulas[id]!;
      follow(sheet, cell.row, cell.column);
      for (const filled of this.spill(id)) follow(sheet, filled.row, filled.column);
    };
    for (const cell of cells) follow(cell.sheet, cell.row, cell.column);
    if (sheets.length) for (const id of this.unknown) mark(id);
    const visit = (area: number) => { for (const id of this.dependents[area]!) mark(id); };
    for (let next = 0; next < sheets.length; next++) this.indexes[sheets[next]!]!.visit(rows[next]!, columns[next]!, this.run, visit);
    return stale;
  }
}
