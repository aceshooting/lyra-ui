import type { PropertyValues } from 'lit';
import type { DataGridKey } from './data-grid-types.js';
import {
  DATA_GRID_TREE_DEPTH_LIMIT,
  freezeSnapshot,
  typedKey,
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
      const rows = this.model.pageRows;
      const total = Math.min(rows.length, this.services.rowLimit);
      const selectedKeys = this.host.selectedKeys;
      if (selectedKeys.length === 0 || total === 0) return { total, selected: 0 };
      return this.model.memoize('selectAllFlat', [rows, this.model.epoch, selectedKeys, total], () => {
        const byKey = this.model.flatPageKeyMap();
        if (byKey && byKey.size === total && selectedKeys.length < total) {
          let selected = 0;
          if (selectedKeys.length === 1) {
            if (byKey.has(selectedKeys[0]!)) selected = 1;
          } else {
            const seen = new Set<DataGridKey>();
            for (let index = 0; index < selectedKeys.length; index += 1) {
              const key = selectedKeys[index]!;
              if (byKey.has(key) && !seen.has(key)) {
                seen.add(key);
                selected += 1;
              }
            }
          }
          return { total, selected };
        }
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
    const result: Array<{ row: Row; key: DataGridKey }> = [];
    if (!this.host.childRows) {
      const rows = this.model.pageRows;
      const limit = Math.min(rows.length, this.services.rowLimit);
      for (let index = 0; index < limit; index += 1) {
        const row = rows[index]!;
        const key = this.model.keyForRow(row);
        if (this.canSelect(row)) result.push({ row, key });
      }
      return result;
    }
    const visited = new Set<unknown>();
    const stack = [...this.model.pageRows]
      .reverse()
      .map((row) => ({ row, depth: 0 }));
    let inspected = 0;
    while (stack.length > 0 && inspected < this.services.rowLimit) {
      const current = stack.pop()!;
      const trackIdentity =
        (typeof current.row === 'object' && current.row !== null) ||
        typeof current.row === 'function';
      if (trackIdentity && visited.has(current.row)) continue;
      if (trackIdentity) visited.add(current.row);
      inspected += 1;
      const key = this.model.keyForRow(current.row);
      if (this.canSelect(current.row))
        result.push({ row: current.row, key });
      if (current.depth >= DATA_GRID_TREE_DEPTH_LIMIT) continue;
      const children = this.model.canonicalMembers(this.model.childrenFor(current.row));
      for (
        let childIndex = children.length - 1;
        childIndex >= 0;
        childIndex -= 1
      ) {
        const child = children[childIndex]!;
        stack.push({ row: child, depth: current.depth + 1 });
      }
    }
    return result;
  }

  #descendantRows(row: Row): Row[] {
    const result: Row[] = [];
    const visited = new Set<unknown>();
    const stack = this.model.canonicalMembers(this.model.childrenFor(row))
      .reverse()
      .map((child) => ({ row: child, depth: 1 }));
    while (stack.length > 0 && result.length < this.services.rowLimit) {
      const current = stack.pop()!;
      const trackIdentity =
        (typeof current.row === 'object' && current.row !== null) ||
        typeof current.row === 'function';
      if (trackIdentity && visited.has(current.row)) continue;
      if (trackIdentity) visited.add(current.row);
      result.push(current.row);
      if (current.depth >= DATA_GRID_TREE_DEPTH_LIMIT) continue;
      const children = this.model.canonicalMembers(this.model.childrenFor(current.row));
      for (let index = children.length - 1; index >= 0; index -= 1) {
        const child = children[index]!;
        stack.push({ row: child, depth: current.depth + 1 });
      }
    }
    return result;
  }

  setRowSelected(
    item: DataDisplayRow<Row>,
    selected: boolean,
    event?: MouseEvent
  ): void {
    if (!this.canSelect(item.row)) return;
    const { items: selectableItems, positions } = this.model.memoize('selectableDisplay',
      [this.model.displayItems, this.host.selectable, this.host.selectableRows], () => {
        const items = this.model.displayItems.filter((candidate): candidate is DataDisplayRow<Row> =>
          candidate.kind === 'row' && this.canSelect(candidate.row));
        return { items, positions: new Map(items.map((candidate, position) => [candidate.key, position])) };
      });
    const position = positions.get(item.key) ?? -1;
    // Re-find the clicked row in the current view so sorting, filtering, paging or expansion cannot
    // shift the range.
    const anchor = this.lastSelectedKey === undefined ? -1 : positions.get(this.lastSelectedKey) ?? -1;
    let affected = [item];
    if (
      event?.shiftKey &&
      this.host.selectionMode === 'multiple' &&
      anchor >= 0 &&
      position >= 0
    ) {
      const from = Math.min(anchor, position);
      const to = Math.max(anchor, position);
      affected = selectableItems.slice(from, to + 1);
    }
    const descendants =
      this.host.selectionMode === 'multiple'
        ? affected
            .flatMap((candidate) => this.#descendantRows(candidate.row))
            .filter((row) => this.canSelect(row))
        : [];
    const keys = [
      ...affected.map((candidate) => candidate.key),
      ...descendants.map((row) => this.model.keyForRow(row)),
    ];
    // Remove affected keys in one pass. When selecting, append them in last-occurrence order.
    const ordered = new Map<string, DataGridKey>();
    for (const key of keys) {
      const typed = typedKey(key);
      ordered.delete(typed);
      ordered.set(typed, key);
    }
    const next =
      this.host.selectionMode === 'single'
        ? []
        : this.host.selectedKeys.filter((candidate) => !ordered.has(typedKey(candidate)));
    if (selected) next.push(...ordered.values());
    if (this.#commitSelection(next)) this.lastSelectedKey = item.key;
  }

  selectCurrentPage(selected: boolean): void {
    const pageKeys = this.pageSelection.map((item) => item.key);
    const pageKeySet = new Set(pageKeys.map(typedKey));
    let next = this.host.selectedKeys.filter((key) => !pageKeySet.has(typedKey(key)));
    if (selected) next = [...next, ...pageKeys];
    this.#commitSelection(next);
  }

  #commitSelection(next: DataGridKey[]): boolean {
    const { selectedKeys, data, rowKey, selectionMode, selectableRows } = this.host;
    const { displayItems } = this.model;
    if (sameKeySet(selectedKeys, next)) return true;
    const detail = Object.freeze({ selectedRowKeys: freezeSnapshot(next) });
    if (this.services.emit('lr-row-select-request', detail, { cancelable: true }).defaultPrevented || !this.host.isConnected ||
      this.host.selectedKeys !== selectedKeys || this.host.data !== data || this.host.rowKey !== rowKey ||
      this.host.selectionMode !== selectionMode || this.model.displayItems !== displayItems || this.host.selectableRows !== selectableRows) {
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
    if (this.host.selectionMode !== 'multiple')
      return { checked: own, indeterminate: false };
    const descendants = this.#descendantRows(item.row).filter((row) =>
      this.canSelect(row)
    );
    if (descendants.length === 0) return { checked: own, indeterminate: false };
    const selected = descendants.filter((row) =>
      arrayHasKey(this.host.selectedKeys, this.model.keyForRow(row))
    ).length;
    const checked = own && selected === descendants.length;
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
    const expanded = arrayHasKey(expandedKeys, item.key);
    const detail = Object.freeze({ rowKey: item.key, key: item.key, row: item.row, expanded: !expanded });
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
    const groupKeys = eligible.map((row) => this.model.keyForRow(row));
    const groupKeySet = new Set(groupKeys.map(typedKey));
    let next = this.host.selectedKeys.filter((key) => !groupKeySet.has(typedKey(key)));
    if (selected) next = [...next, ...groupKeys];
    this.#commitSelection(next);
  }

  reconcile(changed: PropertyValues): void {
    if (this.model.usesServerData || !(
      changed.has('data') ||
      changed.has('rowKey') ||
      changed.has('childRows') ||
      changed.has('server') ||
      changed.has('dataSource')
    )) return;

    const { byKey, truncated } = this.model.sourceProjection();
    if (truncated) return; // Hidden rows may still hold valid keys.
    const { selectedKeys } = this.host;
    if (selectedKeys.length) {
      const retained = selectedKeys.filter(key => byKey.has(key));
      if (retained.length !== selectedKeys.length) {
        this.host.selectedKeys = retained;
        if (this.host.hasUpdated) this.#emitSelection();
      }
    }
    this.lastSelectedKey = undefined;
  }
}
