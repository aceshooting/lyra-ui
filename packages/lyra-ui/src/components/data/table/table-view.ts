import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
import { nodeTypeOf, parentElementOf, parentNodeOf } from '../../../internal/safe-dom-read.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import { getCollator } from '../../../internal/intl-cache.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import type { LitElement, PropertyValues } from 'lit';
import { finiteRatio } from '../../../internal/numbers.js';
import {
  encodeKey, isImmutableSearchRow, createFilterStringifier, createRowFilterMatcher,
  type TableRowEntry, type TableSortDirection,
  type TableGroupFooter, type TableColumn, type TableSortMode
} from './table-support.js';

const NUMERIC_COLLATOR_OPTIONS: Intl.CollatorOptions = Object.freeze({ numeric: true });
const immutableRowSearchCache = new WeakMap<object, { readonly locale: string; readonly text: string }>();

/** Computes `data-row-key` lazily so unrendered rows in large tables skip string allocation. */
class LazyTableRowEntry<T> implements TableRowEntry<T> {
  #token?: string;
  search?: { locale: string; text: string };
  constructor(
    public row: T,
    public index: number,
    public key: string | number,
  ) {}
  get token(): string {
    return (this.#token ??= encodeKey(this.key));
  }
}

/** Rendered columns shared by the table's interaction and layout controllers. */
export interface TableSurface<T> extends LitElement {
  readonly columns: readonly TableColumn<T>[];
}

interface ViewInputs<T> {
  readonly columns: readonly TableColumn<T>[];
  readonly rows: readonly T[];
  readonly viewRows: readonly T[];
  readonly rowKey?: ((row: T) => string | number) | undefined;
  readonly query: string;
  readonly filter?: (row: T, text: string) => boolean;
  readonly sortMode: TableSortMode;
  readonly sortKey: string;
  readonly sortDir: TableSortDirection;
  readonly groupBy?: ((row: T) => string | number) | undefined;
  readonly paginationMode: 'client' | 'server';
  readonly heatTintScale?: { min?: number; max?: number };
}

/** SameValueZero, the equality `Map` buckets group keys by, so consecutive `NaN` keys stay one
 *  group in the header and subtotal passes exactly as they do in the grouped sort. */
export function sameGroupKey(left: unknown, right: unknown): boolean {
  return left === right || (Number.isNaN(left) && Number.isNaN(right));
}

/** Elements whose own state or picture outlives a property change: every custom element, and the
 *  native ones that keep showing their previous content while the next loads or is drawn. */
const STATEFUL_ELEMENT = /-|^(?:audio|canvas|embed|iframe|img|object|video)$/;

/** Whether any body cell, group row or detail panel mounts an element that can carry state of its own. */
export function hasStatefulContent(root: ParentNode): boolean {
  const tbody = root.querySelector('[part="table"] > tbody');
  if (!tbody) return false;
  const elements = tbody.getElementsByTagName('*');
  for (let i = 0; i < elements.length; i++) {
    if (STATEFUL_ELEMENT.test(elements[i]!.localName)) return true;
  }
  return false;
}

/** Interactions after which a row can hold state its templates did not write. */
export const ROW_INTERACTIONS = ['click', 'focusin', 'input', 'scroll', 'toggle'] as const;

type RowSlotBucket = '0' | '1' | '2' | '3';
const EMPTY_ROW_SLOTS: ReadonlyMap<string | number, number> = new Map();

function rowSlotBucket(selected: boolean, expanded: boolean): RowSlotBucket {
  return selected ? (expanded ? '3' : '1') : (expanded ? '2' : '0');
}

function rowTokenInBody(target: Node | null, tbody: Element | null): string | undefined {
  if (!target || !tbody) return undefined;
  let current: Element | null = nodeTypeOf(target) === 1 ? (target as Element) : parentElementOf(target);
  while (current && parentNodeOf(current) !== tbody) current = composedParentElement(current);
  if (!current) return undefined;
  const part = current.getAttribute('part');
  // A group header belongs to the row below it, a subtotal to the row or detail panel above it.
  const owner = (
    part === 'group-row' ? current.nextElementSibling :
    part === 'group-footer' ? current.previousElementSibling :
    current
  ) as HTMLElement | null;
  return owner?.dataset['rowKey'] ?? owner?.dataset['expandedRowKey'];
}

/** Hands the DOM of rows that leave the page to rows that enter it. Rows that stay keep their own
 *  DOM. Never handed over: a row the user interacted with, currently focused or held by the
 *  application, or a row whose selected or expanded state differs from the entering row's, whose
 *  controls would animate between the two. */
export class TableRowSlots {
  #slots = new Map<string | number, number>();
  #selected: ReadonlySet<string | number> = new Set();
  #expanded: ReadonlySet<string | number> = new Set();
  #next = 0;
  readonly #kept = new Set<string>();

