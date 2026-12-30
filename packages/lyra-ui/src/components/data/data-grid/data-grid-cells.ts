import { holdFocus } from '../../../internal/control-focus-repair.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { columnValue } from './data-grid-processing.js';
import type { DataGridCellContextMenuDetail, DataGridColumn } from './data-grid-types.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { displayItemKey, ROW_CONTROL, arrayHasKey, isElementValue, VIRTUAL_OVERSCAN, type DataDisplayRow } from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridScroll, GridFocus } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelectionAccess } from './data-grid-io.js';

/** How long after a reported Shift+F10 the platform's own follow-up contextmenu is absorbed. */
const KEYBOARD_CONTEXT_MENU_WINDOW_MS = 1000;

const EDITOR = '[part~="cell-editor"]';

/** The part of a row that has the focus before an update. */
interface FocusedRowPart {
  readonly element: HTMLElement;
  readonly kind: 'cell' | 'control' | 'editor' | 'content';
  readonly rowKey: string;
  readonly position: number;
  readonly columnId: string | undefined;
  readonly rowsChanged: boolean;
  /** The selected text of an editor. Other inputs than text have none. */
  readonly selection: readonly [number, number, HTMLInputElement['selectionDirection']] | undefined;
}

function focusedRowPart(active: Element | null, rowsChanged: boolean): FocusedRowPart | undefined {
  const element = active as HTMLInputElement | null;
  const row = element?.closest<HTMLElement>('[data-virtual-item-key]');
  const kind = element?.hasAttribute('data-focus-cell') ? 'cell'
    : element?.matches(ROW_CONTROL) ? 'control'
    : element?.matches(EDITOR) ? 'editor'
    : element?.closest('[data-focus-cell]') ? 'content' : undefined;
  if (!element || !row || !kind) return undefined;
  const start = kind === 'editor' ? element.selectionStart : null;
  const end = kind === 'editor' ? element.selectionEnd : null;
  return {
    element,
    kind,
    rowKey: row.dataset['virtualItemKey']!,
    position: Number(row.dataset['visibleIndex']),
    columnId: element.closest<HTMLElement>('[data-column-id]')?.dataset['columnId'],
    rowsChanged,
    selection: typeof start === 'number' && typeof end === 'number' ? [start, end, element.selectionDirection] : undefined,
  };
}

