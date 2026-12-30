import type { ComplexAttributeConverter } from 'lit';
import { literalSetConverter } from '../../../internal/converters.js';
import {
  getOwnDataDescriptor,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isoDateText } from '../../../internal/dom-guards.js';
import { resolveIntlLocale } from '../../../internal/intl-cache.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variants.js';
import type {
  DataGridAppearance,
  DataGridCellAddress,
  DataGridCellRange,
  DataGridColumn,
  DataGridEditorOption,
  DataGridFilter,
  DataGridKey,
  DataGridJsonValue,
  DataGridPinSide,
  DataGridScrollOptions,
  DataGridSelectable,
  DataGridSize,
  DataGridSortingState,
} from './data-grid-types.js';

/** What `rowKey` accepts: a property path or a function. */
export type RowKeySource<Row> = string | ((row: Row) => DataGridKey | null | undefined) | null;

export * from './data-grid-types.js';

export const DATA_GRID_APPEARANCE = literalSetConverter<DataGridAppearance>(
  ['outlined', 'plain'],
  'outlined',
);

export const DATA_GRID_SIZE = literalSetConverter<DataGridSize>(
  LYRA_SIZE_VALUES.filter((size): size is DataGridSize => size !== '2xs'),
  'm',
);

export function normalizeSelectable(value: unknown): DataGridSelectable {
  if (value === '' || value === 'single' || value === 'multiple' || value === 'none') {
    return value;
  }
  return 'none';
}

export const selectableConverter: ComplexAttributeConverter<DataGridSelectable> = {
  fromAttribute(value): DataGridSelectable {
    if (value === null) return 'none';
    if (value === '' || value === 'multiple') return 'multiple';
    return value === 'single' || value === 'none' ? value : 'none';
  },
  toAttribute(value): string | null {
    const normalized = normalizeSelectable(value);
    if (normalized === 'none') return null;
    return normalized === '' || normalized === 'multiple' ? '' : normalized;
  },
};

export interface DataDisplayRow<Row> {
  kind: 'row';
  row: Row;
  key: DataGridKey;
  depth: number;
}

export interface DataDisplayGroup<Row> {
  kind: 'group';
  key: string;
  value: unknown;
  columnId: string;
  rows: Row[];
  depth: number;
}

export type DisplayItem<Row> = DataDisplayRow<Row> | DataDisplayGroup<Row>;

export interface DataGridViewportAnchor {
  readonly itemKey: string;
  readonly offset: number;
  readonly indexHint?: number;
}

/** A virtual target is re-aligned only after its newly rendered measurements have settled. */
export interface PendingVirtualScroll {
  readonly itemKey: string;
  readonly align: NonNullable<DataGridScrollOptions['align']> | 'nearest';
  readonly indexHint?: number;
  /** How often the grid has moved on because the target was not rendered. */
  readonly moves: number;
}

const DISPLAY_KEY = Symbol('displayKey');

/** The checkbox or radio button that selects a row; a cell editor is an `input` too. */
export const ROW_CONTROL = 'input[aria-labelledby^="select-row-label"]';

/** A typed, stable DOM/cache key. `row:1` and `group:1` must never share a measured height. */
export function displayItemKey<Row>(item: DisplayItem<Row>): string {
  const tagged = item as DisplayItem<Row> & { [DISPLAY_KEY]?: string };
  let key = tagged[DISPLAY_KEY];
  if (!key) {
    key = item.kind === 'group' ? `group:${item.key.length}:${item.key}` : `row:${typeof item.key}:${String(item.key)}`;
    tagged[DISPLAY_KEY] = key;
  }
  return key;
}

const DATA_GRID_COLUMN_PROPERTIES = [
  'id',
  'field',
  'label',
  'align',
  'cellAlign',
  'width',
  'minWidth',
  'maxWidth',
  'flex',
  'formatter',
  'cellTitle',
  'value',
  'sortable',
  'sortFn',
  'comparator',
  'sortDescFirst',
  'sortUndefined',
  'searchable',
  'filterable',
  'filterType',
  'filterFn',
  'hidden',
  'hideable',
  'resizable',
  'movable',
  'pinnable',
  'pinned',
  'footer',
  'aggregation',
  'aggregatedFormatter',
  'editable',
  'editor',
  'editorOptions',
  'parseValue',
  'valueSetter',
  'validate',
] as const satisfies readonly (keyof DataGridColumn<unknown>)[];