  constructor(private readonly host?: { readonly ownerDocument: Document; readonly renderRoot: ParentNode }) {}

  /** Stops the DOM of the row with this `data-row-key` token from being handed over. */
  keep(token: string): void {
    this.#kept.add(token);
  }

  /** Clears retained slot identity when `<tbody>` leaves row rendering (e.g., skeleton or error). */
  clear(): ReadonlyMap<string | number, number> {
    this.#slots.clear();
    this.#selected = new Set();
    this.#expanded = new Set();
    this.#kept.clear();
    return EMPTY_ROW_SLOTS;
  }

  #tbody(): Element | null {
    return this.host?.renderRoot.querySelector('[part="table"] > tbody') ?? null;
  }

  #focusedToken(): string | undefined {
    const doc = this.host?.ownerDocument;
    if (!doc) return undefined;
    return rowTokenInBody(deepActiveElementIn(doc), this.#tbody());
  }

  /** Capture listener for `ROW_INTERACTIONS` on the table's root. */
  handleEvent(event: Event): void {
    const tbody = this.#tbody();
    // Without rows (loading, empty, error) the event comes from slotted content.
    if (this.host && !tbody) return;
    const token = tbody
      ? rowTokenInBody(event.target as Node | null, tbody)
      : (() => {
          let row = event.target as HTMLElement | null;
          while (row && !(row.parentNode as Element | null)?.matches?.('[part="table"] > tbody')) {
            row = row.parentNode as HTMLElement | null;
          }
          const part = row?.getAttribute('part');
          const owner = (
            part === 'group-row' ? row!.nextElementSibling :
            part === 'group-footer' ? row!.previousElementSibling :
            row
          ) as HTMLElement | null;
          return owner?.dataset['rowKey'] ?? owner?.dataset['expandedRowKey'];
        })();
    if (token !== undefined) this.keep(token);
  }

