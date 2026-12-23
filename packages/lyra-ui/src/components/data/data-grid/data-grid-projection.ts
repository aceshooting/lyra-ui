import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import type { DataGridEditingController } from './data-grid-editing.js';
import {
  columnId,
  columnValue,
  filterRows,
  textFilterCorpus,
  pathValue,
  searchRows,
  searchHaystacks,
  sortRows,
} from './data-grid-processing.js';
import type {
  DataGridCellAddress, DataGridColumn, DataGridFilter, DataGridKey, DataGridPageDetail,
  DataGridPinSide, DataGridSelectable, LyraDataGridEventMap, SortingState,
} from './data-grid-types.js';
import {
  displayItemKey,
  DATA_GRID_TREE_DEPTH_LIMIT,
  freezeSnapshot,
  isKey,
  arrayHasKey,
  safeText,
  normalizePinSide,
  normalizedGroupBy,
  type DataDisplayRow,
  type DisplayItem,
} from './data-grid-support.js';
import type { LyraElement } from '../../../internal/lyra-element.js';

const OCCURRENCE_KEY_PREFIX = 'row-occurrence-';

function formatOccurrenceKey(id: number): string {
  return `${OCCURRENCE_KEY_PREFIX}${id}`;
}

function parseOccurrenceKey(key: DataGridKey): number | undefined {
  if (typeof key !== 'string' || !key.startsWith(OCCURRENCE_KEY_PREFIX)) return undefined;
  const raw = key.slice(OCCURRENCE_KEY_PREFIX.length);
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 && String(id) === raw ? id : undefined;
}

/** Lazily formats occurrence-based row keys on read so unkeyed 10k-row grids avoid eager string allocations. */
class OccurrenceDisplayRow<Row> implements DataDisplayRow<Row> {
  kind = 'row' as const;
  #cachedKey?: string;
  constructor(
    public row: Row,
    private readonly occurrence: number,
    public depth: number,
  ) {}
  get key(): DataGridKey {
    return (this.#cachedKey ??= formatOccurrenceKey(this.occurrence));
  }
}

/** O(1) ReadonlyMap view over integer occurrence IDs without allocating string keys upfront. */
class OccurrenceKeyMap<Row> implements ReadonlyMap<DataGridKey, Row> {
  constructor(private readonly byId: Map<number, Row>) {}

  replace(key: DataGridKey, row: Row): void {
    const id = parseOccurrenceKey(key);
    if (id !== undefined && this.byId.has(id)) this.byId.set(id, row);
  }

  get size(): number {
    return this.byId.size;
  }

  get(key: DataGridKey): Row | undefined {
    const id = parseOccurrenceKey(key);
    return id === undefined ? undefined : this.byId.get(id);
  }

  has(key: DataGridKey): boolean {
    const id = parseOccurrenceKey(key);
    return id !== undefined && this.byId.has(id);
  }

  forEach(callbackfn: (value: Row, key: DataGridKey, map: ReadonlyMap<DataGridKey, Row>) => void, thisArg?: unknown): void {
    for (const [id, row] of this.byId) {
      callbackfn.call(thisArg, row, formatOccurrenceKey(id), this);
    }
  }

  *entries(): MapIterator<[DataGridKey, Row]> {
    for (const [id, row] of this.byId) {
      yield [formatOccurrenceKey(id), row];
    }
  }

  *keys(): MapIterator<DataGridKey> {
    for (const id of this.byId.keys()) {
      yield formatOccurrenceKey(id);
    }
  }

  values(): MapIterator<Row> {
    return this.byId.values();
  }

  [Symbol.iterator](): MapIterator<[DataGridKey, Row]> {
    return this.entries();
  }
}

/** O(1) display-key lookup for flat (non-grouped) grids without allocating `row:string:...` strings. */
class FlatDisplayIndexLookup {
  constructor(readonly byKey: ReadonlyMap<DataGridKey, number>) {}

  private decode(itemKey: string): DataGridKey | undefined {
    if (itemKey.startsWith('row:string:')) return itemKey.slice(11);
    if (itemKey.startsWith('row:number:')) return Number(itemKey.slice(11));
    return undefined;
  }

  get(itemKey: string): number | undefined {
    const key = this.decode(itemKey);
    return key === undefined ? undefined : this.byKey.get(key);
  }

