import { DataGridLazyPart } from './data-grid-lazy-part.js';
import type { PropertyValues } from 'lit';
import { callerFormatted, callerFormattedOptionalText } from '../../../internal/caller-format.js';
import { clipboardWriteFailure, clipboardWriteSuccess } from '../../../internal/clipboard.js';
import { resolveCsvTextOptions } from '../../../internal/csv.js';
import { downloadBlob } from '../../../internal/download.js';
import {
  getOwnDataDescriptor,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { finiteCount, finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import type { DirectClipboardAttempt } from './data-grid-export.js';
import { columnId, columnValue, filterList, filterRows, finiteValue, rowsAsDelimited, searchRows } from './data-grid-processing.js';
import type { DataGridProjection, GridColumnState, GridHost, GridServices } from './data-grid-projection.js';
import type { DataGridSelection } from './data-grid-selection.js';
import {
  arrayHasKey,
  boundedEntries,
  freezeSnapshot,
  isCellAlignment,
  keysEqual,
  MAX_DATA_GRID_KEY_ENTRIES,
  normalizedGroupBy,
  safeText,
  serializableFilterValue,
  type DataDisplayGroup,
  type DataDisplayRow,
} from './data-grid-support.js';
import type {
  DataGridCellAddress,
  DataGridCellPatch,
  DataGridColumn,
  DataGridCsvOptions,
  DataGridExportOptions,
  DataGridFacets,
  DataGridFilter,
  DataGridKey,
  DataGridPinSide,
  DataGridSortingState,
  DataGridState,
  SortingState,
} from './data-grid-types.js';

export function snapshotSort(sort: SortingState): SortingState {
  return freezeSnapshot(sort.map((item) => Object.freeze({ ...item })));
}

export function snapshotFilters(filters: readonly DataGridFilter[]) {
  return freezeSnapshot(
    filters.map(({ id, value }) =>
      Object.freeze({ id, value: serializableFilterValue(value) }),
    ),
  );
}

/** Admits up to `limit` own data entries from a caller row array without executing getters. */
export function admitRows<Row>(
  value: readonly Row[],
  limit: number,
): { readonly rows: readonly Row[]; readonly truncated: boolean } {
  const admitted: Row[] = [];
  let length = 0;
  try {
    if (Array.isArray(value)) {
      length = readOwnArrayLength(value) ?? 0;
      const end = Math.min(length, limit);
      for (let index = 0; index < end; index += 1) {
        let descriptor: PropertyDescriptor | undefined;
        try {
          descriptor = Object.getOwnPropertyDescriptor(value, index);
        } catch {
          continue;
        }
        if (!descriptor || !('value' in descriptor)) continue;
        const row = descriptor.value;
        if (row !== null && (typeof row === 'object' || typeof row === 'function')) admitted.push(row as Row);
      }
    }
  } catch {
    // Keep the safely admitted prefix of a revoked or hostile array.
  }
  return { rows: Object.freeze(admitted), truncated: length > limit };
}

/** Clones and freezes admitted caller filter records while tolerating hostile entries. */
export function snapshotFilterEntries(value: readonly DataGridFilter[]): readonly DataGridFilter[] {
  const next: DataGridFilter[] = [];
  for (const filter of boundedEntries(value, (entry) => entry as DataGridFilter | undefined)) {
    try {
      if (!filter || typeof filter.id !== 'string') continue;
      const filterRaw = filter.value;
      const list = filterList(filterRaw);
      const filterValue = list ? Object.freeze(list) : filterRaw;
      next.push(Object.freeze({ id: filter.id, value: filterValue }));
    } catch {
      // Keep later valid filters when a hostile record/getter fails.
    }
  }
  return Object.freeze(next);
}

/** Clones and freezes admitted caller sort records while tolerating hostile entries. */
export function snapshotSortEntries(value: SortingState): SortingState {
  const next: DataGridSortingState[number][] = [];
  for (const item of boundedEntries(value, (entry) => entry as DataGridSortingState[number] | undefined)) {
    try {
      if (!item || typeof item.id !== 'string') continue;
      next.push(Object.freeze({ id: item.id, desc: Boolean(item.desc) }));
    } catch {
      // Keep later valid sort records when a hostile record/getter fails.
    }
  }
  return Object.freeze(next);
}

/** Resolves a caller `selectedRows` assignment against the current source rows with reentrancy guard. */
export function collectAdmittedSelectedRows<Row>(
  candidates: readonly Row[],
  source: readonly Row[],
  single: boolean,
  isCurrent: () => boolean,
): readonly Row[] | undefined {
  const sourceSet = new Set(source);
  const seen = new Set<Row>();
  const rows: Row[] = [];
  try {
    if (isRuntimeArray(candidates)) {
      const rawLength = readOwnArrayLength(candidates);
      const length = Math.min(rawLength ?? 0, MAX_DATA_GRID_KEY_ENTRIES);
      for (let index = 0; index < length; index += 1) {
        if (!Object.hasOwn(candidates, index)) continue;
        // An element getter may reassign the selection; the newer assignment then wins.
        const row = candidates[index] as Row;
        if (!isCurrent()) return undefined;
        if (!sourceSet.has(row) || seen.has(row)) continue;
        seen.add(row);
        rows.push(row);
        if (single) break;
      }
    }
  } catch {
    // Keep the admitted prefix when a hostile array or element throws.
  }
  return rows;
}

/** Target interface for restoring a persisted partial {@link DataGridState}. */
export interface GridStateTarget<Row> {
  readonly columns: GridHost<Row>['columns'];
  columnOrder: readonly string[];
  sort: SortingState;
  filters: readonly DataGridFilter[];
  query: string;
  selectedRowKeys: readonly DataGridKey[];
  expandedRowKeys: readonly DataGridKey[];
  page: number;
  pageSize: number;
}

function validColumnMap<Value, Input>(
  record: Record<string, Input>,
  known: Set<string>,
  convert: (value: Input) => Value,
): Map<string, Value> {
  const result = new Map<string, Value>();
  for (const id of known) {
    const descriptor = getOwnDataDescriptor(record, id);
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !descriptor.enumerable
    )
      continue;
    result.set(id, convert(descriptor.value as Input));
  }
  return result;
}

/** Builds a frozen, serializable snapshot of the grid's current view state. */
export function serializeGridState<Row>(
  host: GridHost<Row>,
  model: DataGridProjection<Row>,
  settings: GridColumnState,
): DataGridState {
  const query = host.query ?? '';
  return Object.freeze({
    formatVersion: 2,
    order: freezeSnapshot(host.columnOrder),
    widths: Object.freeze(Object.fromEntries(settings.widths)),
    visibility: Object.freeze(Object.fromEntries(settings.visibility)),
    pinning: Object.freeze(Object.fromEntries(settings.pinning)),
    sort: snapshotSort(host.sort),
    filters: snapshotFilters(host.filters),
    query,
    search: query,
    selectedRowKeys: freezeSnapshot(host.selectedRowKeys),
    expandedRowKeys: freezeSnapshot(host.expandedKeys),
    selectedKeys: freezeSnapshot(host.selectedRowKeys),
    expandedKeys: freezeSnapshot(host.expandedKeys),
    page: model.safePage,
    pageSize: model.safePageSize,
  });
}

/** Applies known fields from a partial serialized view state, ignoring malformed values. */
export function applyGridState<Row>(
  target: GridStateTarget<Row>,
  settings: GridColumnState,
  state: DataGridState,
): void {
  const isRecord = (value: unknown): boolean => isSafeNonArrayObject(value);
  const isList = (value: unknown): boolean => isRuntimeArray(value);
  if (!isRecord(state)) return;
  const known = new Set(
    target.columns.map((column, index) => columnId(column, index)),
  );
  const knownRecord = <T,>(entry: unknown): T | undefined =>
    isSafeNonArrayObject(entry) && typeof entry['id'] === 'string' && known.has(entry['id'])
      ? (entry as T)
      : undefined;
  if (isList(state.order))
    target.columnOrder = boundedEntries(state.order, (id) =>
      typeof id === 'string' && known.has(id) ? id : undefined,
    );
  if (state.widths && isRecord(state.widths))
    settings.widths = validColumnMap(state.widths, known, (width) =>
      finiteRange(width, 0, 0),
    );
  if (state.visibility && isRecord(state.visibility))
    settings.visibility = validColumnMap(state.visibility, known, Boolean);
  if (state.pinning && isRecord(state.pinning))
    settings.pinning = validColumnMap<DataGridPinSide, unknown>(state.pinning, known, (side) =>
      side === 'left' || side === 'right' || side === 'start' || side === 'end'
        ? side
        : false,
    );
  if (isList(state.sort))
    target.sort = boundedEntries(state.sort, knownRecord<DataGridSortingState[number]>);
  if (isList(state.filters))
    target.filters = boundedEntries(state.filters, knownRecord<DataGridFilter>);
  if (typeof state.query === 'string') target.query = state.query;
  else if (typeof state.search === 'string') target.query = state.search;
  const selectedRowKeys = isList(state.selectedRowKeys)
    ? state.selectedRowKeys
    : isList(state.selectedKeys)
      ? state.selectedKeys
      : undefined;
  const expandedRowKeys = isList(state.expandedRowKeys)
    ? state.expandedRowKeys
    : isList(state.expandedKeys)
      ? state.expandedKeys
      : undefined;
  if (selectedRowKeys) target.selectedRowKeys = selectedRowKeys;
  if (expandedRowKeys) target.expandedRowKeys = expandedRowKeys;
  if (state.page !== undefined) target.page = finiteInteger(state.page, 1, 1);
  if (state.pageSize !== undefined)
    target.pageSize = finiteCount(state.pageSize);
}

/** Computes facets after every other column filter but before this column's own filter. */
export function computeColumnFacets<Row>(
  host: GridHost<Row>,
  model: DataGridProjection<Row>,
  columnIdValue: string,
  locale: string,
): DataGridFacets {
  const uniqueValues = new Map<unknown, number>();
  if (model.usesServerData) return Object.freeze({ uniqueValues });
  const entry = model.columnIndex.get(columnIdValue);
  if (!entry) return Object.freeze({ uniqueValues });
  const otherFilters = host.filters.filter(
    (filter) => filter.id !== columnIdValue,
  );
  const rows = searchRows(
    filterRows(model.canonicalRootRows, host.columns, otherFilters, locale),
    host.columns,
    host.query ?? '',
    locale,
    host.searchFn,
  );
  let minimum = Number.POSITIVE_INFINITY;
  let maximum = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    const value = columnValue(entry.column, row);
    uniqueValues.set(value, (uniqueValues.get(value) ?? 0) + 1);
    const number = finiteValue(value);
    if (number !== undefined) {
      minimum = Math.min(minimum, number);
      maximum = Math.max(maximum, number);
    }
  }
  return Number.isFinite(minimum) && Number.isFinite(maximum)
    ? Object.freeze({
        uniqueValues,
        minMax: Object.freeze([minimum, maximum] as const),
      })
    : Object.freeze({ uniqueValues });
}

