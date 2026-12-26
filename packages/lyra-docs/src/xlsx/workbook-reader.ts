import type { SaxesTagNS } from 'saxes';
import { parseArea, type Area } from './address.js';
import { AreaIndex } from './area-index.js';
import { DependencyGraph, type DefinedName, type FormulaSource } from './dependencies.js';
import { XLSX_LIMITS, type SessionLimits } from './limits.js';
import { builtInFormats, classifyFormat, type NumberFormat } from './number-display.js';
import type { Relationship, XlsxPackage } from './package-reader.js';
import { scanSheet, SHEET_NS, STRICT_SHEET_NS, type CellRecord, type RowRecord, type SheetScan, type WorkbookTotals } from './sheet-scanner.js';
import { attribute, checkpoint, count, decodeCellText, flag, refuse, relationshipId, scanXml, type Cancellation } from './xml-scan.js';
import type { XlsxCellRefusalCode, XlsxReadOnlyReason } from './types.js';

export interface CellStyle { readonly format: NumberFormat; readonly locked: boolean; readonly hidden: boolean }
/** Cells that refuse edits together. `owner` is the formula cell of an array formula or data table. */
interface Region { readonly code: XlsxCellRefusalCode; readonly area: Area; readonly owner?: CellRecord }
export interface SheetModel extends SheetScan {
  readonly name: string;
  readonly part: string;
  readonly visible: boolean;
  readonly rowIndex: ReadonlyMap<number, RowRecord>;
  readonly regions: readonly Region[];
  readonly regionIndex: AreaIndex;
  /** Finds a position in `merges`. */
  readonly mergeIndex: AreaIndex;
  readonly rowCount: number;
  readonly columnCount: number;
}
export interface WorkbookModel {
  readonly source: XlsxPackage;
  /** The limits the workbook was read with. */
  readonly limits: SessionLimits;
  readonly sheets: readonly SheetModel[];
  readonly styles: readonly CellStyle[];
  /** Null when the package has no style part, so no style can be added. */
  readonly stylesPart: string | null;
  readonly strings: readonly string[];
  readonly date1904: boolean;
  readonly dependencies: DependencyGraph;
  readonly formulas: readonly FormulaSource[];
  readonly cells: number;
  readonly readOnlyReason: XlsxReadOnlyReason | null;
}

/** Index entries for all regions of a workbook, a bound on the memory that overlapping areas can take. */
const maxRegionEntries = 2_000_000;
const maxFormatCode = 1_024;
const macroSheets = new Set(['xlMacrosheet', 'xlIntlMacrosheet']);
interface SheetEntry { readonly name: string; readonly part: string; readonly visible: boolean }
interface WorkbookIndex { readonly sheets: SheetEntry[]; readonly names: DefinedName[]; date1904: boolean; namespace: string }

/** Reads everything the session needs from an admitted package. Nothing in it is changed or followed outside. */
export async function readWorkbook(source: XlsxPackage, limits: SessionLimits, cancellation?: Cancellation): Promise<WorkbookModel> {
  const relationships = await source.relationships(source.workbook, cancellation);
  const index = await readIndex(source, relationships, cancellation);
  const partOf = (kind: string): string | null => relationships.find(candidate => candidate.kind === kind)?.target ?? null;
  const stylesPart = partOf('styles'), stringsPart = partOf('sharedStrings');
  const styles = stylesPart === null ? [] : await readStyles(source, stylesPart, index.namespace, cancellation);
  const strings = stringsPart === null ? [] : await readStrings(source, stringsPart, index.namespace, cancellation);
  const totals: WorkbookTotals = { cells: 0, formulas: 0, regions: 0, regionEntries: 0 };
  const sheets: SheetModel[] = [], formulas: FormulaSource[] = [];
  for (const entry of index.sheets) {
    const scan = await scanSheet((await source.readXml(entry.part, cancellation)).text, index.namespace, limits, totals, source.budget, cancellation);
    const sheet = await assemble(source, entry, scan, index.namespace, totals, cancellation);
    for (const row of sheet.rows) for (const cell of row.cells) {
      if (cell.style >= Math.max(styles.length, 1)) refuse();
      if (cell.type === 'n' && cell.value !== null && !Number.isFinite(Number(cell.value))) refuse();
      if (cell.type === 's' && cell.value !== null && !(Number(cell.value) in strings)) refuse();
      if (cell.formula) { cell.formula.id = formulas.length; formulas.push({ sheet: sheets.length, cell }); }
    }
    sheets.push(sheet);
  }
  const dependencies = new DependencyGraph(sheets.map(sheet => sheet.name), index.names, formulas);
  for (let id = 0; id < formulas.length; id++) {
    dependencies.addFormula(id);
    if (id % 256 === 0) await checkpoint(cancellation);
  }
  sheets.forEach(sheet => recordSpills(sheet, dependencies));
  dependencies.reset();
  // A formula inside alternate content was not read, so an edit anywhere could leave its result wrong.
  const unread = sheets.some(sheet => sheet.alternates);
  return { source, limits, sheets, styles, stylesPart, strings, date1904: index.date1904, dependencies, formulas, cells: totals.cells,
    readOnlyReason: source.readOnlyReason ?? (unread ? 'unsupported-markup' : null) };
}

