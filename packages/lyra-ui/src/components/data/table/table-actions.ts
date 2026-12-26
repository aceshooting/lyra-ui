import { captureFocusContinuity } from '../../../internal/active-element.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { trimKeySetToLimit } from './table-collection.js';
import type { TableNavigation } from './table-navigation.js';
import {
  encodeKey,
  keySet,
  storedKeyList,
  type LyraTableEventMap,
  type TableColumn,
  type TableExpansionMode,
  type TableSelectionMode,
  type TableSortDirection,
  type TableSortMode,
} from './table-support.js';
import type { TableView } from './table-view.js';

/** Host surface used by user-triggered table action handlers. */
export interface TableActionsHost<T, K extends string | number> extends LyraElement<LyraTableEventMap<T, K>> {
  readonly columns: readonly TableColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey?: ((row: T) => K) | undefined;
  readonly maxRows: number;
  sortKey: string;
  sortDir: TableSortDirection;
  readonly sortMode: TableSortMode;
  readonly defaultSortDir: TableSortDirection;
  readonly selectionMode: TableSelectionMode;
  readonly expansionMode: TableExpansionMode;
  readonly expandedContent?: (row: T) => unknown;
  readonly canExpand?: (row: T) => boolean;
  query: string;
  page: number;
  pageSize: number;
  readonly totalItems: number;
  readonly paginationMode: 'client' | 'server';
  readonly unknownTotal: boolean;
  readonly hasNext: boolean;
  readonly loadingMore: boolean;
  priorityColumnsVisible: boolean;
}

/** Internal state hooks exposed by `LyraTable` to its action dispatcher. */
export interface TableActionsHooks<T, K extends string | number> {
  readonly emit: LyraElement<LyraTableEventMap<T, K>>['emit'];
  readonly normalizedPageSize: () => number;
  readonly multipleSelectionLimit: () => number;
  readonly getSelectedKeys: () => Set<string | number>;
  readonly setSelectedKeys: (next: Set<string | number>) => void;
  readonly getExpandedKeys: () => Set<string | number>;
  readonly setExpandedKeys: (next: Set<string | number>) => void;
  readonly asKeyList: (keys: readonly (string | number)[]) => readonly K[];
  readonly markCollectionRebind: (name: string, next: unknown, previous: unknown) => void;
}

/** Coordinates user-triggered sorting, selection, expansion, pagination, filter and toolbar actions. */
export class TableActions<T, K extends string | number> {
  constructor(
    private readonly host: TableActionsHost<T, K>,
    private readonly view: TableView<T>,
    private readonly navigation: TableNavigation<T>,
    private readonly hooks: TableActionsHooks<T, K>,
  ) {}

  commitSelectedKeys(next: Set<string | number>): void {
    if (next.size > this.host.maxRows) next = keySet(next, this.host.maxRows);
    const previous = this.hooks.getSelectedKeys();
    this.hooks.markCollectionRebind('selectedRowKeys', next, previous);
    this.hooks.setSelectedKeys(next);
    this.host.requestUpdate('selectedRowKeys', previous);
  }

  readonly onLoadMore = (): void => {
    if (!this.host.loadingMore) this.hooks.emit('lr-load-more');
  };