/** Formats visible columns of `rows` as formula-safe delimited text. */
export function formatDelimitedRows<Row>(
  model: DataGridProjection<Row>,
  rows: readonly Row[],
  options: DataGridCsvOptions,
  locale: string,
): string {
  const active = model.visibleColumns.map(({ column, id }) => ({
    ...column,
    id,
    value: (row: Row): unknown => {
      const raw = columnValue(column, row);
      const formatted = callerFormatted(column.formatter, [raw, row], () => undefined);
      return typeof formatted === 'string' ? formatted : raw;
    },
    hidden: false,
  }));
  const { delimiter, decimal } = resolveCsvTextOptions(options, locale);
  return rowsAsDelimited(rows, active, { ...options, delimiter, decimal });
}

/** Triggers a UTF-8 CSV file download, announcing and emitting `lr-export-error` on failure. */
export function exportCsvFile<Row>(
  host: GridHost<Row>,
  services: GridServices<Row>,
  text: string,
  options: DataGridExportOptions,
  announce: (message: string) => void,
): void {
  const ownerDocument = host.ownerDocument;
  if (!ownerDocument.defaultView) return;
  const name = options.fileName || 'data';
  try {
    downloadBlob(
      text,
      /\.[a-z\d]{1,5}$/iu.test(name) ? name : `${name}.csv`,
      'text/csv;charset=utf-8',
      ownerDocument,
    );
  } catch (error) {
    announce(services.localize('exportFailed'));
    services.emit('lr-export-error', Object.freeze({ format: 'csv' as const, error }));
  }
}

