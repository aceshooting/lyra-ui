import { nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import type { LyraTextarea } from '@aceshooting/lyra-ui/components/forms/textarea/textarea.class.js';
import { ownDataRecord } from '../shared/own-data-record.js';
import { xlsxCellName } from './address.js';
import type { Localize } from './editor-chrome.js';
import { columnOf, SheetView, type GridPosition, type GridRow, type SheetGrid } from './editor-grid.js';
import { dataGridTag, tabGroupTag, tabTag, textareaTag } from './editor-tags.js';
import { refused, XLSX_LIMITS, type SessionLimits } from './limits.js';
import type { XlsxCellValue, XlsxEditResult, XlsxRange, XlsxRefusalCode, XlsxResult, XlsxSession, XlsxSnapshot } from './types.js';
import type { LyraXlsxEditor } from './xlsx-editor.class.js';

export type XlsxCellEditSource = 'editor' | 'formula-bar' | 'paste' | 'cut' | 'clear';
export interface XlsxCellChange extends GridPosition {
  readonly previousValue: XlsxCellValue;
  readonly value: XlsxCellValue;
}
export interface XlsxCellEditDetail {
  readonly source: XlsxCellEditSource;
  /** Index into `sheets()`. */
  readonly sheet: number;
  readonly changes: readonly XlsxCellChange[];
}
/** What the element offers to its cells. */
export interface CellsHost {
  readonly session: XlsxSession | null;
  readonly snapshot: Readonly<XlsxSnapshot> | null;
  readonly locale: string;
  readonly messageLocale: string;
  readonly rtl: boolean;
  readonly text: Localize;
  readonly refusalText: (code: XlsxRefusalCode) => string;
  readonly count: (value: number) => string;
  readonly announce: (message: string, urgent?: boolean) => void;
  readonly edited: (detail: XlsxCellEditDetail) => void;
  readonly sheetChanged: (detail: { sheet: number; name: string }) => void;
  readonly selectionChanged: (detail: { sheet: number; range: XlsxRange }) => void;
  /** False when the application refuses. */
  readonly requestEdit: (detail: XlsxCellEditDetail) => boolean;
}

const announceDelay = 250;
export const isComposing = (event: KeyboardEvent): boolean => event.isComposing || event.keyCode === 229;

/** The active sheet: its cells, formula bar, tabs, selection and edits. */
export class EditorCells {
  view: SheetView | null = null;
  active: GridPosition = { row: 0, column: 0 };
  editError: string | null = null;
  limits: SessionLimits = XLSX_LIMITS;
  private viewKey = '';
  private width = 0;
  /** Text typed into the formula bar and the cell it is for. */
  private draft: (GridPosition & { readonly text: string }) | null = null;
  /** The active cell of each sheet, for a return to it. */
  private readonly places = new Map<number, GridPosition>();
  private range: XlsxRange | null = null;
  private lastSelection = '';
  private revealing = 0;
  private followed: ShadowRoot | null = null;
  private refusedPart: string | null = null;
  private announceTimer: { readonly view: Window; readonly id: number } | null = null;

  constructor(private readonly element: LyraXlsxEditor, private readonly host: CellsHost) {}

  reset(): void {
    this.view = this.range = this.draft = this.editError = null;
    this.viewKey = this.lastSelection = '';
    this.places.clear();
    this.revealing++;
    this.cancelAnnouncement();
  }
  /** Follow the focus inside a new grid. A move between two cells is not seen outside the grid's own root. */
  follow(): void {
    const root = this.grid?.shadowRoot ?? null;
    if (!root || root === this.followed) return;
    this.followed = root;
    root.addEventListener('focusin', this.onGridFocus as EventListener);
  }
  /** Show other texts after a change of locale or permission. */
  refresh(): void { this.view?.refresh(this.grid); }

  /** Redraw what a change touched. */
  applied(result: XlsxEditResult | undefined): XlsxEditResult {
    if (!result) return Object.freeze({ ok: false, code: 'not-ready', index: null });
    if (result.ok && this.view) {
      this.editError = null;
      const { sheet } = this.view;
      this.view.refresh(this.grid, result.value.cells.filter(cell => cell.sheet === sheet.index));
      }
    this.element.requestUpdate();
    return result;
  }

  private refuse(message: string): void {
    this.editError = message;
    this.element.requestUpdate();
    this.host.announce(message, true);
  }

  /** Propose typed texts to the application, then apply them. */
  private propose(source: XlsxCellEditSource, texts: readonly (GridPosition & { readonly text: string })[]): boolean {
    const { view } = this, { session } = this.host, revision = session?.snapshot().revision;
    if (!session || !view || !revision) return false;
    const sheet = view.sheet.index, changes: XlsxCellChange[] = [];
    if (texts.length > XLSX_LIMITS.edits) { this.refuse(this.host.refusalText('resource-limit')); return false; }
    for (const { row, column, text } of texts) {
      const value = session.interpretInput({ sheet, row, column }, text);
      if (!value.ok) { this.refuse(this.host.refusalText(value.code)); return false; }
      changes.push(Object.freeze({ row, column, previousValue: view.read(row, column).cell?.value ?? null, value: value.value }));
    }
    const detail: XlsxCellEditDetail = Object.freeze({ source, sheet, changes: Object.freeze(changes) });
    if (!this.host.requestEdit(detail) || this.host.session !== session) return false;
    const result = this.applied(session.setCells(changes.map(({ row, column, value }) => ({ sheet, row, column, value })), { expectedRevision: revision }));
    if (!result.ok) { this.refuse(this.host.refusalText(result.code)); return false; }
    this.host.edited(detail);
    if (changes.length > 1) this.host.announce(this.host.text('xlsxEditorCellsChanged', { count: this.host.count(changes.length) }));
    return true;
  }

  travel(command: 'undo' | 'redo'): void {
    this.settle();
    const result = this.applied(this.host.session?.[command]());
    if (!result.ok) { if (result.code !== 'not-ready') this.refuse(this.host.refusalText(result.code)); return; }
    this.host.announce(this.host.text(command === 'undo' ? 'xlsxEditorUndo' : 'xlsxEditorRedo'));
    const { cells } = result.value, here = this.view?.sheet.index;
    // Show the change when all of it is on another sheet.
    if (cells.length && !cells.some(({ sheet }) => sheet === here)) this.showSheet(cells[0]!.sheet, false);
  }

  /** Apply text that is still in an open field. Text that is refused is dropped with its reason, as when focus leaves the field. */
  settle(): void {
    const { grid } = this;
    if (grid?.editingCell && !grid.stopEditing()) grid.stopEditing({ cancel: true });
    this.commitDraft();
  }

  // ---- Formula bar -----------------------------------------------------------------------------

  private commitDraft(): boolean {
    const { draft, view } = this;
    if (!draft) return true;
    this.draft = null;
    this.element.requestUpdate();
    if (!view || draft.text === view.read(draft.row, draft.column).editText) return true;
    return this.propose('formula-bar', [draft]);
  }
  private readonly onFormulaInput = (event: Event): void => {
    this.draft = { ...(this.draft ?? this.active), text: (event.currentTarget as LyraTextarea).value };
    this.editError = null;
    this.element.requestUpdate();
  };
  private readonly onFormulaBlur = (): void => {
    // A window switch keeps the text.
    if (this.element.ownerDocument.hasFocus()) this.commitDraft();
  };
  private readonly onFormulaKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || isComposing(event)) return;
    const field = event.currentTarget as LyraTextarea;
    if (event.key === 'Escape') { this.draft = null; this.element.requestUpdate(); }
    else if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey) return;
    else if (event.altKey) {
      // Alt+Enter is a line break, as in spreadsheet programs.
      event.preventDefault();
      if (field.readonly) return;
      field.setRangeText('\n', field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end');
      this.draft = { ...(this.draft ?? this.active), text: field.value };
      this.element.requestUpdate();
      return;
    } else if (!this.commitDraft()) { event.preventDefault(); return; }
    event.preventDefault();
    void this.show(true);
  };

  // ---- Grid ------------------------------------------------------------------------------------

  private get grid(): SheetGrid | null { return this.element.renderRoot?.querySelector<SheetGrid>('[part="grid"]') ?? null; }
  private get rem(): number {
    const view = this.element.ownerDocument.defaultView, size = view ? Number.parseFloat(view.getComputedStyle(this.element.ownerDocument.documentElement).fontSize) : 0;
    return Number.isFinite(size) && size > 0 ? size : 16;
  }

  /** Build the rows and columns for the active sheet, or extend them after an edit past their end. */
  syncView(): void {
    const { session } = this.host, sheets = session?.sheets(), revision = this.host.snapshot?.revision;
    if (!session || !sheets?.ok || !sheets.value.length || !revision) { this.view = null; this.viewKey = ''; return; }
    const wanted = Number.isSafeInteger(this.element.activeSheet) ? Math.max(0, Math.min(sheets.value.length - 1, this.element.activeSheet)) : 0;
    if (wanted !== this.element.activeSheet) this.element.activeSheet = wanted;
    const sheet = sheets.value[wanted]!, moved = this.view?.sheet.index !== wanted;
    const pinned = !this.width || !SheetView.tooWide(sheet, this.width, this.rem), key = [revision.documentId, wanted, this.host.locale, pinned].join(' ');
    if (key === this.viewKey && !this.view?.needsColumns(sheet)) { this.view?.extendRows(sheet); return; }
    this.view = new SheetView(session, sheet, this.limits, { rowLabel: () => this.host.text('xlsxEditorRow'), refusal: this.host.refusalText, rem: () => this.rem }, pinned);
    this.viewKey = key;
    if (moved) {
      this.active = this.places.get(wanted) ?? this.view.firstCell;
      this.range = this.draft = this.editError = null;
    }
  }
  /** Frozen columns stay in place only while they leave room to scroll. */
  fit(width: number): void {
    const { view, rem } = this, before = this.width;
    this.width = width;
    if (view?.sheet.frozenColumns && SheetView.tooWide(view.sheet, before || Infinity, rem) !== SheetView.tooWide(view.sheet, width, rem)) this.element.requestUpdate();
  }

  /** Bring the active cell into view, with focus when `focus` is set, and select the range in the grid when asked. */
  async show(focus: boolean, selectRange = false): Promise<void> {
    const turn = ++this.revealing;
    await this.element.updateComplete;
    const { view, grid } = this, current = () => turn === this.revealing && this.element.isConnected && this.view === view;
    if (!view || !grid || !current()) return;
    const cell = await view.reveal(grid, this.active, current, this.host.rtl);
    if (!cell || !current()) return;
    if (selectRange) grid.cellRange = this.range ? view.gridRange(this.range) : null;
    if (focus) { cell.focus(); return; }
    // The grid follows this event to its active cell without a change of focus.
    cell.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    grid.requestUpdate();
  }

  showSheet(sheet: number, focus: boolean): void {
    const sheets = this.host.session?.sheets();
    if (!sheets?.ok || !sheets.value[sheet] || sheet === this.element.activeSheet) return;
    this.settle();
    this.element.activeSheet = sheet;
    this.syncView();
    const { name } = sheets.value[sheet];
    this.host.announce(this.host.text('xlsxEditorSheetShown', { sheet: name }));
    this.host.sheetChanged({ sheet, name });
    void this.show(focus);
  }

  selectRange(range: XlsxRange): XlsxResult<void> {
    const own = ownDataRecord(range) as unknown as XlsxRange | null, { session } = this.host;
    if (!session?.sheets().ok) return refused('not-ready');
    // Both corners are read, which checks them, without the cells between them.
    if (!own || !session.readCells({ ...own, endRow: own.startRow, endColumn: own.startColumn }).ok || !session.readCells({ ...own, startRow: own.endRow, startColumn: own.endColumn }).ok ||
      own.endRow < own.startRow || own.endColumn < own.startColumn) return refused('invalid-option');
    this.settle();
    this.element.activeSheet = own.sheet;
    this.syncView();
    const { view } = this, position = { row: own.startRow, column: own.startColumn };
    if (!view || view.rowPosition(position.row) < 0 || view.columnPosition(position.column) < 0) return refused('invalid-option');
    this.setActive(position);
    this.range = own.startRow === own.endRow && own.startColumn === own.endColumn ? null : Object.freeze({ ...own });
    this.lastSelection = JSON.stringify(this.selection);
    void this.show(this.gridHasFocus, true);
    return Object.freeze({ ok: true, value: undefined });
  }
  get gridHasFocus(): boolean { return this.element.shadowRoot?.activeElement?.getAttribute('part') === 'grid'; }

  private get selection(): XlsxRange {
    const { row, column } = this.active;
    return this.range ?? Object.freeze({ sheet: this.element.activeSheet, startRow: row, startColumn: column, endRow: row, endColumn: column });
  }
  private setActive(position: GridPosition): void {
    if (position.row === this.active.row && position.column === this.active.column) return;
    this.commitDraft();
    this.active = position;
    this.places.set(this.element.activeSheet, position);
    this.editError = null;
    this.element.requestUpdate();
  }
  private selectionMoved(): void {
    const range = this.selection, key = JSON.stringify(range);
    if (key === this.lastSelection) return;
    this.lastSelection = key;
    this.host.selectionChanged({ sheet: range.sheet, range });
  }

  private readonly onGridFocus = (event: FocusEvent): void => {
    const position = this.view?.positionFrom(event.composedPath());
    if (!position || position.column < 0) return;
    const moved = position.row !== this.active.row || position.column !== this.active.column;
    this.setActive(position);
    if (!event.isTrusted) return;
    this.selectionMoved();
    if (moved) this.announceActive();
  };
  private cancelAnnouncement(): void {
    const { announceTimer } = this;
    this.announceTimer = null;
    announceTimer?.view.clearTimeout(announceTimer.id);
  }
  /** Tell the address, which the grid itself does not give. Quick movement tells only where it ends. */
  private announceActive(): void {
    const view = this.element.ownerDocument.defaultView;
    this.cancelAnnouncement();
    if (!view) return;
    this.announceTimer = { view, id: view.setTimeout(() => {
      this.announceTimer = null;
      const shown = this.view?.read(this.active.row, this.active.column);
      if (!shown || !this.element.isConnected) return;
      const address = xlsxCellName(this.active), cell = shown.display ? this.host.text('xlsxEditorCell', { address, content: shown.display }) : this.host.text('xlsxEditorBlankCell', { address });
      this.host.announce(cell);
      if (shown.refusal) this.host.announce(this.host.refusalText(shown.refusal));
    }, announceDelay) };
  }

  private readonly onRangeChange = (event: CustomEvent<{ range: SheetGrid['cellRange'] }>): void => {
    const { grid, view } = this, found = view?.sheetRange(event.detail.range) ?? null;
    this.range = found?.range ?? null;
    if (found?.wholeRows && grid && view) grid.cellRange = view.gridRange(found.range);
    this.selectionMoved();
  };
  private readonly onCellClick = (event: CustomEvent<{ columnId: string; rowKey: string | number }>): void => {
    const { grid, view } = this, { columnId, rowKey } = event.detail;
    if (!grid || !view || columnOf(columnId) >= 0) return;
    // A row number selects its row, after the grid has finished the click, which ends an earlier range.
    this.element.ownerDocument.defaultView?.setTimeout(() => {
      if (this.view !== view || !this.element.isConnected) return;
      this.range = view.sheetRange({ anchor: { rowKey, columnId }, focus: { rowKey, columnId } })!.range;
      grid.cellRange = view.gridRange(this.range);
      this.selectionMoved();
    });
  };

  private readonly onGridEditRequest = (event: CustomEvent<{ source: string; changes: readonly { row: GridRow; columnId: string; value: unknown }[] }>): void => {
    event.preventDefault();
    if (this.view) this.view.reportRefusals = false;
    const { source, changes } = event.detail;
    const { refusedPart } = this;
    this.refusedPart = null;
    if (this.propose(source as XlsxCellEditSource, changes.map(({ row: { row }, columnId, value }) => ({ row, column: columnOf(columnId), text: String(value) })))) this.editError = refusedPart;
  };
  /** The grid announces the first reason itself and shows it in an open field; the count and the reason stay visible here. */
  private readonly onGridEditInvalid = (event: CustomEvent<{ rejected: readonly { message: string }[] }>): void => {
    if (this.view) this.view.reportRefusals = false;
    const { rejected } = event.detail, reason = rejected[0]?.message ?? '';
    this.editError = rejected.length > 1 ? this.host.text('xlsxEditorCellsRefused', { count: this.host.count(rejected.length), reason }) : reason;
    // The grid applies the cells of a paste or a cut that can change right after this; the reason for the others stays.
    this.refusedPart = this.editError;
    queueMicrotask(() => { this.refusedPart = null; });
    this.element.requestUpdate();
  };

  /** From here until the grid has handled the event, refused cells are reported. */
  private startReport(): void {
    if (!this.view) return;
    this.view.reportRefusals = true;
    this.endReport();
  }
  private readonly endReport = (): void => {
    const { view } = this;
    this.element.ownerDocument.defaultView?.setTimeout(() => { if (view) view.reportRefusals = false; });
  };
  readonly onClipboardStart = (): void => {
    if (this.gridHasFocus && !this.grid?.editingCell && this.canEditSheet) this.startReport();
  };
  private get canEditSheet(): boolean { return this.host.snapshot?.status === 'ready' && !this.element.readOnly && !this.view?.sheet.readOnlyReason; }

  /** Before the grid sees a key or a double click. */
  private readonly onGridActivate = (event: KeyboardEvent | MouseEvent): void => {
    const { view, grid } = this, position = view?.positionFrom(event.composedPath());
    if (!view || !grid || !position || position.column < 0 || grid.editingCell || event.defaultPrevented) return;
    const key = 'key' in event ? event.key : '', shown = view.read(position.row, position.column);
    // The grid clears a cut only after the clipboard has taken it, and then tells about the copy.
    view.reportRefusals = 'key' in event && key.toLowerCase() === 'x' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && this.canEditSheet;
    if ('key' in event && (isComposing(event) || event.ctrlKey || event.metaKey || event.altKey)) return;
    if (key === 'Delete' || key === 'Backspace') { if (this.canEditSheet) this.startReport(); return; }
    const opens = event.type === 'dblclick' || key === 'F2' || (key === 'Enter' && !(event as KeyboardEvent).shiftKey);
    if (!opens && [...key].length !== 1) return;
    if (!view.editable(position.row, position.column)) {
      if (key !== ' ') this.refuse(this.host.refusalText(shown.refusal ?? 'read-only'));
      if (opens) event.stopPropagation();
    } else if (opens && /[\r\n]/u.test(shown.editText)) {
      // The grid's one-line field would lose line breaks.
      event.preventDefault();
      event.stopPropagation();
      if (this.element.withoutFormulaBar) this.refuse(this.host.refusalText('unsupported'));
      else this.element.renderRoot.querySelector<HTMLElement>('[part="formula-input"]')?.focus();
    }
  };

  // ---- Rendering -------------------------------------------------------------------------------

  private renderFormulaBar(view: SheetView): TemplateResult {
    const address = xlsxCellName(this.active), shown = view.read(this.active.row, this.active.column);
    return staticHtml`<div part="formula-bar">
      <span part="cell-address" aria-hidden="true">${address}</span>
      <${textareaTag} part="formula-input" size="s" rows="1" resize="auto" .spellcheck=${false} autocapitalize="off" autocomplete="off" .locale=${this.host.messageLocale} .strings=${this.element.strings}
        aria-label=${this.host.text('xlsxEditorFormulaBar', { address })} ?readonly=${!view.editable(this.active.row, this.active.column)}
        .value=${live(this.draft?.text ?? shown.editText)} @input=${this.onFormulaInput} @keydown=${this.onFormulaKeyDown} @blur=${this.onFormulaBlur}></${textareaTag}>
    </div>`;
  }

  renderSheet(view: SheetView): TemplateResult {
    const sheets = this.host.session?.sheets(), names = sheets?.ok ? sheets.value : [];
    return staticHtml`${this.element.withoutFormulaBar ? nothing : this.renderFormulaBar(view)}
      ${keyed(`${this.host.snapshot?.revision?.documentId ?? ''} ${view.sheet.index}`, staticHtml`<${dataGridTag} part="grid" size="xs" appearance="plain" row-key="row" undo-limit="0" cell-selection
        .locale=${this.host.messageLocale} .strings=${this.element.strings} label=${this.host.text('xlsxEditorGrid', { sheet: view.sheet.name })}
        .maxRows=${XLSX_LIMITS.rows} .columns=${view.columns} .data=${view.rows} ?editable=${this.canEditSheet}
        @lr-cell-range-change=${this.onRangeChange} @lr-cell-click=${this.onCellClick}
        @lr-cell-edit-request=${this.onGridEditRequest} @lr-cell-edit-invalid=${this.onGridEditInvalid} @lr-copy=${this.endReport} @lr-copy-error=${this.endReport}
        @keydown=${{ handleEvent: this.onGridActivate, capture: true }} @dblclick=${{ handleEvent: this.onGridActivate, capture: true }}></${dataGridTag}>`)}
      <${tabGroupTag} part="sheets" placement="bottom" aria-label=${this.host.text('xlsxEditorSheets')} .locale=${this.host.messageLocale} .strings=${this.element.strings}
        .active=${live(`sheet-${view.sheet.index}`)} @lr-tab-show=${(event: CustomEvent<{ name: string }>) => { this.showSheet(Number(event.detail.name.slice(6)), false); }}>
        ${names.map(({ name, index }) => staticHtml`<${tabTag} panel=${`sheet-${index}`}>${name}</${tabTag}>`)}
      </${tabGroupTag}>`;
  }
}
