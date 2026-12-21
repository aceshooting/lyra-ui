import type { PropertyValues } from 'lit';
import type { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { finiteCount } from '../../../internal/numbers.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import {
  keySet, encodeKey, type TableSelectionMode, type TableExpansionMode, type TableEmit
} from './table-support.js';
import type { TableView } from './table-view.js';
import type { TableNavigation } from './table-navigation.js';

interface TableRowStateHost<T, K extends string | number> {
  readonly isConnected: boolean;
  readonly hasUpdated: boolean;
  readonly rows: readonly T[];
  readonly rowKey?: ((row: T) => K) | undefined;
  readonly maxRows: number;
  readonly maxSelected?: number | undefined;
  readonly expandedContent?: ((row: T) => unknown) | undefined;
  readonly canExpand?: ((row: T) => boolean) | undefined;
  selectionMode: TableSelectionMode;
  expansionMode: TableExpansionMode;
  selectedRowKeys: ReadonlySet<K>;
  expandedRowKeys: ReadonlySet<K>;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

/** Selected and expanded row keys, and the row activations that change them. */
export class TableRowState<T, K extends string | number> {
  readonly #host: TableRowStateHost<T, K>;
  readonly #view: Pick<TableView<T>, 'rowsByKey'>;
  readonly #navigation: Pick<TableNavigation<T>, 'activeRowKey'>;
  readonly #assignedSources: CollectionSourceTracker;
  readonly #emit: TableEmit<T, K>;

  constructor(
    host: TableRowStateHost<T, K>,
    view: Pick<TableView<T>, 'rowsByKey'>,
    navigation: Pick<TableNavigation<T>, 'activeRowKey'>,
    assignedSources: CollectionSourceTracker,
    emit: TableEmit<T, K>,
  ) {
    this.#host = host;
    this.#view = view;
    this.#navigation = navigation;
    this.#assignedSources = assignedSources;
    this.#emit = emit;
  }

  selected = new Set<string | number>();
  expanded = new Set<string | number>();

  /** Narrow internally derived string or number keys to the consumer's K at the boundary. Both public
   * setters still normalize the set with keySet(). */
  #asKeySet(keys: Set<string | number>): ReadonlySet<K> {
    return keys as unknown as ReadonlySet<K>;
  }