const FORBIDDEN_PATCH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

function shallowCloneRow<T extends object>(value: T): Record<string, unknown> {
  if (Array.isArray(value)) return [...value] as unknown as Record<string, unknown>;
  return Object.assign(Object.create(Object.getPrototypeOf(value) as object | null) as object, value) as Record<
    string,
    unknown
  >;
}

function patchRowPath<Row>(row: Row, path: string, value: unknown): Row | undefined {
  if (typeof row !== 'object' || row === null || path === '') return undefined;
  if (!path.includes('.')) {
    if (FORBIDDEN_PATCH_SEGMENTS.has(path)) return undefined;
    const copy = shallowCloneRow(row as object);
    copy[path] = value;
    return copy as Row;
  }
  const segments = path.split('.');
  if (segments.some((segment) => segment === '' || FORBIDDEN_PATCH_SEGMENTS.has(segment))) return undefined;
  const root = shallowCloneRow(row as object);
  let current = root;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!;
    const own = Object.hasOwn(current, segment) ? current[segment] : undefined;
    const next = typeof own === 'object' && own !== null ? shallowCloneRow(own) : {};
    current[segment] = next;
    current = next;
  }
  current[segments[segments.length - 1]!] = value;
  return root as Row;
}

export interface GridCellPatchTarget<Row> {
  readonly host: GridHost<Row>;
  readonly model: DataGridProjection<Row>;
  readonly editingCell: DataGridCellAddress | null;
  readonly hasTruncatedSource: boolean;
  readonly patchCellText: (rowPosition: number, columnId: string, text: string, title?: string, align?: string) => boolean;
  readonly recordRowPatch: (key: DataGridKey, previous: Row, nextRow: Row) => void;
  /** Receives each replacement under the row it replaces. */
  readonly applyFullDataPatch: (replaced: ReadonlyMap<Row, Row>) => void;
  readonly requestRender: () => void;
}

