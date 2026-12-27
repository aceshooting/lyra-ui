import type { DataGridColumn, LyraDataGrid } from '@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js';
import { xlsxColumnName } from './address.js';
import { XLSX_LIMITS, type SessionLimits } from './limits.js';
import type { XlsxCell, XlsxRange, XlsxRefusalCode, XlsxSession, XlsxSheet } from './types.js';

/** A row of the grid is only its number. Every shown text is read from the session when the grid asks for it. */
export interface GridRow { readonly row: number }
export type SheetGrid = LyraDataGrid<GridRow>;
export interface GridPosition { readonly row: number; readonly column: number }

/** The grid column that holds the row numbers. */
const rowHeading = 'row';
const columnId = (column: number): string => `c${column}`;
/** The sheet column of a grid column, or -1 for the row numbers. */
export const columnOf = (id: string): number => id === rowHeading ? -1 : Number(id.slice(1));

/** Blank rows and columns offered after the last cell in use, and the smallest grid. */
const spareRows = 50, spareColumns = 5, leastRows = 100, leastColumns = 26;
/** Cells kept between two renders. */
const cachedCells = 20_000;

const fixed = { sortable: false, searchable: false, filterable: false, movable: false, hideable: false, resizable: false, pinnable: false } as const;

export interface GridTexts {
  readonly rowLabel: () => string;
  readonly refusal: (code: XlsxRefusalCode) => string;
  /** Size of the root font, for column widths that are counted in characters. */
  readonly rem: () => number;
}

/** One cell as the grid needs it, also for a blank one. */
export interface GridCell {
  readonly cell: XlsxCell | null;
  readonly display: string;
  readonly editText: string;
  readonly refusal: XlsxRefusalCode | null;
}

/** Rows and columns of one sheet for `<lr-data-grid>`, which asks only for the cells it shows. */
export class SheetView {
  rows: readonly GridRow[] = [];
  columns: readonly DataGridColumn<GridRow>[] = [];
  private readonly visibleColumns: number[] = [];
  private readonly widths: number[] = [];
  private readonly headingWidth: number;
  private readonly cells = new Map<number, GridCell>();
  private readonly hiddenRows = new Set<number>();
  private readonly layout = new Map<number, { readonly width: number | null; readonly hidden: boolean }>();
  private rowEnd = 0;
  private columnEnd = 0;

  constructor(private readonly session: XlsxSession, readonly sheet: XlsxSheet, private readonly limits: SessionLimits, private readonly texts: GridTexts, private readonly pinned: boolean) {
    this.headingWidth = Math.round(3.5 * texts.rem());
    this.columns = [{ ...fixed, id: rowHeading, label: texts.rowLabel(), width: this.headingWidth, minWidth: this.headingWidth, pinned: 'start', editable: false, value: ({ row }) => String(row + 1) }];
    for (const { start, end, width, hidden } of sheet.columns) for (let column = start; column <= Math.min(end, limits.columns - 1); column++) this.layout.set(column, { width, hidden });
    for (const { start, end } of sheet.hiddenRows) for (let row = start; row <= Math.min(end, limits.rows - 1); row++) this.hiddenRows.add(row);
    this.extendColumns(sheet);
    this.extendRows(sheet);
  }

  private addColumns(count: number): void {
    const { sheet } = this, rem = this.texts.rem(), columns: DataGridColumn<GridRow>[] = [];
    for (let column = this.columnEnd; column < count; column++) {
      const { width = null, hidden = false } = this.layout.get(column) ?? {};
      if (hidden) continue;
      // Half an em for a digit and room for the cell's padding, within a readable range.
      const pixels = Math.round(Math.min(30, Math.max(3, (width ?? 9) * 0.5 + 1.5)) * rem);
      this.visibleColumns.push(column); this.widths.push(pixels);
      columns.push({
        ...fixed, id: columnId(column), label: xlsxColumnName(column), width: pixels, minWidth: Math.min(pixels, 2 * rem),
        ...(this.pinned && column < sheet.frozenColumns ? { pinned: 'start' as const } : {}),
        value: ({ row }) => this.read(row, column).editText,
        formatter: (_, { row }) => this.read(row, column).display,
        cellAlign: ({ row }) => this.read(row, column).cell?.numeric ? 'end' : undefined,
        editable: ({ row }) => this.editable(row, column),
        // The session holds the values, so a changed row only needs to be a new object.
        valueSetter: ({ row }) => ({ row }),
        validate: (text, { row }) => this.complaint(row, column, String(text)),
      });
    }
    this.columns = [...this.columns, ...columns];
    this.columnEnd = count;
  }

