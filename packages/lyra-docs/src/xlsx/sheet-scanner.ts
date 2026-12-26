import type { SaxesTagNS } from 'saxes';
import { parseArea, parseXlsxCellName, type Area } from './address.js';
import type { FormulaToken } from './formula-tokens.js';
import { XLSX_LIMITS, type SessionLimits } from './limits.js';
import { attribute, count, decodeCellText, flag, refuse, relationshipId, scanXml, type Cancellation, type XmlBudget } from './xml-scan.js';
import type { XlsxColumnLayout, XlsxReadOnlyReason, XlsxSpan } from './types.js';

export const SHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export const STRICT_SHEET_NS = 'http://purl.oclc.org/ooxml/spreadsheetml/main';
const COMPATIBILITY_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/** The cells that share one formula. `text` is null until its first cell has been read. */
export interface SharedFormula {
  text: string | null;
  row: number;
  column: number;
  readonly members: CellRecord[];
  /** Read from `text` once it is needed. */
  tokens?: readonly FormulaToken[];
  /** Whether every member could have its own text, worked out once it is needed. */
  separable?: boolean;
}
/** One `<f>` element. */
interface FormulaRecord {
  /** The cell's own text; empty for a cell that follows a shared formula. */
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly shared: SharedFormula | null;
  /** The cells an array formula or a data table fills. */
  readonly area: Area | null;
  readonly dataTable: boolean;
  /** `ca="1"`: calculate whenever the workbook is opened. */
  readonly always: boolean;
  /** Position among all formulas of the workbook, set when the workbook is assembled. */
  id: number;
}
/**
 * One `<c>` element and where it is in the part. The element is `start`..`end`, its start tag ends at `open`,
 * and its value element is `valueStart`..`valueEnd`, both -1 without a value.
 */
export interface CellRecord {
  readonly row: number;
  readonly column: number;
  readonly style: number;
  readonly type: string;
  value: string | null;
  readonly start: number;
  readonly open: number;
  end: number;
  valueStart: number;
  valueEnd: number;
  formula: FormulaRecord | null;
}
/**
 * One `<row>` element; `close` is the start of its end tag, or -1 when the element closes itself. New cells after the
 * last recorded one go to `tail`, which is before any blank cell outside the grid.
 */
export interface RowRecord {
  readonly row: number;
  /** The style new cells of this row take, or -1. */
  readonly style: number;
  readonly start: number;
  readonly open: number;
  close: number;
  tail: number;
  readonly cells: CellRecord[];
}
interface ElementSpan { readonly start: number; readonly open: number; readonly close: number; readonly end: number }
export interface SheetScan {
  readonly rows: RowRecord[];
  /** Where rows after the last recorded one go: before any blank row outside the grid, or -1 for empty cell data. */
  tail: number;
  /** The prefix of the part's own elements, with its colon, or empty. */
  prefix: string;
  data: ElementSpan | null;
  dimension: Readonly<{ start: number; end: number; area: Area | null }> | null;
  readonly merges: Area[];
  readonly columns: (XlsxColumnLayout & { readonly style: number })[];
  readonly hiddenRows: XlsxSpan[];
  frozenRows: number;
  frozenColumns: number;
  protected: boolean;
  /** Set when a splice into this sheet could not be trusted. */
  reason: XlsxReadOnlyReason | null;
  /** The cell data has alternatives, so even its formulas cannot be followed. */
  alternates: boolean;
  /** Relationship ids of the sheet's tables. */
  readonly tables: string[];
}
/** Totals over all sheets of a workbook. */
export interface WorkbookTotals { cells: number; formulas: number; regions: number; regionEntries: number }

const cellTypes = new Set(['n', 's', 'str', 'b', 'e', 'inlineStr', 'd']);

/**
 * Reads one worksheet in a single pass, recording every cell with its position in the text. Formatting often reaches
 * far beyond the data, so blank cells outside the session's grid are passed over and stay in the file; content out
 * there is refused, because the session could not show it.
 */