const DATA_GRID_COLUMN_CALLBACK_PROPERTIES = new Set<string>([
  'formatter',
  'cellAlign',
  'cellTitle',
  'value',
  'comparator',
  'filterFn',
  'aggregatedFormatter',
  'parseValue',
  'valueSetter',
  'validate',
]);

const DATA_GRID_EDITOR_TYPES = new Set<string>(['text', 'number', 'date', 'select', 'checkbox']);


const DATA_GRID_SORT_ALGORITHMS = new Set<string>([
  'alphanumeric',
  'alphanumericCaseSensitive',
  'text',
  'textCaseSensitive',
  'datetime',
  'basic',
]);

const DATA_GRID_FILTER_TYPES = new Set<string>([
  'text',
  'equals',
  'number-range',
  'date-range',
  'set',
  'includes-any',
  'includes-all',
]);

const DATA_GRID_AGGREGATIONS = new Set<string>([
  'sum',
  'min',
  'max',
  'mean',
  'median',
  'count',
  'unique',
  'uniqueCount',
  'extent',
]);

type DataGridColumnProperty = (typeof DATA_GRID_COLUMN_PROPERTIES)[number];

export function isCellAlignment(value: unknown): value is NonNullable<DataGridColumn['align']> {
  return value === 'left' || value === 'center' || value === 'right' || value === 'start' || value === 'end';
}

/** Returns whether an admitted own data value can reach every later column use safely. */
function isSafeColumnPropertyValue(
  property: DataGridColumnProperty,
  value: unknown
): boolean {
  if (value === undefined) return true;
  if (DATA_GRID_COLUMN_CALLBACK_PROPERTIES.has(property))
    return typeof value === 'function';
  switch (property) {
    case 'id':
    case 'field':
    case 'label':
      return typeof value === 'string';
    case 'width':
    case 'minWidth':
    case 'maxWidth':
    case 'flex':
      return typeof value === 'number' && Number.isFinite(value);
    case 'sortable':
    case 'sortDescFirst':
    case 'searchable':
    case 'filterable':
    case 'hidden':
    case 'hideable':
    case 'resizable':
    case 'movable':
    case 'pinnable':
      return typeof value === 'boolean';
    case 'editable':
      return typeof value === 'boolean' || typeof value === 'function';
    case 'editor':
      return typeof value === 'string' && DATA_GRID_EDITOR_TYPES.has(value);
    case 'editorOptions':
      return isRuntimeArray(value);
    case 'align':
      return isCellAlignment(value);
    case 'sortFn':
      return typeof value === 'string' && DATA_GRID_SORT_ALGORITHMS.has(value);
    case 'sortUndefined':
      return (
        value === 'first' || value === 'last' || value === 1 || value === -1
      );
    case 'filterType':
      return typeof value === 'string' && DATA_GRID_FILTER_TYPES.has(value);
    case 'pinned':
      return (
        value === false ||
        value === 'left' ||
        value === 'right' ||
        value === 'start' ||
        value === 'end'
      );
    case 'footer':
      return typeof value === 'string' || typeof value === 'function';
    default:
      // Every other column property is a callback (handled above) or one of the cases before this
      // one, so only `aggregation` can arrive here.
      return (
        typeof value === 'function' ||
        (typeof value === 'string' && DATA_GRID_AGGREGATIONS.has(value))
      );
  }
}