interface PatchedRow<Row> {
  readonly previous: Row;
  row: Row;
  readonly columnIds: Set<string>;
}

type GridColumnEntry<Row> = DataGridProjection<Row>['visibleColumns'][number];

/** Whether a cell can change when only other fields of its row do. A formatter that declares one
 *  parameter reads the value alone. */
function readsWholeRow<Row>({ formatter, cellTitle, cellAlign }: DataGridColumn<Row>): boolean {
  return Boolean(cellTitle || cellAlign || (formatter && formatter.length !== 1));
}

function fieldRoot(field: string): string {
  const dot = field.indexOf('.');
  return dot < 0 ? field : field.slice(0, dot);
}

/** The columns whose cells can depend on fields that another column writes. */
function dependentColumns<Row>(model: DataGridProjection<Row>): readonly GridColumnEntry<Row>[] {
  const columns = model.visibleColumns;
  return model.memoize('patchDependents', [columns], () => {
    const fields = new Map<string, number>();
    for (const { column } of model.orderedColumns) {
      if (!column.field) continue;
      const root = fieldRoot(column.field);
      fields.set(root, (fields.get(root) ?? 0) + 1);
    }
    return columns.filter(({ column }) =>
      column.value !== undefined || readsWholeRow(column) || (column.field && fields.get(fieldRoot(column.field))! > 1));
  });
}

/** Whether the class, selection control or open detail panel of a row can differ after a patch. */
function rowChromeChanged<Row>(host: GridHost<Row>, key: DataGridKey, previous: Row, row: Row): boolean {
  const { rowClass, selectableRows } = host;
  return (
    (host.rowDetail !== null && arrayHasKey(host.expandedKeys, key)) ||
    (selectableRows !== null && selectableRows(previous) !== selectableRows(row)) ||
    callerFormattedOptionalText(rowClass, [previous], () => undefined) !==
      callerFormattedOptionalText(rowClass, [row], () => undefined)
  );
}

function shownCell<Row>(column: DataGridColumn<Row>, row: Row) {
  const value = columnValue(column, row);
  const own = column.cellAlign ? callerFormatted(column.cellAlign, [row], () => undefined) : undefined;
  return {
    content: callerFormatted(column.formatter, [value, row], () => safeText(value)),
    title: column.cellTitle
      ? (callerFormattedOptionalText(column.cellTitle, [row], () => undefined) ?? '')
      : undefined,
    align: column.cellAlign ? (isCellAlignment(own) ? own : column.align ?? 'start') : undefined,
  };
}

/** Custom predicates, comparators and footers can read any field. Built-in sorting and
 *  filtering depend only on the active columns' values, even when those columns are hidden. */
