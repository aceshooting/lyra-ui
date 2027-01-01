import { nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import type { LyraTextarea } from '@aceshooting/lyra-ui/components/forms/textarea/textarea.class.js';
import type { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { ownDataRecord } from '../shared/own-data-record.js';
import { xlsxCellName } from './address.js';
import { storedErrors } from './cell-input.js';
import type { Localize } from './editor-chrome.js';
import { shiftFormula } from './formula-tokens.js';
import {
  copyTextForCell, hasActiveTextSelection, parseHtmlTable, parseTsv, sameCellValue, serializeHtmlTable, serializeTsv, writeClipboardText,
} from './editor-clipboard.js';
import { columnOf, SheetView, type GridPosition, type GridRow, type SheetGrid } from './editor-grid.js';
import { dataGridTag, tabGroupTag, tabTag, textareaTag } from './editor-tags.js';
import { refused, XLSX_LIMITS, type SessionLimits } from './limits.js';
import type { XlsxCellValue, XlsxEditResult, XlsxRange, XlsxRefusalCode, XlsxResult, XlsxRevision, XlsxSession, XlsxSheet, XlsxSnapshot } from './types.js';

/** Narrow element surface required by `EditorCells` without importing `LyraXlsxEditor`. */
export type CellsElement = Pick<
  LyraElement,
  'isConnected' | 'ownerDocument' | 'renderRoot' | 'shadowRoot' | 'updateComplete' | 'strings' | 'requestUpdate'
> & {
  activeSheet: number;
  readonly readonly: boolean;
  readonly withoutFormulaBar: boolean;
};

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

/** The cells last copied or cut here, with the sheet row and column of each. */
interface CopiedCells {
  readonly tsv: string;
  /** Undefined for a hidden formula. */
  readonly values: readonly (readonly (XlsxCellValue | undefined)[])[];
  readonly texts: readonly (readonly string[])[];
  readonly rows: readonly number[];
  readonly columns: readonly number[];
  readonly cut: boolean;
}
/** One cell of a paste, a cut or a clear: typed text, a value, or the reason why it cannot be changed. */
type BatchEntry = GridPosition & { readonly text?: string; readonly value?: XlsxCellValue; readonly refusal?: XlsxRefusalCode };

const announceDelay = 250;
const isComposing = (event: KeyboardEvent): boolean => event.isComposing || event.keyCode === 229;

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
  private cutToken = 0;
  private clipboard: CopiedCells | null = null;
  private announceTimer: { readonly view: Window; readonly id: number } | null = null;
  private clickTimer: { readonly view: Window; readonly id: number } | null = null;

  constructor(private readonly element: CellsElement, private readonly host: CellsHost) {}

  reset(): void {
    this.unfollow();
    this.view = this.range = this.draft = this.editError = this.clipboard = null;
    this.viewKey = this.lastSelection = '';
    this.places.clear();
    this.revealing++;
    this.cutToken++;
    this.cancelAnnouncement();
    this.cancelClick();
  }
  private unfollow(): void {
    this.followed?.removeEventListener('focusin', this.onGridFocus as EventListener);
    this.followed = null;
  }
  /** Follow the focus inside a new grid. A move between two cells is not seen outside the grid's own root. */
  follow(): void {
    const root = this.grid?.shadowRoot ?? null;
    if (root === this.followed) return;
    this.unfollow();
    if (!root) return;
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

  private commitChanges(source: XlsxCellEditSource, session: XlsxSession, view: SheetView, revision: XlsxRevision, changes: readonly XlsxCellChange[]): boolean {
    const sheet = view.sheet.index;
    const detail: XlsxCellEditDetail = Object.freeze({ source, sheet, changes: Object.freeze(changes) });
    const current = () => this.element.isConnected && this.host.session === session && this.view === view;
    if (!this.host.requestEdit(detail) || !current()) return false;
    // The application may have changed `readonly` since the last render, also in its answer to the request.
    session.setReadOnly(this.element.readonly);
    if (!current()) return false;
    const editResult = session.setCells(changes.map(({ row, column, value }) => ({ sheet, row, column, value })), { expectedRevision: revision });
    if (!this.element.isConnected || this.host.session !== session) return false;
    const result = this.applied(editResult);
    if (!result.ok) { this.refuse(this.host.refusalText(result.code)); return false; }
    this.cutToken++;
    this.host.edited(detail);
    if (this.element.isConnected && this.host.session === session && changes.length > 1) {
      this.host.announce(this.host.text('xlsxEditorCellsChanged', { count: this.host.count(changes.length) }));
    }
    return true;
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
    return this.commitChanges(source, session, view, revision, changes);
  }

  travel(command: 'undo' | 'redo'): void {
    const { session } = this.host;
    this.settle();
    if (!session || !this.element.isConnected || this.host.session !== session) return;
    session.setReadOnly(this.element.readonly);
    if (!this.element.isConnected || this.host.session !== session) return;
    const editResult = session[command]();
    if (!this.element.isConnected || this.host.session !== session) return;
    const result = this.applied(editResult);
    if (!result.ok) { if (result.code !== 'not-ready') this.refuse(this.host.refusalText(result.code)); return; }
    this.cutToken++;
    this.host.announce(this.host.text(command === 'undo' ? 'xlsxEditorUndo' : 'xlsxEditorRedo'));
    const { cells } = result.value, here = this.view?.sheet.index;
    // Show the change when all of it is on another sheet.
    if (cells.length && !cells.some(({ sheet }) => sheet === here)) this.showSheet(cells[0]!.sheet, false);
  }

  /** Apply text that is still in an open field. Text that is refused is dropped with its reason, as when focus leaves the field. */
  settle(): void {
    const { session } = this.host, { grid } = this;
    if (grid?.editingCell && !grid.stopEditing()) grid.stopEditing({ cancel: true });
    if (!this.element.isConnected || this.host.session !== session) return;
    this.commitDraft(true);
  }
  /**
   * Apply open text before a save, but leave a field that has focus as it is: somebody may be typing. Text that is refused
   * stays in its field, so a save never drops any.
   */
  settleForSave(): void {
    const { session } = this.host, { grid } = this;
    if (grid?.editingCell && !grid.shadowRoot?.activeElement?.matches('[part~="cell-editor"]')) grid.stopEditing();
    if (!this.element.isConnected || this.host.session !== session) return;
    if (this.element.shadowRoot?.activeElement?.getAttribute('part') !== 'formula-input') this.commitDraft(false);
  }

  // ---- Formula bar -----------------------------------------------------------------------------

  private commitDraft(dropOnFailure = true): boolean {
    const { draft, view } = this;
    if (!draft) return true;
    this.draft = null;
    this.element.requestUpdate();
    if (!view || draft.text === view.read(draft.row, draft.column).editText) return true;
    const ok = this.propose('formula-bar', [draft]);
    if (!ok && !dropOnFailure && this.draft === null && this.view === view && this.element.isConnected &&
      this.active.row === draft.row && this.active.column === draft.column) {
      this.draft = draft;
      this.element.requestUpdate();
    }
    return ok;
  }
  private readonly onFormulaInput = (event: Event): void => {
    this.draft = { ...(this.draft ?? this.active), text: (event.currentTarget as LyraTextarea).value };
    this.editError = null;
    this.element.requestUpdate();
  };
  private readonly onFormulaBlur = (): void => {
    // A window switch keeps the text.
    if (this.element.ownerDocument.hasFocus()) this.commitDraft(true);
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
    } else if (!this.commitDraft(false)) { event.preventDefault(); return; }
    event.preventDefault();
    void this.show(true);
  };

  // ---- Grid ------------------------------------------------------------------------------------

  private get grid(): SheetGrid | null { return this.element.renderRoot?.querySelector<SheetGrid>('[part="grid"]') ?? null; }
  private get rem(): number {
    const view = this.element.ownerDocument.defaultView, size = view ? Number.parseFloat(view.getComputedStyle(this.element.ownerDocument.documentElement).fontSize) : 0;
    return Number.isFinite(size) && size > 0 ? size : 16;
  }

  /** The sheet that `activeSheet` stands for: the nearest one, or the first when it is no whole number. */
  get wantedSheet(): number {
    const sheets = this.host.session?.sheets(), { activeSheet } = this.element;
    return sheets?.ok && Number.isSafeInteger(activeSheet) ? Math.max(0, Math.min(sheets.value.length - 1, activeSheet)) : 0;
  }
  /** Build the rows and columns for the active sheet, or extend them after an edit past their end. */
  syncView(): void {
    const { session } = this.host, sheets = session?.sheets(), revision = this.host.snapshot?.revision;
    if (!session || !sheets?.ok || !sheets.value.length || !revision) { this.view = null; this.viewKey = ''; return; }
    const wanted = this.wantedSheet;
    if (wanted !== this.element.activeSheet) this.element.activeSheet = wanted;
    const sheet = sheets.value[wanted]!, moved = this.view?.sheet.index !== wanted;
    const pinned = !this.width || !SheetView.tooWide(sheet, this.width, this.rem), key = [revision.documentId, wanted, this.host.locale, pinned].join(' ');
    if (key === this.viewKey && this.view) { this.view.extendRows(sheet); this.view.extendColumns(sheet); return; }
    const shown = moved ? null : this.view!.end;
    this.view = new SheetView(session, sheet, this.limits, { rowLabel: () => this.host.text('xlsxEditorRow'), refusal: this.host.refusalText, rem: () => this.rem }, pinned);
    this.viewKey = key;
    if (moved) {
      this.active = this.places.get(wanted) ?? this.view.firstCell;
      this.range = this.draft = this.editError = null;
    }
    // Undo can leave the active cell past the end of the sheet, so the new view reaches as far as the old one.
    this.view.growTo(shown ?? this.active);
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
    // This render measures the rows again, which can move the cell out of view.
    await new Promise(resolve => { grid.ownerDocument.defaultView?.requestAnimationFrame(resolve); });
    if (current()) await view.reveal(grid, this.active, current, this.host.rtl);
  }

  showSheet(sheet: number, focus: boolean): void {
    const { session } = this.host, sheets = session?.sheets();
    if (!session || !sheets?.ok || !sheets.value[sheet] || sheet === this.element.activeSheet) return;
    this.settle();
    if (!this.element.isConnected || this.host.session !== session) return;
    const currentSheets = session.sheets();
    if (!currentSheets.ok || !currentSheets.value[sheet] || sheet === this.element.activeSheet) return;
    this.element.activeSheet = sheet;
    this.syncView();
    this.cutToken++;
    const { name } = currentSheets.value[sheet];
    this.host.announce(this.host.text('xlsxEditorSheetShown', { sheet: name }));
    this.host.sheetChanged({ sheet, name });
    if (!this.element.isConnected || this.host.session !== session || this.element.activeSheet !== sheet) return;
    this.selectionMoved();
    void this.show(focus);
  }

  selectRange(range: XlsxRange): XlsxResult<void> {
    const own = ownDataRecord(range) as unknown as XlsxRange | null, { session } = this.host, sheets = session?.sheets();
    if (!session || !sheets?.ok) return refused('not-ready');
    // Both corners are read and checked for visibility before settling or changing the active sheet.
    if (!own || !session.readCells({ ...own, endRow: own.startRow, endColumn: own.startColumn }).ok || !session.readCells({ ...own, startRow: own.endRow, startColumn: own.endColumn }).ok ||
      own.endRow < own.startRow || own.endColumn < own.startColumn) return refused('invalid-option');
    const targetSheet = sheets.value[own.sheet];
    const position = { row: own.startRow, column: own.startColumn }, end = { row: own.endRow, column: own.endColumn };
    if (!targetSheet || !this.offers(targetSheet, position) || !this.offers(targetSheet, end)) return refused('invalid-option');
    this.settle();
    if (!this.element.isConnected || this.host.session !== session) return refused('not-ready');
    const currentSheets = session.sheets(), currentSheet = currentSheets.ok ? currentSheets.value[own.sheet] : undefined;
    if (!currentSheet || !this.offers(currentSheet, position) || !this.offers(currentSheet, end)) return refused('invalid-option');
    this.element.activeSheet = own.sheet;
    this.syncView();
    if (!this.view?.include(currentSheet, position) || !this.view.include(currentSheet, end)) return refused('invalid-option');
    this.element.requestUpdate();
    this.setActive(position);
    this.range = own.startRow === own.endRow && own.startColumn === own.endColumn ? null : Object.freeze({ ...own });
    this.lastSelection = JSON.stringify(this.selection);
    void this.show(this.gridHasFocus, true);
    return Object.freeze({ ok: true, value: undefined });
  }
  /** Whether a cell of `sheet` can be selected: the grid shows it, or grows to it. */
  private offers(sheet: XlsxSheet, { row, column }: GridPosition): boolean {
    return (this.view?.sheet.index === sheet.index && this.view.shows(row, column)) || SheetView.isVisible(sheet, this.limits, row, column);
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
  private cancelClick(): void {
    const { clickTimer } = this;
    this.clickTimer = null;
    clickTimer?.view.clearTimeout(clickTimer.id);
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
    const owner = this.element.ownerDocument.defaultView;
    this.cancelClick();
    if (!owner) return;
    this.clickTimer = { view: owner, id: owner.setTimeout(() => {
      this.clickTimer = null;
      if (this.view !== view || !this.element.isConnected) return;
      this.range = view.sheetRange({ anchor: { rowKey, columnId }, focus: { rowKey, columnId } })!.range;
      grid.cellRange = view.gridRange(this.range);
      this.selectionMoved();
    }) };
  };

  private readonly onGridEditRequest = (event: CustomEvent<{ source: string; changes: readonly { row: GridRow; columnId: string; value: unknown }[] }>): void => {
    event.preventDefault();
    const { source, changes } = event.detail;
    this.propose(source as XlsxCellEditSource, changes.map(({ row: { row }, columnId, value }) => ({ row, column: columnOf(columnId), text: String(value) })));
  };
  /** The grid announces the first reason itself and shows it in an open field; keep the reason visible here. */
  private readonly onGridEditInvalid = (event: CustomEvent<{ rejected: readonly { message: string }[] }>): void => {
    const { rejected } = event.detail, reason = rejected[0]?.message ?? '';
    this.editError = rejected.length > 1 ? this.host.text('xlsxEditorCellsRefused', { count: this.host.count(rejected.length), reason }) : reason;
    this.element.requestUpdate();
  };

  private get canEditSheet(): boolean { return this.host.snapshot?.status === 'ready' && !this.element.readonly && !this.view?.sheet.readOnlyReason; }
  private sheetRefusalReason(): XlsxRefusalCode {
    if (this.host.snapshot?.status !== 'ready') return 'not-ready';
    if (this.element.readonly) return 'read-only';
    return this.view?.sheet.readOnlyReason ?? 'read-only';
  }

  private applyBatch(
    source: 'paste' | 'cut' | 'clear',
    session: XlsxSession,
    view: SheetView,
    revision: XlsxRevision,
    entries: readonly BatchEntry[],
  ): boolean {
    if (!this.canEditSheet) { this.refuse(this.host.refusalText(this.sheetRefusalReason())); return false; }
    if (entries.length > XLSX_LIMITS.edits) { this.refuse(this.host.refusalText('resource-limit')); return false; }
    const sheet = view.sheet.index;
    const accepted: XlsxCellChange[] = [], rejected: XlsxRefusalCode[] = [];
    for (const entry of entries) {
      const { row, column } = entry;
      const reason = session.can({ sheet, row, column }).reason ?? entry.refusal;
      if (reason) { rejected.push(reason); continue; }
      let nextValue: XlsxCellValue;
      if (entry.text !== undefined) {
        const interpreted = session.interpretInput({ sheet, row, column }, entry.text);
        if (!interpreted.ok) { rejected.push(interpreted.code); continue; }
        nextValue = interpreted.value;
      } else {
        const candidate = entry.value ?? null;
        if (candidate && typeof candidate === 'object' && 'formula' in candidate) {
          const interpreted = session.interpretInput({ sheet, row, column }, `=${candidate.formula}`);
          if (!interpreted.ok) { rejected.push(interpreted.code); continue; }
          nextValue = interpreted.value;
        } else if (candidate && typeof candidate === 'object' && 'error' in candidate && !storedErrors.has(candidate.error)) {
          // The session takes a batch as a whole, so an error it cannot store must not reach it.
          rejected.push('invalid-option'); continue;
        } else nextValue = candidate;
      }
      const previousValue = view.read(row, column).cell?.value ?? null;
      if (sameCellValue(previousValue, nextValue)) continue;
      accepted.push(Object.freeze({ row, column, previousValue, value: nextValue }));
    }
    const refusalMessage = rejected.length
      ? rejected.length > 1
        ? this.host.text('xlsxEditorCellsRefused', { count: this.host.count(rejected.length), reason: this.host.refusalText(rejected[0]!) })
        : this.host.refusalText(rejected[0]!)
      : null;
    if (!accepted.length) {
      if (refusalMessage) this.refuse(refusalMessage);
      return false;
    }
    const ok = this.commitChanges(source, session, view, revision, accepted);
    if (refusalMessage && this.element.isConnected && this.host.session === session && this.view === view && (ok || !this.editError)) {
      this.refuse(refusalMessage);
    }
    return ok;
  }

  private clearPositions(source: 'cut' | 'clear', session: XlsxSession, view: SheetView, revision: XlsxRevision, rows: readonly number[], columns: readonly number[]): boolean {
    if (rows.length * columns.length > XLSX_LIMITS.edits) { this.refuse(this.host.refusalText('resource-limit')); return false; }
    const entries: (GridPosition & { readonly value: null })[] = [];
    for (const row of rows) for (const column of columns) entries.push({ row, column, value: null });
    return this.applyBatch(source, session, view, revision, entries);
  }

  /** Clears the copied cells. Until that is accepted they count as copied, so their formulas follow a paste. */
  private cutCopied(copied: CopiedCells, session: XlsxSession, view: SheetView, revision: XlsxRevision): void {
    if (this.clearPositions('cut', session, view, revision, copied.rows, copied.columns) && this.clipboard === copied) this.clipboard = { ...copied, cut: true };
  }

  private buildCopyData(view: SheetView, rows: readonly number[], columns: readonly number[]): CopiedCells {
    const texts: string[][] = [], values: (XlsxCellValue | undefined)[][] = [];
    for (const row of rows) {
      const textRow: string[] = [], valueRow: (XlsxCellValue | undefined)[] = [];
      for (const column of columns) {
        const cell = view.read(row, column).cell;
        textRow.push(copyTextForCell(cell));
        valueRow.push(cell?.formulaHidden ? undefined : (cell?.value ?? null));
      }
      texts.push(textRow);
      values.push(valueRow);
    }
    return { tsv: serializeTsv(texts), values, texts, rows, columns, cut: false };
  }

  private pasteEntries(
    view: SheetView,
    textRows: readonly (readonly string[])[],
    copied?: CopiedCells,
  ): BatchEntry[] | XlsxRefusalCode {
    if (!textRows.length || !textRows.some(row => row.length > 0)) return [];
    const entries: BatchEntry[] = [];
    const selection = this.selection;
    const makeEntry = (row: number, column: number, r: number, c: number): BatchEntry => {
      const internal = copied?.values[r]?.[c];
      if (!copied || internal === undefined) return { row, column, text: textRows[r]![c]! };
      if (copied.cut || !internal || typeof internal !== 'object' || !('formula' in internal)) return { row, column, value: internal };
      // The references of a copied formula follow it, as in a spreadsheet program. One that would leave the sheet has no text.
      const formula = shiftFormula(internal.formula, row - copied.rows[r]!, column - copied.columns[c]!);
      return formula === null ? { row, column, refusal: 'invalid-option' } : { row, column, value: { formula } };
    };
    if (textRows.length === 1 && textRows[0]!.length === 1) {
      const { rows, columns } = view.selectedPositions(selection);
      if (rows.length * columns.length > XLSX_LIMITS.edits) return 'resource-limit';
      for (const row of rows) for (const column of columns) entries.push(makeEntry(row, column, 0, 0));
      return entries;
    }
    const { startRow, startColumn } = selection;
    if (!view.shows(startRow, startColumn)) return [];
    if (textRows.reduce((sum, line) => sum + line.length, 0) > XLSX_LIMITS.edits) return 'resource-limit';
    // The pasted area can end after the grid, which grows once the edit is accepted. Past the last row or column a sheet can have, nothing is pasted.
    const area = view.visibleFrom(startRow, startColumn, textRows.length, textRows.reduce((most, line) => Math.max(most, line.length), 0));
    if (!area) return 'invalid-option';
    textRows.forEach((line, r) => { line.forEach((_, c) => { entries.push(makeEntry(area.rows[r]!, area.columns[c]!, r, c)); }); });
    return entries;
  }

  private paste(
    session: XlsxSession,
    view: SheetView,
    revision: XlsxRevision,
    textRows: readonly (readonly string[])[],
    copied?: CopiedCells,
  ): void {
    const entries = this.pasteEntries(view, textRows, copied);
    if (typeof entries === 'string') this.refuse(this.host.refusalText(entries));
    else this.applyBatch('paste', session, view, revision, entries);
  }

  private ownsClipboard(event: ClipboardEvent): boolean {
    const { view, grid } = this;
    if (event.defaultPrevented || !view || !grid || !this.host.session || grid.editingCell) return false;
    const path = event.composedPath();
    for (const node of path) {
      if (node === grid) break;
      const el = node as Partial<HTMLElement>;
      if (el.localName === 'input' || el.localName === 'textarea' || el.isContentEditable) return false;
    }
    if (event.type !== 'paste' && hasActiveTextSelection(this.element.ownerDocument, grid.shadowRoot)) return false;
    if (path.includes(grid)) return true;
    if (!this.gridHasFocus) return false;
    return !path.some(node => (node as Partial<Element>).localName === grid.localName && node !== grid);
  }

  readonly onClipboardEvent = (event: ClipboardEvent): void => {
    if (!this.ownsClipboard(event) || !event.clipboardData) return;
    const { view } = this, { session } = this.host, revision = session?.snapshot().revision;
    if (!view || !session || !revision) return;
    // Keyboard navigation can focus a heading without selecting a range. The last active
    // sheet cell is then unrelated, and a multi-cell paste must not spill past the row number.
    const focused = this.grid?.shadowRoot?.activeElement;
    if (!this.range && focused && (focused.getAttribute('role') === 'columnheader' || view.positionFrom([focused])?.column === -1)) {
      if (event.type === 'paste') event.preventDefault();
      return;
    }
    if (event.type === 'paste') {
      event.preventDefault();
      if (!this.canEditSheet) { this.refuse(this.host.refusalText(this.sheetRefusalReason())); return; }
      const text = event.clipboardData.getData('text/plain');
      if (text !== '') {
        // The clipboard of the system may change the line ends.
        if (this.clipboard && text.replaceAll('\r\n', '\n') === this.clipboard.tsv.replaceAll('\r\n', '\n')) {
          this.paste(session, view, revision, this.clipboard.texts, this.clipboard);
          return;
        }
        const parsed = parseTsv(text, XLSX_LIMITS.edits + 1);
        if (parsed.tooMany) { this.refuse(this.host.refusalText('resource-limit')); return; }
        this.paste(session, view, revision, parsed.rows);
        return;
      }
      const html = event.clipboardData.getData('text/html');
      if (html !== '') {
        const parsed = parseHtmlTable(html, this.element.ownerDocument, XLSX_LIMITS.edits + 1);
        if (parsed.tooMany) { this.refuse(this.host.refusalText('resource-limit')); return; }
        this.paste(session, view, revision, parsed.rows);
      }
      return;
    }
    const cut = event.type === 'cut';
    if (cut && !this.canEditSheet) {
      event.preventDefault();
      this.refuse(this.host.refusalText(this.sheetRefusalReason()));
      return;
    }
    const { rows, columns } = view.selectedPositions(this.selection);
    if (!rows.length || !columns.length) return;
    if (rows.length * columns.length > XLSX_LIMITS.edits) {
      event.preventDefault();
      this.refuse(this.host.refusalText('resource-limit'));
      return;
    }
    const copied = this.clipboard = this.buildCopyData(view, rows, columns);
    event.clipboardData.setData('text/plain', copied.tsv);
    event.clipboardData.setData('text/html', serializeHtmlTable(copied.texts));
    event.preventDefault();
    if (cut) this.cutCopied(copied, session, view, revision);
    else this.announceCopy(true);
  };

  private announceCopy(ok: boolean): void {
    if (this.element.isConnected) this.host.announce(this.host.text(ok ? 'copied' : 'copyFailed'), !ok);
  }

  /** Before the grid sees a key or a double click. */
  private readonly onGridActivate = (event: KeyboardEvent | MouseEvent): void => {
    const { view, grid } = this, position = view?.positionFrom(event.composedPath());
    if (!view || !grid || !position || grid.editingCell || event.defaultPrevented) return;
    if ('key' in event) {
      if (isComposing(event)) return;
      const { key } = event, lower = key.length === 1 ? key.toLowerCase() : key;
      const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (command && (lower === 'c' || lower === 'x') && !hasActiveTextSelection(this.element.ownerDocument, grid.shadowRoot)) {
        if (position.column < 0 && !this.range) return;
        const { session } = this.host, revision = session?.snapshot().revision;
        if (!session || !revision) return;
        event.preventDefault();
        event.stopPropagation();
        const cut = lower === 'x';
        if (cut && !this.canEditSheet) { this.refuse(this.host.refusalText(this.sheetRefusalReason())); return; }
        const { rows, columns } = view.selectedPositions(this.selection);
        if (!rows.length || !columns.length) return;
        if (rows.length * columns.length > XLSX_LIMITS.edits) { this.refuse(this.host.refusalText('resource-limit')); return; }
        const previous = this.clipboard, copied = this.clipboard = this.buildCopyData(view, rows, columns);
        const cutToken = ++this.cutToken, { ownerDocument } = this.element;
        // A resize or another locale builds a new view of the same sheet.
        const isCurrent = (): boolean => this.clipboard === copied && this.element.isConnected &&
          this.element.ownerDocument === ownerDocument && this.host.session === session && this.view?.sheet.index === view.sheet.index;
        void writeClipboardText(ownerDocument, copied.tsv, isCurrent).then(ok => {
          const current = isCurrent();
          // The clipboard still holds the copy before.
          if (!ok && this.clipboard === copied) this.clipboard = previous;
          if (!current) return;
          if (!ok || !cut) { this.announceCopy(ok); return; }
          if (cutToken !== this.cutToken || session.snapshot().revision !== revision || this.grid?.editingCell) return;
          this.cutCopied(copied, session, this.view!, revision);
        });
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (key === 'Delete' || key === 'Backspace') {
        if (position.column < 0 && !this.range) return;
        const { session } = this.host, revision = session?.snapshot().revision;
        if (!session || !revision) return;
        event.preventDefault();
        event.stopPropagation();
        if (!this.canEditSheet) { this.refuse(this.host.refusalText(this.sheetRefusalReason())); return; }
        const { rows, columns } = view.selectedPositions(this.selection);
        this.clearPositions('clear', session, view, revision, rows, columns);
        return;
      }
    }
    if (position.column < 0) return;
    const key = 'key' in event ? event.key : '', shown = view.read(position.row, position.column);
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
      ${keyed(`${this.host.snapshot?.revision?.documentId ?? ''} ${view.sheet.index}`, staticHtml`<${dataGridTag} part="grid" size="xs" frame="plain" row-key="row" undo-limit="0" cell-selection
        .locale=${this.host.messageLocale} .strings=${this.element.strings} label=${this.host.text('xlsxEditorGrid', { sheet: view.sheet.name })}
        .maxRows=${XLSX_LIMITS.rows} .columns=${view.columns} .data=${view.rows} ?editable=${this.canEditSheet}
        @lr-cell-range-change=${this.onRangeChange} @lr-cell-click=${this.onCellClick}
        @lr-cell-edit-request=${this.onGridEditRequest} @lr-cell-edit-invalid=${this.onGridEditInvalid}
        @keydown=${{ handleEvent: this.onGridActivate, capture: true }} @dblclick=${{ handleEvent: this.onGridActivate, capture: true }}></${dataGridTag}>`)}
      <${tabGroupTag} part="sheets" placement="bottom" aria-label=${this.host.text('xlsxEditorSheets')} .locale=${this.host.messageLocale} .strings=${this.element.strings}
        .active=${live(`sheet-${view.sheet.index}`)} @lr-tab-show=${(event: CustomEvent<{ name: string }>) => { this.showSheet(Number(event.detail.name.slice(6)), false); }}>
        ${names.map(({ name, index }) => staticHtml`<${tabTag} panel=${`sheet-${index}`}>${name}</${tabTag}>`)}
      </${tabGroupTag}>`;
  }
}
