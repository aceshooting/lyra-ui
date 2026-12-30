import type { DataGridKey } from './data-grid-types.js';
import {
  DATA_GRID_TREE_DEPTH_LIMIT,
  freezeSnapshot,
  sameKeySet,
  arrayHasKey,
  type DataDisplayRow,
  type DataDisplayGroup,
} from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices } from './data-grid-projection.js';

/** Selection and expansion use the same canonical row identities as the displayed projection. */
export class DataGridSelection<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly model: DataGridProjection<Row>,
  ) {}

  /** Key of the row the last plain or shift click selected or cleared: the next shift range anchor. */
  private lastSelectedKey: DataGridKey | undefined;

  clearAnchor(): void {
    this.lastSelectedKey = undefined;
  }

  canSelect(row: Row): boolean {
    return this.model.selectionEnabled && (this.host.selectableRows?.(row) ?? true);
  }

  get pageSelection(): Array<{
    row: Row;
    key: DataGridKey;
  }> {
    return this.model.memoize(
      'pageSelectable',
      [
        this.model.pageRows,
        this.model.allSourceRows,
        this.model.epoch,
        this.host.childRows,
        this.host.selectable,
        this.host.selectableRows,
      ],
      () => this.#computeCurrentPageSelectableRows()
    );
  }

  pageSelectAllState(): { readonly total: number; readonly selected: number } {
    if (!this.host.childRows && !this.host.selectableRows && this.model.selectionEnabled) {
      if (this.model.isFlatDisplay) {
        const total = this.model.displayCount;
        const selectedKeys = this.host.selectedKeys;
        if (selectedKeys.length === 0 || total === 0) return { total, selected: 0 };
        return { total, selected: this.model.countSelectedInFlatPage(selectedKeys) };
      }
      const rows = this.model.pageRows;
      const total = Math.min(rows.length, this.services.rowLimit);
      const selectedKeys = this.host.selectedKeys;
      if (selectedKeys.length === 0 || total === 0) return { total, selected: 0 };
      return this.model.memoize('selectAllFlat', [rows, this.model.epoch, selectedKeys, total], () => {
        let selected = 0;
        for (let index = 0; index < total; index += 1) {
          if (arrayHasKey(selectedKeys, this.model.keyForRow(rows[index]!))) selected += 1;
        }
        return { total, selected };
      });
    }
    const items = this.pageSelection;
    const selected = this.model.memoize('selectAll', [items, this.host.selectedKeys], () =>
      items.filter(item => arrayHasKey(this.host.selectedKeys, item.key)).length
    );
    return { total: items.length, selected };
  }

  #computeCurrentPageSelectableRows(): Array<{
    row: Row;
    key: DataGridKey;
  }> {
    const rows = this.model.pageRows;
    const result: Array<{ row: Row; key: DataGridKey }> = [];
    if (this.host.childRows) {
      this.#visitSelectable(rows, 0, (key, row) => result.push({ row, key }));
    } else {
      const limit = Math.min(rows.length, this.services.rowLimit);
      for (let index = 0; index < limit; index += 1) {
        const row = rows[index]!;
        if (this.canSelect(row)) result.push({ row, key: this.model.keyForRow(row) });
      }
    }
    return result;
  }

  #visitDescendants(row: Row, visit: (key: DataGridKey) => void): void {
    this.#visitSelectable(this.model.canonicalMembers(this.model.childrenFor(row)), 1, visit);
  }

  /** Traverse canonical rows once, preserving source order even for shared or cyclic children. */
  #visitSelectable(roots: readonly Row[], depth: number, visit: (key: DataGridKey, row: Row) => void): void {
    const visited = new Set<Row>();
    const stack = roots.map(row => ({ row, depth })).reverse();
    while (stack.length > 0 && visited.size < this.services.rowLimit) {
      const current = stack.pop()!;
      if (visited.has(current.row)) continue;
      visited.add(current.row);
      if (this.canSelect(current.row)) visit(this.model.keyForRow(current.row), current.row);
      if (current.depth >= DATA_GRID_TREE_DEPTH_LIMIT) continue;
      const children = this.model.canonicalMembers(this.model.childrenFor(current.row));
      for (let index = children.length - 1; index >= 0; index -= 1) {
        const child = children[index]!;
        stack.push({ row: child, depth: current.depth + 1 });
      }
    }
  }

  setRowSelected(
    item: DataDisplayRow<Row>,
    selected: boolean,
    event?: MouseEvent
  ): void {
    if (!this.canSelect(item.row)) return;
    let affected: DataDisplayRow<Row>[] = [item];
    if (
      event?.shiftKey &&
      this.host.selectionMode === 'multiple' &&
      this.lastSelectedKey !== undefined
    ) {
      if (this.model.isFlatDisplay) {
        const range = this.model.flatSelectionRange(
          this.lastSelectedKey,
          item.key,
          (row) => this.canSelect(row),
        );
        if (range && range.length > 0) affected = range;
      } else {
        const { items: selectableItems, positions } = this.model.memoize('selectableDisplay',
          [this.model.displayItems, this.host.selectable, this.host.selectableRows], () => {
            const items = this.model.displayItems.filter((candidate): candidate is DataDisplayRow<Row> =>
              candidate.kind === 'row' && this.canSelect(candidate.row));
            return { items, positions: new Map(items.map((candidate, position) => [candidate.key, position])) };
          });
        const position = positions.get(item.key) ?? -1;
        // Re-find the clicked row in the current view so sorting, filtering, paging or expansion cannot
        // shift the range.
        const anchor = positions.get(this.lastSelectedKey) ?? -1;
        if (anchor >= 0 && position >= 0) {
          const from = Math.min(anchor, position);
          const to = Math.max(anchor, position);
          affected = selectableItems.slice(from, to + 1);
        }
      }
    }
    // Remove affected keys in one pass. When selecting, append them in last-occurrence order.
    const ordered = new Map<DataGridKey, DataGridKey>();
    const include = (key: DataGridKey): void => {
      ordered.delete(key);
      ordered.set(key, key);
    };
    for (const candidate of affected) include(candidate.key);
    if (this.host.selectionMode === 'multiple' && this.host.childRows) {
      for (const candidate of affected) this.#visitDescendants(candidate.row, include);
    }
    const next = this.host.selectionMode === 'single'
      ? []
      : this.host.selectedKeys.filter(key => !ordered.has(key));
    if (selected) next.push(...ordered.values());
    if (this.#commitSelection(next)) this.lastSelectedKey = item.key;
  }

  selectCurrentPage(selected: boolean): void {
    this.#selectKeys(this.pageSelection.map(item => item.key), selected);
  }

  #selectKeys(keys: DataGridKey[], selected: boolean): void {
    const affected = new Set(keys);
    const retained = this.host.selectedKeys.filter(key => !affected.has(key));
    this.#commitSelection(selected ? [...retained, ...keys] : retained);
  }

  #commitSelection(next: DataGridKey[]): boolean {
    const { selectedKeys, data, rowKey, selectionMode, selectableRows } = this.host;
    const { displayVersion } = this.model;
    if (sameKeySet(selectedKeys, next)) return true;
    const detail = Object.freeze({ selectedRowKeys: freezeSnapshot(next) });
    if (this.services.emit('lr-row-select-request', detail, { cancelable: true }).defaultPrevented || !this.host.isConnected ||
      this.host.selectedKeys !== selectedKeys || this.host.data !== data || this.host.rowKey !== rowKey ||
      this.host.selectionMode !== selectionMode || this.model.displayVersion !== displayVersion || this.host.selectableRows !== selectableRows) {
      this.services.requestRender();
      return false;
    }
    this.host.selectedKeys = next;
    this.#emitSelection();
    return true;
  }

  #emitSelection(): void {
    const selectedRowKeys = freezeSnapshot(this.host.selectedRowKeys);
    const selectedRows = freezeSnapshot(this.host.selectedRows);
    const detail = Object.freeze({ selectedRowKeys, selectedKeys: selectedRowKeys, selectedRows });
    this.services.emit('lr-row-select', detail);
  }

  stateFor(item: DataDisplayRow<Row>): { checked: boolean; indeterminate: boolean } {
    const states = this.model.memoize('selectionStates', [this.model.allSourceRows, this.host.selectedKeys,
      this.host.selectable, this.host.selectableRows, this.host.childRows], () => {
      const result = new Map<Row, { checked: boolean; indeterminate: boolean }>();
      if (!this.host.childRows || this.host.selectionMode !== 'multiple') return result;
      const byIdentity = this.model.sourceProjection().byKey;
      const children = new Map<Row, Row[]>();
      const parentCounts = new Map<Row, number>();
      for (const row of this.model.allSourceRows) {
        const nested = this.model.canonicalMembers(this.model.childrenFor(row), byIdentity);
        children.set(row, nested);
        for (const child of nested) parentCounts.set(child, (parentCounts.get(child) ?? 0) + 1);
      }
      // Graph-shaped child providers need unique-descendant semantics instead of tree sums.
      if ([...parentCounts.values()].some(count => count > 1)) return result;
      const totals = new Map<Row, { count: number; selected: number }>();
      const visiting = new Set<Row>();
      const visit = (row: Row, depth: number): boolean => {
        if (totals.has(row)) return true;
        if (visiting.has(row) || depth > DATA_GRID_TREE_DEPTH_LIMIT) return false;
        visiting.add(row);
        let count = 0; let selected = 0;
        // Every visited row is a source row or a canonical child, and each has an entry.
        for (const child of children.get(row)!) {
          if (!visit(child, depth + 1)) return false;
          const total = totals.get(child)!;
          count += total.count; selected += total.selected;
        }
        const own = arrayHasKey(this.host.selectedKeys, this.model.rowIdentity(row)!);
        const checked = own && selected === count;
        result.set(row, { checked, indeterminate: !checked && (own || selected > 0) });
        const eligible = this.canSelect(row);
        totals.set(row, { count: count + (eligible ? 1 : 0), selected: selected + (eligible && own ? 1 : 0) });
        visiting.delete(row);
        return true;
      };
      for (const row of this.model.allSourceRows) if (!visit(row, 0)) { result.clear(); break; }
      return result;
    });
    let state = states.get(item.row);
    if (!state) { state = this.#computeRowSelectionState(item); states.set(item.row, state); }
    return state;
  }

  #computeRowSelectionState(item: DataDisplayRow<Row>): {
    checked: boolean;
    indeterminate: boolean;
  } {
    const own = arrayHasKey(this.host.selectedKeys, item.key);
    if (!this.host.childRows || this.host.selectionMode !== 'multiple')
      return { checked: own, indeterminate: false };
    let count = 0;
    let selected = 0;
    this.#visitDescendants(item.row, key => {
      count += 1;
      if (arrayHasKey(this.host.selectedKeys, key)) selected += 1;
    });
    const checked = own && selected === count;
    return {
      checked,
      indeterminate: !checked && (own || selected > 0),
    };
  }

  toggleRowExpanded(
    item: DataDisplayRow<Row>,
    emitUserEvent: boolean
  ): void {
    const { expandedKeys, data, rowKey, rowDetail, childRows } = this.host;
    // The rows can have lost their content while this module loaded.
    if (rowDetail === null && !childRows) return;
    const expanded = arrayHasKey(expandedKeys, item.key);
    const detail = Object.freeze({ row: item.row, rowKey: item.key, key: item.key, expanded: !expanded });
    if (emitUserEvent && (this.services.emit('lr-row-expand-request', detail, { cancelable: true }).defaultPrevented ||
      !this.host.isConnected || this.host.expandedKeys !== expandedKeys || this.host.data !== data ||
      this.host.rowKey !== rowKey || this.host.rowDetail !== rowDetail || this.host.childRows !== childRows)) return;
    if (expanded) this.host.collapseRow(item.key);
    else this.host.expandRow(item.key);
    if (emitUserEvent) {
      this.services.emit(
        expanded ? 'lr-row-collapse' : 'lr-row-expand',
        Object.freeze({
          rowKey: item.key,
          key: item.key,
          row: item.row,
        })
      );
    }
  }

  toggleGroupExpanded(item: DataDisplayGroup<Row>): void {
    const expanded = arrayHasKey(this.host.expandedKeys, item.key);
    if (expanded) this.host.collapseRow(item.key);
    else this.host.expandRow(item.key);
    const detail = Object.freeze({
      key: item.key,
      columnId: item.columnId,
      value: item.value,
      rows: freezeSnapshot(item.rows),
    });
    this.services.emit(expanded ? 'lr-group-collapse' : 'lr-group-expand', detail);
  }

  setGroupSelected(
    group: DataDisplayGroup<Row>,
    selected: boolean
  ): void {
    const eligible = group.rows.filter((row) => this.canSelect(row));
    this.#selectKeys(eligible.map(row => this.model.keyForRow(row)), selected);
  }
}