  /** The DOM identity of each row. `reusable` is asked once, and only when rows leave the page. */
  assign(
    entries: readonly TableRowEntry<unknown>[],
    selected: ReadonlySet<string | number>,
    expanded: ReadonlySet<string | number>,
    reusable: () => boolean,
  ): ReadonlyMap<string | number, number> {
    const staying = new Set(entries.map((entry) => entry.key));
    const free: Record<RowSlotBucket, number[]> = { '0': [], '1': [], '2': [], '3': [] };
    let reuse: boolean | undefined;
    let focusedResolved = false;
    let focusedToken: string | undefined;
    for (const [key, slot] of this.#slots) {
      if (staying.has(key)) continue;
      const token = encodeKey(key);
      if (this.#kept.delete(token)) continue;
      if (!focusedResolved) {
        focusedResolved = true;
        focusedToken = this.#focusedToken();
      }
      if (focusedToken !== undefined && focusedToken === token) continue;
      if (!(reuse ??= reusable())) continue;
      free[rowSlotBucket(this.#selected.has(key), this.#expanded.has(key))].push(slot);
    }
    // Slots are taken from the end, so reversing keeps a fully replaced page in its DOM order.
    free['0'].reverse();
    free['1'].reverse();
    free['2'].reverse();
    free['3'].reverse();
    const slots = new Map<string | number, number>();
    for (const { key } of entries) {
      slots.set(
        key,
        this.#slots.get(key) ?? free[rowSlotBucket(selected.has(key), expanded.has(key))].pop() ?? this.#next++,
      );
    }
    this.#slots = slots;
    this.#selected = new Set(selected);
    this.#expanded = new Set(expanded);
    return slots;
  }
}

/** One keyed row model for rendering, actions, navigation, and aggregates. */
export class TableView<T> {
  constructor(
    private readonly host: ViewInputs<T>,
    private readonly locale: () => string,
    readonly pageSize: () => number,
    private readonly appliedPage: () => number,
  ) {}

  rowsByKey = new Map<string, TableRowEntry<T>>();
  #rowsLocale?: string;
  columnsByKey = new Map<string, TableColumn<T>>();

  #keyOf(row: T, index: number): string | number | undefined {
    try {
      const key: unknown = this.host.rowKey ? this.host.rowKey(row) : index;
      if (typeof key === 'string') return key.trim().length === 0 ? undefined : key;
      // NaN and the infinities are no stable identity: they collapse to null in JSON event details.
      return typeof key === 'number' && Number.isFinite(key) ? key : undefined;
    } catch {
      return undefined;
    }
  }

  /** Resolve a stateful rowKey once per source occurrence. Filtering, focus, rendering and
   * events must agree on identity. */
  #canonicalRows: TableRowEntry<T>[] | null = null;
  #rowInputs: {
    rows: readonly T[];
    rowKey: ((row: T) => string | number) | undefined;
  } | null = null;
  canonicalRowEntries(): TableRowEntry<T>[] {
    const inputs = this.#rowInputs;
    if (
      this.#canonicalRows !== null &&
      inputs?.rows === this.host.rows &&
      inputs.rowKey === this.host.rowKey
    ) {
      return this.#canonicalRows;
    }
    const rows = this.host.rows;
    const entries: TableRowEntry<T>[] = [];
    if (this.host.rowKey === undefined) {
      for (let index = 0; index < rows.length; index += 1) {
        entries.push(new LazyTableRowEntry(rows[index]!, index, index));
      }
    } else {
      const seen = new Set<string | number>();
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index]!;
        const key = this.#keyOf(row, index);
        if (key === undefined || seen.has(key)) continue;
        seen.add(key);
        entries.push(new LazyTableRowEntry(row, index, key));
      }
    }
    this.#rowInputs = { rows, rowKey: this.host.rowKey };
    this.#canonicalRows = entries;
    return entries;
  }

  readonly #matchEntries = createInputMemo((
    entries: TableRowEntry<T>[], filter: ViewInputs<T>['filter'], text: string, locale: string
  ): TableRowEntry<T>[] => {
    if (text === '') return entries;
    if (filter) return entries.filter((entry) => Reflect.apply(filter, this.host, [entry.row, text]));
    const stringify = createFilterStringifier();
    const normalized = prepareNeedle(text, locale);
    const matchMutable = createRowFilterMatcher(normalized, locale, stringify);
    const out: TableRowEntry<T>[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]!;
      const row = entry.row;
      let haystack = entry.search?.locale === locale ? entry.search.text : undefined;
      if (haystack !== undefined) {
        if (haystack.includes(normalized)) out.push(entry);
        continue;
      }
      if (typeof row === 'object' && row !== null) {
        let frozen = false;
        try { frozen = Object.isFrozen(row); } catch { frozen = false; }
        if (!frozen) {
          if (matchMutable(row)) out.push(entry);
          continue;
        }
        const cached = immutableRowSearchCache.get(row);
        if (cached?.locale === locale) {
          entry.search = cached;
          if (cached.text.includes(normalized)) out.push(entry);
          continue;
        }
      }
      if (isImmutableSearchRow(row)) {
        haystack = foldSearchText(stringify(row), locale);
        const record = { locale, text: haystack };
        entry.search = record;
        if (typeof row === 'object' && row !== null) immutableRowSearchCache.set(row, record);
        if (haystack.includes(normalized)) out.push(entry);
        continue;
      }
      if (matchMutable(row)) out.push(entry);
    }
    return out;
  });

  matchingEntries(): TableRowEntry<T>[] {
    const text = (this.host.query ?? '').trim();
    const locale = text === '' ? '' : this.locale();
    return this.#matchEntries(this.#sortedCanonicalEntries(), this.host.filter, text, locale);
  }

  #sortedCanonicalEntries(): TableRowEntry<T>[] {
    const entries = this.canonicalRowEntries();
    if (this.host.sortMode !== 'client' || this.host.sortKey === '') return entries;
    const column = this.columnsByKey.get(this.host.sortKey);
    if (!column?.sortable) return entries;
    return this.#sortEntries(entries, column, this.host.sortDir, this.locale(), this.host.groupBy);
  }

  readonly #sortEntries = createInputMemo((
    entries: TableRowEntry<T>[], column: TableColumn<T>, direction: TableSortDirection,
    locale: string, groupBy: ViewInputs<T>['groupBy']
  ): TableRowEntry<T>[] => {
    const dir = direction === 'desc' ? -1 : 1;
    // Evaluate caller accessors and normalize date/missing values once per row, outside the comparator.
    let hasCollated = false;
    let lastKind: string | undefined;
    let hasMixed = false;
    const decorated = entries.map((entry) => {
      const raw: unknown =
        typeof column.sortValue === 'function'
          ? column.sortValue(entry.row)
          : typeof column.cell === 'function'
            ? String(column.cell(entry.row) ?? '')
            : '';
      if (raw === undefined || raw === null) return { entry, value: null as unknown, epoch: undefined as number | undefined };
      if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) return { entry, value: null as unknown, epoch: undefined as number | undefined };
        if (lastKind !== undefined && lastKind !== 'number') hasMixed = true;
        lastKind = 'number';
        return { entry, value: raw as unknown, epoch: undefined as number | undefined };
      }
      if (typeof raw === 'bigint') {
        if (lastKind !== undefined && lastKind !== 'bigint') hasMixed = true;
        lastKind = 'bigint';
        return { entry, value: raw as unknown, epoch: undefined as number | undefined };
      }
      if (typeof raw === 'string') {
        hasCollated = true;
        if (lastKind !== undefined && lastKind !== 'string') hasMixed = true;
        lastKind = 'string';
        return { entry, value: raw as unknown, epoch: undefined as number | undefined };
      }
      const epoch = readDateEpochMs(raw);
      if (epoch !== undefined) {
        if (Number.isNaN(epoch)) return { entry, value: null as unknown, epoch: undefined as number | undefined };
        if (lastKind !== undefined && lastKind !== 'date') hasMixed = true;
        lastKind = 'date';
        return { entry, value: raw as unknown, epoch };
      }
      hasCollated = true;
      if (lastKind !== undefined && lastKind !== 'string') hasMixed = true;
      lastKind = 'string';
      return { entry, value: String(raw) as unknown, epoch: undefined as number | undefined };
    });
    // Resolve the Intl.Collator once per sort outside Array.prototype.sort to avoid per-comparison cache churn.
    const collator = hasCollated || hasMixed ? getCollator(locale, NUMERIC_COLLATOR_OPTIONS) : undefined;
    type Decorated = { value: unknown; epoch: number | undefined };
    const compare =
      !hasMixed && lastKind === 'number'
        ? (a: Decorated, b: Decorated): number => {
            const left = a.value as number | null;
            const right = b.value as number | null;
            if (left === right) return 0;
            if (left === null) return 1;
            if (right === null) return -1;
            return (left < right ? -1 : 1) * dir;
          }
        : !hasMixed && lastKind === 'string'
          ? (a: Decorated, b: Decorated): number => {
              const left = a.value as string | null;
              const right = b.value as string | null;
              if (left === right) return 0;
              if (left === null) return 1;
              if (right === null) return -1;
              const cmp = collator!.compare(left, right);
              return cmp * dir;
            }
          : (a: Decorated, b: Decorated): number => {
              const left = a.value;
              const right = b.value;
              if (left === null && right === null) return 0;
              if (left === null) return 1;
              if (right === null) return -1;
              if (typeof left === 'number' && typeof right === 'number') {
                return left === right ? 0 : (left < right ? -1 : 1) * dir;
              }
              if (typeof left === 'bigint' && typeof right === 'bigint') {
                return left === right ? 0 : (left < right ? -1 : 1) * dir;
              }
              if (a.epoch !== undefined && b.epoch !== undefined) {
                return a.epoch === b.epoch ? 0 : (a.epoch < b.epoch ? -1 : 1) * dir;
              }
              const cmp = collator!.compare(
                typeof left === 'string' ? left : String(left),
                typeof right === 'string' ? right : String(right)
              );
              return cmp * dir;
            };
    if (groupBy === undefined) {
      decorated.sort(compare);
      return decorated.map((decoration) => decoration.entry);
    }

    const buckets = new Map<string | number, typeof decorated>();
    for (const decoration of decorated) {
      const groupKey = groupBy(decoration.entry.row);
      const bucket = buckets.get(groupKey);
      if (bucket === undefined) buckets.set(groupKey, [decoration]);
      else bucket.push(decoration);
    }
    const ordered = [...buckets.values()];
    // When each group has one sort value, sort the groups to keep even that sort meaningful.
    const constantWithinEveryGroup = ordered.every((bucket) =>
      bucket.every((decoration) => compare(decoration, bucket[0]!) === 0)
    );
    if (constantWithinEveryGroup) ordered.sort((a, b) => compare(a[0]!, b[0]!));
    const sorted: TableRowEntry<T>[] = [];
    for (const bucket of ordered) {
      if (!constantWithinEveryGroup) bucket.sort(compare);
      for (const decoration of bucket) sorted.push(decoration.entry);
    }
    return sorted;
  });

  /** One subtotal per contiguous group run, keyed by the run's last row key; see `groupFooter`. */
  readonly groupFooterValues = createInputMemo((
    entries: TableRowEntry<T>[], groupBy: (row: T) => string | number, groupFooter: TableGroupFooter<T>,
    columns: readonly TableColumn<T>[], grandTotal: ((rows: readonly T[]) => unknown) | undefined, withRowTotal: boolean,
    _locale: string
  ): Map<string | number, { cells: unknown[]; total: unknown }> => {
    const footers = new Map<string | number, { cells: unknown[]; total: unknown }>();
    if (groupFooter === true && !columns.some((col) => col.footer)) return footers;
    const keys = entries.map((entry) => groupBy(entry.row));
    let start = 0;
    for (let index = 1; index <= entries.length; index++) {
      if (index < entries.length && sameGroupKey(keys[index], keys[start])) continue;
      const rows: readonly T[] = Object.freeze(entries.slice(start, index).map((entry) => entry.row));
      const groupKey = keys[start]!;
      const last = entries[index - 1]!;
      start = index;
      if (groupFooter === true) {
        footers.set(last.key, {
          cells: columns.map((col) => (col.footer ? col.footer.call(col, rows) : '')),
          total: withRowTotal && grandTotal ? grandTotal.call(this.host, rows) : '',
        });
        continue;
      }
      if (typeof groupFooter !== 'function') continue;
      const record = groupFooter(groupKey, rows);
      if (record === null || typeof record !== 'object') continue;
      footers.set(last.key, {
        cells: columns.map((col) => (Object.hasOwn(record, col.key) ? record[col.key] : '')),
        total: '',
      });
    }
    return footers;
  });

  readonly #pageEntries = createInputMemo((entries: TableRowEntry<T>[], start: number, size: number) =>
    entries.slice(start, start + size));

  renderedEntries(): TableRowEntry<T>[] {
    const entries = this.matchingEntries();
    const size = this.pageSize();
    const start = this.host.paginationMode === 'server' ? 0 : (this.appliedPage() - 1) * size;
    return this.#pageEntries(entries, start, size);
  }

  readonly #publicRowsMemo = new WeakMap<TableRowEntry<T>[], readonly T[]>();
  publicRows(entries: TableRowEntry<T>[]): readonly T[] {
    let rows = this.#publicRowsMemo.get(entries);
    if (!rows) {
      rows = Object.freeze(entries.map(entry => entry.row));
      this.#publicRowsMemo.set(entries, rows);
    }
    return rows;
  }

  #aggregateRows?: readonly T[];
  #aggregateColumns?: readonly TableColumn<T>[];
  #aggregateLocale?: string;
  readonly #aggregateValues = new Map<object, unknown>();
  aggregate(callback: ((rows: readonly T[]) => unknown) | undefined, key: object = callback!, receiver: object = this.host): unknown {
    if (!callback) return '';
    const rows = this.host.viewRows;
    if (rows !== this.#aggregateRows || this.host.columns !== this.#aggregateColumns || this.locale() !== this.#aggregateLocale) {
      this.#aggregateRows = rows;
      this.#aggregateColumns = this.host.columns;
      this.#aggregateLocale = this.locale();
      this.#aggregateValues.clear();
    }
    if (!this.#aggregateValues.has(key)) this.#aggregateValues.set(key, callback.call(receiver, rows));
    return this.#aggregateValues.get(key);
  }

  rowsChanged(changed: PropertyValues): boolean {
    return (
      changed.has('rows') ||
      changed.has('rowKey') ||
      changed.has('query') ||
      changed.has('filterText') ||
      changed.has('filter') ||
      changed.has('page') ||
      changed.has('pageSize') ||
      changed.has('paginationMode') ||
      changed.has('totalItems') ||
      changed.has('columns') ||
      changed.has('sortKey') ||
      changed.has('sortDir') ||
      changed.has('sortMode') ||
      changed.has('groupBy') ||
      this.#rowsLocale !== this.locale()
    );
  }

  /** Cache the domain across focus and hover changes to avoid rereading every heatValue. */
  #heatDomainCache?: {
    readonly entries: readonly TableRowEntry<T>[];
    readonly columns: readonly TableColumn<T>[];
    readonly min: number | undefined;
    readonly max: number | undefined;
    readonly domain: [number, number] | null;
  };

  computeHeatDomain(hasHeatTint: boolean): [number, number] | null {
    if (!hasHeatTint) return null;
    const entries = this.matchingEntries();
    const min = this.host.heatTintScale?.min;
    const max = this.host.heatTintScale?.max;
    const cached = this.#heatDomainCache;
    if (cached && cached.entries === entries && cached.columns === this.host.columns && Object.is(cached.min, min) && Object.is(cached.max, max)) {
      return cached.domain;
    }
    const domain = this.#deriveHeatDomain(entries);
    this.#heatDomainCache = { entries, columns: this.host.columns, min, max, domain };
    return domain;
  }

  /** Compute bounds across matching rows before pagination. Finite heatTintScale sides override data.
   * Two finite bounds bypass heatValue entirely. */
  #deriveHeatDomain(entries: readonly TableRowEntry<T>[]): [number, number] | null {
    const scaleMin = this.host.heatTintScale?.min;
    const scaleMax = this.host.heatTintScale?.max;
    const min = typeof scaleMin === 'number' && Number.isFinite(scaleMin) ? scaleMin : undefined;
    const max = typeof scaleMax === 'number' && Number.isFinite(scaleMax) ? scaleMax : undefined;
    if (min !== undefined && max !== undefined) return [min, max];
    const heatColumns = this.host.columns.filter((col) => col.heatValue !== undefined);
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const entry of entries) {
      for (const col of heatColumns) {
        const v = this.#readHeat(col, entry.row);
        if (v === null) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    const resolvedLo = min ?? (lo <= hi ? lo : undefined);
    const resolvedHi = max ?? (lo <= hi ? hi : undefined);
    if (resolvedLo === undefined || resolvedHi === undefined) return null;
    return [resolvedLo, resolvedHi];
  }

  /** One finite `heatValue` result, or `null`; a throwing accessor means no tint, never a failed render. */
  #readHeat(col: TableColumn<T>, row: T): number | null {
    try {
      const v = col.heatValue?.(row);
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  }

  /** This cell's tint share as a CSS percentage string (e.g. `"42.00%"`), or `null` when the column
   *  has no `heatValue`, the domain is unavailable, or this row's value is missing/non-finite. */
  heatShare(col: TableColumn<T>, row: T, domain: [number, number] | null): string | null {
    if (!col.heatValue || !domain) return null;
    const v = this.#readHeat(col, row);
    if (v === null) return null;
    const [lo, hi] = domain;
    const t = finiteRatio(v, lo, hi);
    return `${(t * 100).toFixed(2)}%`;
  }

  #barMaxCache?: {
    readonly entries: readonly TableRowEntry<T>[];
    readonly columns: readonly TableColumn<T>[];
    readonly maxima: ReadonlyMap<string, number>;
  };

  #readBar(col: TableColumn<T>, row: T): number | null | undefined {
    try {
      const v = col.barValue?.(row);
      return typeof v === 'number' ? v : undefined;
    } catch {
      return undefined; // a throwing accessor means no bar, never a failed render
    }
  }

  /** Per-column maximum of every finite positive `barValue` across the matching rows. */
  barMaxima(): ReadonlyMap<string, number> | null {
    if (!this.host.columns.some((col) => col.barValue !== undefined)) return null;
    const entries = this.matchingEntries();
    const cached = this.#barMaxCache;
    if (cached && cached.entries === entries && cached.columns === this.host.columns) return cached.maxima;
    const maxima = new Map<string, number>();
    for (const col of this.host.columns) {
      if (!col.barValue) continue;
      let max = 0;
      for (const entry of entries) {
        const v = this.#readBar(col, entry.row);
        if (v != null && Number.isFinite(v) && v > max) max = v;
      }
      maxima.set(col.key, max);
    }
    this.#barMaxCache = { entries, columns: this.host.columns, maxima };
    return maxima;
  }

  /** The bar's fill share as a CSS percentage for this cell, or `null` for no bar. */
  barShare(col: TableColumn<T>, row: T, maxima: ReadonlyMap<string, number> | null): string | null {
    if (!col.barValue || !maxima) return null;
    const v = this.#readBar(col, row);
    if (v == null || !Number.isFinite(v)) return null;
    const max = maxima.get(col.key)!;
    const t = max > 0 && v > 0 ? Math.min(1, v / max) : 0;
    return `${(t * 100).toFixed(2)}%`;
  }

  refreshRows(changed: PropertyValues): void {
    // Ancestor locale changes can arrive without a named property update. The row map and focus
    // snapshot share this invalidation.
    if (this.rowsChanged(changed)) {
      this.rowsByKey = new Map(
        this.renderedEntries().map((entry) => [entry.token, entry])
      );
      this.#rowsLocale = this.locale();
    }
  }
}