function projectionChanged<Row>(
  { sort, filters }: GridHost<Row>,
  model: DataGridProjection<Row>,
  updated: ReadonlyMap<DataGridKey, PatchedRow<Row>>,
): boolean {
  const visible = model.visibleColumns;
  const watched = model.memoize('patchProjection', [visible, sort, filters], () => {
    if (visible.some(({ column }) => typeof column.footer === 'function')) return null;
    if (!sort.length && !filters.length) return [];
    const columns = model.columnIndex;
    if (sort.some(({ id }) => columns.get(id)?.column.comparator) ||
        filters.some(({ id }) => columns.get(id)?.column.filterFn)) return null;
    const active = new Set([...sort, ...filters].map(({ id }) => id));
    return model.orderedColumns.filter(({ id }) => active.has(id));
  });
  if (!watched) return true;
  for (const { column } of watched) {
    for (const { previous, row } of updated.values()) {
      if (!Object.is(columnValue(column, previous), columnValue(column, row))) return true;
    }
  }
  return false;
}

/** Applies targeted cell patches in O(k) when active sort/filter/search/grouping/footers are unaffected. */
export function applyCellPatches<Row>(
  target: GridCellPatchTarget<Row>,
  patches: readonly DataGridCellPatch[],
): number {
  if (!Array.isArray(patches) || patches.length === 0) return 0;
  const { host, model } = target;
  const byKey = model.sourceProjection().byKey;
  const { rowKey } = host;
  const keyRoot = typeof rowKey === 'string' ? fieldRoot(rowKey) : undefined;
  // `data` holds the root rows only; a nested row belongs to its parent and has nowhere to be written.
  const roots = host.childRows ? new Set(model.canonicalRootRows) : undefined;
  const updated = new Map<DataGridKey, PatchedRow<Row>>();
  let applied = 0;
  let wroteThroughSetter = false;
  let requiresFullRefresh =
    host.childRows !== null ||
    host.groupBy !== null ||
    host.error ||
    host.loading ||
    (host.query ?? '').trim() !== '' ||
    target.hasTruncatedSource;
  const columns = model.columnIndex;
  for (let index = 0; index < patches.length; index += 1) {
    const patch = patches[index];
    if (!patch || typeof patch.columnId !== 'string') continue;
    const columnEntry = columns.get(patch.columnId);
    if (!columnEntry) continue;
    const column = columnEntry.column;
    if (!column.valueSetter && !column.field) continue;
    const entry = updated.get(patch.rowKey);
    const currentRow = entry?.row ?? byKey.get(patch.rowKey);
    if (!currentRow || typeof currentRow !== 'object') continue;
    if (!entry && roots && !roots.has(currentRow)) continue;
    let nextRow: Row | undefined;
    if (column.valueSetter) {
      const copy = shallowCloneRow(currentRow as object) as Row;
      nextRow = column.valueSetter(copy, patch.value) ?? copy;
      wroteThroughSetter = true;
    } else if (column.field) {
      nextRow = patchRowPath(currentRow, column.field, patch.value);
    }
    if (!nextRow || nextRow === currentRow) continue;
    model.transferRowIdentity(currentRow, nextRow);
    if (entry) {
      entry.row = nextRow;
      entry.columnIds.add(patch.columnId);
    } else {
      updated.set(patch.rowKey, { previous: currentRow, row: nextRow, columnIds: new Set([patch.columnId]) });
    }
    applied += 1;
    // A setter may replace the whole row. Ordinary field writes only affect their own root.
    if (!requiresFullRefresh && rowKey && (column.valueSetter || typeof rowKey === 'function' ||
        (column.field && fieldRoot(column.field) === keyRoot))) {
      const nextKey = model.rowIdentity(nextRow);
      requiresFullRefresh = nextKey === undefined || !keysEqual(patch.rowKey, nextKey);
    }
  }

  if (applied === 0) return 0;
  requiresFullRefresh ||= projectionChanged(host, model, updated);
  if (requiresFullRefresh) {
    const replaced = new Map<Row, Row>();
    for (const { previous, row } of updated.values()) replaced.set(previous, row);
    target.applyFullDataPatch(replaced);
    return applied;
  }

  const dependents = wroteThroughSetter ? model.visibleColumns : dependentColumns(model);
  let needsRender = false;
  const { editingCell } = target;
  for (const [key, { previous, row, columnIds }] of updated) {
    target.recordRowPatch(key, previous, row);
    const position = model.patchRowInPlace(key, row);
    const isEditing = (id: string): boolean =>
      editingCell !== null && keysEqual(editingCell.rowKey, key) && editingCell.columnId === id;
    for (const id of columnIds) {
      if (isEditing(id)) {
        needsRender = true;
        continue;
      }
      if (position < 0) continue;
      const { column } = columns.get(id)!;
      const { content, title, align } = shownCell(column, row);
      if (typeof content !== 'string') needsRender = true;
      else if (!target.patchCellText(position, id, content, title, align)) {
        // Rich content has no text handle. A plain cell may simply be outside the viewport.
        needsRender ||= align !== undefined || (column.formatter !== undefined &&
          typeof callerFormatted(column.formatter, [columnValue(column, previous), previous], () => '') !== 'string');
      }
    }
    if (position < 0) continue;
    needsRender ||= rowChromeChanged(host, key, previous, row);
    for (const { column, id } of dependents) {
      if (columnIds.has(id)) continue;
      if (!readsWholeRow(column) && Object.is(columnValue(column, previous), columnValue(column, row))) continue;
      const before = shownCell(column, previous);
      const { content, title, align } = shownCell(column, row);
      if (content === before.content && title === before.title && align === before.align) continue;
      const changedAlign = align === before.align ? undefined : align;
      if (typeof content !== 'string' || typeof before.content !== 'string' || isEditing(id)) needsRender = true;
      else if (!target.patchCellText(position, id, content, title, changedAlign) && changedAlign !== undefined) {
        needsRender = true;
      }
    }
  }
  if (needsRender) target.requestRender();
  return applied;
}