  readonly onFilterInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    this.host.query = input.value;
    this.hooks.emit('lr-filter-change', Object.freeze({ query: this.host.query, filterText: this.host.query }));
  };

  readonly onClearFilter = (): void => {
    if (!this.host.query) return;
    this.host.query = '';
    const retainsFocus = captureFocusContinuity(this.host);
    this.hooks.emit('lr-filter-change', Object.freeze({ query: '', filterText: '' }));
    if (retainsFocus()) this.host.renderRoot.querySelector<HTMLInputElement>('[part="filter"]')?.focus();
  };

  proposePageChange(event: CustomEvent<unknown>, requested: number, size: number): void {
    event.stopPropagation();
    const { page, pageSize, rows, totalItems, paginationMode, query, unknownTotal, hasNext } = this.host;
    const detail = Object.freeze({ page: requested, pageSize: size, offset: (requested - 1) * size });
    if (
      this.hooks.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !this.host.isConnected ||
      this.host.page !== page ||
      this.host.pageSize !== pageSize ||
      this.host.rows !== rows ||
      this.host.totalItems !== totalItems ||
      this.host.paginationMode !== paginationMode ||
      this.host.query !== query ||
      this.host.unknownTotal !== unknownTotal ||
      this.host.hasNext !== hasNext
    ) {
      event.preventDefault();
    }
  }

  readonly onPaginationRequest = (event: CustomEvent<{ page: number }>): void => {
    this.proposePageChange(event, event.detail.page, this.hooks.normalizedPageSize());
  };

  readonly onPageSizeRequest = (event: CustomEvent<{ page: number; pageSize: number }>): void => {
    this.proposePageChange(event, event.detail.page, event.detail.pageSize);
  };

  readonly onPageSizeChange = (event: CustomEvent<{ page: number; pageSize: number }>): void => {
    event.stopPropagation();
    const { page, pageSize } = event.detail;
    if (this.host.paginationMode === 'client') {
      this.host.pageSize = pageSize;
      this.host.page = page;
    }
    this.hooks.emit('lr-page-change', Object.freeze({ page, pageSize, offset: (page - 1) * pageSize }));
  };

  readonly onPaginationChange = (event: Event): void => {
    event.stopPropagation();
    const { page } = (event as CustomEvent<{ page: number; pageSize?: number }>).detail;
    const size = this.hooks.normalizedPageSize();
    if (this.host.paginationMode === 'client') this.host.page = page;
    this.hooks.emit('lr-page-change', Object.freeze({ page, pageSize: size, offset: (page - 1) * size }));
  };

  activateColumn(key: string): void {
    this.navigation.activeColKey = key;
    const col = this.view.columnsByKey.get(key);
    if (!col?.sortable) return;
    const { columns, sortKey, sortDir: previousDir, sortMode } = this.host;
    const sortDir =
      sortKey === key
        ? (previousDir === 'asc' ? 'desc' : 'asc')
        : col.defaultSortDir === 'asc' || col.defaultSortDir === 'desc'
          ? col.defaultSortDir
          : this.host.defaultSortDir;
    const request = Object.freeze({ phase: 'request', sortKey: col.key, sortDir } as const);
    if (
      this.hooks.emit('lr-sort-request', request, { cancelable: true }).defaultPrevented ||
      !this.host.isConnected ||
      this.host.columns !== columns ||
      this.host.sortKey !== sortKey ||
      this.host.sortDir !== previousDir ||
      this.host.sortMode !== sortMode
    ) {
      return;
    }
    if (sortMode === 'client') {
      this.host.sortKey = col.key;
      this.host.sortDir = sortDir;
    }
    this.hooks.emit('lr-sort', Object.freeze({ phase: 'commit', sortKey: col.key, sortDir } as const));
  }

  activateRow(key: string): void {
    this.navigation.activeRowKey = key;
    const entry = this.view.rowsByKey.get(key);
    if (entry === undefined) return;
    const { row, key: selectedKey } = entry;
    const { rows, rowKey, selectionMode } = this.host;
    const selectedKeys = this.hooks.getSelectedKeys();
    this.hooks.emit('lr-row-activate', Object.freeze({ row }));
    if (
      !this.host.isConnected ||
      this.host.rows !== rows ||
      this.host.rowKey !== rowKey ||
      this.host.selectionMode !== selectionMode ||
      this.hooks.getSelectedKeys() !== selectedKeys
    ) {
      return;
    }
    if (selectionMode === 'single') {
      if (selectedKeys.size === 1 && selectedKeys.has(selectedKey)) return;
      this.commitSelectedKeys(new Set([selectedKey]));
      const rowKeys = this.hooks.asKeyList(storedKeyList(this.hooks.getSelectedKeys()));
      this.hooks.emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
    } else if (selectionMode === 'multiple') {
      const next = new Set(this.hooks.getSelectedKeys());
      if (next.has(selectedKey)) next.delete(selectedKey);
      else {
        if (this.hooks.multipleSelectionLimit() === 0) return;
        next.add(selectedKey);
      }
      this.commitSelectedKeys(trimKeySetToLimit(next, this.hooks.multipleSelectionLimit()));
      const rowKeys = this.hooks.asKeyList(storedKeyList(this.hooks.getSelectedKeys()));
      this.hooks.emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
    }
  }

  activateExpandToggle(key: string | number): void {
    const entry = this.view.rowsByKey.get(encodeKey(key));
    if (entry === undefined) return;
    const expanded = !this.hooks.getExpandedKeys().has(key);
    const detail = Object.freeze({ row: entry.row, rowKey: key as K, expanded });
    if (this.host.expansionMode !== 'single' && this.host.expansionMode !== 'multiple') {
      this.hooks.emit('lr-row-expand-toggle', detail);
      return;
    }
    const { expansionMode: mode, expandedContent, rows, rowKey, canExpand } = this.host;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) =>
        this.hooks.emit('lr-row-expand-request', requestDetail, init),
      commit: () => {
        if (
          !this.host.isConnected ||
          this.host.expansionMode !== mode ||
          this.host.expandedContent !== expandedContent ||
          this.host.rows !== rows ||
          this.host.rowKey !== rowKey ||
          this.host.canExpand !== canExpand
        ) {
          return;
        }
        const current = this.hooks.getExpandedKeys();
        let next =
          this.host.expansionMode === 'single' ? new Set<string | number>() : new Set(current);
        if (expanded) next.add(key);
        else next.delete(key);
        if (next.size > this.host.maxRows) next = keySet(next, this.host.maxRows);
        const displaced = [...current].filter((other) => other !== key && !next.has(other));
        this.hooks.markCollectionRebind('expandedRowKeys', next, current);
        this.hooks.setExpandedKeys(next);
        this.host.requestUpdate('expandedRowKeys', current);
        for (const other of displaced) {
          const displacedEntry = this.view.rowsByKey.get(encodeKey(other));
          if (displacedEntry === undefined) continue;
          this.hooks.emit(
            'lr-row-expand-toggle',
            Object.freeze({ row: displacedEntry.row, rowKey: other as K, expanded: false }),
          );
        }
        this.hooks.emit('lr-row-expand-toggle', Object.freeze({ ...detail, expanded: next.has(key) }));
      },
    });
  }

  readonly toggleColumns = (): void => {
    this.host.priorityColumnsVisible = !this.host.priorityColumnsVisible;
    this.hooks.emit(
      'lr-priority-columns-visibility-change',
      Object.freeze({ visible: this.host.priorityColumnsVisible }),
    );
  };

  readonly onExpandToggleClick = (event: Event): void => {
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>('tr[data-row-key]');
    const token = row?.dataset['rowKey'];
    const entry = token === undefined ? undefined : this.view.rowsByKey.get(token);
    if (entry) this.activateExpandToggle(entry.key);
  };
}