/** Roving focus, keyboard navigation and delegated body-cell interactions. */
export class DataGridCells<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly scroll: GridScroll,
    private readonly cursor: GridFocus<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelectionAccess<Row>,
  ) {}

  /** Display version and focused key from the last render, so roving focus follows identity lazily. */
  renderedDisplayVersion?: object;
  #renderedFocusedRow = -1;
  #renderedFocusedKey?: string;
  #renderedColumns?: ReadonlyArray<{ readonly id: string }>;
  #renderedRowKey?: unknown;
  /** Set when a refresh re-derived the rows while a body cell held focus; consumed in `updated()`. */
  restoreCellFocus = false;
  #focusedBefore?: FocusedRowPart;

  detach(): void {
    this.renderedDisplayVersion = undefined;
    this.#renderedFocusedRow = -1;
    this.#renderedFocusedKey = undefined;
    this.#renderedColumns = undefined;
  }

  /**
   * Keep the roving cell on the same row key and column id across refreshes without forcing eager
   * materialization of every off-screen display row.
   */
  followRovingCell(): void {
    const previousVer = this.renderedDisplayVersion;
    const ver = this.model.displayVersion;
    this.#focusedBefore = focusedRowPart(shadowFocusTarget(this.host), previousVer !== ver);
    if (previousVer && previousVer !== ver && this.cursor.row >= 0) {
      // Remap only positions from the previous display. A newer focus or edit already uses current
      // coordinates.
      if (this.#focusedRowVersion !== ver) {
        const current = this.model.displayItemAt(this.cursor.row);
        const key = this.cursor.row === this.#renderedFocusedRow ? this.#renderedFocusedKey : undefined;
        if (key !== undefined && (!current || displayItemKey(current) !== key)) {
          const index = (this.model.displayIndexes.get(key) ?? -1);
          if (index >= 0) this.cursor.row = index;
        }
      }
      const active = shadowFocusTarget(this.host);
      if (active?.getAttribute('role') === 'gridcell' && active.hasAttribute('data-focus-cell')) {
        this.restoreCellFocus = true;
      }
    }
    const previousColumns = this.#renderedColumns;
    const columns = this.model.visibleColumns;
    if (previousColumns && previousColumns !== columns) {
      const previousIndex = this.cursor.column;
      const id = previousColumns[previousIndex]?.id;
      const columnChanged = id !== undefined && columns[previousIndex]?.id !== id;
      if (columnChanged) {
        const index = columns.findIndex((entry) => entry.id === id);
        if (index >= 0) this.cursor.column = index;
      }
      const active = shadowFocusTarget(this.host);
      const role = active?.getAttribute('role');
      const focusCellActive =
        active?.hasAttribute('data-focus-cell') === true &&
        (role === 'columnheader' || role === 'gridcell');
      if (focusCellActive && (columnChanged || previousIndex >= columns.length)) {
        this.restoreCellFocus = true;
      }
    }
  }

  /** A row outside the window stays mounted only while it has focus. The tab stop must not leave with it. */
  keepTabStopMounted(): void {
    const { row } = this.cursor;
    if (row < 0 || this.restoreCellFocus || this.host.editingCell !== null) return;
    const { start, end } = this.viewport.virtualRange();
    if (row >= start && row < end) return;
    const focused = shadowFocusTarget(this.host)?.closest('[data-visible-index]');
    if (focused?.getAttribute('data-visible-index') !== String(row)) {
      this.cursor.setRowSilent(start && start + VIRTUAL_OVERSCAN);
    }
  }

  /** The column of the roving cell in a row: a group row has one spanning cell. */
  #columnIn(row: number): number {
    return this.model.displayItemAt(row)?.kind === 'group' ? 0 : this.cursor.column;
  }

  #focusedCellMatchesRoving(active: Element): boolean {
    if (!active.hasAttribute('data-focus-cell')) return false;
    const role = active.getAttribute('role');
    if (this.cursor.row < 0) {
      return (
        role === 'columnheader' &&
        active.getAttribute('data-column-position') === String(this.cursor.column)
      );
    }
    return (
      role === 'gridcell' &&
      active.getAttribute('data-row-position') === String(this.cursor.row) &&
      active.getAttribute('data-column-position') === String(this.#columnIn(this.cursor.row))
    );
  }

  /**
   * Where the row a body cell shows is displayed now, or -1 once it is gone. Data assigned by an earlier
   * listener of the same event already fills the positions while the cells still show the rows before it.
   */
  displayPositionOf(cell: HTMLElement): number {
    if (this.#renderedRowKey !== this.host.rowKey) return -1;
    const position = Number(cell.dataset['rowPosition']);
    const key = cell.closest<HTMLElement>('[data-virtual-item-key]')?.dataset['virtualItemKey'];
    const item = this.model.displayItemAt(position);
    if (key === undefined || (item && displayItemKey(item) === key)) return position;
    return this.model.displayIndexes.get(key) ?? -1;
  }

  readonly onBodyCellEvent = (event: Event): void => {
    let cell: HTMLElement | undefined;
    for (const node of event.composedPath()) {
      if (node === this.scroll.body) break;
      if (!isElementValue(node)) continue;
      if (node.localName === this.host.localName && node !== this.host) return;
      if (node.hasAttribute('data-row-position') && node.hasAttribute('data-column-id')) {
        // An earlier listener of the event can make the rows render anew, without this cell.
        if (node.isConnected && node.getRootNode() !== this.host.renderRoot) return;
        cell = node as HTMLElement;
        break;
      }
    }
    if (!cell) return;
    const current = this.displayPositionOf(cell);
    // Focus keeps its place when its row is gone. Every other event belongs to the row it was meant for.
    const rowPosition = current < 0 && event.type === 'focusin' ? Number(cell.dataset['rowPosition']) : current;
    const columnPosition = Number(cell.dataset['columnPosition']);
    const item = this.model.displayItemAt(rowPosition);
    const id = cell.dataset['columnId']!;
    const entry = this.model.columnIndex.get(id);
    if (!item || item.kind !== 'row' || !entry) return;
    if (event.type === 'focusin') {
      this.cursor.row = rowPosition;
      this.cursor.column = columnPosition;
      this.#renderedFocusedRow = rowPosition;
      this.#renderedFocusedKey = displayItemKey(item);
    } else if (event.type === 'click') {
      // The click that ends a selecting drag is not a cell activation.
      if (this.cursor.editor?.consumeDragClick(event)) return;
      this.onCellClick(event as MouseEvent, item, entry.column, id, rowPosition, cell);
    } else if (event.type === 'contextmenu') {
      const keyboard = this.#keyboardContextMenu;
      this.#keyboardContextMenu = undefined;
      // A pointer's secondary button is always its own request.
      if (keyboard && keyboard.cell === cell && (event as MouseEvent).button !== 2 &&
        event.timeStamp - keyboard.at < KEYBOARD_CONTEXT_MENU_WINDOW_MS) return;
      this.#emitCellContextMenu(event as MouseEvent, item, entry.column, id, rowPosition);
    } else if (event.type === 'keydown') {
      this.onGridKeyDown(event as KeyboardEvent, rowPosition, columnPosition, item, entry.column, id, cell);
    }
  };

  /** The cell an unprevented Shift+F10 just reported, absorbing the platform's follow-up event. */
  #keyboardContextMenu?: { readonly cell: EventTarget | null; readonly at: number };

  private onCellClick(
    event: MouseEvent,
    item: DataDisplayRow<Row>,
    column: DataGridColumn<Row>,
    columnIdValue: string,
    index: number,
    cell: EventTarget | null = event.currentTarget
  ): void {
    if (containsNestedInteractive(event, cell)) return;
    this.services.emit(
      'lr-cell-click',
      Object.freeze({
        rowKey: item.key,
        columnId: columnIdValue,
        column,
        value: columnValue(column, item.row),
        row: item.row,
        index,
      })
    );
  }

  #emitCellContextMenu(
    originalEvent: MouseEvent | KeyboardEvent,
    item: DataDisplayRow<Row>,
    column: DataGridColumn<Row>,
    columnIdValue: string,
    index: number
  ): void {
    const detail: DataGridCellContextMenuDetail<Row> = Object.freeze({
      rowKey: item.key,
      columnId: columnIdValue,
      column,
      value: columnValue(column, item.row),
      row: item.row,
      index,
      originalEvent,
    });
    const emitted = this.services.emit('lr-cell-contextmenu', detail, {
      cancelable: true,
    });
    if (emitted.defaultPrevented) originalEvent.preventDefault();
  }

  focusCellGeneration = 0;
  /** The display version the roving row was last placed against by `focusCell()` or the editor. */
  #focusedRowVersion?: object;

  focusCell(row: number, column: number): void {
    const generation = ++this.focusCellGeneration;
    this.#focusedRowVersion = this.model.displayVersion;
    const previousRow = this.cursor.row;
    const previousColumn = this.cursor.column;
    const rowLimit = Math.max(-1, this.model.displayCount - 1);
    const columnLimit = Math.max(0, this.model.visibleColumns.length - 1);
    this.cursor.row = finiteInteger(row, this.cursor.row, -1, rowLimit);
    this.cursor.column = finiteInteger(
      column,
      this.cursor.column,
      0,
      columnLimit
    );
    let pendingScrollTop: number | undefined;
    if (this.cursor.row >= 0) {
      const selector = `[role="gridcell"][data-row-position="${this.cursor.row}"]`;
      if (!this.host.renderRoot.querySelector(selector)) {
        const top = this.viewport.visualOffsetForIndex(this.cursor.row);
        pendingScrollTop = top;
        this.scroll.top = top;
        if (this.scroll.body) this.scroll.body.scrollTop = top;
      }
    }
    if (
      pendingScrollTop === undefined &&
      this.cursor.row === previousRow &&
      this.cursor.column === previousColumn &&
      this.host.isConnected &&
      this.host.editingCell === null &&
      this.host.hasUpdated
    ) {
      const selector =
        this.cursor.row < 0
          ? `[role="columnheader"][data-column-position="${this.cursor.column}"][tabindex="0"]`
          : `[role="gridcell"][data-row-position="${this.cursor.row}"][data-column-position="${this.#columnIn(this.cursor.row)}"][tabindex="0"]`;
      const target = this.host.renderRoot?.querySelector<HTMLElement>(selector);
      if (target) {
        target.focus();
        return;
      }
    }
    const mayFocus = captureFocusContinuity(this.host);
    void this.host.updateComplete.then(() => {
      if (
        generation !== this.focusCellGeneration ||
        !mayFocus() ||
        this.host.editingCell !== null
      )
        return;
      // WebKit clamps early scroll writes to zero. Wait for the virtual spacer to commit, restore the
      // requested offset, then focus the materialized cell.
      if (pendingScrollTop !== undefined && this.scroll.body) {
        this.scroll.body.scrollTop = pendingScrollTop;
      }
      this.host.focus();
    });
  }

  /** First-cell treegrid keys follow the RTL-resolved inline direction. Inline end expands a tree row,
   * detail panel or group. Inline start collapses it or visits its parent. Unhandled arrows move
   * between cells. */
  private handleDisclosureKey(direction: number, rowPosition: number): boolean {
    if (this.model.isFlatDisplay && this.host.rowDetail === null) return false;
    const items = this.model.displayItems;
    const item = items[rowPosition];
    if (!item) return false;
    const expanded = arrayHasKey(this.host.expandedKeys, item.key);
    if (item.kind === 'group') {
      if ((direction > 0) !== expanded) {
        this.selection.toggleGroupExpanded(item);
        return true;
      }
    } else {
      const expandable =
        this.model.childrenFor(item.row).length > 0 || this.host.rowDetail !== null;
      if (expandable && (direction > 0) !== expanded) {
        this.selection.toggleRowExpanded(item, true);
        return true;
      }
    }
    if (direction > 0 || item.depth === 0) return false;
    // Pre-order places every nested tree row or group after its parent.
    let parent = rowPosition - 1;
    while (parent > 0 && items[parent]!.depth >= item.depth) parent -= 1;
    this.focusCell(parent, 0);
    return true;
  }

  /** Whether a non-collapsed text selection is live anywhere the native copy would take it from:
   *  composed ranges into this shadow tree, the shadow root's own selection where an engine exposes
   *  one, or the document selection. */
  hasTextSelection(): boolean {
    const root = this.host.shadowRoot as (ShadowRoot & { getSelection?: () => Selection | null }) | null;
    const selection = this.host.ownerDocument.getSelection() as
      | (Selection & { getComposedRanges?: (options: { shadowRoots: ShadowRoot[] }) => StaticRange[] })
      | null;
    try {
      if (root && selection?.getComposedRanges?.({ shadowRoots: [root] }).some((range) => !range.collapsed)) return true;
    } catch {
      // An engine with the older positional signature falls through to the checks below.
    }
    return [root?.getSelection?.(), selection].some(
      (candidate) => candidate != null && candidate.rangeCount > 0 && !candidate.isCollapsed
    );
  }

  onGridKeyDown(
    event: KeyboardEvent,
    rowPosition: number,
    columnPosition: number,
    item?: DataDisplayRow<Row>,
    column?: DataGridColumn<Row>,
    columnIdValue?: string,
    cell: EventTarget | null = event.currentTarget
  ): void {
    if (containsNestedInteractive(event, cell)) return;
    // An earlier listener's claim and an IME composition own their keys; a held Enter/Space
    // activates once.
    if (isHandledOrComposingKey(event)) return;
    if (isRepeatedActivationKey(event) && ['Enter', ' '].includes(event.key)) return;
    if (
      item && column && rowPosition >= 0 &&
      this.cursor.editor?.handleKey(event, rowPosition, columnPosition, item, column)
    ) return;
    const rtlMultiplier = this.services.effectiveDirection === 'rtl' ? -1 : 1;
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'a' &&
      this.host.selectionMode === 'multiple'
    ) {
      this.selection.selectCurrentPage(true);
      event.preventDefault();
      return;
    }
    // Copy selected rows only when there is no native text selection.
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'c' &&
      this.host.selectedRows.length > 0 &&
      !this.hasTextSelection()
    ) {
      this.host.copySelectedRows();
      event.preventDefault();
      return;
    }
    if (event.shiftKey && event.key === 'F10' && item && column && columnIdValue) {
      this.#emitCellContextMenu(event, item, column, columnIdValue, rowPosition);
      // An unprevented Shift+F10 can send a second contextmenu for the same cell.
      if (!event.defaultPrevented) this.#keyboardContextMenu = { cell, at: event.timeStamp };
      return;
    }
    const headerEntry = columnIdValue
      ? this.model.columnIndex.get(columnIdValue)
      : undefined;
    if (
      rowPosition < 0 &&
      columnIdValue &&
      headerEntry &&
      (this.host.reorderable || headerEntry.column.movable) &&
      event.shiftKey &&
      !event.altKey &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      const delta = (event.key === 'ArrowRight' ? 1 : -1) * rtlMultiplier;
      this.tracks.moveColumn(columnIdValue, delta, true);
      event.preventDefault();
      return;
    }
    // Leave Alt and Ctrl/Cmd shortcuts to the browser except Ctrl/Cmd+Home/End for grid corners.
    // Separators handle column resizing.
    if (event.altKey) return;
    if ((event.ctrlKey || event.metaKey) && event.key !== 'Home' && event.key !== 'End') return;
    if (
      rowPosition >= 0 &&
      columnPosition === 0 &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      this.handleDisclosureKey(
        (event.key === 'ArrowRight' ? 1 : -1) * rtlMultiplier,
        rowPosition
      )
    ) {
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const delta = (event.key === 'ArrowRight' ? 1 : -1) * rtlMultiplier;
      this.focusCell(rowPosition, columnPosition + delta);
      event.preventDefault();
    } else if (event.key === 'ArrowUp') {
      this.focusCell(rowPosition - 1, columnPosition);
      event.preventDefault();
    } else if (event.key === 'ArrowDown') {
      this.focusCell(rowPosition + 1, columnPosition);
      event.preventDefault();
    } else if (event.key === 'Home') {
      this.focusCell(event.ctrlKey || event.metaKey ? -1 : rowPosition, 0);
      event.preventDefault();
    } else if (event.key === 'End') {
      this.focusCell(
        event.ctrlKey || event.metaKey
          ? this.model.displayCount - 1
          : rowPosition,
        this.model.visibleColumns.length - 1
      );
      event.preventDefault();
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const delta =
        event.key === 'PageDown'
          ? this.model.safePageSize || 10
          : -(this.model.safePageSize || 10);
      this.focusCell(rowPosition + delta, columnPosition);
      event.preventDefault();
    } else if (event.key === 'Enter') {
      if (rowPosition < 0 && columnIdValue)
        this.tracks.activateSort(columnIdValue, event.shiftKey);
      else if (item && column && columnIdValue)
        this.services.emit(
          'lr-cell-click',
          Object.freeze({
            rowKey: item.key,
            columnId: columnIdValue,
            column,
            value: columnValue(column, item.row),
            row: item.row,
            index: rowPosition,
          })
        );
      event.preventDefault();
    } else if (event.key === ' ' && item) {
      if (this.selection.canSelect(item.row)) {
        const selected = !arrayHasKey(this.host.selectedKeys, item.key);
        this.selection.setRowSelected(item, selected, event as unknown as MouseEvent);
        event.preventDefault();
      }
    } else if (event.key === ' ' && rowPosition >= 0) {
      const group = this.model.displayItemAt(rowPosition);
      if (group?.kind === 'group' && this.host.selectionMode === 'multiple') {
        const eligible = group.rows.filter((row) => this.selection.canSelect(row));
        if (eligible.length > 0) {
          const allSelected = eligible.every((row) =>
            arrayHasKey(
              this.host.selectedKeys,
              this.model.keyForRow(row)
            )
          );
          this.selection.setGroupSelected(group, !allSelected);
          event.preventDefault();
        }
      }
    }
  }

  /** The row of a focused cell or row control, or of an editor that the update dropped, or -1. Rows that
   *  are created again must include it, even out of view. A row control does not move the roving position. */
  get rowToKeep(): number {
    const before = this.#focusedBefore;
    if (!before || before.rowsChanged || (before.kind === 'editor' && before.element.isConnected)) return -1;
    return before.kind === 'control' ? before.position : this.cursor.row;
  }

  restoreFocus(): void {
    const before = this.#focusedBefore;
    const restoreCell = this.restoreCellFocus;
    this.#focusedBefore = undefined;
    this.restoreCellFocus = false;
    if (!this.host.isConnected || !mayRestoreHostFocus(this.host)) return;
    // A failed refresh can replace the body without changing the rows in the model.
    if (before && ((this.host.error && !this.host.loading) || !this.model.displayCount || !this.model.visibleColumns.length)) {
      if (shadowFocusTarget(this.host)) return;
      const table = this.host.renderRoot.querySelector<HTMLElement>('[part="table"]');
      const stop = table?.querySelector<HTMLElement>('[role="columnheader"][tabindex="0"]');
      if (table) (stop ?? holdFocus(table)).focus({ preventScroll: true });
      return;
    }
    if (before) this.#refocusReplacedElement(before);
    if (restoreCell) {
      const active = shadowFocusTarget(this.host);
      // Restore lost focus and correct focus left at an old unkeyed slot after reorder or removal.
      if (!active || (active.hasAttribute('data-focus-cell') && !this.#focusedCellMatchesRoving(active))) {
        this.focusCell(this.cursor.row, this.cursor.column);
      }
    }
  }

  /** An update can give the focused part of a row a new element, for example when a column gets a
   *  formatter or is pinned, or give its element to another row. The focus then goes to the same part of
   *  the same row, unless the app or the user moved it meanwhile. */
  #refocusReplacedElement(before: FocusedRowPart): void {
    const { element, kind, rowKey, selection } = before;
    const active = shadowFocusTarget(this.host);
    if (active && active !== element) return;
    if ((this.host.editingCell !== null) !== (kind === 'editor')) return;
    const sameRow = `[data-virtual-item-key="${CSS.escape(rowKey)}"]`;
    // A button can stay in a slot now used by another row or column. Return to the cell
    // without putting a different action under the next key press.
    if (active && element.closest(sameRow) && (kind !== 'content' ||
        element.closest<HTMLElement>('[data-column-id]')?.dataset['columnId'] === before.columnId)) return;
    if (kind === 'content') {
      this.#focusRowPlace(before, sameRow);
      return;
    }
    if (kind === 'cell') {
      // The roving position decides for a cell. A move to another row is already on its way there.
      const item = this.model.displayItemAt(this.cursor.row);
      if (element.isConnected || !item || displayItemKey(item) !== rowKey) return;
    }
    const part = kind === 'control' ? ROW_CONTROL
      : kind === 'editor' ? `[data-column-id="${CSS.escape(before.columnId ?? '')}"] ${EDITOR}`
      : `[data-focus-cell][data-column-position="${this.#columnIn(this.cursor.row)}"]`;
    const target = this.host.renderRoot.querySelector<HTMLInputElement>(`${sameRow} ${part}`);
    if (target) {
      // The row can be mounted outside the visible part, where the focus must not scroll to it.
      target.focus({ preventScroll: true });
      // The new editor can be of a kind without a text selection.
      if (selection && typeof target.selectionStart === 'number') target.setSelectionRange(selection[0], selection[1], selection[2] ?? undefined);
    } else if (kind === 'control') {
      this.#focusRowPlace(before, sameRow);
    }
  }

  /** Follow the row, or keep its place when it is gone. Changing the tab stop can schedule an update. */
  #focusRowPlace(before: FocusedRowPart, sameRow: string): void {
    const generation = this.focusCellGeneration;
    queueMicrotask(() => {
      if (!this.host.isConnected || generation !== this.focusCellGeneration || this.host.editingCell !== null ||
          !mayRestoreHostFocus(this.host, before.element)) return;
      // The focused row stays mounted even out of view. Focus it before the next update
      // can move the tab stop back to the visible rows.
      const known = this.model.displayIndexes.get(before.rowKey);
      if (!before.rowsChanged) {
        const cell = this.host.renderRoot.querySelector<HTMLElement>(
          `${sameRow} [data-focus-cell][data-column-position="${this.#columnIn(known ?? -1)}"]`,
        );
        if (cell) {
          cell.focus({ preventScroll: true });
          return;
        }
      }
      const row = known ?? Math.min(before.position, this.model.displayCount - 1);
      const column = before.columnId === undefined ? -1 : this.model.visibleColumns.findIndex(({ id }) => id === before.columnId);
      this.focusCell(row, column < 0 ? this.cursor.column : column);
    });
  }

  recordRender(): void {
    this.renderedDisplayVersion = this.model.displayVersion;
    this.#renderedFocusedRow = this.cursor.row;
    const focused = this.cursor.row >= 0 ? this.model.displayItemAt(this.cursor.row) : undefined;
    this.#renderedFocusedKey = focused ? displayItemKey(focused) : undefined;
    this.#renderedColumns = this.model.visibleColumns;
    this.#renderedRowKey = this.host.rowKey;
  }

  setEditingFocus(row: number, column: number): void {
    this.focusCellGeneration += 1;
    this.#focusedRowVersion = this.model.displayVersion;
    this.cursor.row = row;
    this.cursor.column = column;
  }
}