export async function scanSheet(text: string, namespace: string, limits: SessionLimits, totals: WorkbookTotals, budget: XmlBudget,
  cancellation?: Cancellation): Promise<SheetScan> {
  const sheet: SheetScan = { rows: [], tail: -1, prefix: '', data: null, dimension: null, merges: [], columns: [], hiddenRows: [], frozenRows: 0, frozenColumns: 0,
    protected: false, reason: null, alternates: false, tables: [] };
  const shared = new Map<number, SharedFormula>();
  let section = '', views = 0, dataStart = -1, dataOpen = -1;
  let spanned = 0;
  let row: RowRecord | null = null, cell: CellRecord | null = null;
  let previousRow = -1, previousColumn = -1, outside = false;
  let formulaTag: SaxesTagNS | null = null, formulaStart = 0, phonetic = 0;
  let captured: string[] | null = null, capturedLength = 0, inline = '';
  const unsupported = () => { sheet.reason ??= 'unsupported-markup'; };
  const capture = () => { captured = []; capturedLength = 0; };
  const release = (): string => { const value = captured ? captured.join('') : ''; captured = null; return value; };

  const openRow = (tag: SaxesTagNS, start: number, end: number): void => {
    const given = count(tag, 'r');
    if (given === undefined) unsupported();
    const index = given === undefined ? previousRow + 1 : given - 1;
    if (index < 0) refuse();
    if (index <= previousRow) unsupported();
    previousRow = index; previousColumn = -1;
    row = { row: index, style: flag(tag, 'customFormat') ? count(tag, 's') ?? -1 : -1, start, open: end, close: -1, tail: -1, cells: [] };
    outside = index >= limits.rows;
    if (outside) { if (sheet.tail < 0) sheet.tail = start; return; }
    sheet.rows.push(row);
    if (flag(tag, 'hidden')) {
      const last = sheet.hiddenRows.at(-1);
      if (last && last.end === index - 1) sheet.hiddenRows[sheet.hiddenRows.length - 1] = { start: last.start, end: index };
      else sheet.hiddenRows.push({ start: index, end: index });
    }
  };
  const openCell = (tag: SaxesTagNS, start: number, end: number): void => {
    const name = attribute(tag, 'r'), position = name === undefined ? null : parseXlsxCellName(name);
    if (name !== undefined && !position) refuse();
    if (!position || position.row !== row!.row || position.column <= previousColumn) unsupported();
    const column = position?.column ?? previousColumn + 1;
    outside = row!.row >= limits.rows || column >= limits.columns;
    previousColumn = Math.max(previousColumn, column);
    const type = attribute(tag, 't') ?? 'n';
    if (!cellTypes.has(type)) refuse();
    cell = { row: row!.row, column, style: count(tag, 's') ?? 0, type, value: null, start, open: end, end, valueStart: -1, valueEnd: -1, formula: null };
    inline = '';
    if (outside) { if (row!.tail < 0) row!.tail = start; return; }
    if (++totals.cells > limits.cells) refuse('resource-limit');
    row!.cells.push(cell);
  };
  const closeFormula = (end: number): void => {
    const tag = formulaTag!, own = decodeCellText(release()), kind = attribute(tag, 't') ?? 'normal';
    formulaTag = null;
    if (own.length > XLSX_LIMITS.formula || ++totals.formulas > XLSX_LIMITS.formulas) refuse('resource-limit');
    const reference = attribute(tag, 'ref');
    let group: SharedFormula | null = null, area: Area | null = null;
    if (kind === 'shared') {
      const id = count(tag, 'si') ?? refuse();
      group = shared.get(id) ?? null;
      // A writer may reuse an index: a text with its own range starts a new group.
      if (!group || (own && reference !== undefined && group.text !== null)) shared.set(id, group = { text: null, row: 0, column: 0, members: [] });
      if (own && group.text === null) { group.text = own; group.row = cell!.row; group.column = cell!.column; }
      group.members.push(cell!);
    } else if (kind === 'array' || kind === 'dataTable') {
      area = parseArea(reference ?? '') ?? refuse();
      if (++totals.regions > XLSX_LIMITS.regions) refuse('resource-limit');
    } else if (kind !== 'normal') refuse();
    if (cell!.formula) refuse();
    cell!.formula = { text: own, start: formulaStart, end, shared: group, area, dataTable: kind === 'dataTable', always: flag(tag, 'ca'), id: -1 };
  };

  await scanXml(text, budget, {
    open(tag, depth, start, end) {
      const known = tag.uri === namespace, name = known ? tag.local : '';
      if (depth === 1) {
        if (name !== 'worksheet') refuse();
        sheet.prefix = tag.prefix ? `${tag.prefix}:` : '';
        return;
      }
      if (depth === 2) section = name;
      if (section === 'sheetData') {
        if (depth === 2) {
          if (dataStart >= 0) refuse();
          dataStart = start; dataOpen = end;
        } else if (tag.uri === COMPATIBILITY_NS) { sheet.alternates = true; unsupported(); }
        else if (depth === 3 && name === 'row') openRow(tag, start, end);
        else if (depth === 4 && name === 'c' && row) openCell(tag, start, end);
        else if (cell && outside && depth === 5) refuse('resource-limit');
        else if (cell && depth === 5 && name === 'f') { formulaTag = tag; formulaStart = start; capture(); }
        else if (cell && depth === 5 && name === 'v') { if (cell.valueStart >= 0) refuse(); cell.valueStart = start; capture(); }
        else if (cell && depth === 5 && name === 'is') { if (cell.valueStart >= 0) refuse(); cell.valueStart = start; }
        else if (cell && depth > 5 && name === 'rPh') phonetic++;
        else if (cell && depth > 5 && name === 't' && !phonetic) capture();
        // A cell or row that is not where the format puts it would be saved without being seen.
        else if (name === 'row' || name === 'c') unsupported();
        return;
      }
      if (depth === 2) {
        if (name === 'dimension') sheet.dimension = { start, end, area: parseArea(attribute(tag, 'ref') ?? '') };
        else if (name === 'sheetProtection') sheet.protected = flag(tag, 'sheet');
      } else if (depth === 3) {
        if (section === 'cols' && name === 'col') {
          const first = count(tag, 'min') ?? refuse(), last = count(tag, 'max') ?? refuse(), width = Number(attribute(tag, 'width'));
          if (first < 1 || last < first) refuse();
          // Styles of new cells are looked up by position, which needs the order the format requires.
          if (first - 1 <= (sheet.columns.at(-1)?.end ?? -1)) unsupported();
          // The grid walks every span, so spans that repeat the same columns cannot add up without end.
          if ((spanned += Math.min(last - first + 1, XLSX_LIMITS.columns)) > XLSX_LIMITS.columns * 64) refuse('resource-limit');
          sheet.columns.push({ start: first - 1, end: last - 1, style: count(tag, 'style') ?? -1, hidden: flag(tag, 'hidden'),
            width: attribute(tag, 'width') !== undefined && Number.isFinite(width) && width >= 0 ? width : null });
        } else if (section === 'mergeCells' && name === 'mergeCell') {
          if (++totals.regions > XLSX_LIMITS.regions) refuse('resource-limit');
          sheet.merges.push(parseArea(attribute(tag, 'ref') ?? '') ?? refuse());
        } else if (section === 'tableParts' && name === 'tablePart') sheet.tables.push(relationshipId(tag) ?? refuse());
        else if (section === 'sheetViews' && name === 'sheetView') views++;
      } else if (depth === 4 && section === 'sheetViews' && name === 'pane' && views === 1 && attribute(tag, 'state')?.startsWith('frozen')) {
        const split = (value: string | undefined, max: number): number => {
          const lines = Number(value ?? 0);
          return Number.isSafeInteger(lines) && lines > 0 ? Math.min(lines, max) : 0;
        };
        sheet.frozenRows = split(attribute(tag, 'ySplit'), limits.rows);
        sheet.frozenColumns = split(attribute(tag, 'xSplit'), limits.columns);
      }
    },
    text(chunk) {
      if (!captured) return;
      captured.push(chunk);
      // The longest text is all escapes, seven characters each.
      if ((capturedLength += chunk.length) > XLSX_LIMITS.text * 7) refuse('resource-limit');
    },
    close(tag, depth, start, end) {
      if (section !== 'sheetData' || tag.uri !== namespace) return;
      const name = tag.local;
      if (depth === 2) {
        sheet.data = { start: dataStart, open: dataOpen, close: tag.isSelfClosing ? -1 : start, end };
        if (sheet.tail < 0) sheet.tail = sheet.data.close;
        section = '';
      } else if (depth === 3 && name === 'row' && row) {
        if (!tag.isSelfClosing) { row.close = start; if (row.tail < 0) row.tail = start; }
        row = null;
      } else if (depth === 4 && name === 'c' && cell) { cell.end = end; cell = null; }
      else if (!cell) return;
      else if (depth === 5 && name === 'f') closeFormula(end);
      else if (depth === 5 && (name === 'v' || name === 'is')) {
        cell.valueEnd = end;
        // The result of a formula that returns text, and inline text, use the string escapes.
        const value = name === 'is' ? decodeCellText(inline) : cell.type === 'str' ? decodeCellText(release()) : release();
        captured = null;
        if (value.length > XLSX_LIMITS.text) refuse('resource-limit');
        cell.value = value;
      } else if (depth > 5 && name === 'rPh') phonetic--;
      else if (depth > 5 && name === 't' && captured) inline += release();
    },
  }, cancellation);
  if (!sheet.data) unsupported();
  if (sheet.reason) {
    sheet.rows.sort((a, b) => a.row - b.row);
    for (const { cells } of sheet.rows) cells.sort((a, b) => a.column - b.column);
  }
  return sheet;
}