  /** True when the frozen columns would leave too little of `width` to scroll in. */
  static tooWide(sheet: XlsxSheet, width: number, rem: number): boolean {
    const half = width / 2;
    let used = 3.5 * rem;
    if (used > half) return true;
    const limit = sheet.frozenColumns > 0 ? Math.min(sheet.frozenColumns, XLSX_LIMITS.columns) : 0;
    for (let column = 0; column < limit; column++) {
      const known = sheet.columns.find(({ start, end }) => column >= start && column <= end);
      if (!known?.hidden) {
        used += Math.min(30, Math.max(3, (known?.width ?? 9) * 0.5 + 1.5)) * rem;
        if (used > half) return true;
      }
    }
    return false;
  }

  /** True when a cell falls within the grid bounds built for `sheet` and is neither in a hidden row nor hidden column. */
  static isVisible(sheet: XlsxSheet, limits: SessionLimits, row: number, column: number): boolean {
    const rowLimit = Math.min(limits.rows, Math.max(leastRows, sheet.rowCount + spareRows));
    const columnLimit = Math.min(limits.columns, Math.max(leastColumns, sheet.columnCount + spareColumns));
    if (row < 0 || row >= rowLimit || column < 0 || column >= columnLimit) return false;
    if (sheet.hiddenRows.some(({ start, end }) => row >= start && row <= end)) return false;
    let hidden = false;
    for (const span of sheet.columns) if (column >= span.start && column <= span.end) hidden = span.hidden;
    return !hidden;
  }

  /** Add rows when the sheet has grown. Existing rows keep their identity. True when something changed. */
  extendRows(sheet: XlsxSheet): boolean {
    const count = Math.min(this.limits.rows, Math.max(leastRows, sheet.rowCount + spareRows));
    if (this.rowEnd >= count) return false;
    this.addRows(count);
    return true;
  }
  private addRows(count: number): void {
    const added: GridRow[] = [];
    for (let row = this.rowEnd; row < count; row++) if (!this.hiddenRows.has(row)) added.push({ row });
    this.rowEnd = count;
    this.rows = [...this.rows, ...added];
  }
  /** Add columns when the sheet has used the spare ones. Existing columns keep their identity. */
  extendColumns(sheet: XlsxSheet): void {
    if (this.columnEnd < Math.min(this.limits.columns, Math.max(leastColumns, sheet.columnCount + 1))) {
      this.addColumns(Math.min(this.limits.columns, Math.max(leastColumns, sheet.columnCount + spareColumns)));
    }
  }
  /** Add rows and columns until the grid shows this many of each. False when the limits of the session do not allow it. */
  reach(rowTotal: number, columnTotal: number): boolean {
    let rowEnd = this.rowEnd, columnEnd = this.columnEnd;
    for (let missing = rowTotal - this.rows.length; missing > 0; rowEnd++) {
      if (rowEnd >= this.limits.rows) return false;
      if (!this.hiddenRows.has(rowEnd)) missing--;
    }
    for (let missing = columnTotal - this.visibleColumns.length; missing > 0; columnEnd++) {
      if (columnEnd >= this.limits.columns) return false;
      if (!this.layout.get(columnEnd)?.hidden) missing--;
    }
    if (rowEnd > this.rowEnd) this.addRows(rowEnd);
    if (columnEnd > this.columnEnd) this.addColumns(columnEnd);
    return true;
  }
  /** Show at least the cells up to this one, within the limits of the session. */
  growTo({ row, column }: GridPosition): void {
    const rowEnd = Math.min(this.limits.rows, row + 1), columnEnd = Math.min(this.limits.columns, column + 1);
    if (rowEnd > this.rowEnd) this.addRows(rowEnd);
    if (columnEnd > this.columnEnd) this.addColumns(columnEnd);
  }
  /** The last cell within the bounds, hidden or not. */
  get end(): GridPosition { return { row: this.rowEnd - 1, column: this.columnEnd - 1 }; }
  /** Show a cell within the bounds that `isVisible()` allows for the current `sheet`, growing to it. False for any other cell. */
  include(sheet: XlsxSheet, { row, column }: GridPosition): boolean {
    if (this.shows(row, column)) return true;
    if (!SheetView.isVisible(sheet, this.limits, row, column)) return false;
    if (row >= this.rowEnd) this.addRows(row + 1);
    if (column >= this.columnEnd) this.addColumns(column + 1);
    return this.shows(row, column);
  }
  shows(row: number, column: number): boolean { return this.rowPosition(row) >= 0 && this.columnPosition(column) >= 0; }
  private get lastColumn(): number { return this.visibleColumns.at(-1) ?? 0; }