function isEditorOptionValue(value: unknown): value is DataGridEditorOption['value'] {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** Bounded, descriptor-safe, deeply frozen snapshot of a select column's option records. */
function snapshotEditorOptions(value: readonly unknown[]): readonly DataGridEditorOption[] {
  const options: DataGridEditorOption[] = [];
  const rawLength = readOwnArrayLength(value);
  if (rawLength === undefined) return Object.freeze(options);
  const length = Math.min(rawLength, MAX_DATA_GRID_COLUMN_ENTRIES);
  for (let index = 0; index < length; index += 1) {
    const entryDescriptor = getOwnDataDescriptor(value, String(index));
    if (entryDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) break;
    if (entryDescriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
    const entry = entryDescriptor.value;
    if (entry === null || typeof entry !== 'object') continue;
    const valueDescriptor = getOwnDataDescriptor(entry, 'value');
    if (valueDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) break;
    const labelDescriptor = getOwnDataDescriptor(entry, 'label');
    if (labelDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) break;
    if (
      valueDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      labelDescriptor === MISSING_OWN_DATA_DESCRIPTOR
    )
      continue;
    const optionValue = valueDescriptor.value;
    const optionLabel = labelDescriptor.value;
    if (isEditorOptionValue(optionValue) && typeof optionLabel === 'string') {
      options.push(Object.freeze({ value: optionValue, label: optionLabel }));
    }
  }
  return Object.freeze(options);
}

export function snapshotColumns<Row>(
  value: readonly DataGridColumn<Row>[],
  occurrenceId: (column: object) => string
): readonly DataGridColumn<Row>[] {
  const output: DataGridColumn<Row>[] = [];
  const seen = new Set<string>();
  let length = 0;
  try {
    if (!Array.isArray(value)) return Object.freeze(output);
    length = Math.min(readOwnArrayLength(value) ?? 0, MAX_DATA_GRID_COLUMN_ENTRIES);
  } catch {
    return Object.freeze(output);
  }
  for (let index = 0; index < length; index += 1) {
    const candidate = getOwnDataDescriptor(value, String(index));
    if (
      candidate === MISSING_OWN_DATA_DESCRIPTOR ||
      candidate === UNSAFE_OWN_DATA_DESCRIPTOR
    )
      continue;
    const column = candidate.value;
    try {
      if (
        column === null ||
        typeof column !== 'object' ||
        Array.isArray(column)
      )
        continue;
      const descriptors = new Map<
        DataGridColumnProperty,
        ReturnType<typeof getOwnDataDescriptor>
      >();
      for (const property of DATA_GRID_COLUMN_PROPERTIES)
        descriptors.set(property, getOwnDataDescriptor(column, property));
      // Both keys are in DATA_GRID_COLUMN_PROPERTIES, and every read stores a result.
      const idDescriptor = descriptors.get('id')!;
      const fieldDescriptor = descriptors.get('field')!;
      // An unsafe id can poison the first-wins identity. A safe id is sufficient on its own,
      // however, so an unsafe optional field is omitted from the projection.
      if (idDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
      const hasId = idDescriptor !== MISSING_OWN_DATA_DESCRIPTOR;
      const authoredId = hasId ? idDescriptor.value : undefined;
      const hasSafeId =
        typeof authoredId === 'string' && authoredId.trim() !== '';
      if (hasId && authoredId !== undefined && !hasSafeId) continue;
      const hasField = fieldDescriptor !== MISSING_OWN_DATA_DESCRIPTOR;
      const authoredField =
        fieldDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR || !hasField
          ? undefined
          : fieldDescriptor.value;
      const hasSafeField =
        typeof authoredField === 'string' && authoredField.trim() !== '';
      if (
        !hasSafeId &&
        (fieldDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
          (hasField && authoredField !== undefined && !hasSafeField))
      )
        continue;
      const identity =
        hasSafeId
          ? authoredId
          : hasSafeField
            ? authoredField
            : occurrenceId(column);
      if (seen.has(identity)) continue;
      seen.add(identity);
      const snapshot = Object.create(null) as Record<string, unknown>;
      for (const property of DATA_GRID_COLUMN_PROPERTIES) {
        const descriptor = descriptors.get(property);
        if (
          descriptor === undefined ||
          descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
          descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
        )
          continue;
        if (property === 'field' && !hasSafeField) continue;
        if (!isSafeColumnPropertyValue(property, descriptor.value)) continue;
        // A bounded frozen copy, so a column record handed to listeners owns its option list.
        snapshot[property] =
          property === 'editorOptions'
            ? snapshotEditorOptions(descriptor.value as readonly unknown[])
            : descriptor.value;
      }
      if (authoredId === undefined && authoredField === undefined)
        snapshot['id'] = identity;
      output.push(Object.freeze(snapshot) as DataGridColumn<Row>);
    } catch {
      // Keep later valid definitions when a hostile record/getter fails.
    }
  }
  return Object.freeze(output);
}

export interface ResizeSession {
  columnId: string;
  startClientX: number;
  startWidth: number;
  scale: number;
  initialStateWidth: number | undefined;
  pointerId: number;
  moved: boolean;
  direction: 'ltr' | 'rtl';
}

export interface ColumnDragSession {
  readonly sourceId: string;
  readonly token: string;
}

export const VIRTUALIZATION_THRESHOLD = 80;
export const VIRTUAL_OVERSCAN = 3;
export const DATA_GRID_TREE_NODE_LIMIT = 10_000;
export const DATA_GRID_TREE_DEPTH_LIMIT = 64;
export const MAX_DATA_GRID_KEY_ENTRIES = 100_000;
export const MAX_DATA_GRID_COLUMN_ENTRIES = 10_000;
export const DATA_GRID_DRAG_TYPE = 'application/x-lyra-data-grid-column';
/** Sentinel for `isRebind()` when a property has no stored snapshot to compare against. */
export const REBIND_NO_SNAPSHOT = Symbol('no snapshot');

const NO_ENTRIES: readonly never[] = Object.freeze([]);

/**
 * The admitted leading entries of a caller-supplied array, for the small view-state collections
 * (`columnOrder`, `filters`, `groupBy`, `pageSizeOptions`, `sort`, restored state). At most
 * {@link MAX_DATA_GRID_COLUMN_ENTRIES} positions are inspected, so a huge or sparse array cannot
 * stall the setter, and a hostile array or iterator that throws keeps the entries admitted before
 * it instead of escaping. Iteration stays observable, so a newer assignment made while an older
 * collection is read still wins through each setter's assignment counter.
 */
export function boundedEntries<T>(
  value: unknown,
  project: (entry: unknown) => T | undefined,
  identity?: (entry: T) => string
): readonly T[] {
  if (!isRuntimeArray(value)) return NO_ENTRIES;
  const entries: T[] = [];
  const seen = new Set<string>();
  try {
    let inspected = 0;
    for (const entry of value) {
      if (++inspected > MAX_DATA_GRID_COLUMN_ENTRIES) break;
      const projected = project(entry);
      if (projected === undefined) continue;
      if (identity) {
        const id = identity(projected);
        if (seen.has(id)) continue;
        seen.add(id);
      }
      entries.push(projected);
    }
  } catch {
    // Keep the admitted prefix when a hostile array or its iterator fails.
  }
  return Object.freeze(entries);
}

export function freezeSnapshot<Value>(values: Iterable<Value>): readonly Value[] {
  return Object.freeze([...values]);
}

/**
 * Whether a re-normalized controlled collection is the same VALUE as the one already held.
 */
export function sameFilterState(
  left: readonly DataGridFilter[],
  right: readonly DataGridFilter[],
): boolean {
  if (left.length !== right.length) return false;
  return left.every((filter, index) => {
    const other = right[index];
    if (!other || filter.id !== other.id) return false;
    const value = filter.value;
    const otherValue = other.value;
    if (isRuntimeArray(value) || isRuntimeArray(otherValue)) {
      if (!isRuntimeArray(value) || !isRuntimeArray(otherValue)) return false;
      if (value.length !== otherValue.length) return false;
      // Indexed, because `every()` skips holes and an open range bound (`[, 100]`) is a hole.
      for (let position = 0; position < value.length; position += 1) {
        if (
          Object.hasOwn(value, position) !== Object.hasOwn(otherValue, position) ||
          !Object.is(value[position], otherValue[position])
        )
          return false;
      }
      return true;
    }
    return Object.is(value, otherValue);
  });
}

export function sameSortState(
  left: readonly DataGridSortingState[number][],
  right: readonly DataGridSortingState[number][],
): boolean {
  return (
    left.length === right.length &&
    left.every((entry, index) => {
      const other = right[index];
      return other !== undefined && entry.id === other.id && entry.desc === other.desc;
    })
  );
}

/** Converts arbitrary filter state into an isolated JSON-safe value. Sets intentionally become
 * arrays because the filter matcher already treats both as the same multi-value vocabulary. */
export function serializableFilterValue(value: unknown): DataGridJsonValue {
  try {
    const serialized = JSON.stringify({ value }, (_key, nested: unknown) => {
      if (typeof nested === 'bigint') return nested.toString();
      if (typeof nested === 'number' && !Number.isFinite(nested)) return null;
      if (
        nested !== null &&
        typeof nested === 'object' &&
        Object.prototype.toString.call(nested) === '[object Set]'
      )
        return [...(nested as Set<unknown>)];
      return nested;
    });
    if (!serialized) return null;
    const snapshot =
      (JSON.parse(serialized) as { value?: unknown }).value ?? null;
    const stack = [snapshot];
    const visited = new Set<unknown>();
    while (stack.length > 0) {
      const current = stack.pop();
      if (
        current === null ||
        typeof current !== 'object' ||
        visited.has(current)
      )
        continue;
      visited.add(current);
      for (const nested of Object.values(current)) stack.push(nested);
      Object.freeze(current);
    }
    return snapshot as DataGridJsonValue;
  } catch {
    return null;
  }
}

export function isKey(value: unknown): value is DataGridKey {
  return (
    (typeof value === 'string' && value.trim() !== '') ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

export function snapshotKeys(value: readonly DataGridKey[]): readonly DataGridKey[] {
  if (!value || typeof value !== 'object') return Object.freeze([]);
  const output: DataGridKey[] = [];
  const seen = new Set<DataGridKey>();
  try {
    let inspected = 0;
    for (const key of value) {
      if (isKey(key) && !seen.has(key)) {
        seen.add(key);
        output.push(key);
      }
      if (++inspected >= MAX_DATA_GRID_KEY_ENTRIES) break;
    }
  } catch {
    // Preserve the admitted prefix when a host iterable throws.
  }
  return freezeSnapshot(output);
}

export function keysEqual(left: DataGridKey, right: DataGridKey): boolean {
  return typeof left === typeof right && left === right;
}

/** A key's membership form: `keysEqual()` compares type and value, so the type is part of it. */
export function typedKey(key: DataGridKey): string {
  return `${typeof key}:${String(key)}`;
}

/** Whether two key lists select the same rows, regardless of order. */
export function sameKeySet(left: readonly DataGridKey[], right: readonly DataGridKey[]): boolean {
  if (left.length !== right.length) return false;
  const known = new Set(left.map(typedKey));
  return known.size === left.length && right.every((key) => known.has(typedKey(key)));
}

/** Membership sets for the frozen key snapshots this grid holds (`selectedRowKeys`,
 *  `expandedRowKeys`). A snapshot never changes, so its set is built once and every row-loop
 *  membership test is O(1) instead of a scan over every key. */
const frozenKeyIndexes = new WeakMap<readonly DataGridKey[], ReadonlySet<DataGridKey>>();

export function arrayHasKey(keys: readonly DataGridKey[], key: DataGridKey): boolean {
  let index = frozenKeyIndexes.get(keys);
  if (!index) {
    // Checked only on a cache miss: some engines answer `isFrozen` for an array in O(length).
    if (!Object.isFrozen(keys)) return keys.some((candidate) => keysEqual(candidate, key));
    // A Set tells `1` from `'1'`, as `keysEqual()` does.
    index = new Set(keys);
    frozenKeyIndexes.set(keys, index);
  }
  return index.has(key);
}

export function isElementValue(value: unknown): value is Element {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as Partial<Element>;
  return candidate.nodeType === 1 && typeof candidate.closest === 'function';
}

export function valueControl(
  value: EventTarget | null | undefined
): { value: string } | null {
  if (
    !isElementValue(value) ||
    typeof (value as Partial<HTMLInputElement>).value !== 'string'
  )
    return null;
  return value as HTMLInputElement | HTMLSelectElement;
}

export function checkableControl(
  value: EventTarget | null | undefined
): HTMLInputElement | null {
  if (
    !isElementValue(value) ||
    typeof (value as Partial<HTMLInputElement>).checked !== 'boolean'
  )
    return null;
  return value as HTMLInputElement;
}

export function humanizeIdentifier(value: string, locale: string): string {
  const intlLocale = resolveIntlLocale(locale);
  return value
    .replaceAll(/[._-]+/gu, ' ')
    .replaceAll(/([a-z\d])([A-Z])/gu, '$1 $2')
    .replace(/^./u, (first) => first.toLocaleUpperCase(intlLocale));
}

const MAX_SAFE_TEXT_ARRAY_ELEMENTS = 1_000;
const MAX_SAFE_TEXT_ARRAY_DEPTH = 16;

function formatSafeTextInternal(
  value: unknown,
  separator: string,
  visited: Set<object>,
  budget: { remaining: number },
  depth: number,
): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const serializedDate = isoDateText(value);
    if (serializedDate !== undefined) return serializedDate;
    if (isRuntimeArray(value)) {
      if (visited.has(value) || depth >= MAX_SAFE_TEXT_ARRAY_DEPTH || budget.remaining <= 0)
        return '';
      const rawLength = readOwnArrayLength(value);
      if (rawLength === undefined) return '';
      visited.add(value);
      try {
        const parts: string[] = [];
        for (let index = 0; index < rawLength && budget.remaining > 0; index += 1) {
          budget.remaining -= 1;
          const descriptor = getOwnDataDescriptor(value, String(index));
          if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) break;
          if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
          parts.push(
            formatSafeTextInternal(descriptor.value, separator, visited, budget, depth + 1),
          );
        }
        return parts.join(separator);
      } finally {
        visited.delete(value);
      }
    }
    try {
      return (
        JSON.stringify(value, (_key, nested) =>
          typeof nested === 'bigint' ? nested.toString() : nested,
        ) ?? ''
      );
    } catch {
      return '';
    }
  }
  try {
    return String(value);
  } catch {
    return '';
  }
}

export function formatSafeText(value: unknown, separator: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') {
    try {
      return String(value);
    } catch {
      return '';
    }
  }
  return formatSafeTextInternal(
    value,
    separator,
    new Set<object>(),
    { remaining: MAX_SAFE_TEXT_ARRAY_ELEMENTS },
    0,
  );
}

export function safeText(value: unknown): string {
  return formatSafeText(value, ', ');
}

/** Normalizes `DataGridPinSide`'s `'start'`/`'end'` spelling to the `'left'`/`'right'` values the
 *  render/layout/sort logic below is keyed to. Both spellings mean the same inline-start/
 *  inline-end edges -- the CSS already resolves `[data-pin='left'|'right']` through
 *  `inset-inline-start`/`inset-inline-end`, so either spelling mirrors under `dir="rtl"`
 *  identically. Storage (`columnPinning`,
 *  `column.pinned`) and `getColumnPin()` keep echoing back whichever spelling the caller set --
 *  only render/layout call sites normalize through this. */
export function normalizePinSide(side: DataGridPinSide): 'left' | 'right' | false {
  if (side === 'start') return 'left';
  if (side === 'end') return 'right';
  return side;
}

export function normalizedGroupBy(
  value: string | readonly string[] | null
): readonly string[] {
  if (typeof value !== 'string') {
    return (value ?? [])
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, DATA_GRID_TREE_DEPTH_LIMIT);
  }
  return value
    .split(/[\s,]+/u)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, DATA_GRID_TREE_DEPTH_LIMIT);
}