  has(itemKey: string): boolean {
    const key = this.decode(itemKey);
    return key !== undefined && this.byKey.has(key);
  }
}

interface SourceProjection<Row> {
  readonly rows: readonly Row[];
  readonly byKey: ReadonlyMap<DataGridKey, Row>;
  readonly truncated: boolean;
}

function groupBuckets<Row>(rows: readonly Row[], column: DataGridColumn<Row>): Map<unknown, Row[]> {
  const buckets = new Map<unknown, Row[]>();
  for (const row of rows) {
    const value = columnValue(column, row);
    const bucket = buckets.get(value);
    if (bucket) bucket.push(row);
    else buckets.set(value, [row]);
  }
  return buckets;
}

/** Public grid inputs and commands used by the controllers. The element owns their reactive setters. */
export interface GridHost<Row> extends LyraElement<LyraDataGridEventMap<Row>> {
  readonly data: readonly Row[];
  readonly columns: readonly DataGridColumn<Row>[];
  readonly childRows: string | ((row: Row) => readonly Row[] | undefined) | null;
  readonly rowKey: string | ((row: Row) => DataGridKey | null | undefined) | null;
  readonly rowClass: ((row: Row) => string | null | undefined) | null;
  readonly rowDetail: ((row: Row) => unknown) | null;
  readonly groupBy: string | readonly string[] | null;
  readonly searchFn: ((value: unknown, term: string, row: Row) => boolean) | null;
  readonly filterFromLeafRows: boolean;
  readonly sortDescFirst: boolean;
  readonly withoutSortRemoval: boolean;
  readonly filteredCount: number;
  readonly dataSource: unknown;
  readonly server: boolean;
  readonly total: number;
  readonly unknownTotal: boolean;
  readonly pageCount: number;
  pageSize: number;
  readonly pageSizeOptions: readonly number[];
  readonly paginate: boolean;
  readonly paginationWithSummary: boolean;
  readonly paginationFormat: string;
  readonly hasNext: boolean;
  readonly autoCorrect: string;
  readonly pinnable: boolean;
  readonly reorderable: boolean;
  readonly resizable: boolean;
  readonly withColumnMenu: boolean;
  readonly withColumnsMenu: boolean;
  readonly withSearch: boolean;
  readonly loading: boolean;
  readonly errorHeading?: string;
  readonly errorDescription: string;
  readonly editingCell: DataGridCellAddress | null;
  readonly expandedKeys: readonly DataGridKey[];
  readonly selectedRowKeys: readonly DataGridKey[];
  readonly selectedRows: readonly Row[];
  readonly selectable: DataGridSelectable;
  readonly selectableRows: ((row: Row) => boolean) | null;
  readonly selectionMode: Exclude<DataGridSelectable, ''>;
  selectedKeys: readonly DataGridKey[];
  columnOrder: readonly string[];
  page: number;
  error: boolean;
  sort: SortingState;
  filters: readonly DataGridFilter[];
  searchTerm: string;
  collapseRow(key: DataGridKey): void;
  expandRow(key: DataGridKey): void;
  getProcessedRows(): readonly Row[];
  getVisibleRows(): readonly Row[];
  copySelectedRows(): number;
  autoSizeColumn(id: string): void;
  getColumnPin(id: string): DataGridPinSide;
  pinColumn(id: string, side: DataGridPinSide): void;
  toggleColumn(id: string, visible: boolean): void;
}

export interface GridServices<Row> {
  readonly rawData: readonly Row[];
  readonly rowLimit: number;
  readonly sortLimit: number;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly effectiveLocale: string;
  requestRender(): void;
  readonly localize: GridHost<Row>['localize'];
  readonly emit: GridHost<Row>['emit'];
}

export interface GridColumnState {
  visibility: Map<string, boolean>;
  pinning: Map<string, DataGridPinSide>;
  widths: Map<string, number>;
  filterId: string | null;
  menuId: string | null;
  resizeId: string | undefined;
  dragGhost: string;
  chooserOpen: boolean;
}

export interface GridScroll {
  readonly body: HTMLElement | undefined;
  top: number;
  inlineOffset: number;
  height: number;
}

export interface GridFocus<Row> {
  row: number;
  column: number;
  readonly editor: DataGridEditingController<Row> | undefined;
}

/** Frozen page-event detail; `offset` is the zero-based index of the page's first row. */
export function pageDetail(page: number, pageSize: number): DataGridPageDetail {
  return Object.freeze({ page, pageSize, offset: page * pageSize });
}

/** Memoized row and column projections shared by rendering, selection, editing and export. */
export class DataGridProjection<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly settings: GridColumnState,
  ) {}

  readonly #rowOccurrenceIds = new WeakMap<object, number>();
  #nextRowOccurrenceId = 1;

  #rowOccurrenceId(row: object): number {
    const current = this.#rowOccurrenceIds.get(row);
    if (current !== undefined) return current;
    const identity = this.#nextRowOccurrenceId;
    this.#nextRowOccurrenceId += 1;
    this.#rowOccurrenceIds.set(row, identity);
    return identity;
  }

  dataAdmissionTruncated = false;

  get pageItemCount(): number {
    if (!this.usesServerData && normalizedGroupBy(this.host.groupBy).length) {
      return this.#topLevelGroupBuckets(this.processedRows).length;
    }
    return this.safeTotal >= 0 ? this.safeTotal : this.host.filteredCount;
  }

  get indeterminatePage(): boolean {
    return this.usesServerData && this.host.unknownTotal;
  }

  /** Explicit keyless refreshes invalidate borrowed row content. Named property updates key each
   * derivation on its actual inputs, keeping selection, geometry and loading out of content work. */
  epoch = 0;
  private readonly pipelineMemo = new Map<
    string,
    { readonly inputs: readonly unknown[]; readonly value: unknown }
  >();

  clearCaches(): void {
    this.pipelineMemo.clear();
  }

  memoize<Value>(key: string, inputs: readonly unknown[], compute: () => Value): Value {
    const cached = this.pipelineMemo.get(key);
    if (
      cached &&
      cached.inputs.length === inputs.length &&
      cached.inputs.every((input, index) => Object.is(input, inputs[index]))
    ) {
      return cached.value as Value;
    }
    const value = compute();
    this.pipelineMemo.set(key, { inputs, value });
    return value;
  }

  get usesServerData(): boolean {
    return this.host.server || this.host.dataSource !== null;
  }

  get safePage(): number {
    return this.indeterminatePage ? finiteCount(this.host.page) : finiteInteger(this.host.page, 0, 0, Math.max(0, this.host.pageCount - 1));
  }

  get safePageSize(): number {
    return finiteCount(this.host.pageSize);
  }

  get safeTotal(): number {
    return this.host.total === -1 ? -1 : finiteCount(this.host.total);
  }

  sourceProjection(): SourceProjection<Row> {
    return this.memoize(
      'source',
      [this.epoch, this.services.rawData, this.host.childRows, this.host.rowKey, this.services.rowLimit],
      () => this.#computeSourceProjection()
    );
  }

  #computeSourceProjection(): SourceProjection<Row> {
    const result: Row[] = [];
    const visited = new Set<unknown>();
    const hasRowKey = Boolean(this.host.rowKey);
    const byKey = hasRowKey ? new Map<DataGridKey, Row>() : undefined;
    const byOccurrence = hasRowKey ? undefined : new Map<number, Row>();
    // Only descendants use the stack. This keeps depth-first pre-order without per-row traversal
    // records for flat data.
    const roots = this.services.rawData;
    const limit = this.services.rowLimit;
    const childCache = this.host.childRows ? this.#childCache() : undefined;
    const stack: Array<{ readonly row: Row; readonly depth: number }> = [];
    let rootIndex = 0;
    let truncated = this.dataAdmissionTruncated;
    while (result.length < limit) {
      let row: Row;
      let depth = 0;
      const nested = stack.pop();
      if (nested) ({ row, depth } = nested);
      else if (rootIndex < roots.length) row = roots[rootIndex++]!;
      else break;
      if ((typeof row !== 'object' || row === null) && typeof row !== 'function') continue;
      if (visited.has(row)) continue;
      visited.add(row);
      if (byKey) {
        const rowKey = this.rowIdentity(row);
        if (rowKey === undefined || byKey.has(rowKey)) continue;
        byKey.set(rowKey, row);
      } else {
        const occurrence = this.#rowOccurrenceId(row as object);
        if (byOccurrence!.has(occurrence)) continue;
        byOccurrence!.set(occurrence, row);
      }
      result.push(row);
      if (!childCache) continue;
      const children = this.childrenFor(row, childCache);
      if (children.length === 0) continue;
      if (depth >= DATA_GRID_TREE_DEPTH_LIMIT) {
        truncated = true;
        continue;
      }
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push({ row: children[index]!, depth: depth + 1 });
      }
    }
    if (stack.length > 0 || rootIndex < roots.length) truncated = true;
    return {
      rows: Object.freeze(result),
      byKey: byKey ?? new OccurrenceKeyMap(byOccurrence!),
      truncated,
    };
  }

  get allSourceRows(): readonly Row[] {
    return this.sourceProjection().rows;
  }

  get canonicalRootRows(): readonly Row[] {
    const source = this.allSourceRows;
    const roots = this.services.rawData;
    return this.memoize('roots', [source, roots], () => {
      // A flat projection can only skip entries, so equal lengths mean all roots survived.
      if (!this.host.childRows && source.length === roots.length) return source;
      const canonical = new Set(source);
      return roots.filter((row) => canonical.delete(row));
    });
  }

  /** Only selectedRows needs source order for keys supplied out of order. */
  sourceIndexMap(): ReadonlyMap<Row, number> {
    const rows = this.allSourceRows;
    return this.memoize('sourceIndex', [rows], () => {
      const indexes = new Map<Row, number>();
      rows.forEach((row, index) => indexes.set(row, index));
      return indexes;
    });
  }

  canonicalMembers(
    rows: readonly Row[],
    byIdentity: ReadonlyMap<DataGridKey, Row> = this.sourceProjection().byKey
  ): Row[] {
    const output: Row[] = [];
    const seen = new Set<DataGridKey>();
    for (const candidate of rows) {
      const identity = this.rowIdentity(candidate);
      if (identity === undefined || seen.has(identity)) continue;
      const canonical = byIdentity.get(identity);
      if (!canonical) continue;
      seen.add(identity);
      output.push(canonical);
    }
    return output;
  }

  get orderedColumns(): Array<{
    column: DataGridColumn<Row>;
    id: string;
    naturalIndex: number;
  }> {
    return this.memoize('ordered', [this.host.columns, this.host.columnOrder], () =>
      this.#computeOrderedColumns()
    );
  }

  #computeOrderedColumns(): Array<{
    column: DataGridColumn<Row>;
    id: string;
    naturalIndex: number;
  }> {
    const entries = this.host.columns.map((column, naturalIndex) => ({
      column,
      id: columnId(column, naturalIndex),
      naturalIndex,
    }));
    if (this.host.columnOrder.length === 0) return entries;
    const rank = new Map(this.host.columnOrder.map((id, index) => [id, index]));
    return entries.sort((left, right) => {
      const leftRank = rank.get(left.id);
      const rightRank = rank.get(right.id);
      if (leftRank === undefined && rightRank === undefined)
        return left.naturalIndex - right.naturalIndex;
      if (leftRank === undefined) return 1;
      if (rightRank === undefined) return -1;
      return leftRank - rightRank;
    });
  }

  get columnIndex() {
    const entries = this.orderedColumns;
    return this.memoize('columnIndex', [entries], () => new Map(entries.map(entry => [entry.id, entry])));
  }

  get #groupedColumnIndex() {
    const entries = this.orderedColumns;
    return this.memoize('groupedColumnIndex', [entries], () => {
      const index = new Map<string, (typeof entries)[number]>();
      for (const entry of entries) {
        for (const key of [entry.id, entry.column.field]) if (key && !index.has(key)) index.set(key, entry);
      }
      return index;
    });
  }

  get visibleColumns(): Array<{
    column: DataGridColumn<Row>;
    id: string;
    naturalIndex: number;
  }> {
    const ordered = this.orderedColumns;
    return this.memoize(
      'visible',
      [ordered, this.settings.visibility, this.settings.pinning],
      () => {
        const entries = ordered.filter(
          ({ column, id }) =>
            this.settings.visibility.get(id) ?? column.hidden !== true
        );
        return entries.sort((left, right) => {
          const leftPin = normalizePinSide(this.host.getColumnPin(left.id));
          const rightPin = normalizePinSide(this.host.getColumnPin(right.id));
          if (leftPin === rightPin) return 0;
          return leftPin === 'left' || rightPin === 'right' ? -1 : 1;
        });
      }
    );
  }

  get processedRows(): Row[] {
    const rows = this.canonicalRootRows;
    return this.memoize(
      'processed',
      [
        rows,
        this.epoch,
        this.usesServerData,
        this.host.childRows,
        this.host.filterFromLeafRows,
        this.host.columns,
        this.host.filters,
        this.host.searchTerm,
        this.host.searchFn,
        this.host.sort,
        this.services.effectiveLocale,
      ],
      () => this.#computeProcessedClientRows(rows)
    );
  }

  get #filterText() {
    return this.memoize('filterText', [this.allSourceRows, this.host.columns, this.services.effectiveLocale],
      () => textFilterCorpus<Row>(this.services.effectiveLocale));
  }

  #computeProcessedClientRows(rows: readonly Row[]): Row[] {
    if (this.usesServerData) return [...rows];
    const sorted = this.memoize('sorted', [rows, this.epoch, this.host.columns, this.host.sort, this.services.effectiveLocale],
      () => sortRows(rows, this.host.columns, this.host.sort, this.services.effectiveLocale));
    if (this.host.childRows) return sorted.filter(row => this.#rowMatches(row) ||
      (this.host.filterFromLeafRows && this.#hasMatchingDescendant(row)));
    let filtered: Row[];
    if (this.host.filters.length === 0) {
      this.pipelineMemo.delete('filterText');
      filtered = sorted;
    } else {
      filtered = filterRows(sorted, this.host.columns, this.host.filters, this.services.effectiveLocale, this.#filterText);
    }
    const trimmedSearch = this.host.searchTerm.trim();
    if (!trimmedSearch) {
      this.pipelineMemo.delete('searchHaystacks');
      return filtered;
    }
    const haystacks = !this.host.searchFn ? this.memoize('searchHaystacks', [rows, this.epoch, this.host.columns, this.services.effectiveLocale],
      () => searchHaystacks(rows, this.host.columns, this.services.effectiveLocale)) : undefined;
    return searchRows(filtered, this.host.columns, this.host.searchTerm, this.services.effectiveLocale, this.host.searchFn, haystacks);
  }

  #childCache(): Map<Row, Row[]> {
    return this.memoize('children', [this.services.rawData, this.host.childRows, this.services.rowLimit, this.epoch], () => new Map<Row, Row[]>());
  }

  childrenFor(row: Row, cache = this.#childCache()): Row[] {
    const existing = cache.get(row);
    if (existing) return existing;
    const children = this.#readChildren(row);
    cache.set(row, children);
    return children;
  }

  #readChildren(row: Row): Row[] {
    try {
      const children =
        typeof this.host.childRows === 'function'
          ? this.host.childRows(row)
          : this.host.childRows
          ? pathValue(row, this.host.childRows)
          : undefined;
      return Array.isArray(children)
        ? (children.slice(0, this.services.rowLimit) as Row[])
        : [];
    } catch {
      return [];
    }
  }

  rowIdentity(row: Row): DataGridKey | undefined {
    if (
      (typeof row !== 'object' || row === null) &&
      typeof row !== 'function'
    )
      return undefined;
    try {
      if (this.host.rowKey) {
        const candidate =
          typeof this.host.rowKey === 'function'
            ? this.host.rowKey(row)
            : pathValue(row, this.host.rowKey);
        return isKey(candidate) ? candidate : undefined;
      }
      return formatOccurrenceKey(this.#rowOccurrenceId(row as object));
    } catch {
      return undefined;
    }
  }

  keyForRow(row: Row): DataGridKey {
    return this.rowIdentity(row)!;
  }

  #computeVisibleRows(rows: readonly Row[]): readonly Row[] {
    if (!this.host.paginate || this.usesServerData) return freezeSnapshot(rows);
    const size = this.safePageSize;
    if (size === 0) return [];
    const start = this.safePage * size;
    if (normalizedGroupBy(this.host.groupBy).length > 0) {
      return freezeSnapshot(
        this.#topLevelGroupBuckets(rows)
          .slice(start, start + size)
          .flatMap((bucket) => bucket.rows)
      );
    }
    return freezeSnapshot(rows.slice(start, start + size));
  }

  get selectionEnabled(): boolean {
    return this.host.selectionMode !== 'none';
  }

  /** ARIA columns and every row-spanning cell share this one selection-column adjustment. */
  get ariaColumnCount(): number {
    return Math.max(
      1,
      this.visibleColumns.length + (this.selectionEnabled ? 1 : 0)
    );
  }

  #rowMatches(row: Row): boolean {
    const source = this.allSourceRows;
    const matches = this.memoize('rowMatches', [source, this.host.columns, this.host.filters,
      this.host.searchTerm, this.host.searchFn, this.services.effectiveLocale], () => {
      const haystacks = !this.host.searchFn && this.host.searchTerm.trim() ? this.memoize('treeHaystacks',
        [source, this.host.columns, this.services.effectiveLocale], () => searchHaystacks(source, this.host.columns, this.services.effectiveLocale)) : undefined;
      return new Set(searchRows(filterRows(source, this.host.columns, this.host.filters, this.services.effectiveLocale, this.#filterText),
        this.host.columns, this.host.searchTerm, this.services.effectiveLocale, this.host.searchFn, haystacks));
    });
    return matches.has(row);
  }

  #processedChildrenFor(row: Row, byIdentity: ReadonlyMap<DataGridKey, Row>): Row[] {
    const cache = this.memoize('sortedChildren', [this.allSourceRows, this.host.columns, this.host.sort,
      this.services.effectiveLocale, this.usesServerData], () => new Map<Row, Row[]>());
    let children = cache.get(row);
    if (!children) {
      const canonical = this.canonicalMembers(this.childrenFor(row), byIdentity);
      children = this.usesServerData ? canonical : sortRows(canonical, this.host.columns, this.host.sort, this.services.effectiveLocale);
      cache.set(row, children);
    }
    if (this.usesServerData) return children;
    return children.filter(child => this.#rowMatches(child) ||
      (this.host.filterFromLeafRows && this.#hasMatchingDescendant(child)));
  }

  #hasMatchingDescendant(row: Row): boolean {
    const stack = this.canonicalMembers(this.childrenFor(row)).map((child) => ({
      row: child,
      depth: 1,
    }));
    const visited = new Set<unknown>();
    let inspected = 0;
    while (stack.length > 0 && inspected < this.services.rowLimit) {
      const current = stack.pop()!;
      const trackIdentity =
        (typeof current.row === 'object' && current.row !== null) ||
        typeof current.row === 'function';
      if (trackIdentity && visited.has(current.row)) continue;
      if (trackIdentity) visited.add(current.row);
      inspected += 1;
      if (this.#rowMatches(current.row)) return true;
      if (current.depth >= DATA_GRID_TREE_DEPTH_LIMIT) continue;
      for (const child of this.canonicalMembers(this.childrenFor(current.row))) {
        stack.push({ row: child, depth: current.depth + 1 });
      }
    }
    return false;
  }

  get pageRows(): readonly Row[] {
    return this.host.getVisibleRows();
  }

  /** Group callbacks can return fresh objects. Key each bucket by its lowest stable member identity to
   * distinguish structurally equal buckets without sharing rows. */
  private groupMemberKey(rows: readonly Row[]): string {
    let first: string | undefined;
    for (const row of rows) {
      const identity = this.rowIdentity(row);
      if (identity === undefined) continue;
      const candidate = `${typeof identity}:${safeText(identity)}`;
      if (first === undefined || candidate < first) first = candidate;
    }
    return first ?? 'unknown';
  }

  #groupKey(
    parent: string,
    id: string,
    value: unknown,
    rows: readonly Row[]
  ): string {
    const valueType = typeof value;
    if (
      (valueType === 'object' && value !== null) ||
      valueType === 'function'
    ) {
      return `group:${parent}:${id}:${valueType}:member:${this.groupMemberKey(
        rows
      )}`;
    }
    return `group:${parent}:${id}:${valueType}:${safeText(value)}`;
  }

  #topLevelGroupBuckets(
    rows: readonly Row[]
  ): Array<{ value: unknown; rows: Row[] }> {
    return this.memoize(
      'buckets',
      [rows, this.host.groupBy, this.orderedColumns],
      () => this.computeTopLevelGroupBuckets(rows)
    );
  }

  private computeTopLevelGroupBuckets(
    rows: readonly Row[]
  ): Array<{ value: unknown; rows: Row[] }> {
    const field = normalizedGroupBy(this.host.groupBy)[0];
    if (!field) return [];
    const entry = this.#groupedColumnIndex.get(field);
    if (!entry) return [];
    return [...groupBuckets(rows, entry.column)].map(([value, rows]) => ({ value, rows }));
  }

  appendGroupKeys(keys: DataGridKey[]): void {
    const rows = this.processedRows;
    const fields = normalizedGroupBy(this.host.groupBy);
    if (fields.length && !this.usesServerData) this.appendGroups(rows, fields, 0, 'root', { keys });
  }

  get displayItems(): DisplayItem<Row>[] {
    return this.memoize(
      'display',
      [
        this.pageRows,
        this.epoch,
        this.processedRows,
        this.allSourceRows,
        this.host.childRows || this.host.groupBy ? this.host.expandedKeys : null,
        this.host.groupBy,
        this.orderedColumns,
        this.usesServerData,
        this.host.childRows,
      ],
      () => this.#computeDisplayItems()
    );
  }

  get displayIndexes(): { get(key: string): number | undefined; has(key: string): boolean } {
    const items = this.displayItems;
    return this.memoize('displayIndexes', [items], () => {
      let hasGroups = false;
      for (let index = 0; index < items.length; index += 1) {
        if (items[index]!.kind === 'group') { hasGroups = true; break; }
      }
      if (!hasGroups) {
        const byKey = new Map<DataGridKey, number>();
        for (let index = 0; index < items.length; index += 1) {
          byKey.set((items[index] as DataDisplayRow<Row>).key, index);
        }
        return new FlatDisplayIndexLookup(byKey);
      }
      return new Map(items.map((item, index) => [displayItemKey(item), index]));
    });
  }

  /** O(1) key lookup for flat ungrouped pages, backed by the cached display index. */
  flatPageKeyMap(): ReadonlyMap<DataGridKey, number> | undefined {
    if (this.host.childRows || normalizedGroupBy(this.host.groupBy).length > 0) return undefined;
    const lookup = this.displayIndexes;
    return lookup instanceof FlatDisplayIndexLookup ? lookup.byKey : undefined;
  }

  #computeDisplayItems(): DisplayItem<Row>[] {
    for (const key of this.pipelineMemo.keys()) {
      if (key.startsWith('eligible:') || key.startsWith('groupSelected:') || key.startsWith('aggregate:')) this.pipelineMemo.delete(key);
    }
    const groups = normalizedGroupBy(this.host.groupBy);
    const result: DisplayItem<Row>[] = [];
    if (groups.length > 0 && !this.usesServerData) {
      this.appendGroups(this.pageRows, groups, 0, 'root', { items: result });
      return result;
    }
    const hasRowKey = Boolean(this.host.rowKey);
    const roots = this.pageRows;
    const limit = this.services.rowLimit;
    if (!this.host.childRows) {
      const count = Math.min(roots.length, limit);
      for (let index = 0; index < count; index += 1) {
        const row = roots[index]!;
        result.push(
          hasRowKey
            ? { kind: 'row', row, key: this.keyForRow(row), depth: 0 }
            : new OccurrenceDisplayRow(row, this.#rowOccurrenceId(row as object), 0),
        );
      }
      return result;
    }
    const { byKey } = this.sourceProjection();
    const visited = new Set<unknown>();
    // Page rows are read in order; only expanded descendants use the stack (same pre-order).
    const expandedKeys = this.host.expandedKeys;
    const stack: Array<{ readonly row: Row; readonly depth: number }> = [];
    let rootIndex = 0;
    while (result.length < limit && (stack.length || rootIndex < roots.length)) {
      const nested = stack.pop();
      const row = nested ? nested.row : roots[rootIndex++]!;
      const depth = nested?.depth ?? 0;
      if (visited.has(row)) continue;
      visited.add(row);
      const item: DataDisplayRow<Row> = hasRowKey
        ? { kind: 'row', row, key: this.keyForRow(row), depth }
        : new OccurrenceDisplayRow(row, this.#rowOccurrenceId(row as object), depth);
      result.push(item);
      if (!expandedKeys.length || depth >= DATA_GRID_TREE_DEPTH_LIMIT || !arrayHasKey(expandedKeys, item.key)) continue;
      const children = this.#processedChildrenFor(row, byKey);
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push({ row: children[index]!, depth: depth + 1 });
      }
    }
    return result;
  }

  /** Expand-all needs every group key. Rendering descends only into expanded groups and
   * appends their rows directly to the display list, without copying nested subtrees. */
  private appendGroups(
    rows: readonly Row[],
    fields: readonly string[],
    depth: number,
    parent: string,
    target: { items: DisplayItem<Row>[] } | { keys: DataGridKey[] }
  ): void {
    const field = fields[depth];
    if (!field) return;
    const entry = this.#groupedColumnIndex.get(field);
    if (!entry) {
      if ('items' in target) this.#appendGroupRows(rows, depth, target.items);
      return;
    }
    for (const [value, bucket] of groupBuckets(rows, entry.column)) {
      const key = this.#groupKey(parent, entry.id, value, bucket);
      if ('keys' in target) target.keys.push(key);
      else {
        target.items.push({ kind: 'group', key, value, columnId: entry.id, rows: bucket, depth });
        if (!arrayHasKey(this.host.expandedKeys, key)) continue;
      }
      if (depth + 1 < fields.length) this.appendGroups(bucket, fields, depth + 1, key, target);
      else if ('items' in target) this.#appendGroupRows(bucket, depth + 1, target.items);
    }
  }

  #appendGroupRows(
    rows: readonly Row[],
    depth: number,
    items: DisplayItem<Row>[]
  ): void {
    const hasRowKey = Boolean(this.host.rowKey);
    for (const row of rows) {
      items.push(
        hasRowKey
          ? { kind: 'row', row, key: this.keyForRow(row), depth }
          : new OccurrenceDisplayRow(row, this.#rowOccurrenceId(row as object), depth),
      );
    }
  }

  /** A user query change (sort, filter, search) returns to the first page; report the page change
   *  the reset caused so a server-driven consumer does not keep requesting the old page. */
  emitPageReset(previousPage: number): void {
    if (previousPage === 0 || this.host.page !== 0 || !this.host.isConnected) return;
    this.services.emit('lr-page-change', pageDetail(0, this.safePageSize));
  }

  pruneFooters(): void {
    const activeFooters = new Set(this.host.columns.filter(column => typeof column.footer === 'function').map((column, index) => `footer:${columnId(column, index)}`));
    for (const key of this.pipelineMemo.keys()) if (key.startsWith('footer:') && !activeFooters.has(key)) this.pipelineMemo.delete(key);
  }

  transferRowIdentity(previous: Row, next: Row): void {
    const identity = this.#rowOccurrenceIds.get(previous as object);
    if (identity && !this.host.rowKey) this.#rowOccurrenceIds.set(next as object, identity);
  }

  /** Replaces a single row reference inside live projection maps and display items in O(1) for `updateCells()`. */
  patchRowInPlace(key: DataGridKey, nextRow: Row): number {
    const source = this.sourceProjection();
    if (source.byKey instanceof Map) {
      source.byKey.set(key, nextRow);
    } else if (source.byKey instanceof OccurrenceKeyMap) {
      source.byKey.replace(key, nextRow);
    }
    const position = this.displayIndexes.get(`row:${typeof key}:${String(key)}`) ?? -1;
    if (position >= 0) {
      const item = this.displayItems[position];
      if (item?.kind === 'row') item.row = nextRow;
    }
    return position;
  }

  visibleRows(): readonly Row[] {
    const rows = this.processedRows;
    return this.memoize(
      'visibleRows',
      [
        rows,
        this.host.paginate,
        this.usesServerData,
        this.host.pageSize,
        this.host.page,
        this.host.total,
        this.host.groupBy,
        this.orderedColumns,
      ],
      () => this.#computeVisibleRows(rows)
    );
  }
}
