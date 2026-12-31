import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import type { DataGridEditingController } from './data-grid-editing.js';
import {
  columnId,
  columnValue,
  createSearchHaystackLookup,
  filterRowIndices,
  filterRows,
  makePathReader,
  textFilterCorpus,
  pathValue,
  searchRowIndices,
  searchRows,
  sortRowIndices,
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
  type RowKeySource,
} from './data-grid-support.js';
import type { LyraElement } from '../../../internal/lyra-element.js';

const OCCURRENCE_KEY_PREFIX = 'row-occurrence-';
const FLAT_DISPLAY_CACHE_LIMIT = 512;

function formatOccurrenceKey(id: number): string {
  return `${OCCURRENCE_KEY_PREFIX}${id}`;
}

/** Escapes the separator of group keys, so a value that contains it cannot read as further levels. */
function keySegment(text: string): string {
  return text.replace(/[\\:]/g, '\\$&');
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

/** Compact O(1) lookup surface shared by `Map` and integer-backed occurrence maps. */
interface KeyLookupMap<V> {
  get(key: DataGridKey): V | undefined;
  has(key: DataGridKey): boolean;
}

function countKeysInMap(
  selectedKeys: readonly DataGridKey[],
  byKey: KeyLookupMap<unknown>,
): number {
  if (selectedKeys.length === 1) return byKey.has(selectedKeys[0]!) ? 1 : 0;
  const seen = new Set<DataGridKey>();
  let selected = 0;
  for (let index = 0; index < selectedKeys.length; index += 1) {
    const key = selectedKeys[index]!;
    if (byKey.has(key) && !seen.has(key)) {
      seen.add(key);
      selected += 1;
    }
  }
  return selected;
}

/** O(1) KeyLookupMap view over integer occurrence IDs without allocating string keys upfront. */
class OccurrenceKeyMap<V> implements KeyLookupMap<V> {
  constructor(private readonly byId: Map<number, V>) {}

  replace(key: DataGridKey, value: V): void {
    const id = parseOccurrenceKey(key);
    if (id !== undefined && this.byId.has(id)) this.byId.set(id, value);
  }

  get(key: DataGridKey): V | undefined {
    const id = parseOccurrenceKey(key);
    return id === undefined ? undefined : this.byId.get(id);
  }

  has(key: DataGridKey): boolean {
    const id = parseOccurrenceKey(key);
    return id !== undefined && this.byId.has(id);
  }
}

/** O(1) display-key lookup for flat (non-grouped) grids without allocating `row:string:...` strings. */
class FlatDisplayIndexLookup {
  constructor(readonly byKey: KeyLookupMap<number>) {}

  private decode(itemKey: string): DataGridKey | undefined {
    const key = itemKey.slice(11);
    return itemKey.startsWith('row:number:') ? Number(key) : itemKey.startsWith('row:string:') ? key : undefined;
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
  readonly byKey: KeyLookupMap<Row>;
  readonly truncated: boolean;
}

interface FlatPageSlice<Row> {
  readonly source: readonly Row[];
  readonly indices: Uint32Array | null;
  readonly start: number;
  readonly count: number;
  readonly readKey: ((row: Row) => DataGridKey | undefined) | undefined;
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
  readonly rowKey: RowKeySource<Row>;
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
  readonly editable: boolean;
  readonly cellSelection: boolean;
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
  query: string;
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
  requestChromeRender(): void;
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
  setSilent(name: 'bodyScrollTop' | 'bodyScrollInlineOffset' | 'viewportHeight', value: number): void;
  notifyScroll(name: 'bodyScrollTop' | 'bodyScrollInlineOffset' | 'viewportHeight', previous: number): void;
}

export interface GridFocus<Row> {
  row: number;
  column: number;
  /** Moves the tab stop without a render, for a caller that is followed by a render or a pool sync. */
  setRowSilent(row: number): void;
  readonly editor: DataGridEditingController<Row> | undefined;
}

/** Frozen page-event detail; `page` is 1-based and `offset` is `(page - 1) * pageSize`. */
export function pageDetail(page: number, pageSize: number): DataGridPageDetail {
  return Object.freeze({ page, pageSize, offset: Math.max(0, page - 1) * pageSize });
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
  #displayRowCacheKey: unknown;
  #displayRowCache = new WeakMap<object, DataDisplayRow<Row>>();
  #flatDisplayCache = new Map<number, DataDisplayRow<Row>>();
  #flatDisplayCacheVer?: FlatPageSlice<Row>;
  #patchedFlatRows?: Map<number, Row>;
  #patchedFlatVer?: FlatPageSlice<Row>;

  #makeRowKeyReader(rowKey = this.host.rowKey): ((row: Row) => DataGridKey | undefined) | undefined {
    if (!rowKey) return undefined;
    const read = typeof rowKey === 'function' ? rowKey : makePathReader(rowKey);
    return (row: Row) => {
      try {
        const candidate = read(row);
        return isKey(candidate) ? candidate : undefined;
      } catch {
        return undefined;
      }
    };
  }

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
    this.#displayRowCache = new WeakMap<object, DataDisplayRow<Row>>();
    this.#displayRowCacheKey = undefined;
    this.#flatDisplayCache.clear();
    this.#flatDisplayCacheVer = undefined;
    this.#patchedFlatRows = undefined;
    this.#patchedFlatVer = undefined;
  }

  memoize<Value>(key: string, inputs: readonly unknown[], compute: () => Value): Value {
    const cached = this.pipelineMemo.get(key);
    if (cached && cached.inputs.length === inputs.length) {
      let index = 0;
      while (index < inputs.length && Object.is(cached.inputs[index], inputs[index])) index += 1;
      if (index === inputs.length) return cached.value as Value;
    }
    const value = compute();
    this.pipelineMemo.set(key, { inputs, value });
    return value;
  }

  get usesServerData(): boolean {
    return this.host.server || this.host.dataSource !== null;
  }

  get safePage(): number {
    // A data source supplies the upper bound with its first response.
    return this.indeterminatePage || (this.host.dataSource !== null && this.safeTotal === -1)
      ? finiteInteger(this.host.page, 1, 1)
      : finiteInteger(this.host.page, 1, 1, Math.max(1, this.host.pageCount));
  }

  get safePageSize(): number {
    return finiteCount(this.host.pageSize);
  }

  get safeTotal(): number {
    return this.host.total === -1 ? -1 : finiteCount(this.host.total);
  }

  /** Resolve a previous edit's keys separately so it cannot evict the live projection. */
  sourceProjection(rowKey = this.host.rowKey): SourceProjection<Row> {
    return this.memoize(
      rowKey === this.host.rowKey ? 'source' : 'editSource',
      [this.epoch, this.services.rawData, this.host.childRows, rowKey, this.services.rowLimit],
      () => this.#computeSourceProjection(rowKey)
    );
  }

  #computeSourceProjection(keySource: GridHost<Row>['rowKey']): SourceProjection<Row> {
    const roots = this.services.rawData;
    const limit = this.services.rowLimit;
    const readKey = this.#makeRowKeyReader(keySource);

    // Fast path for flat datasets: avoids per-row stack checks and redundant rowKey path parsing.
    if (!this.host.childRows) {
      const count = Math.min(roots.length, limit);
      const result: Row[] = [];
      // A repeated row repeats its field key. Only a callback may answer differently the second time.
      const visited = typeof keySource === 'function' ? new Set<unknown>() : undefined;
      const byKey = readKey ? new Map<DataGridKey, Row>() : undefined;
      const byOccurrence = readKey ? undefined : new Map<number, Row>();
      for (let index = 0; index < count; index += 1) {
        const row = roots[index]!;
        if ((typeof row !== 'object' || row === null) && typeof row !== 'function') continue;
        if (byKey && readKey) {
          if (visited?.has(row)) continue;
          visited?.add(row);
          const rowKey = readKey(row);
          if (rowKey === undefined || byKey.has(rowKey)) continue;
          byKey.set(rowKey, row);
        } else {
          const occurrence = this.#rowOccurrenceId(row as object);
          if (byOccurrence!.has(occurrence)) continue;
          byOccurrence!.set(occurrence, row);
        }
        result.push(row);
      }
      return {
        rows: Object.freeze(result),
        byKey: byKey ?? new OccurrenceKeyMap(byOccurrence!),
        truncated: this.dataAdmissionTruncated || roots.length > limit,
      };
    }

    const result: Row[] = [];
    const visited = new Set<unknown>();
    const byKey = readKey ? new Map<DataGridKey, Row>() : undefined;
    const byOccurrence = readKey ? undefined : new Map<number, Row>();
    const childCache = this.#childCache();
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
      if (byKey && readKey) {
        const rowKey = readKey(row);
        if (rowKey === undefined || byKey.has(rowKey)) continue;
        byKey.set(rowKey, row);
      } else {
        const occurrence = this.#rowOccurrenceId(row as object);
        if (byOccurrence!.has(occurrence)) continue;
        byOccurrence!.set(occurrence, row);
      }
      result.push(row);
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
    byIdentity: KeyLookupMap<Row> = this.sourceProjection().byKey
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

  get isFlatDisplay(): boolean {
    return !this.host.childRows && normalizedGroupBy(this.host.groupBy).length === 0;
  }

  get #isFlatClient(): boolean {
    return !this.usesServerData && this.isFlatDisplay;
  }

  /** Compact `Uint32Array` index indirection for flat client sort/filter/search; `null` means identity order. */
  flatProcessedIndices(): Uint32Array | null {
    const rows = this.canonicalRootRows;
    const searchQuery = this.host.query ?? '';
    return this.memoize(
      'processedIndices',
      [
        rows,
        this.epoch,
        this.host.columns,
        this.host.filters,
        searchQuery,
        this.host.searchFn,
        this.host.sort,
        this.services.effectiveLocale,
      ],
      () => this.#computeFlatProcessedIndices(rows, searchQuery),
    );
  }

  #computeFlatProcessedIndices(rows: readonly Row[], searchQuery: string): Uint32Array | null {
    let cur: Uint32Array | null = null;
    if (this.host.sort.length > 0) {
      cur = this.memoize(
        'sortedIndices',
        [rows, this.epoch, this.host.columns, this.host.sort, this.services.effectiveLocale],
        () => sortRowIndices(rows, undefined, this.host.columns, this.host.sort, this.services.effectiveLocale),
      );
    }
    if (this.host.filters.length === 0) {
      this.pipelineMemo.delete('filterText');
    } else {
      cur = filterRowIndices(
        rows,
        cur ?? undefined,
        this.host.columns,
        this.host.filters,
        this.services.effectiveLocale,
        this.#filterText,
      );
    }
    const trimmedSearch = searchQuery.trim();
    if (!trimmedSearch) {
      this.pipelineMemo.delete('searchHaystacks');
      return cur;
    }
    const haystacks = !this.host.searchFn
      ? this.memoize('searchHaystacks', [rows, this.epoch, this.host.columns, this.services.effectiveLocale], () =>
          createSearchHaystackLookup(this.host.columns, this.services.effectiveLocale),
        )
      : undefined;
    return searchRowIndices(
      rows,
      cur ?? undefined,
      this.host.columns,
      searchQuery,
      this.services.effectiveLocale,
      this.host.searchFn,
      haystacks,
    );
  }

  /** Number of rows after client sort/filter/search without materializing a `Row[]` copy in flat mode. */
  get processedCount(): number {
    if (this.#isFlatClient) {
      const indices = this.flatProcessedIndices();
      return indices ? indices.length : this.canonicalRootRows.length;
    }
    return this.processedRows.length;
  }

  get processedRows(): readonly Row[] {
    if (this.#isFlatClient) {
      const rows = this.canonicalRootRows;
      const indices = this.flatProcessedIndices();
      if (!indices) return rows;
      return this.memoize('processedFlatRows', [rows, indices], () => {
        const out = new Array<Row>(indices.length);
        for (let i = 0; i < indices.length; i += 1) out[i] = rows[indices[i]!]!;
        return out;
      });
    }
    const rows = this.canonicalRootRows;
    const searchQuery = this.host.query ?? '';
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
        searchQuery,
        this.host.searchFn,
        this.host.sort,
        this.services.effectiveLocale,
      ],
      () => this.#computeProcessedClientRows(rows, searchQuery)
    );
  }

  get #filterText() {
    return this.memoize('filterText', [this.allSourceRows, this.host.columns, this.services.effectiveLocale],
      () => textFilterCorpus<Row>(this.services.effectiveLocale));
  }

  #computeProcessedClientRows(rows: readonly Row[], searchQuery: string): readonly Row[] {
    if (this.usesServerData) return rows;
    if (this.host.childRows) {
      const sorted = this.host.sort.length === 0
        ? rows
        : this.memoize('sorted', [rows, this.epoch, this.host.columns, this.host.sort, this.services.effectiveLocale],
            () => sortRows(rows, this.host.columns, this.host.sort, this.services.effectiveLocale));
      return sorted.filter(row => this.#rowMatches(row) ||
        (this.host.filterFromLeafRows && this.#hasMatchingDescendant(row)));
    }
    // Grouped client mode reuses the flat index projection to avoid duplicating filter/search loops.
    const indices = this.#computeFlatProcessedIndices(rows, searchQuery);
    if (!indices) return rows;
    const out = new Array<Row>(indices.length);
    for (let i = 0; i < indices.length; i += 1) out[i] = rows[indices[i]!]!;
    return out;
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
      const { rowKey } = this.host;
      if (rowKey) {
        const candidate = typeof rowKey === 'function' ? rowKey(row) : pathValue(row, rowKey);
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
    if (!this.host.paginate || this.usesServerData) {
      return rows === this.allSourceRows ? rows : freezeSnapshot(rows);
    }
    const size = this.safePageSize;
    if (size === 0) return [];
    const start = (this.safePage - 1) * size;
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
    const searchQuery = this.host.query ?? '';
    const matches = this.memoize('rowMatches', [source, this.host.columns, this.host.filters,
      searchQuery, this.host.searchFn, this.services.effectiveLocale], () => {
      const haystacks = !this.host.searchFn && searchQuery.trim() ? this.memoize('treeHaystacks',
        [source, this.host.columns, this.services.effectiveLocale], () => createSearchHaystackLookup(this.host.columns, this.services.effectiveLocale)) : undefined;
      return new Set(searchRows(filterRows(source, this.host.columns, this.host.filters, this.services.effectiveLocale, this.#filterText),
        this.host.columns, searchQuery, this.services.effectiveLocale, this.host.searchFn, haystacks));
    });
    return matches.has(row);
  }

  #processedChildrenFor(row: Row, byIdentity: KeyLookupMap<Row>): Row[] {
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

  /** Group callbacks can return fresh objects, and two symbols can share a description. Key each bucket by its lowest stable member identity to
   * distinguish structurally equal buckets without sharing rows. */
  private groupMemberKey(rows: readonly Row[]): string {
    let first: string | undefined;
    for (const row of rows) {
      const identity = this.rowIdentity(row);
      if (identity === undefined) continue;
      const candidate = `${typeof identity}:${keySegment(safeText(identity))}`;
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
    const prefix = `group:${parent}:${keySegment(id)}:${valueType}`;
    if (
      (valueType === 'object' && value !== null) ||
      valueType === 'function' ||
      valueType === 'symbol'
    ) {
      return `${prefix}:member:${this.groupMemberKey(rows)}`;
    }
    return `${prefix}:${keySegment(safeText(value))}`;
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

  #flatPageSlice(): FlatPageSlice<Row> {
    const source = this.canonicalRootRows;
    const proc = this.usesServerData ? null : this.flatProcessedIndices();
    const paginate = this.host.paginate && !this.usesServerData;
    const pageSize = paginate ? this.safePageSize : 0;
    const page = paginate ? this.safePage : 1;
    const limit = this.services.rowLimit;
    return this.memoize(
      'flatPageSlice',
      [source, proc, this.epoch, this.host.rowKey, paginate, pageSize, page, limit],
      () => {
        const readKey = this.host.rowKey ? this.#makeRowKeyReader() : undefined;
        const total = proc ? proc.length : source.length;
        if (!paginate) {
          return { source, indices: proc, start: 0, count: Math.min(total, limit), readKey };
        }
        if (pageSize === 0) {
          return { source, indices: null, start: 0, count: 0, readKey };
        }
        const start = (page - 1) * pageSize;
        const available = Math.max(0, Math.min(pageSize, total - start));
        const count = Math.min(available, limit);
        if (proc) {
          return {
            source,
            indices: proc.subarray(start, start + count),
            start: 0,
            count,
            readKey,
          };
        }
        return { source, indices: null, start, count, readKey };
      },
    );
  }

  /** @internal Current size of the bounded flat display-row cache. */
  get flatDisplayCacheSize(): number {
    return this.#flatDisplayCache.size;
  }

  #flatRowKeyAt(slice: FlatPageSlice<Row>, index: number): DataGridKey {
    const row = slice.source[slice.indices ? slice.indices[index]! : slice.start + index]!;
    return slice.readKey ? slice.readKey(row)! : formatOccurrenceKey(this.#rowOccurrenceId(row as object));
  }

  /** Counts selected keys present in the current flat page without freezing `pageRows` or indexing all rows. */
  countSelectedInFlatPage(selectedKeys: readonly DataGridKey[]): number {
    const slice = this.#flatPageSlice();
    if (selectedKeys.length === 0 || slice.count === 0) return 0;
    return this.memoize('selectAllFlat', [slice, this.epoch, selectedKeys], () => {
      const { byKey, rows: sourceRows } = this.sourceProjection();
      // Full-source unpaginated flat page: every source key is visible, so check O(K) against byKey.
      if (slice.indices === null && slice.start === 0 && slice.count === sourceRows.length) {
        return countKeysInMap(selectedKeys, byKey);
      }
      // If displayIndexes is already built for this slice, reuse its O(1) map directly.
      const cachedIndexes = this.pipelineMemo.get('displayIndexes');
      if (
        cachedIndexes &&
        cachedIndexes.inputs[0] === slice &&
        cachedIndexes.inputs[1] === this.epoch &&
        cachedIndexes.value instanceof FlatDisplayIndexLookup &&
        selectedKeys.length < slice.count
      ) {
        return countKeysInMap(selectedKeys, cachedIndexes.value.byKey);
      }
      const keySet = selectedKeys.length > 4 ? new Set<DataGridKey>(selectedKeys) : undefined;
      let selected = 0;
      for (let index = 0; index < slice.count; index += 1) {
        const key = this.#flatRowKeyAt(slice, index);
        if (keySet ? keySet.has(key) : arrayHasKey(selectedKeys, key)) selected += 1;
      }
      return selected;
    });
  }

  /** Resolves a flat Shift-click range directly from the slice without materializing every display row. */
  flatSelectionRange(
    anchorKey: DataGridKey,
    targetKey: DataGridKey,
    canSelect: (row: Row) => boolean,
  ): DataDisplayRow<Row>[] | undefined {
    const slice = this.#flatPageSlice();
    let anchorIndex = -1;
    let targetIndex = -1;
    for (let index = 0; index < slice.count; index += 1) {
      const key = this.#flatRowKeyAt(slice, index);
      if (anchorIndex < 0 && Object.is(key, anchorKey)) anchorIndex = index;
      if (targetIndex < 0 && Object.is(key, targetKey)) targetIndex = index;
      if (anchorIndex >= 0 && targetIndex >= 0) break;
    }
    if (anchorIndex < 0 || targetIndex < 0) return undefined;
    const from = Math.min(anchorIndex, targetIndex);
    const to = Math.max(anchorIndex, targetIndex);
    const range: DataDisplayRow<Row>[] = [];
    for (let index = from; index <= to; index += 1) {
      const candidate = this.#flatItemAt(slice, index) as DataDisplayRow<Row>;
      if (canSelect(candidate.row)) range.push(candidate);
    }
    return range;
  }

  /** Opaque identity token for the current display projection without eagerly materializing rows. */
  get displayVersion(): object {
    return this.isFlatDisplay ? this.#flatPageSlice() : this.displayItems;
  }

  /** Number of visible display rows without allocating `DataDisplayRow` wrappers for flat grids. */
  get displayCount(): number {
    return this.isFlatDisplay ? this.#flatPageSlice().count : this.displayItems.length;
  }

  /** Materializes one display item on demand, caching only accessed rows in flat mode. */
  displayItemAt(index: number): DisplayItem<Row> | undefined {
    if (!this.isFlatDisplay) return this.displayItems[index];
    const slice = this.#flatPageSlice();
    return index >= 0 && index < slice.count ? this.#flatItemAt(slice, index) : undefined;
  }

  #flatItemAt(slice: FlatPageSlice<Row>, index: number): DisplayItem<Row> {
    if (this.#flatDisplayCacheVer !== slice) {
      this.#flatDisplayCache.clear();
      this.#flatDisplayCacheVer = slice;
    }
    let item = this.#flatDisplayCache.get(index);
    if (item !== undefined) {
      if (this.#flatDisplayCache.size >= FLAT_DISPLAY_CACHE_LIMIT / 2) {
        this.#flatDisplayCache.delete(index);
        this.#flatDisplayCache.set(index, item);
      }
      return item;
    }
    const patched = this.#patchedFlatVer === slice ? this.#patchedFlatRows?.get(index) : undefined;
    const row = patched ?? slice.source[slice.indices ? slice.indices[index]! : slice.start + index]!;
    if (typeof this.host.rowKey === 'function') {
      if (this.#displayRowCacheKey !== this.host.rowKey) {
        this.#displayRowCacheKey = this.host.rowKey;
        this.#displayRowCache = new WeakMap<object, DataDisplayRow<Row>>();
      }
      const cache = this.#displayRowCache;
      item = cache.get(row as object);
      if (!item) {
        item = { kind: 'row', row, key: slice.readKey!(row)!, depth: 0 };
        cache.set(row as object, item);
      }
    } else if (slice.readKey) {
      item = { kind: 'row', row, key: slice.readKey(row)!, depth: 0 };
    } else {
      item = new OccurrenceDisplayRow(row, this.#rowOccurrenceId(row as object), 0);
    }
    if (this.#flatDisplayCache.size >= FLAT_DISPLAY_CACHE_LIMIT) {
      const oldest = this.#flatDisplayCache.keys().next().value;
      if (oldest !== undefined) this.#flatDisplayCache.delete(oldest);
    }
    this.#flatDisplayCache.set(index, item);
    return item;
  }

  get displayItems(): DisplayItem<Row>[] {
    if (this.isFlatDisplay) {
      const slice = this.#flatPageSlice();
      return this.memoize('display', [slice, this.epoch, this.host.rowKey], () => {
        const flat = new Array<DisplayItem<Row>>(slice.count);
        for (let index = 0; index < slice.count; index += 1) flat[index] = this.#flatItemAt(slice, index);
        return flat;
      });
    }
    return this.memoize(
      'display',
      [
        this.pageRows,
        this.epoch,
        this.processedRows,
        this.allSourceRows,
        this.host.expandedKeys,
        this.host.groupBy,
        this.orderedColumns,
        this.usesServerData,
        this.host.childRows,
      ],
      () => this.#computeDisplayItems()
    );
  }

  get displayIndexes(): { get(key: string): number | undefined; has(key: string): boolean } {
    if (this.isFlatDisplay) {
      const slice = this.#flatPageSlice();
      return this.memoize('displayIndexes', [slice, this.epoch], () => {
        const { source, indices, start, count, readKey } = slice;
        if (readKey) {
          const byKey = new Map<DataGridKey, number>();
          for (let index = 0; index < count; index += 1) {
            const row = source[indices ? indices[index]! : start + index]!;
            byKey.set(readKey(row)!, index);
          }
          return new FlatDisplayIndexLookup(byKey);
        }
        const byOccurrence = new Map<number, number>();
        for (let index = 0; index < count; index += 1) {
          const row = source[indices ? indices[index]! : start + index]!;
          byOccurrence.set(this.#rowOccurrenceId(row as object), index);
        }
        return new FlatDisplayIndexLookup(new OccurrenceKeyMap(byOccurrence));
      });
    }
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
    if (previousPage <= 1 || this.host.page !== 1 || !this.host.isConnected) return;
    this.services.emit('lr-page-change', pageDetail(1, this.safePageSize));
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
      if (this.isFlatDisplay) {
        const slice = this.#flatPageSlice();
        if (this.#patchedFlatVer !== slice) {
          this.#patchedFlatRows = new Map<number, Row>();
          this.#patchedFlatVer = slice;
        }
        this.#patchedFlatRows!.set(position, nextRow);
        if (this.#flatDisplayCacheVer === slice) {
          const cached = this.#flatDisplayCache.get(position);
          if (cached) {
            cached.row = nextRow;
            this.#displayRowCache.set(nextRow as object, cached);
          }
        }
        const displayMemo = this.pipelineMemo.get('display');
        if (displayMemo?.inputs[0] === slice) {
          const item = (displayMemo.value as DisplayItem<Row>[])[position];
          if (item?.kind === 'row') {
            item.row = nextRow;
            this.#displayRowCache.set(nextRow as object, item);
          }
        }
      } else {
        const item = this.displayItems[position];
        if (item?.kind === 'row') {
          item.row = nextRow;
          this.#displayRowCache.set(nextRow as object, item);
        }
      }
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