  /** Forget texts, after a change of content, locale or permission. */
  forget(): void { this.cells.clear(); }

  read(row: number, column: number): GridCell {
    const key = row * 16_384 + column, known = this.cells.get(key);
    if (known) return known;
    const found = this.session.readCells({ sheet: this.sheet.index, startRow: row, startColumn: column, endRow: row, endColumn: column });
    const cell = found.ok ? found.value.cells[0] ?? null : null;
    const refusal = this.session.can({ sheet: this.sheet.index, row, column }).reason ?? null;
    const read: GridCell = { cell, display: cell?.display ?? '', editText: cell?.editText ?? '', refusal };
    if (this.cells.size >= cachedCells) this.cells.clear();
    this.cells.set(key, read);
    return read;
  }
  /** A save in progress does not close an open cell editor. */
  editable(row: number, column: number): boolean {
    const { refusal } = this.read(row, column);
    return refusal === null || refusal === 'busy';
  }
  private complaint(row: number, column: number, text: string): string | undefined {
    const { reason } = this.session.can({ sheet: this.sheet.index, row, column });
    if (reason) return this.texts.refusal(reason);
    const value = this.session.interpretInput({ sheet: this.sheet.index, row, column }, text);
    return value.ok ? undefined : this.texts.refusal(value.code);
  }