/** Manages asynchronous clipboard writes, legacy textarea fallback, and copy announcements. */
export class DataGridClipboardController<Row> {
  /** Invalidate older copies on each write, disconnect or adoption before reporting or attempting
   * legacy fallback. */
  #copyGeneration = 0;

  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly isMounting: () => boolean,
    private readonly announce: (message: string) => void,
    private readonly loadExport = () => import('./data-grid-export.js'),
  ) {}

  invalidate(): void {
    this.#copyGeneration += 1;
  }

  async copyAndReport(text: string): Promise<boolean> {
    const generation = ++this.#copyGeneration;
    const owner = this.host.isConnected ? this.host.ownerDocument.defaultView : null;
    const current = () =>
      generation === this.#copyGeneration &&
      owner !== null &&
      this.host.isConnected &&
      this.host.ownerDocument.defaultView === owner;
    let directAttempt: Promise<DirectClipboardAttempt> | undefined;
    if (owner) {
      try {
        const clipboard = owner.navigator.clipboard;
        const write = clipboard?.writeText;
        if (typeof write === 'function') {
          directAttempt = Promise.resolve(write.call(clipboard, text)).then(
            () => ({ ok: true as const }),
            (error: unknown) => ({ ok: false as const, error }),
          );
        }
      } catch (error) {
        directAttempt = Promise.resolve({ ok: false as const, error });
      }
    }
    let exporting: typeof import('./data-grid-export.js');
    try {
      exporting = await this.loadExport();
    } catch (cause) {
      // Without the module there is no legacy fallback: report what the browser did with the text.
      const attempt = await directAttempt;
      if (!current()) return false;
      const ok = attempt?.ok === true;
      if (ok) this.services.emit('lr-copy', clipboardWriteSuccess(text));
      else this.services.emit('lr-copy-error', clipboardWriteFailure(text, attempt?.ok === false ? attempt.error : cause));
      if (!this.isMounting()) this.announce(this.services.localize(ok ? 'copied' : 'copyFailed'));
      return ok;
    }
    return exporting.finalizeClipboardCopy(
      {
        host: this.host,
        services: this.services,
        isMounting: this.isMounting,
        announce: this.announce,
      },
      text,
      owner,
      directAttempt,
      current,
    );
  }
}

/** Structural selection and row/group expansion contract shared by the body, header, cells and pool. */
export interface DataGridSelectionAccess<Row> {
  readonly pendingLoad: Promise<void> | undefined;
  ensure(): void;
  canSelect(row: Row): boolean;
  pageSelectAllState(): { readonly total: number; readonly selected: number };
  setRowSelected(item: DataDisplayRow<Row>, selected: boolean, event?: MouseEvent): void;
  selectCurrentPage(selected: boolean): void;
  stateFor(item: DataDisplayRow<Row>): { checked: boolean; indeterminate: boolean };
  toggleRowExpanded(item: DataDisplayRow<Row>, emitUserEvent: boolean): void;
  toggleGroupExpanded(item: DataDisplayGroup<Row>): void;
  setGroupSelected(group: DataDisplayGroup<Row>, selected: boolean): void;
  reconcile(changed: PropertyValues): void;
}