function snapshotAddress(value: unknown): DataGridCellAddress | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const { rowKey, columnId } = value as { rowKey?: unknown; columnId?: unknown };
    const key = typeof rowKey === 'number' ? Number.isFinite(rowKey) : typeof rowKey === 'string';
    return key && typeof columnId === 'string' && columnId !== ''
      ? Object.freeze({ rowKey: rowKey as DataGridKey, columnId })
      : undefined;
  } catch {
    return undefined;
  }
}

/** A frozen copy of a caller cell range, or `null` when either end is malformed. */
export function snapshotCellRange(value: unknown): DataGridCellRange | null {
  if (typeof value !== 'object' || value === null) return null;
  try {
    const { anchor, focus } = value as { anchor?: unknown; focus?: unknown };
    const start = snapshotAddress(anchor);
    const end = snapshotAddress(focus);
    return start && end ? Object.freeze({ anchor: start, focus: end }) : null;
  } catch {
    return null;
  }
}

/** Scroll window coordinates without allocating a sliced row array or eager display rows. */
export interface FastPoolViewportRange<Row> {
  readonly displayVersion: object;
  readonly count: number;
  readonly itemAt: (index: number) => DisplayItem<Row> | undefined;
  readonly start: number;
  readonly end: number;
  readonly virtualized: boolean;
  readonly totalHeight: number;
  readonly sizerHeight: number;
  readonly renderOffset: number;
}