  /** The place of a sheet row in the grid, or -1 for a hidden row or one after the last. */
  rowPosition(row: number): number {
    let low = 0, high = this.rows.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1, found = this.rows[middle]!.row;
      if (found === row) return middle;
      if (found < row) low = middle + 1; else high = middle - 1;
    }
    return -1;
  }
  columnPosition(column: number): number { return this.visibleColumns.indexOf(column); }
  rowAt(position: number): number | undefined { return this.rows[position]?.row; }
  columnAt(position: number): number | undefined { return this.visibleColumns[position]; }
  get firstCell(): GridPosition { return { row: this.rows[0]?.row ?? 0, column: this.visibleColumns[0] ?? 0 }; }

  /** Visible rows and columns within `range`, in ascending sheet order. */
  selectedPositions(range: XlsxRange): { readonly rows: readonly number[]; readonly columns: readonly number[] } {
    let low = 0, high = this.rows.length;
    while (low < high) { const middle = (low + high) >> 1; if (this.rows[middle]!.row < range.startRow) low = middle + 1; else high = middle; }
    const rows: number[] = [], columns: number[] = [];
    for (let index = low; index < this.rows.length; index++) {
      const { row } = this.rows[index]!;
      if (row > range.endRow) break;
      rows.push(row);
    }
    for (const column of this.visibleColumns) {
      if (column > range.endColumn) break;
      if (column >= range.startColumn) columns.push(column);
    }
    return { rows, columns };
  }

  /** The sheet position of a grid cell in an event's path, with column -1 for a row number; null elsewhere. */
  positionFrom(path: readonly EventTarget[]): GridPosition | null {
    for (const node of path) {
      const element = node as Partial<Element>;
      if (typeof element.getAttribute !== 'function' || element.getAttribute('role') !== 'gridcell') continue;
      const cell = element as Element, row = Number(cell.closest('[role="row"]')?.getAttribute('aria-rowindex')) - 2, column = Number(cell.getAttribute('aria-colindex')) - 2;
      const found = this.rows[row];
      return found && Number.isInteger(column) ? { row: found.row, column: column < 0 ? -1 : this.visibleColumns[column] ?? -1 } : null;
    }
    return null;
  }

  /** The grid's range for a sheet range, without the row numbers. */
  gridRange(range: XlsxRange) {
    return { anchor: { rowKey: range.startRow, columnId: columnId(range.startColumn) }, focus: { rowKey: range.endRow, columnId: columnId(range.endColumn) } };
  }
  /** The sheet range of a grid range. One that touches the row numbers reaches over whole rows. */
  sheetRange(range: SheetGrid['cellRange']): { readonly range: XlsxRange; readonly wholeRows: boolean } | null {
    if (!range) return null;
    const { anchor, focus } = range, from = columnOf(anchor.columnId), to = columnOf(focus.columnId), wholeRows = from < 0 || to < 0;
    const [startColumn, endColumn] = wholeRows ? [this.firstCell.column, this.lastColumn] : [Math.min(from, to), Math.max(from, to)];
    const rows = [Number(anchor.rowKey), Number(focus.rowKey)] as const;
    return { wholeRows, range: Object.freeze({ sheet: this.sheet.index, startRow: Math.min(...rows), startColumn, endRow: Math.max(...rows), endColumn }) };
  }

  /** Show what a change gives. A small one is patched in place; a large one lets the grid ask again for what it shows. */
  refresh(grid: SheetGrid | null, changed?: readonly GridPosition[]): void {
    this.forget();
    if (!grid) return;
    if (!changed || changed.length > 200) grid.requestUpdate();
    else grid.updateCells(changed.map(({ row, column }) => ({ rowKey: row, columnId: columnId(column), value: null })));
  }

  /** The rendered element of a cell, or null while it is outside the grid's window. */
  element(grid: SheetGrid, { row, column }: GridPosition): HTMLElement | null {
    return grid.shadowRoot?.querySelector<HTMLElement>(`[role="row"][aria-rowindex="${this.rowPosition(row) + 2}"] [role="gridcell"][aria-colindex="${this.columnPosition(column) + 2}"]`) ?? null;
  }

  /** Scroll a cell into the grid's window and return its element. Null when it is hidden or `current` ends. */
  async reveal(grid: SheetGrid, position: GridPosition, current: () => boolean, rtl: boolean): Promise<HTMLElement | null> {
    const rowPosition = this.rowPosition(position.row), columnPosition = this.columnPosition(position.column);
    if (rowPosition < 0 || columnPosition < 0) return null;
    const view = grid.ownerDocument.defaultView;
    await grid.updateComplete;
    for (let attempt = 0, aligned = 0; attempt < 12 && current() && view; attempt++) {
      const cell = this.element(grid, position), body = grid.shadowRoot?.querySelector<HTMLElement>('[part~="body"]');
      // Rows just outside the visible part are rendered too. One that is higher than the grid never fits, so the attempts end.
      if (cell && body && (aligned === 3 || this.inHeight(cell, body))) { this.scrollAcross(body, columnPosition, rtl); return cell; }
      if (cell && body) { aligned++; grid.scrollToIndex(rowPosition); }
      else if (attempt % 4 === 0) {
        if (body) this.scrollAcross(body, columnPosition, rtl);
        grid.scrollToIndex(rowPosition, { align: 'center' });
      }
      await new Promise(resolve => { view.requestAnimationFrame(resolve); });
      await grid.updateComplete;
    }
    return null;
  }
  private inHeight(cell: HTMLElement, body: HTMLElement): boolean {
    const { top, bottom } = cell.getBoundingClientRect(), start = body.getBoundingClientRect().top + body.clientTop;
    return top >= start - 1 && bottom <= start + body.clientHeight + 1;
  }
  private scrollAcross(body: HTMLElement, columnPosition: number, rtl: boolean): void {
    const pinned = this.pinned ? this.visibleColumns.filter(column => column < this.sheet.frozenColumns).length : 0;
    if (columnPosition < pinned) return;
    const sum = (from: number, to: number) => this.widths.slice(from, to).reduce((total, width) => total + width, 0);
    const start = sum(pinned, columnPosition), end = start + this.widths[columnPosition]!, room = body.clientWidth - this.headingWidth - sum(0, pinned);
    const now = Math.abs(body.scrollLeft), next = start < now ? start : end > now + room ? Math.max(0, Math.min(start, end - room)) : now;
    if (next !== now) body.scrollLeft = rtl ? -next : next;
  }
}