async function readIndex(source: XlsxPackage, relationships: readonly Relationship[], cancellation?: Cancellation): Promise<WorkbookIndex> {
  const targets = new Map(relationships.map(relationship => [relationship.id, relationship]));
  const index: WorkbookIndex = { sheets: [], names: [], date1904: false, namespace: SHEET_NS };
  /** Position in the workbook's list of all sheets, to worksheet number. */
  const positions = new Map<number, number>(), seen = new Set<string>(), parts = new Set<string>();
  const waiting: { name: string; local: number | undefined; text: string }[] = [];
  let section = '', listed = 0, text: string[] | null = null, textLength = 0, tag: SaxesTagNS | null = null;
  await scanXml((await source.readXml(source.workbook, cancellation)).text, source.budget, {
    open(opened, depth) {
      if (depth === 1) {
        if (opened.local !== 'workbook') refuse();
        if (opened.uri === STRICT_SHEET_NS) { index.namespace = STRICT_SHEET_NS; source.readOnlyReason ??= 'strict-format'; }
        else if (opened.uri !== SHEET_NS) refuse();
        return;
      }
      if (opened.uri !== index.namespace) { if (depth === 2) section = ''; return; }
      if (depth === 2) {
        section = opened.local;
        if (section === 'workbookPr') index.date1904 = flag(opened, 'date1904');
      } else if (depth === 3 && section === 'sheets' && opened.local === 'sheet') {
        if (++listed > XLSX_LIMITS.sheets) refuse('resource-limit');
        const target = targets.get(relationshipId(opened) ?? ''), name = attribute(opened, 'name');
        if (!target || !name || seen.has(name.toLowerCase())) refuse();
        seen.add(name.toLowerCase());
        if (macroSheets.has(target.kind)) source.hasMacros = true;
        if (target.kind !== 'worksheet') return;
        const part = target.target ?? refuse();
        // Two sheets in one part could not be saved apart: the edits of one would overwrite those of the other.
        if (parts.has(part)) refuse();
        parts.add(part);
        positions.set(listed - 1, index.sheets.length);
        index.sheets.push({ name: decodeCellText(name), part, visible: !/^(?:hidden|veryHidden)$/.test(attribute(opened, 'state') ?? '') });
      } else if (depth === 3 && section === 'definedNames' && opened.local === 'definedName') { tag = opened; text = []; textLength = 0; }
    },
    text(chunk) {
      if (!text) return;
      text.push(chunk);
      if ((textLength += chunk.length) > XLSX_LIMITS.formula * 7) refuse('resource-limit');
    },
    close(_, depth) {
      if (depth !== 3 || !tag) return;
      const decoded = decodeCellText(text!.join(''));
      if (decoded.length > XLSX_LIMITS.formula) refuse('resource-limit');
      waiting.push({ name: attribute(tag, 'name') ?? refuse(), local: count(tag, 'localSheetId'), text: decoded });
      tag = null; text = null;
    },
  }, cancellation);
  if (!index.sheets.length) refuse('unsupported-format');
  for (const { name, local, text: value } of waiting) {
    const sheet = local === undefined ? null : positions.get(local);
    if (sheet !== undefined) index.names.push({ name, sheet, text: value });
  }
  return index;
}

async function readStyles(source: XlsxPackage, part: string, namespace: string, cancellation?: Cancellation): Promise<CellStyle[]> {
  const codes = new Map<number, string>(), formats = new Map<string, NumberFormat>();
  const raw: { format: number; locked: boolean; hidden: boolean }[] = [];
  let section = '';
  await scanXml((await source.readXml(part, cancellation)).text, source.budget, { open(tag, depth) {
    if (tag.uri !== namespace) return;
    if (depth === 2) section = tag.local;
    else if (depth === 3 && section === 'numFmts' && tag.local === 'numFmt') {
      const id = count(tag, 'numFmtId') ?? refuse(), rawCode = attribute(tag, 'formatCode') ?? '';
      if (rawCode.length > maxFormatCode * 7) refuse('resource-limit');
      const decoded = decodeCellText(rawCode);
      if (decoded.length > maxFormatCode) refuse('resource-limit');
      codes.set(id, decoded);
    }
    else if (depth === 3 && section === 'cellXfs' && tag.local === 'xf') raw.push({ format: count(tag, 'numFmtId') ?? 0, locked: true, hidden: false });
    else if (depth === 4 && section === 'cellXfs' && tag.local === 'protection' && raw.length) {
      const style = raw[raw.length - 1]!;
      style.locked = flag(tag, 'locked', true); style.hidden = flag(tag, 'hidden');
    }
  } }, cancellation);
  return raw.map(style => {
    const code = codes.get(style.format) ?? builtInFormats.get(style.format) ?? null;
    // A number format id without a definition is shown as a plain value.
    const short = (style.format === 14 || style.format === 22) && code === null, key = short ? `short-date ${style.format}` : code ?? 'unknown';
    let format = formats.get(key);
    if (!format) formats.set(key, format = short ? { kind: 'short-date', time: style.format === 22 } : code === null ? { kind: 'plain' } : classifyFormat(code));
    return { format, locked: style.locked, hidden: style.hidden };
  });
}