  /** The {@link asKeySet} counterpart for a `K`-typed event detail's key list. */
  #asKeyList(keys: readonly (string | number)[]): readonly K[] {
    return keys as unknown as readonly K[];
  }

  get #multipleSelectionLimit(): number {
    const { selectionMode, maxSelected, maxRows } = this.#host;
    return selectionMode === 'multiple' && typeof maxSelected === 'number' && Number.isFinite(maxSelected) && maxSelected >= 0
      ? finiteCount(maxSelected, maxRows, maxRows) : Infinity;
  }

  trimSelected(keys: Set<string | number>): Set<string | number> {
    const limit = this.#multipleSelectionLimit;
    if (keys.size <= limit) return keys;
    for (const key of keys) {
      if (keys.size <= limit) break;
      keys.delete(key);
    }
    return keys;
  }

  #commitSelected(next: Set<string | number>): void {
    if (next.size > this.#host.maxRows) next = keySet(next, this.#host.maxRows);
    const previous = this.selected;
    this.#assignedSources.isRebind('selectedRowKeys', next, previous);
    this.selected = next;
    this.#host.requestUpdate('selectedRowKeys', previous);
  }

  /** Trims both sets to a lowered `maxRows`. */
  limit(limit: number): void {
    if (this.selected.size > limit) this.#commitSelected(keySet(this.selected, limit));
    if (this.expanded.size > limit) {
      const previousKeys = this.expanded;
      const next = keySet(previousKeys, limit);
      this.#assignedSources.isRebind('expandedRowKeys', next, previousKeys);
      this.expanded = next;
      this.#host.requestUpdate('expandedRowKeys', previousKeys);
    }
  }

  /** Coerces the sets to a changed selection limit or a single-row mode before render. */
  beforeUpdate(changed: PropertyValues): void {
    const host = this.#host;
    if ((changed.has('maxSelected') || changed.has('selectionMode')) && this.selected.size > this.#multipleSelectionLimit) {
      this.#commitSelected(this.trimSelected(new Set(this.selected)));
      if (host.hasUpdated) this.#emit('lr-selection-change', Object.freeze({
        selectedRowKeys: this.#asKeyList(Object.freeze([...this.selected])),
      }));
    }
    if (
      host.selectionMode === 'single' &&
      this.selected.size > 1 &&
      (changed.has('selectionMode') || changed.has('selectedRowKeys'))
    ) {
      const first = this.selected.values().next().value as string | number | undefined;
      host.selectedRowKeys = this.#asKeySet(first === undefined ? new Set<string | number>() : new Set([first]));
      // Initial coercion sets the starting selection silently.
      if (host.hasUpdated) {
        const rowKeys = this.#asKeyList(Object.freeze(first === undefined ? [] : [first]));
        this.#emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
      }
    }
    // Enforce single expansion before first paint, even for multiple seeded keys.
    if (
      host.expansionMode === 'single' &&
      this.expanded.size > 1 &&
      (changed.has('expansionMode') || changed.has('expandedRowKeys'))
    ) {
      const first = this.expanded.values().next().value as string | number | undefined;
      host.expandedRowKeys = this.#asKeySet(first === undefined ? new Set<string | number>() : new Set([first]));
    }
  }

  activateRow(key: string): void {
    this.#navigation.activeRowKey = key;
    const entry = this.#view.rowsByKey.get(key);
    if (entry === undefined) return;
    const host = this.#host;
    const { row, key: selectedKey } = entry;
    const { rows, rowKey, selectionMode } = host;
    const selected = this.selected;
    this.#emit('lr-row-activate', Object.freeze({ row }));
    if (!host.isConnected || host.rows !== rows || host.rowKey !== rowKey ||
      host.selectionMode !== selectionMode || this.selected !== selected) return;
    if (selectionMode === 'single') {
      if (selected.size === 1 && selected.has(selectedKey)) return;
      this.#commitSelected(new Set([selectedKey]));
      const rowKeys = this.#asKeyList(Object.freeze([selectedKey]));
      this.#emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
    } else if (selectionMode === 'multiple') {
      const rawKey = selectedKey;
      const next = new Set(this.selected);
      if (next.has(rawKey)) next.delete(rawKey);
      else {
        if (this.#multipleSelectionLimit === 0) return;
        next.add(rawKey);
      }
      this.#commitSelected(this.trimSelected(next));
      const rowKeys = this.#asKeyList(Object.freeze([...this.selected]));
      this.#emit('lr-selection-change', Object.freeze({ selectedRowKeys: rowKeys }));
    }
  }

  /** Controlled expansion reports activation only. Self-managed expansion commits after
   * lr-row-expand-request and reports the applied toggle. Omit VetoWriteGuard because a listener must
   * call preventDefault to own the change. Writing expandedRowKeys alone still allows the commit. */
  #activateExpandToggle(key: string | number): void {
    const entry = this.#view.rowsByKey.get(encodeKey(key));
    if (entry === undefined) return;
    const host = this.#host;
    const expanded = !this.expanded.has(key);
    const detail = Object.freeze({ row: entry.row, rowKey: key as K, expanded });
    // Unknown modes fall back to controlled expansion.
    if (host.expansionMode !== 'single' && host.expansionMode !== 'multiple') {
      this.#emit('lr-row-expand-toggle', detail);
      return;
    }
    const { expansionMode: mode, expandedContent, rows, rowKey, canExpand } = host;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) => this.#emit('lr-row-expand-request', requestDetail, init),
      commit: () => {
        // Discard a proposal if the listener detached the table or changed expansion ownership,
        // content or row identity inputs.
        if (!host.isConnected || host.expansionMode !== mode || host.expandedContent !== expandedContent ||
          host.rows !== rows || host.rowKey !== rowKey || host.canExpand !== canExpand) return;
        // Start fresh in single mode to discard all previously seeded keys.
        let next =
          host.expansionMode === 'single' ? new Set<string | number>() : new Set(this.expanded);
        if (expanded) next.add(key);
        else next.delete(key);
        if (next.size > host.maxRows) next = keySet(next, host.maxRows);
        // Report displaced rows after commit so listeners mirroring lr-row-expand-toggle see each
        // closure and the settled set.
        const displaced = [...this.expanded].filter(
          (other) => other !== key && !next.has(other)
        );
        const previous = this.expanded;
        this.#assignedSources.isRebind('expandedRowKeys', next, previous);
        this.expanded = next;
        host.requestUpdate('expandedRowKeys', previous);
        for (const other of displaced) {
          // A filtered or paged-out key has no row for event detail. Only expandedRowKeys reports its
          // removal.
          const displacedEntry = this.#view.rowsByKey.get(encodeKey(other));
          if (displacedEntry === undefined) continue;
          this.#emit('lr-row-expand-toggle', Object.freeze({ row: displacedEntry.row, rowKey: other as K, expanded: false }));
        }
        this.#emit('lr-row-expand-toggle', Object.freeze({ ...detail, expanded: next.has(key) }));
      },
    });
  }

  onExpandToggleClick = (event: Event): void => {
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>('tr[data-row-key]');
    const token = row?.dataset['rowKey'];
    const entry = token === undefined ? undefined : this.#view.rowsByKey.get(token);
    if (entry) this.#activateExpandToggle(entry.key);
  };
}