/** Lazily loads `DataGridSelection` only when row selection, trees, details, or grouping are active. */
export class DataGridSelectionBridge<Row> implements DataGridSelectionAccess<Row> {
  #impl?: DataGridSelection<Row>;
  readonly #part = new DataGridLazyPart({
    load: () => this.loadSelection(),
    connected: () => this.host.isConnected,
    features: () => [
      this.model.selectionEnabled,
      this.host.childRows !== null,
      this.host.rowDetail !== null,
      normalizedGroupBy(this.host.groupBy).length > 0,
    ],
    arrived: ({ DataGridSelection }) => {
      this.#impl ??= new DataGridSelection<Row>(this.host, this.services, this.model);
      if (this.host.isConnected) this.services.requestRender();
    },
  });

  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly loadSelection = () => import('./data-grid-selection.js'),
  ) {}

  /** Runs a user action, after the module arrives when it is still loading. An action on rows that
   *  changed meanwhile, or whose module failed, is dropped and the controls show their real state. */
  #run(action: (impl: DataGridSelection<Row>) => void): void {
    if (this.#impl) {
      action(this.#impl);
      return;
    }
    const version = this.model.displayVersion;
    this.#part.ensure(true);
    void this.#part.pending?.then(() => {
      if (!this.host.isConnected) return;
      if (this.#impl && this.model.displayVersion === version) action(this.#impl);
      else this.services.requestRender();
    });
  }

  get pendingLoad(): Promise<void> | undefined {
    return this.#part.pending;
  }

  disconnect(): void {
    this.#part.renew();
  }

  ensure(): void {
    this.#part.ensure();
  }

  canSelect(row: Row): boolean {
    return this.model.selectionEnabled && (this.host.selectableRows?.(row) ?? true);
  }

  pageSelectAllState(): { readonly total: number; readonly selected: number } {
    return this.#impl ? this.#impl.pageSelectAllState() : { total: 0, selected: 0 };
  }

  setRowSelected(item: DataDisplayRow<Row>, selected: boolean, event?: MouseEvent): void {
    this.#run((impl) => impl.setRowSelected(item, selected, event));
  }

  selectCurrentPage(selected: boolean): void {
    this.#run((impl) => impl.selectCurrentPage(selected));
  }

  stateFor(item: DataDisplayRow<Row>): { checked: boolean; indeterminate: boolean } {
    return this.#impl
      ? this.#impl.stateFor(item)
      : { checked: arrayHasKey(this.host.selectedKeys, item.key), indeterminate: false };
  }

  toggleRowExpanded(item: DataDisplayRow<Row>, emitUserEvent: boolean): void {
    this.#run((impl) => impl.toggleRowExpanded(item, emitUserEvent));
  }

  toggleGroupExpanded(item: DataDisplayGroup<Row>): void {
    this.#run((impl) => impl.toggleGroupExpanded(item));
  }

  setGroupSelected(group: DataDisplayGroup<Row>, selected: boolean): void {
    this.#run((impl) => impl.setGroupSelected(group, selected));
  }

  reconcile(changed: PropertyValues): void {
    if (
      this.model.usesServerData ||
      !(
        changed.has('data') ||
        changed.has('rowKey') ||
        changed.has('childRows') ||
        changed.has('server') ||
        changed.has('dataSource')
      )
    ) {
      return;
    }
    const { byKey, truncated } = this.model.sourceProjection();
    if (truncated) return;
    const { selectedKeys } = this.host;
    if (selectedKeys.length) {
      const retained = selectedKeys.filter((key) => byKey.has(key));
      if (retained.length !== selectedKeys.length) {
        this.host.selectedKeys = retained;
        if (this.host.hasUpdated) {
          const selectedRowKeys = freezeSnapshot(this.host.selectedRowKeys);
          const selectedRows = freezeSnapshot(this.host.selectedRows);
          this.services.emit(
            'lr-row-select',
            Object.freeze({ selectedRowKeys, selectedKeys: selectedRowKeys, selectedRows }),
          );
        }
      }
    }
    this.#impl?.clearAnchor();
  }
}