async function readStrings(source: XlsxPackage, part: string, namespace: string, cancellation?: Cancellation): Promise<string[]> {
  const strings: string[] = [];
  let pieces: string[] = [], piecesLength = 0, reading = false, phonetic = 0;
  await scanXml((await source.readXml(part, cancellation)).text, source.budget, {
    open(tag, depth) {
      if (tag.uri !== namespace) return;
      if (depth === 2 && tag.local === 'si') { pieces = []; piecesLength = 0; }
      else if (tag.local === 'rPh') phonetic++;
      else if (tag.local === 't' && !phonetic) reading = true;
    },
    text(chunk) {
      if (!reading) return;
      pieces.push(chunk);
      if ((piecesLength += chunk.length) > XLSX_LIMITS.text * 7) refuse('resource-limit');
    },
    close(tag, depth) {
      if (tag.uri !== namespace) return;
      if (tag.local === 't') reading = false;
      else if (tag.local === 'rPh') phonetic--;
      else if (depth === 2 && tag.local === 'si') {
        const value = decodeCellText(pieces.join(''));
        if (strings.length >= XLSX_LIMITS.sharedStrings || value.length > XLSX_LIMITS.text) refuse('resource-limit');
        strings.push(value);
      }
    },
  }, cancellation);
  return strings;
}

async function assemble(source: XlsxPackage, entry: SheetEntry, scan: SheetScan, namespace: string, totals: WorkbookTotals, cancellation?: Cancellation): Promise<SheetModel> {
  const regions: Region[] = [];
  for (const row of scan.rows) for (const cell of row.cells) if (cell.formula?.area) regions.push({ code: 'array-formula', area: cell.formula.area, owner: cell });
  const add = (code: XlsxCellRefusalCode, area: Area): void => {
    if (++totals.regions > XLSX_LIMITS.regions) refuse('resource-limit');
    regions.push({ code, area });
  };
  const relationships = await source.relationships(entry.part, cancellation);
  for (const { kind, target } of relationships) {
    if (kind !== 'table' && kind !== 'pivotTable') continue;
    await scanXml((await source.readXml(target ?? refuse(), cancellation)).text, source.budget, { open(tag, depth) {
      if (tag.uri !== namespace) return;
      if (kind === 'table' && depth === 1) {
        const area = parseArea(attribute(tag, 'ref') ?? '') ?? refuse(), header = count(tag, 'headerRowCount') ?? 1, footer = count(tag, 'totalsRowCount') ?? 0;
        if (header) add('table-cell', { ...area, endRow: Math.min(area.endRow, area.startRow + header - 1) });
        if (footer) add('table-cell', { ...area, startRow: Math.max(area.startRow, area.endRow - footer + 1) });
      } else if (kind === 'pivotTable' && depth === 2 && tag.local === 'location') add('pivot-cell', parseArea(attribute(tag, 'ref') ?? '') ?? refuse());
    } }, cancellation);
  }
  const index = async (areas: readonly Area[]): Promise<AreaIndex> => {
    const built = new AreaIndex();
    for (const [id, area] of areas.entries()) {
      const before = built.entries;
      built.add(area, id);
      if ((totals.regionEntries += built.entries - before) > maxRegionEntries) refuse('resource-limit');
      if (id % 256 === 0) await checkpoint(cancellation);
    }
    return built;
  };
  const regionIndex = await index(regions.map(region => region.area)), mergeIndex = await index(scan.merges);
  const rowIndex = new Map<number, RowRecord>();
  let rowCount = 0, columnCount = 0;
  for (const row of scan.rows) {
    rowIndex.set(row.row, row);
    if (row.cells.length) rowCount = Math.max(rowCount, row.row + 1);
    for (const cell of row.cells) columnCount = Math.max(columnCount, cell.column + 1);
  }
  return { ...scan, name: entry.name, part: entry.part, visible: entry.visible, regions, regionIndex, mergeIndex, rowIndex, rowCount, columnCount };
}

/** Gives every filled cell of an array formula or data table to the first formula that claims it. */
function recordSpills(sheet: SheetModel, dependencies: DependencyGraph): void {
  if (!sheet.regions.some(region => region.owner)) return;
  for (const row of sheet.rows) for (const cell of row.cells) {
    if (cell.formula || cell.value === null) continue;
    // Array formulas are listed before tables and pivot tables, so they are found first.
    const owner = sheet.regions[sheet.regionIndex.first(cell.row, cell.column)]?.owner;
    if (owner) dependencies.addSpill(owner.formula!.id, cell);
  }
}
